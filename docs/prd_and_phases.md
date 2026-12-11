# Product Requirements Document (PRD) & Phased Architecture Plan
**Project:** Construction Site Management System (Sync-Ready PWA)  
**Status:** Requirements Confirmed — Ready for Final Plan Approval  

---

## 1. Executive Summary
A mobile-first, web-based **Progressive Web App (PWA)** for managing construction sites, team attendance, and site-wise bills & expenses across **2 roles (Owner, Site Engineer)**.

It is explicitly designed to:
1. **Install cleanly on old & new Android and old & new iPhones (iOS)** via browser home-screen installation (*no App Store or Play Store publishing required*).
2. **Start fast and remain 100% ready for a future Shared VPS Backend + Live Database**, using a decoupled repository pattern, UUIDs, timestamps, soft-deletes, and an offline outbox queue so live multi-device sync plugs in without rewriting the app.

---

## 2. Roles & Permissions Matrix

| Feature / Capability | Owner (Full Access) | Site Engineer (Assigned Sites Only) |
|---|---|---|
| **Dashboard Overview** | All sites, all members, total spend, today's attendance | Assigned sites summary, assigned site spend & attendance |
| **Add / Edit / Archive Sites** | Full access (create/edit/change status) | View assigned sites only |
| **Add / Edit Members & Roles** | Full access (create/edit members, assign roles) | View members assigned to their sites |
| **Site Assignment (Engineers & Members)** | Assign/unassign engineers & members to any site | View team on assigned sites |
| **Bills & Expenses** | Add, edit, delete, filter across all sites | Add & view bills for assigned sites; edit/delete **only today's bills added by themselves** |
| **Daily Attendance** | Mark/edit attendance for any site & member | Mark/edit daily attendance for assigned sites |
| **Data Export / Sync Status** | Full backup/export & sync controls | Sync status indicator for own offline queue |

---

## 3. Core Functional Requirements

### 3.1 Dashboard
- **KPI Summary Cards:** Total Active Sites (`6` initial), Total Team Members (`5` initial), Total / This Month Expenses, Today's Attendance (`Present / Total`).
- **Site-wise Expense Breakdown:** Quick visual bar/list of spending per site.
- **Quick Actions:** One-tap buttons for `+ Add Bill` and `Mark Attendance`.
- **Recent Activity Feed:** Latest bills added and latest attendance updates.

### 3.2 Sites Management (6+ Construction Sites)
- View list/cards of sites with: Site Name, Location/Address, Status (`Active`, `On Hold`, `Completed`), Assigned Engineer(s), Assigned Member Count, Total Expenses.
- **Owner:** Create new sites, edit details, archive/close sites, assign engineers & members.

### 3.3 Members & Role Management (5+ Members)
- **All 5 initial members are app users** (e.g., 1 Owner + 4 Site Engineers/Staff) who can log in via Member + PIN (Phase 1) or Phone/Password JWT (Phase 2).
- View list of members with: Name, Phone, Role (`Owner` / `Site Engineer`), Assigned Sites, Active/Inactive status.
- **Owner:** Add new members (scalable beyond 5 anytime), update roles, set/reset PINs, deactivate/reactivate members.

### 3.4 Site-Wise Bills & Expenses
- Add Bill form: Site selector (filtered by role), Date, Category (*Materials, Labour, Transport, Equipment, Utilities, Misc*), Vendor/Title, Amount (₹), Payment Mode (*Cash / UPI / Bank Transfer*), Notes, and **Optional Bill Photo/Receipt** (compressed client-side for IndexedDB storage & queued for Phase 2 VPS upload).
- Permission rule: Owner can edit/delete any bill; Site Engineer can edit/delete **only bills they created today** on assigned sites.
- Site-wise & date-range filtering, running totals, and CSV export.

### 3.5 Daily Attendance Tracking
- Date picker (defaults to **Today**).
- Site filter (Owner sees all sites or "All"; Site Engineer sees assigned sites).
- Fast one-tap attendance toggles per member per site: **Present**, **Half Day**, **Absent** (with optional daily wage field prepared in the data model for future wage calculation).
- "Mark All Present" shortcut + daily summary count + historical attendance log per member/site.

---

## 4. Universal Installability: Old & New Android + iOS (No App Store)

To ensure reliable installation and smooth performance across **old Android (Android 6–10)**, **new Android (11–15)**, **old iPhones (iOS 12–15)**, and **new iPhones (iOS 16–18+)**:

