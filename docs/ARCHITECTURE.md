# Architecture

<!-- Filled by /onboard (existing codebase) or /kickoff (new project). Keep ≤150 lines.
     Agents read this ON DEMAND (it is NOT auto-loaded like CLAUDE.md). -->

## Overview
Website for a 24/7 residential electrical & plumbing repair service (Vietnamese UI, mobile-first, SEO).
Single Next.js (App Router, TypeScript, Tailwind) app: public content pages, one-tap call/Zalo,
repair request form, and a single-admin area to view requests and update status. PostgreSQL via
Drizzle ORM. Deployed on a VPS with Docker Compose (Caddy + app + one-shot migrate + daily purge + Postgres).
Status: foundation, public site + booking, launch safety done; admin in progress (docs/specs/admin.md).

## Module map
| Area | Path | Purpose | Depends on |
|------|------|---------|------------|
| Routes (root) | `src/app/` | Bare root layout (html/body/metadata), root 404 (wrapped in `SiteChrome`), robots/sitemap, `api/` | config, components |
| Public routes | `src/app/(site)/` | Pages (`/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/dat-lich`, `/dat-lich/thanh-cong`, `/chinh-sach-bao-mat`), group layout = `SiteChrome` (banner, header, footer, call bar, JSON-LD), animated template, error | config, content, components, server |
| Booking action | `src/app/(site)/dat-lich/actions.ts` | Thin `"use server"` wrapper → `server/booking` → redirect | server/booking, server/env |
| Admin routes | `src/app/admin/` | `/admin` list, `/admin/dang-nhap`, `/admin/yeu-cau/[id]`, catch-all `[...rest]` (admin 404); own mobile layout (no public chrome/animation); Server Actions for login/logout/update | server/admin, components/admin |
| Admin server | `src/server/admin/` | Config (own parse, fail closed), password (argon2id via `node:crypto`), sessions (`admin_sessions`), auth (`requireAdmin`), login limits, requests repo/schemas | db, rate-limit, client-ip |
| Admin CLI | `scripts/admin-hash.mjs`, `scripts/admin-password-core.mjs` | TTY-only password → dollar-free argon2id hash line; core shared with the app | node:crypto |
| Health | `src/app/api/health/route.ts` | Liveness + DB ping for Docker healthcheck | server/db |
| Site config | `src/config/site.ts` | Public business info + `isSample` flag | — |
| Content | `src/content/` | Typed SAMPLE services, price list, home copy | — |
| UI components | `src/components/` | Shell (header, footer, sticky call bar), sections, CountUp + BookingForm (only client islands), JSON-LD | config, content, lib |
| Lib | `src/lib/` | Pure isomorphic helpers: contact links, VND format, VN phone, booking types/limits | — |
| Server env | `src/server/env.ts` | Lazy Zod-validated server env (`DATABASE_URL`, `FORM_TOKEN_SECRET`, `TRUSTED_PROXY_HOPS`) | zod |
| Anti-spam | `src/server/{form-token,rate-limit,client-ip}.ts` | HMAC fill-time token, in-memory limiter, trusted-proxy IP, IPv6 /64 limiter key | env |
| Booking | `src/server/booking/` | Zod schema, submit pipeline, repository | db, anti-spam, lib |
| DB | `src/server/db/` | Drizzle schema (`repair_requests`, `request_status_events`, `admin_sessions`) + lazy pg pool + `DbExecutor` type | env, drizzle-orm, pg |
| Migrations | `drizzle/`, `scripts/migrate.mjs` | Generated SQL (+ custom `updated_at` trigger) + programmatic migrator | drizzle-orm, pg |
| Retention purge | `scripts/purge.mjs`, `scripts/purge-core.mjs` | Hard-deletes requests 24 months after last update; dry run; counts-only logs | pg |
| Tests setup | `src/test/` | Vitest setup, `server-only` stub | — |
| Ops | `Dockerfile`, `compose.yaml`, `Caddyfile`, `compose.dev.yaml`, `compose.smoke.yaml` + `scripts/smoke-proxy.sh` | Prod stack (Caddy TLS entry), dev DB, local proxy smoke test | — |
| Ops docs | `docs/DEPLOY.md`, `docs/DATA-REQUESTS.md` | Deploy/backup/logs; data subject access/correction/deletion runbook | — |

## Core flows
- Visitor: GET page → static route in `src/app/(site)/` → content from `src/content/` → call (`tel:`) / Zalo (`zalo.me`) links from `src/config/site.ts`; sticky call bar in `SiteChrome` (outside the animated template).
- Repair request: `/dat-lich` (dynamic, issues signed form token) → `BookingForm` (useActionState, works without JS) → `submitBooking` → honeypot → token age → Zod → rate limits (IP if trusted proxy, phone, global) → transaction insert `repair_requests` + `request_status_events` → redirect `/dat-lich/thanh-cong`. Non-success states keep input and show Call + Zalo.
- Admin: `/admin/dang-nhap` → `loginAction` → limits (per IP /64, global, 2 concurrent argon2) → argon2id verify vs `ADMIN_PASSWORD_HASH` → new random token, SHA-256 + credential tag in `admin_sessions` → `HttpOnly` cookie → `/admin`. Every admin page/action starts with `requireAdmin()` (cookie → hash → DB row, tag must match current config). List (`?status=&page=`) → detail → update action: one transaction, `for update`, optimistic `version`, event row only on real status change. Data subject requests still per `docs/DATA-REQUESTS.md`.
- Deploy: `docker compose up -d --build` → `db` healthy → `migrate` applies `drizzle/` → `app` (standalone, no published port) + `purge` start → `app` healthy (`/api/health`) → `caddy` serves `https://$SITE_DOMAIN` → `app:3000`.
- Client IP: visitor → Caddy (replaces any client XFF with the TCP peer) → app reads XFF with `TRUSTED_PROXY_HOPS=1` (fixed in compose) → limiter key (IPv6 /64).
- Retention: `purge --repeat` at start + every 24 h → one transaction: lock rows with `updated_at < now() - 24 months` → delete (events cascade) → log counts. `updated_at` is set by a DB trigger on every real UPDATE.

## External integrations
- PostgreSQL 18 (Docker). Env: `DATABASE_URL` (app/migrator/purge), `POSTGRES_PASSWORD`, `SITE_DOMAIN` (compose → Caddy, required), `FORM_TOKEN_SECRET` (app, required), `TRUSTED_PROXY_HOPS` (app, default 0; compose fixes 1).
- Caddy 2 (Docker) with automatic HTTPS (Let's Encrypt); state in volumes `caddy_data`, `caddy_config`.
- Optional `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (app; parsed outside `getServerEnv`, missing/invalid disables only the admin). Planned: notification channel (004).
- Env template: `env.example` (committed). Real values only in `.env` / VPS env.

## Known risks / tech debt
- PII (name/phone/address) in DB: must never reach logs/URLs; purged 24 months after last update; backups are manual and not purged.
- HSTS is set in the `Caddyfile` (host only, one year); no CSP yet. Caddy must keep passing `Host` (Server Action origin check); never add `trusted_proxies` or raise the hop count without a matching proxy chain.
- In-memory rate limiting only valid for a single app instance; resets on restart. CGNAT users share a per-IP quota; ≥ 10 IPs can still drain the global cap.
- No AAAA record unless Docker IPv6 is configured (userland proxy would hide IPv6 client addresses).
- All business info, prices and policy text are SAMPLE until the owner replaces them (`siteConfig.isSample`).
