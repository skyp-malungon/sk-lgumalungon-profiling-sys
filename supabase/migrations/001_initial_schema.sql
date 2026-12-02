-- ===============================================================
-- SK YOUTH MANAGEMENT SYSTEM (SKYMS) - SUPABASE SCHEMA & RLS
-- Municipality of Malungon, Province of Sarangani
-- ===============================================================

-- 1. User Accounts Table (linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.users (
  uid uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL CHECK (char_length(username) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (char_length(email) BETWEEN 1 AND 150),
  full_name text CHECK (full_name IS NULL OR char_length(full_name) <= 150),
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 150),
  photo_url text CHECK (photo_url IS NULL OR char_length(photo_url) <= 1000),
  contact_number text CHECK (contact_number IS NULL OR char_length(contact_number) <= 50),
  role text NOT NULL DEFAULT 'Barangay User' CHECK (role IN ('Admin', 'Barangay User')),
  barangay text NOT NULL CHECK (char_length(barangay) BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Deactivated')),
  is_approved boolean NOT NULL DEFAULT false,
  auth_provider text NOT NULL DEFAULT 'password' CHECK (auth_provider IN ('google', 'password')),
  approved_by text,
  approved_at timestamptz,
  rejected_by text,
  rejected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Master Youth Profiles Table
CREATE TABLE IF NOT EXISTS public.youth_profiles (
  uid text PRIMARY KEY,
  barangay text NOT NULL CHECK (char_length(barangay) BETWEEN 1 AND 100),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 150),
  form_no text,
  sex text,
  date_of_birth text,
  age numeric,
  calculated_age integer,
  age_bracket text,
  sitio_purok text,
  contact_number text CHECK (contact_number IS NULL OR char_length(contact_number) <= 100),
  email_address text CHECK (email_address IS NULL OR char_length(email_address) <= 150),
  educational_status text,
  employment_status text,
  youth_sector text,
  survey_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  submitted_at timestamptz,
  created_by text,
  updated_by text
);

CREATE INDEX IF NOT EXISTS idx_youth_profiles_barangay ON public.youth_profiles (barangay);
CREATE INDEX IF NOT EXISTS idx_youth_profiles_full_name ON public.youth_profiles (full_name);

-- 3. Public Intake Queue: Online Submissions (eProfiling)
CREATE TABLE IF NOT EXISTS public.online_submissions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  barangay text NOT NULL CHECK (char_length(barangay) BETWEEN 1 AND 100),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 150),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Immutable System Audit Trail
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
  record_name text NOT NULL CHECK (char_length(record_name) BETWEEN 1 AND 200),
  details text CHECK (details IS NULL OR char_length(details) <= 2000),
  barangay text NOT NULL CHECK (char_length(barangay) BETWEEN 1 AND 100),
  user_name text NOT NULL CHECK (char_length(user_name) BETWEEN 1 AND 100),
  timestamp timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_barangay_ts ON public.audit_logs (barangay, timestamp DESC);

-- 5. Form Sequence Counters
CREATE TABLE IF NOT EXISTS public.counters (
  counter_id text PRIMARY KEY,
  last_serial integer NOT NULL DEFAULT 0 CHECK (last_serial >= 0),
  barangay text,
  year integer CHECK (year IS NULL OR (year BETWEEN 2000 AND 2100)),
  prefix text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===============================================================
-- SECURITY DEFINER HELPERS (Prevent RLS recursion)
-- ===============================================================

CREATE OR REPLACE FUNCTION public.is_approved_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.uid = auth.uid()
      AND u.status IN ('Approved', 'approved', 'Active')
      AND u.is_approved = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.uid = auth.uid()
      AND u.status IN ('Approved', 'approved', 'Active')
      AND u.is_approved = true
      AND u.role IN ('Admin', 'admin', 'System Admin', 'Administrator')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_barangay(brgy text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    brgy IS NOT NULL
    AND char_length(brgy) BETWEEN 1 AND 100
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.uid = auth.uid()
          AND u.status IN ('Approved', 'approved', 'Active')
          AND u.is_approved = true
          AND (u.barangay = 'All' OR u.barangay = brgy)
      )
    );
$$;

-- Prevent non-admin users from escalating their own role/status/barangay
CREATE OR REPLACE FUNCTION public.guard_user_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.is_approved IS DISTINCT FROM OLD.is_approved
       OR NEW.barangay IS DISTINCT FROM OLD.barangay
       OR NEW.uid IS DISTINCT FROM OLD.uid
       OR NEW.username IS DISTINCT FROM OLD.username
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized modification of protected user fields';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_self_update ON public.users;
CREATE TRIGGER trg_guard_user_self_update
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_self_update();

-- ===============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ===============================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youth_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counters ENABLE ROW LEVEL SECURITY;

-- Grants for Data API exposure
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.youth_profiles TO authenticated;
GRANT INSERT ON public.online_submissions TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.online_submissions TO authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.audit_logs_id_seq TO authenticated;
GRANT SELECT ON public.counters TO anon, authenticated;
GRANT DELETE ON public.counters TO authenticated;

-- 1. users
CREATE POLICY "users_select_self_or_admin"
  ON public.users FOR SELECT
  TO authenticated
  USING (auth.uid() = uid OR public.is_admin());

CREATE POLICY "users_insert_pending_self"
  ON public.users FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = uid
    AND role = 'Barangay User'
    AND status = 'Pending'
    AND is_approved = false
    AND barangay NOT IN ('All', 'System Admin')
  );