| Requirement | Android Strategy | iOS (iPhone/iPad) Strategy |
|---|---|---|
| **Install Mechanism** | Web App Manifest (`manifest.webmanifest`) + Service Worker triggers native **"Install App"** prompt (`beforeinstallprompt`) | Safari **Share -> "Add to Home Screen"** (no App Store required; opens full-screen without browser bar) |
| **App Icons** | PNG `192x192` & `512x512` (`any` + `maskable`) in manifest | Explicit `<link rel="apple-touch-icon">` PNGs (`180x180`, `167x167`, `152x152`, `120x120`) for old & new iOS |
| **Full-Screen Native Feel** | `display: "standalone"`, `theme_color` | `apple-mobile-web-app-capable="yes"`, `viewport-fit=cover`, CSS `env(safe-area-inset-*)` for notch/Dynamic Island |
| **Install Onboarding** | In-app "Install App" button when `beforeinstallprompt` fires + manual menu fallback | Auto-detected **iOS Safari Guide Banner** (*"Tap Share icon -> Add to Home Screen"*) shown only when not already installed |
| **Old Device Compatibility** | Transpiled JS/CSS build targeting Chrome 61+ / Safari 12+ (no unsupported modern JS APIs) | Avoid `100vh` keyboard bugs, large memory images, or Safari-incompatible APIs; lightweight touch-first UI (`>= 44px` tap targets) |
| **Hosting Requirement** | **HTTPS required** for PWA install & Service Worker (both Android & iOS) | **HTTPS required** (e.g., VPS + Caddy/Nginx SSL, or Cloudflare/Vercel HTTPS) |

---

## 5. Future Shared VPS Backend & Live Sync Readiness

> [!IMPORTANT]
> **Why this matters for multi-user live sync:** A pure client-side app stores data inside each phone's browser (`IndexedDB`). That means without a shared server, Owner on Phone A will not automatically see bills entered by a Site Engineer on Phone B until Phase 2 (Shared VPS Backend) is connected.

To make Phase 1 immediately usable **and** make Phase 2 plug-and-play without rewriting screens:

```mermaid
flowchart LR
    UI["Mobile-First React PWA UI"] --> Repo["Repository & Sync Interface"]
    Repo --> LocalDB["Local IndexedDB Cache + Outbox Queue"]
    LocalDB -. "Phase 1: Export / Import JSON" .-> Backup["Manual Backup / Transfer"]
    LocalDB -- "Phase 2: HTTPS Sync API + WebSocket" --> VPS["Shared VPS Backend (Node/Fastify + Auth)"]
    VPS --> DB["Central Database (PostgreSQL / SQLite)"]
```

### Sync-Ready Data Contract (Built from Day 1)
Every entity (`sites`, `members`, `site_assignments`, `expenses`, `attendance`) includes:
- `id`: Client-generated `UUIDv4` (no auto-increment ID collisions across offline phones)
- `created_at` / `updated_at`: UTC ISO-8601 timestamps
- `deleted_at`: Nullable timestamp (soft-delete so deletions sync cleanly across devices)
- `sync_status`: `'pending' | 'synced' | 'error'` (tracks offline changes waiting for VPS sync)
- `updated_by`: Member ID of who created/edited the record

---

## 6. Phased Execution Roadmap

### Phase 0: Requirements Alignment & Approval *(Current Step)*
- Confirm open product decisions (member types, auth/PIN login, receipt photos, hosting timeline).
- Approve PRD & Implementation Plan.

### Phase 1: Sync-Ready PWA Web App (Frontend + Local Engine)
- Responsive mobile-first web app (works on desktop & mobile).
- Full PWA setup (Manifest, Service Worker, legacy Android/iOS meta tags, `apple-touch-icon` assets, smart Android + iOS install guides).
- Role-based experience (Owner & Site Engineer) with clean repository layer + IndexedDB persistence + JSON backup/restore + CSV export.
- Seeded or configurable initial setup for 5 members & 6 sites.

### Phase 2: Shared VPS Backend & Live Multi-Device Sync *(Future / Ready-to-Plug)*
- Backend API service (Node.js/Fastify or Express) + Database schema (`PostgreSQL` or `SQLite` with WAL).
- Real login/authentication (Phone/Email + Password or PIN + JWT tokens) with server-enforced RBAC.
- Delta sync endpoint (`GET /sync?since=...`, `POST /sync/push`) + real-time updates (WebSocket/SSE or polling) + receipt image storage on VPS.
- VPS deployment guide (Docker / PM2 + Nginx or Caddy automatic HTTPS).

### Phase 3: Field Enhancements & Reporting *(Optional Future)*
- Monthly PDF/Excel expense & attendance reports per site.
- Site budget vs. actual expense alerts.
- Activity audit logs.
