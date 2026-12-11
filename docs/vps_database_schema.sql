-- Phase 2 Central Database Schema (PostgreSQL 15+ / adaptable to SQLite)
-- Matches the exact Sync-Ready entity schema built in Phase 1 (src/types/models.ts)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Members (App Login Users: Owner + Site Heads)
CREATE TABLE members (
    id              UUID PRIMARY KEY,
    name            TEXT NOT NULL,
    phone           TEXT NOT NULL UNIQUE,
    role            TEXT NOT NULL CHECK (role IN ('owner', 'site_head')),
    password_hash   TEXT NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    daily_wage      NUMERIC(12, 2),
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    deleted_at      TIMESTAMPTZ,
    updated_by      UUID NOT NULL
);

-- 2. Construction Sites
CREATE TABLE sites (
    id              UUID PRIMARY KEY,
    name            TEXT NOT NULL,
    location        TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL CHECK (status IN ('active', 'on_hold', 'completed')),
    notes           TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    deleted_at      TIMESTAMPTZ,
    updated_by      UUID NOT NULL REFERENCES members(id)
);

-- 3. Site Assignments (Many-to-Many: Site Heads <-> Sites)
CREATE TABLE site_assignments (
    id              UUID PRIMARY KEY,
    site_id         UUID NOT NULL REFERENCES sites(id),
    member_id       UUID NOT NULL REFERENCES members(id),
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    deleted_at      TIMESTAMPTZ,
    updated_by      UUID NOT NULL REFERENCES members(id)
);

CREATE UNIQUE INDEX uq_site_assignments_active
    ON site_assignments (site_id, member_id)
    WHERE deleted_at IS NULL;

-- 4. Site Workers ("People" Tab — at least one of name or phone non-empty)
CREATE TABLE workers (
    id              UUID PRIMARY KEY,
    site_id         UUID NOT NULL REFERENCES sites(id),
    name            TEXT NOT NULL DEFAULT '',
    phone           TEXT NOT NULL DEFAULT '',
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    daily_wage      NUMERIC(12, 2),
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    deleted_at      TIMESTAMPTZ,
    updated_by      UUID NOT NULL REFERENCES members(id),
    CHECK (length(trim(name)) > 0 OR length(trim(phone)) > 0)
);

CREATE INDEX idx_workers_site ON workers (site_id) WHERE deleted_at IS NULL;

-- 5. Bills & Expenses (Site-wise)
CREATE TABLE expenses (
    id              UUID PRIMARY KEY,
    site_id         UUID NOT NULL REFERENCES sites(id),
    date            DATE NOT NULL,
    category        TEXT NOT NULL CHECK (category IN ('Materials', 'Labour', 'Transport', 'Equipment', 'Utilities', 'Misc')),
    vendor          TEXT NOT NULL,
    amount          NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
    payment_mode    TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer')),
    notes           TEXT NOT NULL DEFAULT '',
    photo_url       TEXT,
    created_by      UUID NOT NULL REFERENCES members(id),
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    deleted_at      TIMESTAMPTZ,
    updated_by      UUID NOT NULL REFERENCES members(id)
);

CREATE INDEX idx_expenses_site_date ON expenses (site_id, date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_expenses_updated_at ON expenses (updated_at);

-- 6. Daily Attendance (Per Worker Per Site; Unmarked = Leave)
CREATE TABLE attendance (
    id                  UUID PRIMARY KEY,
    site_id             UUID NOT NULL REFERENCES sites(id),
    worker_id           UUID NOT NULL REFERENCES workers(id),
    date                DATE NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('present', 'half_day', 'late')),
    daily_wage_snapshot NUMERIC(12, 2),
    notes               TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL,
    deleted_at          TIMESTAMPTZ,
    updated_by          UUID NOT NULL REFERENCES members(id)
);

CREATE UNIQUE INDEX uq_attendance_active
    ON attendance (site_id, worker_id, date)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_attendance_date_site ON attendance (date DESC, site_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_attendance_updated_at ON attendance (updated_at);

-- 7. Sync Idempotency Log (prevents duplicate outbox replay)
CREATE TABLE sync_idempotency (
    outbox_id       UUID PRIMARY KEY,
    device_id       UUID NOT NULL,
    member_id       UUID NOT NULL REFERENCES members(id),
    processed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
