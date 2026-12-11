# Implementation Plan — Construction Site Management System (Sync-Ready PWA)

> **Gravitas Policy Record:** `{ "planning": "deep", "context_depth": "greenfield", "verification_depth": "full-e2e", "delegation": "DeepCoder (post-approval)", "reason_codes": ["new-app", "pwa-legacy-compat", "sync-ready-architecture"] }`

## Goal Description
Build a web-based, installable **Construction Site Management System (PWA)** supporting **Owner** (full access) and **Site Engineer** (assigned sites & daily activities) roles across **5+ members** and **6+ construction sites**, covering Dashboard, Site Management, Member & Role Management, Site-wise Bills & Expenses, and Daily Attendance.

The app must install smoothly **without App Store / Play Store publishing** on **old and new Android phones** as well as **old and new iPhones (iOS)** via home-screen web-app installation, and must be structured from day one to connect cleanly to a **future Shared VPS Backend & Live Database** for multi-device real-time sync.

Reference PRD & Roadmap: [prd_and_phases.md](file:///C:/Users/madhu/.gemini/antigravity/brain/7b4695ef-f944-4c6c-8ba1-af77cd33fec1/prd_and_phases.md)

---

## User Review Required

> [!IMPORTANT]
> **Multi-Device Live Sync vs. Phase 1 Local Mode:**
> Until the Shared VPS Backend (Phase 2) is deployed on a server with HTTPS, data entered on one phone stays on that device's local database (with JSON Export/Import backup). Confirm whether you want **Phase 1 (Installable PWA + Sync-Ready Local Data Layer + VPS API Contract)** built first, or if you already have a VPS ready to include Phase 2 immediately.

> [!NOTE]
> **iOS & Old Device Installation Behavior:**
> Apple does not allow automatic browser install popups on iOS. On old and new iPhones, users install via **Safari -> Share -> "Add to Home Screen"** (no App Store required). We will include an automatic on-screen visual iOS install guide, proper `apple-touch-icon` PNGs, safe-area layout support, and legacy browser transpilation so it looks and behaves like a native app on both old and new devices.

---

## Confirmed Decisions (From User Interview)
All 5 core requirements are now locked in:
1. **Members (5+):** All 5 initial members are app users (1 Owner + 4 Site Engineers/Staff) with Member + PIN login in Phase 1 (upgradable to VPS JWT auth in Phase 2).
2. **Site Engineer Bill Permissions:** Can add/view bills on assigned sites, and edit/delete **only today's bills created by themselves**; Owner has full edit/delete access across all sites.
3. **Bill Fields:** Full details — Site, Date, Category, Vendor/Title, Amount, Payment Mode (Cash/UPI/Bank), Notes, and **Optional Bill Photo** (compressed locally & sync-queued).
4. **Attendance:** `Present` / `Half Day` / `Absent` per member per site (data model also preserves an optional daily wage field for future cost calculation).
5. **Delivery Phasing:** Build **Phase 1** first (Installable PWA + Sync-Ready IndexedDB + Role/PIN Login + VPS API & DB Schema Blueprint), ready to connect to a **Shared VPS Backend** in Phase 2.

---

## Phased Requirements & Deliverables

### Phase 1: Core Installable PWA & Sync-Ready Client App (Target Build Scope After Approval)
- **Project Location:** `C:\Users\madhu\Desktop\construction-site-manager` (Desktop project folder).
- **Authentication & Role-Based Views (Phase 1):**
  - **Member + PIN Login / Role Switcher:** Supports all 5 initial app users (1 Owner + 4 Site Engineers) plus adding more members anytime.
  - **Owner:** Full access to all 6+ sites, 5+ members, site assignments, all expenses (add/edit/delete), all attendance, and full dashboard.
  - **Site Engineer:** Scoped strictly to assigned sites for dashboard metrics, daily attendance marking, adding bills, and editing/deleting only **today's bills created by themselves**.
- **Core Modules:**
  - **Dashboard:** Overview cards (Total Sites, Total Members, Total/Monthly Expenses, Today's Attendance), site-wise expense summary, quick action shortcuts.
  - **Sites:** Create/edit/archive sites, view assigned engineers/members and site expense totals (pre-seeded with 6 sample sites ready to rename/use).
  - **Members:** Add/edit members, assign roles (`Owner` / `Site Engineer`), set/reset PIN, manage active status, assign to sites (pre-seeded with 5 members).
  - **Bills & Expenses:** Add bills with Site, Date, Category, Vendor/Title, Amount, Payment Mode (Cash/UPI/Bank), Notes, and Optional Bill Photo (client-side compressed), site-wise filtering, CSV export.
  - **Attendance:** Daily attendance tracker per member per site with `Present` / `Half Day` / `Absent` toggles, site filter, bulk mark, and history view.
- **Universal PWA & Legacy Mobile Compatibility:**
  - Web App Manifest, Service Worker (offline shell + static caching), PNG app icons including iOS `apple-touch-icon` sizes (`120`, `152`, `167`, `180`), `apple-mobile-web-app-capable` tags, notch safe-area support, and automatic **Android Install** + **iOS Add-to-Home-Screen** prompts.
  - Legacy browser compatibility target for older Android Chrome/WebView and older iOS Safari.
- **Future VPS Live-Sync Readiness:**
  - Abstracted Data/Repository layer with client-generated UUIDs, UTC timestamps, soft deletes (`deleted_at`), `sync_status` tracking, offline mutation outbox queue, JSON backup/restore, and a **documented VPS Sync API Contract + SQL/DB Schema Blueprint** inside the project docs (`docs/`) for Phase 2.

### Phase 2: Shared VPS Backend & Live Sync (Prepared Contract, Built When VPS Ready)
- Backend API server + central Database (PostgreSQL or SQLite) + JWT authentication + delta sync + real-time updates across all 5+ members' phones + HTTPS reverse proxy setup.

---

## Verification Plan

### Automated Verification
- Type-checking / linting / production build verification (`npm run build` and test suite) ensuring clean compilation targeting legacy + modern browsers.
- Unit / integration tests covering RBAC permission boundaries (Owner vs. Site Engineer), site-wise expense totals, attendance tracking calculations, and sync-outbox / repository persistence.
- PWA validation check (valid `manifest.webmanifest`, service worker registration, required `apple-touch-icon` & PNG icon assets).

### Manual Verification
- Desktop & mobile responsive viewport testing (small 320px/375px screens up to desktop).
- Role switching / scoping check: verify Owner sees all 6 sites & 5 members; Site Engineer sees only assigned sites.
- Mobile PWA install verification over HTTPS / local network:
  - Android Chrome: verify "Install App" prompt and standalone launch.
  - iPhone Safari (old & new iOS): verify guided "Add to Home Screen" prompt, home screen icon, and standalone full-screen launch without browser URL bar.
