# SK Youth Profiling & Management System (SKYMS)
## Modernization & Supabase Cloud Architecture Report
**Municipality of Malungon, Province of Sarangani**  
*Office of the Sangguniang Kabataan Federation*  

---

## 1. Executive Summary

The **SK Youth Profiling & Management System (SKYMS)** for the 31 Barangays of the Municipality of Malungon runs on a serverless cloud architecture powered by **Supabase (PostgreSQL + Auth + Row Level Security)** and **Firebase Hosting**.

All system components—including the public self-registration portal (`profiling.html`), the admin analytics dashboard (`index.html`), the in-browser drag-and-drop CSV batch engine (`csv-parser.ts`), and multi-tenant PostgreSQL RLS policies—are compiled from strict TypeScript (`src/*.ts`) into `public/*.js`.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    FIELD ENUMERATORS (SITIOS)                   │
│   • Offline Survey Encoding & Standardized 42/43-Column CSV     │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│              IN-BROWSER CSV INGESTION ENGINE                    │
│   • Drag-and-drop intake inside Admin Dashboard                 │
│   • PapaParse client-side parsing + Malungon shortcodes         │
│   • 100-row chunked upserts directly to Supabase PostgreSQL     │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                 SUPABASE POSTGRESQL & AUTH LAYER                │
│   ├── youth_profiles     : Master demographic registry (JSONB)  │
│   ├── online_submissions : Staging queue for web intake         │
│   ├── users              : Role-based & admin-approved accounts │
│   ├── audit_logs         : Tamper-evident immutable trail       │
│   └── counters           : Atomic SK-Mal form sequence counters │
└────────────────────────────────┬────────────────────────────────┘
                                 ▲
┌────────────────────────────────┴────────────────────────────────┐
│             PUBLIC YOUTH SELF-REGISTRATION (eProfiling)         │
│   • Mobile-optimized 7-step profiling questionnaire             │
│   • Instant Control Number (SK-Mal-XX-YY-ZZZZZ) & QR Code       │
│   • Offline localStorage queue with auto-sync on reconnection   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. Administrative Access & Security

- **Authentication:** Supabase Auth (Google OAuth + Username/Password) with fail-closed Admin Approval (`status = 'Approved'`, `is_approved = true`).
- **Multi-Tenant Barangay Isolation:** Enforced at the PostgreSQL layer via `is_approved_user()`, `is_admin()`, and `can_access_barangay(barangay)`.
- **Admin Credentials:** Managed exclusively in the **Supabase Auth Dashboard** (rotate any default credentials before production use).
- **Database Connection Management:** Municipal Admins can inspect, test, and override the active Supabase Project URL and Anon Public Key directly from the **Cloud DB** tab in the dashboard.
