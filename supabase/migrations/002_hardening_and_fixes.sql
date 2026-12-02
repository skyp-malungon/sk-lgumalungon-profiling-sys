-- ===============================================================
-- SK YOUTH MANAGEMENT SYSTEM (SKYMS) - HARDENING & FIXES (002)
-- Run in Supabase SQL Editor after 001_initial_schema.sql
-- ===============================================================

-- 1. Restrict increment_counter to valid Malungon barangay/year counter IDs
CREATE OR REPLACE FUNCTION public.increment_counter(
  p_counter_id text,
  p_barangay text DEFAULT NULL,
  p_year integer DEFAULT NULL,
  p_prefix text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next integer;
BEGIN
  IF p_counter_id IS NULL OR p_counter_id !~ '^brgy_(0[1-9]|[12][0-9]|3[01])_[0-9]{2}$' THEN
    RAISE EXCEPTION 'Invalid counter_id format';
  END IF;

  INSERT INTO public.counters (counter_id, last_serial, barangay, year, prefix, updated_at)
  VALUES (p_counter_id, 1, p_barangay, p_year, p_prefix, now())
  ON CONFLICT (counter_id) DO UPDATE
    SET last_serial = public.counters.last_serial + 1,
        barangay = COALESCE(EXCLUDED.barangay, public.counters.barangay),
        year = COALESCE(EXCLUDED.year, public.counters.year),
        prefix = COALESCE(EXCLUDED.prefix, public.counters.prefix),
        updated_at = now()
  RETURNING last_serial INTO v_next;

  RETURN v_next;
END;
$$;

-- 2. Cap public online_submissions JSON payload size (32 KB)
DROP POLICY IF EXISTS "online_submissions_public_insert" ON public.online_submissions;
CREATE POLICY "online_submissions_public_insert"
  ON public.online_submissions FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(barangay) BETWEEN 1 AND 100
    AND char_length(full_name) BETWEEN 1 AND 150
    AND pg_column_size(payload) <= 32768
  );

-- 3. Enforce email match on self-registration insert into public.users
DROP POLICY IF EXISTS "users_insert_pending_self" ON public.users;
CREATE POLICY "users_insert_pending_self"
  ON public.users FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = uid
    AND role = 'Barangay User'
    AND status = 'Pending'
    AND is_approved = false
    AND barangay NOT IN ('All', 'System Admin')
    AND lower(email) = lower(COALESCE(auth.jwt() ->> 'email', email))
  );

-- 4. Prevent audit_logs user_name spoofing by binding to authenticated user's username
CREATE OR REPLACE FUNCTION public.enforce_audit_log_actor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT u.username INTO v_username
    FROM public.users u
    WHERE u.uid = auth.uid();

    IF v_username IS NOT NULL AND char_length(v_username) > 0 THEN
      NEW.user_name := v_username;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_audit_log_actor ON public.audit_logs;
CREATE TRIGGER trg_enforce_audit_log_actor
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_audit_log_actor();