CREATE POLICY "users_update_admin_or_approved_self"
  ON public.users FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR (auth.uid() = uid AND public.is_approved_user()))
  WITH CHECK (public.is_admin() OR (auth.uid() = uid AND public.is_approved_user()));

CREATE POLICY "users_delete_admin_not_self"
  ON public.users FOR DELETE
  TO authenticated
  USING (public.is_admin() AND auth.uid() <> uid);

-- 2. youth_profiles
CREATE POLICY "youth_profiles_select"
  ON public.youth_profiles FOR SELECT
  TO authenticated
  USING (public.can_access_barangay(barangay));

CREATE POLICY "youth_profiles_insert"
  ON public.youth_profiles FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_barangay(barangay));

CREATE POLICY "youth_profiles_update"
  ON public.youth_profiles FOR UPDATE
  TO authenticated
  USING (public.can_access_barangay(barangay))
  WITH CHECK (public.can_access_barangay(barangay));

CREATE POLICY "youth_profiles_delete"
  ON public.youth_profiles FOR DELETE
  TO authenticated
  USING (public.can_access_barangay(barangay));

-- 3. online_submissions (Public intake insert; Admin-only read/update/delete)
CREATE POLICY "online_submissions_public_insert"
  ON public.online_submissions FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(barangay) BETWEEN 1 AND 100
    AND char_length(full_name) BETWEEN 1 AND 150
  );

CREATE POLICY "online_submissions_admin_select"
  ON public.online_submissions FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "online_submissions_admin_update"
  ON public.online_submissions FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "online_submissions_admin_delete"
  ON public.online_submissions FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4. audit_logs (Immutable: SELECT + INSERT only)
CREATE POLICY "audit_logs_select"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.can_access_barangay(barangay));

CREATE POLICY "audit_logs_insert"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_barangay(barangay));

-- 5. counters (Public read, admin delete; increments via increment_counter RPC)
CREATE POLICY "counters_public_select"
  ON public.counters FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "counters_admin_delete"
  ON public.counters FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ===============================================================
-- ATOMIC RPC FUNCTIONS
-- ===============================================================

-- Atomic sequence counter increment for FormNo generation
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

GRANT EXECUTE ON FUNCTION public.increment_counter(text, text, integer, text) TO anon, authenticated;

-- Atomic approval & merge of online_submissions into youth_profiles (Admin only)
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
  v_age integer;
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
      NULLIF(regexp_replace(COALESCE(v_payload->>'Age', ''), '[^0-9.]', '', 'g'), '')::numeric,
      NULLIF(regexp_replace(COALESCE(v_payload->>'calculatedAge', ''), '[^0-9]', '', 'g'), '')::integer,
      v_payload->>'ageBracket',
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
      sitio_purok = COALESCE(EXCLUDED.sitio_purok, public.youth_profiles.sitio_purok),
      contact_number = COALESCE(EXCLUDED.contact_number, public.youth_profiles.contact_number),
      survey_data = public.youth_profiles.survey_data || EXCLUDED.survey_data,
      approved_at = now(),
      updated_at = now();

    DELETE FROM public.online_submissions WHERE id = v_rec.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_online_submissions(text[]) TO authenticated;
