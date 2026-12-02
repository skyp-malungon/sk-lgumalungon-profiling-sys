# Sangguniang Kabataan Youth Profiling & Management System (SKYMS)
## Municipality of Malungon, Province of Sarangani

### 1. Repository Architecture & Layout
- `src/`: Strict TypeScript source files compiled to `public/*.js` via `npm run build` (`tsc`).
  - `src/shared.ts`: Shared interfaces (`YouthProfile`, `UserAccount`, `AuditLogRow`), 31-barangay constants (`BARANGAYS`, `BARANGAY_CODE_MAP`), and safe helpers (`escapeHtml`, `calculateAgeFromDob`, `getAgeBracketLabel`, `formatLocalDate`, `formatDateTimeDisplay`).
  - `src/app.ts`: Admin and Barangay dashboard controller (Supabase reads/writes, dynamic age recomputation, Google Charts, official reports, audit logs, and account approvals).
  - `src/login.ts`: Authentication portal controller supporting Supabase Google OAuth and Username/Password with Admin Approval enforcement.
  - `src/prof.ts`: Public 7-step eProfiling portal controller with local offline queue (`localStorage`) and auto-sync on reconnection.
  - `src/csv-parser.ts`: In-browser PapaParse engine for 42/43-column survey CSVs, Malungon shortcode expansion, and chunked Supabase upserts.
  - `src/supabase-config.ts`: Supabase JS v2 client initialization and row mappers (`mapProfileToDb`, `mapDbToProfile`, `mapUserFromDb`, `fetchAllYouthProfiles`).
  - `src/ui-alerts.ts`: SweetAlert2 dialog/toast/loader wrappers and Light/Dark theme controller.
- `public/`: Production static assets hosted on Firebase Hosting (`index.html`, `login.html`, `profiling.html`, stylesheets, favicons, and compiled JS).
- `supabase/migrations/`:
  - `001_initial_schema.sql`: PostgreSQL tables, indexes, RLS policies, and atomic RPCs (`increment_counter`, `approve_online_submissions`).
  - `002_hardening_and_fixes.sql`: Hardened `increment_counter` ID validation, payload size limit, audit log actor trigger, safe `approve_online_submissions` casting, and `delete_user_account` RPC.
- `tests/system.test.mjs`: Automated Node unit tests for date/age calculations, XSS escaping, CSV parsing, and DB mappers.
- `firebase.json`: Firebase Hosting configuration (`public/`).
- `components/`: Reference Google Apps Script, form generator templates, and Android survey APKs.

---

### 2. Multi-Tenant Role-Based Access Control (RBAC)
- **Municipal Administrator (`role: 'Admin'`):**
  - Jurisdiction: All 31 Barangays of Malungon.
  - Privileges: Cross-barangay comparative analytics, youth profile management, web form sync from `online_submissions`, audit log oversight, and user account review/approval/deactivation/deletion.
- **Barangay Council User (`role: 'Barangay User'`):**
  - Jurisdiction: Scoped strictly to assigned Barangay (`userData.barangay`) via Supabase Row Level Security (`can_access_barangay`).
  - Restrictions: Can only query and mutate youth records and audit logs belonging to their own barangay. Cannot approve accounts or sync global web submissions.
- **Fail-Closed Approval System:**
  - All new registrations (Google or Password) start as `status: 'Pending', is_approved: false`.
  - Non-approved users are immediately signed out on the frontend and blocked by `is_approved_user()` / `can_access_barangay()` in PostgreSQL RLS.

---

### 3. Build, Test & Deployment Runbook
- **Typecheck, Build & Test:**
  ```bash
  npm run typecheck
  npm run build
  npm test
  ```
- **Deploy Hosting to Production:**
  ```bash
  npm run build
  firebase deploy --only hosting
  ```
- **Git Push:**
  ```bash
  git add .
  git commit -m "..."
  git push origin main
  ```
