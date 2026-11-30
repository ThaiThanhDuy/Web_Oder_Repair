# Architecture

<!-- Filled by /onboard (existing codebase) or /kickoff (new project). Keep ≤150 lines.
     Agents read this ON DEMAND (it is NOT auto-loaded like CLAUDE.md). -->

## Overview
Website for a 24/7 residential electrical & plumbing repair service (Vietnamese UI, mobile-first, SEO).
Single Next.js (App Router, TypeScript, Tailwind) app: public content pages, one-tap call/Zalo,
repair request form, and a staff area (`/admin`) with three roles (admin, collaborator, technician) to view,
assign and update requests and manage accounts. PostgreSQL via Drizzle ORM. Deployed on a VPS with Docker
Compose (Caddy + app + one-shot migrate + daily purge + Postgres).
Status: foundation, public site + booking, launch safety, single-admin area done; roles in progress
(docs/specs/roles.md; the map below already describes the roles design).

## Module map
| Area | Path | Purpose | Depends on |
|------|------|---------|------------|
| Routes (root) | `src/app/` | Bare root layout (html/body/metadata), root 404 (wrapped in `SiteChrome`), robots/sitemap, `api/` | config, components |
| Public routes | `src/app/(site)/` | Pages (`/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/dat-lich`, `/dat-lich/thanh-cong`, `/chinh-sach-bao-mat`), group layout = `SiteChrome` (banner, header, footer, call bar, JSON-LD), animated template, error | config, content, components, server |
| Booking action | `src/app/(site)/dat-lich/actions.ts` | Thin `"use server"` wrapper → `server/booking` → redirect | server/booking, server/env |
| Admin routes | `src/app/admin/` | `/admin` list (per role), `/admin/dang-nhap`, `/admin/yeu-cau/[id]` (full or technician job view), `/admin/tai-khoan/**` (admin only), `/admin/doi-mat-khau`, catch-all `[...rest]` (admin 404); own mobile layout; Server Actions for login/logout/update/assign/progress/accounts | server/admin, components/admin |
| Admin server | `src/server/admin/` | Availability (argon2), password core re-export, permission matrix + `RequestScope`, sessions (`admin_sessions` → account), auth (`requireAdmin`/`requirePermission`), login limits + known-device cookie, accounts repos, scoped requests read/write repos, form schemas | db, rate-limit, client-ip |
| Staff CLI | `scripts/staff-admin.mjs` (+ `-core`, `staff-names`, `tty-input`, `admin-password-core`) | TTY-only: create first admin / recover an admin account directly in the DB | node:crypto, pg |
| Health | `src/app/api/health/route.ts` | Liveness + DB ping for Docker healthcheck | server/db |
| Site config | `src/config/site.ts` | Public business info + `isSample` flag | — |
| Content | `src/content/` | Typed SAMPLE services, price list, home copy | — |
| UI components | `src/components/` | Shell (header, footer, sticky call bar), sections, CountUp + BookingForm (only client islands), JSON-LD | config, content, lib |
| Lib | `src/lib/` | Pure isomorphic helpers: contact links, VND format, VN phone, booking types/limits | — |
| Server env | `src/server/env.ts` | Lazy Zod-validated server env (`DATABASE_URL`, `FORM_TOKEN_SECRET`, `TRUSTED_PROXY_HOPS`) | zod |
| Anti-spam | `src/server/{form-token,rate-limit,client-ip}.ts` | HMAC fill-time token, in-memory limiter, trusted-proxy IP, IPv6 /64 limiter key | env |
| Booking | `src/server/booking/` | Zod schema, submit pipeline, repository | db, anti-spam, lib |
| DB | `src/server/db/` | Drizzle schema (`repair_requests` + `assigned_to`, `request_status_events` + `actor_id`, `request_assignment_events`, `staff_accounts`, `admin_sessions`) + lazy pg pool + `DbExecutor` type | env, drizzle-orm, pg |
| Migrations | `drizzle/`, `scripts/migrate.mjs` | Generated SQL (+ custom `updated_at` trigger) + programmatic migrator | drizzle-orm, pg |
| Retention purge | `scripts/purge.mjs`, `scripts/purge-core.mjs` | Hard-deletes requests 24 months after last update; dry run; counts-only logs | pg |
| Tests setup | `src/test/` | Vitest setup, `server-only` stub | — |
| Ops | `Dockerfile`, `compose.yaml`, `Caddyfile`, `compose.dev.yaml`, `compose.smoke.yaml` + `scripts/smoke-proxy.sh` | Prod stack (Caddy TLS entry), dev DB, local proxy smoke test | — |
| Ops docs | `docs/DEPLOY.md`, `docs/DATA-REQUESTS.md` | Deploy/backup/logs; data subject access/correction/deletion runbook | — |