-- 5. Fix approve_online_submissions: safe numeric casting + complete ON CONFLICT updates
CREATE OR REPLACE FUNCTION public.approve_online_submissions(p_ids text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
  v_rec record;
  v_payload jsonb;
  v_dob text;
  v_age_txt text;
  v_calc_txt text;
  v_age numeric;
  v_calc_age integer;
  v_bracket text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin privileges required';
  END IF;

  FOR v_rec IN
    SELECT id, barangay, full_name, payload, submitted_at, created_at
    FROM public.online_submissions
    WHERE id = ANY(p_ids)
  LOOP
    v_payload := COALESCE(v_rec.payload, '{}'::jsonb);
    v_dob := COALESCE(v_payload->>'Date of Birth', v_payload->>'dateOfBirth');

    v_age_txt := regexp_replace(COALESCE(v_payload->>'Age', ''), '[^0-9.]', '', 'g');
    v_age := CASE WHEN v_age_txt ~ '^[0-9]+(\.[0-9]+)?$' THEN v_age_txt::numeric ELSE NULL END;

    v_calc_txt := regexp_replace(COALESCE(v_payload->>'calculatedAge', ''), '[^0-9]', '', 'g');
    v_calc_age := CASE
      WHEN v_calc_txt ~ '^[0-9]+$' AND v_calc_txt::integer BETWEEN 0 AND 120 THEN v_calc_txt::integer
      WHEN v_age IS NOT NULL AND v_age BETWEEN 0 AND 120 THEN floor(v_age)::integer
      ELSE NULL
    END;

    v_bracket := COALESCE(
      NULLIF(v_payload->>'ageBracket', ''),
      CASE
        WHEN v_calc_age IS NULL THEN 'Unknown'
        WHEN v_calc_age < 15 THEN 'Below 15'
        WHEN v_calc_age BETWEEN 15 AND 17 THEN 'Youth (15–17)'
        WHEN v_calc_age BETWEEN 18 AND 24 THEN 'Youth (18–24)'
        WHEN v_calc_age BETWEEN 25 AND 29 THEN 'Youth (25–29)'
        ELSE '30+'
      END
    );

    INSERT INTO public.youth_profiles (
      uid, barangay, full_name, form_no, sex, date_of_birth,
      age, calculated_age, age_bracket, sitio_purok,
      contact_number, email_address, educational_status,
      employment_status, youth_sector, survey_data,
      approved_at, submitted_at, updated_at
    ) VALUES (
      v_rec.id,
      v_rec.barangay,
      v_rec.full_name,
      COALESCE(v_payload->>'FormNo.', v_payload->>'formNo'),
      COALESCE(v_payload->>'Sex', v_payload->>'sex'),
      v_dob,
      v_age,
      v_calc_age,
      v_bracket,
      COALESCE(v_payload->>'Sitio/Purok', v_payload->>'sitio'),
      COALESCE(v_payload->>'Contact Number', v_payload->>'contactNumber'),
      v_payload->>'Email Address',
      COALESCE(v_payload->>'Educational Status', v_payload->>'educationalStatus'),
      COALESCE(v_payload->>'Employment Status', v_payload->>'employmentStatus'),
      COALESCE(v_payload->>'Youth Sector', v_payload->>'youthSector'),
      v_payload,
      now(),
      COALESCE(v_rec.submitted_at, v_rec.created_at),
      now()
    )
    ON CONFLICT (uid) DO UPDATE SET
      barangay = EXCLUDED.barangay,
      full_name = EXCLUDED.full_name,
      form_no = COALESCE(EXCLUDED.form_no, public.youth_profiles.form_no),
      sex = COALESCE(EXCLUDED.sex, public.youth_profiles.sex),
      date_of_birth = COALESCE(EXCLUDED.date_of_birth, public.youth_profiles.date_of_birth),
      age = COALESCE(EXCLUDED.age, public.youth_profiles.age),
      calculated_age = COALESCE(EXCLUDED.calculated_age, public.youth_profiles.calculated_age),
      age_bracket = COALESCE(EXCLUDED.age_bracket, public.youth_profiles.age_bracket),
      sitio_purok = COALESCE(EXCLUDED.sitio_purok, public.youth_profiles.sitio_purok),
      contact_number = COALESCE(EXCLUDED.contact_number, public.youth_profiles.contact_number),
      email_address = COALESCE(EXCLUDED.email_address, public.youth_profiles.email_address),
      educational_status = COALESCE(EXCLUDED.educational_status, public.youth_profiles.educational_status),
      employment_status = COALESCE(EXCLUDED.employment_status, public.youth_profiles.employment_status),
      youth_sector = COALESCE(EXCLUDED.youth_sector, public.youth_profiles.youth_sector),
      survey_data = public.youth_profiles.survey_data || EXCLUDED.survey_data,
      approved_at = now(),
      updated_at = now();

    DELETE FROM public.online_submissions WHERE id = v_rec.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 6. Clean user deletion RPC (deletes from auth.users so public.users cascades without orphans)
CREATE OR REPLACE FUNCTION public.delete_user_account(p_uid uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin privileges required';
  END IF;
  IF p_uid IS NULL OR p_uid = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete your own active administrator account';
  END IF;

  DELETE FROM auth.users WHERE id = p_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_user_account(uuid) TO authenticated;
