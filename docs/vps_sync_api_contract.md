# Phase 2 Shared VPS Sync API Contract (ADJS Ledger)

This document defines the HTTP/REST + Delta Sync API contract that the Phase 1 PWA (`src/sync/syncTransport.ts`) is already structured to consume when the Shared VPS Backend is deployed.

## Base URL & Versioning
- Base path: `https://<your-domain>/api/v1`
- Content-Type: `application/json`
- Auth Header: `Authorization: Bearer <jwt_token>`

---

## 1. Authentication & RBAC

### `POST /api/v1/auth/login`
Login with registered phone number and password (Owner or Site Head).
- **Request:**
  ```json
  {
    "phone": "9800000002",
    "password": "site123",
    "device_id": "uuid-of-device"
  }
  ```
- **Response (`200 OK`):**
  ```json
  {
    "token": "<jwt_access_token>",
    "refresh_token": "<jwt_refresh_token>",
    "member": {
      "id": "uuid",
      "name": "Vikram Patel",
      "phone": "9800000002",
      "role": "site_head",
      "active": true
    }
  }
  ```

### Server-Enforced RBAC Rules (Mirror Phase 1 Client Rules)
1. **Owner (`owner`)**: Full read/write across all sites, Site Heads, site assignments, workers (`People`), expenses, and attendance (including past months up to today).
2. **Site Head (`site_head`)**:
   - Can only pull/view sites where `(site_id, member_id)` exists in `site_assignments` (`deleted_at IS NULL`).
   - Can add/edit/soft-delete `workers` (`People`) only on assigned sites (requiring at least one of `name` or `phone`).
   - Can insert expenses on assigned sites; can update/soft-delete an expense **only if** `expense.created_by === auth.member_id` AND `expense.date === server_today_local` AND `expense.created_at` is on `server_today_local`.
   - Can upsert/clear attendance for assigned sites **only for dates in the current month up to today** (past months and future dates reject with `403 Forbidden`).

---

## 2. Delta Sync Endpoints

### `POST /api/v1/sync/push`
Pushes batched local outbox mutations (`sites`, `members`, `site_assignments`, `workers`, `expenses`, `attendance`).
- **Conflict Resolution:** Last-Write-Wins (LWW) on `updated_at`, validated against server RBAC. Server records `outbox_id` in `sync_idempotency` table so retries are safe.

### `GET /api/v1/sync/pull?since=<ISO8601_TIMESTAMP>`
Pulls all records changed or soft-deleted since `since`, scoped by the authenticated user's role and `site_assignments`.
- **Response (`200 OK`):**
  ```json
  {
    "server_time": "2026-12-10T10:15:05.000Z",
    "changes": {
      "sites": [],
      "members": [],
      "site_assignments": [],
      "workers": [],
      "expenses": [],
      "attendance": []
    }
  }
  ```

---

## 3. Receipt Photo Upload (Phase 2 Upgrade)
In Phase 1, receipt photos are compressed client-side and stored as JPEG Data URLs inside `expenses.photo_data_url`.
In Phase 2, add `POST /api/v1/uploads/receipt` (`multipart/form-data`) returning `{ "photo_url": "/uploads/receipts/<id>.jpg" }` so the database stays lightweight and receipts load fast across all 5+ phones.