## Core flows
- Visitor: GET page → static route in `src/app/(site)/` → content from `src/content/` → call (`tel:`) / Zalo (`zalo.me`) links from `src/config/site.ts`; sticky call bar in `SiteChrome` (outside the animated template).
- Repair request: `/dat-lich` (dynamic, issues signed form token) → `BookingForm` (useActionState, works without JS) → `submitBooking` → honeypot → token age → Zod → rate limits (IP if trusted proxy, phone, global) → transaction insert `repair_requests` + `request_status_events` → redirect `/dat-lich/thanh-cong`. Non-success states keep input and show Call + Zalo.
- Staff login: `/admin/dang-nhap` → `loginAction` → limits (per IP /64; per username and global unless a valid known-device cookie; 2 concurrent argon2) → `staff_accounts` lookup → argon2id verify (dummy hash for unknown/disabled) → new token, SHA-256 + `account_id` in `admin_sessions` → session + device cookies → `/admin` (or forced `/admin/doi-mat-khau` while `must_change_password`).
- Staff request: every page/action → `requireAdmin()` (cookie → hash → session row joined to an active account: role read from DB) → `can(role, permission)` (pages `notFound()`, actions `not_found`) → repo with `RequestScope` (`all` for admin/collaborator; `assigned` for technician = own open jobs + done/cancelled ≤ 3 days). Writes: one transaction, `for update`, optimistic `version`, status/assignment events with `actor_id`. Account mutations lock active-admin + actor + target rows, then request rows; disable/role/password changes delete the target's sessions in the same transaction.
- Bootstrap/recovery: `docker compose run --rm --no-deps migrate node scripts/staff-admin.mjs` (TTY) → upsert active admin. Data subject requests still per `docs/DATA-REQUESTS.md`.
- Deploy: `docker compose up -d --build` → `db` healthy → `migrate` applies `drizzle/` → `app` (standalone, no published port) + `purge` start → `app` healthy (`/api/health`) → `caddy` serves `https://$SITE_DOMAIN` → `app:3000`.
- Client IP: visitor → Caddy (replaces any client XFF with the TCP peer) → app reads XFF with `TRUSTED_PROXY_HOPS=1` (fixed in compose) → limiter key (IPv6 /64).
- Retention: `purge --repeat` at start + every 24 h → one transaction: lock rows with `updated_at < now() - 24 months` → delete (events cascade) → log counts. `updated_at` is set by a DB trigger on every real UPDATE.

## External integrations
- PostgreSQL 18 (Docker). Env: `DATABASE_URL` (app/migrator/purge), `POSTGRES_PASSWORD`, `SITE_DOMAIN` (compose → Caddy, required), `FORM_TOKEN_SECRET` (app, required), `TRUSTED_PROXY_HOPS` (app, default 0; compose fixes 1).
- Caddy 2 (Docker) with automatic HTTPS (Let's Encrypt); state in volumes `caddy_data`, `caddy_config`.
- `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`: retired by roles (ignored, one log line if set). Staff accounts live in the DB. Planned: notification channel (004).
- Env template: `env.example` (committed). Real values only in `.env` / VPS env.

## Known risks / tech debt
- PII (name/phone/address) in DB: must never reach logs/URLs; purged 24 months after last update; backups are manual and not purged.
- HSTS is set in the `Caddyfile` (host only, one year); no CSP yet. Caddy must keep passing `Host` (Server Action origin check); never add `trusted_proxies` or raise the hop count without a matching proxy chain.
- In-memory rate limiting only valid for a single app instance; resets on restart. CGNAT users share a per-IP quota; ≥ 10 IPs can still drain the global cap.
- No AAAA record unless Docker IPv6 is configured (userland proxy would hide IPv6 client addresses).
- All business info, prices and policy text are SAMPLE until the owner replaces them (`siteConfig.isSample`).
