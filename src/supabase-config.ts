// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - SUPABASE CONFIGURATION & HELPERS
// Municipality of Malungon, Province of Sarangani
// ===============================================================

const SUPABASE_URL = 'https://xhxruvnulquwqrptcwef.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_UjqfPNubQIXk5RLl4_tLbQ_8VFujpmv';

if (!window.supabase || typeof window.supabase.createClient !== 'function') {
  console.error('[Supabase] @supabase/supabase-js SDK failed to load.');
}

const supabaseClient = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

function toIsoTimestamp(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function mapProfileToDb(record: Partial<YouthProfile> | null | undefined): YouthProfileDbRow {
  const r: Record<string, unknown> = record ? { ...record } : {};
  const knownSurveyKeys: Record<string, unknown> = { ...r };
  delete knownSurveyKeys.uid;
  delete knownSurveyKeys.createdAt;
  delete knownSurveyKeys.updatedAt;
  delete knownSurveyKeys.approvedAt;
  delete knownSurveyKeys.submittedAt;
  delete knownSurveyKeys.createdBy;
  delete knownSurveyKeys.updatedBy;

  const ageRaw = r.Age !== undefined && r.Age !== null && r.Age !== '' ? Number(r.Age) : null;
  const calcAgeRaw = r.calculatedAge !== undefined && r.calculatedAge !== null && r.calculatedAge !== ''
    ? parseInt(String(r.calculatedAge), 10)
    : null;

  const row: YouthProfileDbRow = {
    uid: String(r.uid || ''),
    barangay: String(r.Barangay || '').slice(0, 100),
    full_name: String(r['Full Name'] || '').slice(0, 150),
    form_no: r['FormNo.'] ? String(r['FormNo.']) : null,
    sex: r.Sex ? String(r.Sex) : null,
    date_of_birth: r['Date of Birth'] ? String(r['Date of Birth']) : null,
    age: ageRaw !== null && Number.isFinite(ageRaw) ? ageRaw : null,
    calculated_age: calcAgeRaw !== null && Number.isFinite(calcAgeRaw) ? calcAgeRaw : null,
    age_bracket: r.ageBracket ? String(r.ageBracket) : null,
    sitio_purok: r['Sitio/Purok'] ? String(r['Sitio/Purok']) : null,
    contact_number: r['Contact Number'] ? String(r['Contact Number']).slice(0, 100) : null,
    email_address: r['Email Address'] ? String(r['Email Address']).slice(0, 150) : null,
    educational_status: r['Educational Status'] ? String(r['Educational Status']) : null,
    employment_status: r['Employment Status'] ? String(r['Employment Status']) : null,
    youth_sector: r['Youth Sector'] ? String(r['Youth Sector']) : null,
    survey_data: knownSurveyKeys,
    updated_at: new Date().toISOString()
  };

  if (r.createdAt) row.created_at = toIsoTimestamp(r.createdAt);
  if (r.approvedAt) row.approved_at = toIsoTimestamp(r.approvedAt);
  if (r.submittedAt) row.submitted_at = toIsoTimestamp(r.submittedAt);
  if (r.createdBy) row.created_by = String(r.createdBy).slice(0, 100);
  if (r.updatedBy) row.updated_by = String(r.updatedBy).slice(0, 100);

  return row;
}

function mapDbToProfile(row: YouthProfileDbRow): YouthProfile {
  const survey = (row.survey_data && typeof row.survey_data === 'object') ? row.survey_data : {};
  return {
    ...survey,
    uid: row.uid,
    Barangay: row.barangay || String(survey.Barangay || ''),
    'Full Name': row.full_name || String(survey['Full Name'] || ''),
    'FormNo.': row.form_no ?? (survey['FormNo.'] as string | undefined) ?? '',
    Sex: row.sex ?? (survey.Sex as string | undefined) ?? '',
    'Date of Birth': row.date_of_birth ?? (survey['Date of Birth'] as string | undefined) ?? '',
    Age: row.age ?? (survey.Age as number | string | null | undefined) ?? null,
    calculatedAge: row.calculated_age ?? (survey.calculatedAge as number | null | undefined) ?? null,
    ageBracket: row.age_bracket ?? (survey.ageBracket as string | undefined) ?? 'Unknown',
    'Sitio/Purok': row.sitio_purok ?? (survey['Sitio/Purok'] as string | undefined) ?? '',
    'Contact Number': row.contact_number ?? (survey['Contact Number'] as string | undefined) ?? '',
    'Email Address': row.email_address ?? (survey['Email Address'] as string | undefined) ?? '',
    'Educational Status': row.educational_status ?? (survey['Educational Status'] as string | undefined) ?? '',
    'Employment Status': row.employment_status ?? (survey['Employment Status'] as string | undefined) ?? '',
    'Youth Sector': row.youth_sector ?? (survey['Youth Sector'] as string | undefined) ?? '',
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
    approvedAt: row.approved_at ?? null,
    submittedAt: row.submitted_at ?? null,
    createdBy: row.created_by ?? null,
    updatedBy: row.updated_by ?? null
  };
}

function mapUserFromDb(row: UserDbRow | null | undefined): UserAccount | null {
  if (!row) return null;
  return {
    uid: row.uid,
    username: row.username,
    email: row.email,
    fullName: row.full_name || '',
    displayName: row.display_name || row.full_name || '',
    photoURL: row.photo_url || '',
    contactNumber: row.contact_number || '',
    role: row.role,
    barangay: row.barangay,
    status: row.status,
    isApproved: row.is_approved === true,
    authProvider: row.auth_provider || 'password',
    approvedBy: row.approved_by || null,
    approvedAt: row.approved_at || null,
    rejectedBy: row.rejected_by || null,
    rejectedAt: row.rejected_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
  };
}

/**
 * Fetches all youth_profiles rows (paginated in 1,000-row batches to avoid PostgREST row limits).
 */
async function fetchAllYouthProfiles(barangayFilter: string | null): Promise<YouthProfile[]> {
  if (!supabaseClient) throw new Error('Supabase client is not initialized.');
  const PAGE_SIZE = 1000;
  let from = 0;
  const allRows: YouthProfile[] = [];

  while (true) {
    let query = supabaseClient
      .from('youth_profiles')
      .select('*')
      .order('full_name', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (barangayFilter && barangayFilter !== 'All') {
      query = query.eq('barangay', barangayFilter);
    }

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...(data as YouthProfileDbRow[]).map(mapDbToProfile));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

console.log('[Supabase] Client & data helpers initialized.');
