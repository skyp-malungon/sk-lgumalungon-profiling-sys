// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - SHARED TYPES, CONSTANTS & HELPERS
// Municipality of Malungon, Province of Sarangani
// ===============================================================

type UserRole = 'Admin' | 'Barangay User';
type UserStatus = 'Pending' | 'Approved' | 'Rejected' | 'Deactivated';
type AuthProvider = 'google' | 'password';

interface UserContext {
  uid: string;
  role: UserRole;
  barangay: string;
  username: string;
}

interface YouthProfile {
  uid: string;
  Barangay: string;
  'Full Name': string;
  'FormNo.'?: string;
  Sex?: string;
  'Date of Birth'?: string;
  Age?: number | string | null;
  calculatedAge: number | null;
  ageBracket: string;
  'Sitio/Purok'?: string;
  'Contact Number'?: string;
  'Email Address'?: string;
  'Educational Status'?: string;
  'Highest Educational Attainment'?: string;
  'Employment Status'?: string;
  'Youth Sector'?: string;
  Tribe?: string;
  'Civil Status'?: string;
  'Member of Youth Organization'?: string;
  'Desired Programs'?: string;
  'Preferred Announcement Mode'?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  approvedAt?: string | null;
  submittedAt?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  [key: string]: unknown;
}

interface YouthProfileDbRow {
  uid: string;
  barangay: string;
  full_name: string;
  form_no: string | null;
  sex: string | null;
  date_of_birth: string | null;
  age: number | null;
  calculated_age: number | null;
  age_bracket: string | null;
  sitio_purok: string | null;
  contact_number: string | null;
  email_address: string | null;
  educational_status: string | null;
  employment_status: string | null;
  youth_sector: string | null;
  survey_data: Record<string, unknown>;
  created_at?: string | null;
  updated_at: string;
  approved_at?: string | null;
  submitted_at?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
}

interface UserDbRow {
  uid: string;
  username: string;
  email: string;
  full_name: string | null;
  display_name: string | null;
  photo_url: string | null;
  contact_number: string | null;
  role: string;
  barangay: string;
  status: string;
  is_approved: boolean;
  auth_provider: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface UserAccount {
  id?: string;
  uid: string;
  username: string;
  email: string;
  fullName: string;
  displayName: string;
  photoURL: string;
  contactNumber: string;
  role: UserRole | string;
  barangay: string;
  status: UserStatus | string;
  isApproved: boolean;
  authProvider: AuthProvider | string;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectedBy: string | null;
  rejectedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

interface OnlineSubmissionRow {
  id: string;
  barangay: string;
  full_name: string;
  payload: Record<string, unknown>;
  submitted_at?: string;
  created_at?: string;
}

interface AuditLogRow {
  id: number;
  action: string;
  record_name: string;
  details: string | null;
  barangay: string;
  user_name: string;
  timestamp: string;
}

interface Window {
  supabase?: {
    createClient: (url: string, key: string, options?: Record<string, unknown>) => any;
  };
  CURRENT_USER_CONTEXT?: UserContext | null;
  currentPrintData?: YouthProfile | null;
  uiToast?: (type?: string, title?: string, message?: string, timer?: number) => Promise<unknown>;
  uiAlert?: (opts?: Record<string, unknown>) => Promise<unknown>;
  uiConfirm?: (opts?: Record<string, unknown>) => Promise<{ isConfirmed: boolean }>;
  uiLoading?: (title?: string, subtitle?: string) => Promise<unknown>;
  uiClose?: () => void;
  getSwalBaseConfig?: (overrides?: Record<string, unknown>) => Record<string, unknown>;
  getActiveTheme?: () => 'light' | 'dark';
  applyTheme?: (theme: string) => void;
  toggleTheme?: () => void;
  syncThemeToggleUI?: (theme?: string) => void;
}

declare const Swal: any;
declare const Papa: any;
declare const bootstrap: any;
declare const google: any;
declare const qrcode: (typeNumber: number, errorCorrectionLevel: string) => {
  addData: (data: string) => void;
  make: () => void;
  createImgTag: (cellSize?: number, margin?: number) => string;
};

const BARANGAY_CODE_MAP: Record<string, string> = {
  'Alkikan': '01', 'Ampon': '02', 'Atlae': '03', 'Banahaw': '04', 'Banate': '05',
  'Blaan': '06', 'Datal Batong': '07', 'Datal Bila': '08', 'Datal Tampal': '09', 'J.P. Laurel': '10',
  'Kawayan': '11', 'Kibala': '12', 'Kiblat': '13', 'Kinabalan': '14', 'Lower Mainit': '15',
  'Lutay': '16', 'Malabod': '17', 'Malalag Cogon': '18', 'Malandag': '19', 'Malungon Gamay': '20',
  'Nagpan': '21', 'Panamin': '22', 'Poblacion': '23', 'San Juan': '24', 'San Miguel': '25',
  'San Roque': '26', 'Talus': '27', 'Tamban': '28', 'Upper Biangan': '29', 'Upper Lumabat': '30',
  'Upper Mainit': '31'
};

const BARANGAYS: string[] = Object.keys(BARANGAY_CODE_MAP);

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Parses YYYY-MM-DD in local calendar time to avoid UTC midnight off-by-one shifts.
 */
function parseLocalDateInput(dateStr: string): Date | null {
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const dt = new Date(year, month, day);
    if (dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === day) {
      return dt;
    }
    return null;
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function calculateAgeFromDob(dateOfBirth: string | null | undefined, referenceDate?: Date): number | null {
  if (!dateOfBirth || typeof dateOfBirth !== 'string') return null;
  const birthDate = parseLocalDateInput(dateOfBirth);
  if (!birthDate) return null;
  const today = referenceDate || new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

function getAgeBracketLabel(age: number | null | undefined): string {
  if (age === null || age === undefined || isNaN(age)) return 'Unknown';
  if (age < 15) return 'Below 15';
  if (age >= 15 && age <= 17) return 'Youth (15–17)';
  if (age >= 18 && age <= 24) return 'Youth (18–24)';
  if (age >= 25 && age <= 29) return 'Youth (25–29)';
  return '30+';
}

function formatLocalDate(date?: Date): string {
  const d = date || new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateTimeDisplay(value: unknown): string {
  if (!value) return '-';
  let parsed: Date | null = null;
  if (value instanceof Date) {
    parsed = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    parsed = new Date(value);
  }
  if (!parsed || isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
