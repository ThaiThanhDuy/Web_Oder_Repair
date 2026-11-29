# Architecture

<!-- Filled by /onboard (existing codebase) or /kickoff (new project). Keep ≤150 lines.
     Agents read this ON DEMAND (it is NOT auto-loaded like CLAUDE.md). -->

## Overview
Website for a 24/7 residential electrical & plumbing repair service (Vietnamese UI, mobile-first, SEO).
Single Next.js (App Router, TypeScript, Tailwind) app: public content pages, one-tap call/Zalo,
repair request form, and a single-admin area to view requests and update status. PostgreSQL via
Drizzle ORM. Deployed on a VPS with Docker Compose (app + one-shot migrate + Postgres).
Status: foundation planned (docs/specs/000-foundation.md); features below marked (planned).

## Module map
| Area | Path | Purpose | Depends on |
|------|------|---------|------------|
| Routes | `src/app/` | App Router pages, layouts, route handlers, robots/sitemap | config, server, components |
| Health | `src/app/api/health/route.ts` | Liveness + DB ping for Docker healthcheck | server/db |
| Site config | `src/config/site.ts` | Public business info (name, phone, Zalo, URL) | — |
| Content (planned) | `src/content/` | Typed service + price-list data | — |
| UI components (planned) | `src/components/` | Shared UI (call/Zalo bar, form fields) | config |
| Lib (planned) | `src/lib/` | Pure isomorphic helpers (phone format, etc.) | — |
| Server env | `src/server/env.ts` | Lazy Zod-validated server env | zod |
| DB | `src/server/db/` | Drizzle schema + lazy pg pool | env, drizzle-orm, pg |
| Migrations | `drizzle/`, `scripts/migrate.mjs` | Generated SQL + programmatic migrator | drizzle-orm, pg |
| Tests setup | `src/test/` | Vitest setup, `server-only` stub | — |
| Ops | `Dockerfile`, `compose.yaml`, `compose.dev.yaml` | Prod stack, dev DB | — |

## Core flows
- Visitor (planned 001): GET page → static/SSG route in `src/app/` → content from `src/content/` → call (`tel:`) / Zalo (`zalo.me`) links from `src/config/site.ts`.
- Repair request (planned 002): form → Server Action → Zod + anti-spam → `src/server/` → `repair_requests` table → success page.
- Admin (planned 003): `/admin` login → session check in every admin handler → list/detail → status update writes `repair_requests.status` + `request_status_events`.
- Deploy: `docker compose up -d --build` → `db` healthy → `migrate` applies `drizzle/` → `app` (standalone) starts → healthcheck `/api/health`.

## External integrations
- PostgreSQL 18 (Docker). Env: `DATABASE_URL` (app/migrator), `POSTGRES_PASSWORD`, `APP_PORT` (compose).
- Planned: `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (003); optional notification channel (004).
- Env template: `env.example` (committed). Real values only in `.env` / VPS env.

## Known risks / tech debt
- PII (name/phone/address) in DB: must never reach logs/URLs; retention purge and encrypted backups planned (005).
- No CSP yet; no TLS in-repo (reverse proxy is a later ops task).
- In-memory rate limiting (planned) only valid for a single app instance.
