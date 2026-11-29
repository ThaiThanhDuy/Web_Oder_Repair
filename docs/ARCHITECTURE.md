# Architecture

<!-- Filled by /onboard (existing codebase) or /kickoff (new project). Keep ≤150 lines.
     Agents read this ON DEMAND (it is NOT auto-loaded like CLAUDE.md). -->

## Overview
Website for a 24/7 residential electrical & plumbing repair service (Vietnamese UI, mobile-first, SEO).
Single Next.js (App Router, TypeScript, Tailwind) app: public content pages, one-tap call/Zalo,
repair request form, and a single-admin area to view requests and update status. PostgreSQL via
Drizzle ORM. Deployed on a VPS with Docker Compose (app + one-shot migrate + Postgres).
Status: foundation done; public site + booking planned in docs/specs/site-content.md; admin later.

## Module map
| Area | Path | Purpose | Depends on |
|------|------|---------|------------|
| Routes | `src/app/` | Pages (`/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/dat-lich`, `/dat-lich/thanh-cong`, `/chinh-sach-bao-mat`), layout/template, error/404, robots/sitemap | config, content, components, server |
| Booking action | `src/app/dat-lich/actions.ts` | Thin `"use server"` wrapper → `server/booking` → redirect | server/booking, server/env |
| Health | `src/app/api/health/route.ts` | Liveness + DB ping for Docker healthcheck | server/db |
| Site config | `src/config/site.ts` | Public business info + `isSample` flag | — |
| Content | `src/content/` | Typed SAMPLE services, price list, home copy | — |
| UI components | `src/components/` | Shell (header, footer, sticky call bar), sections, CountUp + BookingForm (only client islands), JSON-LD | config, content, lib |
| Lib | `src/lib/` | Pure isomorphic helpers: contact links, VND format, VN phone, booking types/limits | — |
| Server env | `src/server/env.ts` | Lazy Zod-validated server env (`DATABASE_URL`, `FORM_TOKEN_SECRET`, `TRUSTED_PROXY_HOPS`) | zod |
| Anti-spam | `src/server/{form-token,rate-limit,client-ip}.ts` | HMAC fill-time token, in-memory limiter, trusted-proxy IP | env |
| Booking | `src/server/booking/` | Zod schema, submit pipeline, repository | db, anti-spam, lib |
| DB | `src/server/db/` | Drizzle schema (`repair_requests`, `request_status_events`) + lazy pg pool | env, drizzle-orm, pg |
| Migrations | `drizzle/`, `scripts/migrate.mjs` | Generated SQL + programmatic migrator | drizzle-orm, pg |
| Tests setup | `src/test/` | Vitest setup, `server-only` stub | — |
| Ops | `Dockerfile`, `compose.yaml`, `compose.dev.yaml` | Prod stack, dev DB | — |

## Core flows
- Visitor: GET page → static route in `src/app/` → content from `src/content/` → call (`tel:`) / Zalo (`zalo.me`) links from `src/config/site.ts`; sticky call bar in root layout (outside animated template).
- Repair request: `/dat-lich` (dynamic, issues signed form token) → `BookingForm` (useActionState, works without JS) → `submitBooking` → honeypot → token age → Zod → rate limits (IP if trusted proxy, phone, global) → transaction insert `repair_requests` + `request_status_events` → redirect `/dat-lich/thanh-cong`. Non-success states keep input and show Call + Zalo.
- Admin (planned 003): `/admin` login → session check in every admin handler → list/detail → status update writes `repair_requests.status` + `request_status_events`. Until then: `psql` query in `docs/DEPLOY.md`.
- Deploy: `docker compose up -d --build` → `db` healthy → `migrate` applies `drizzle/` → `app` (standalone) starts → healthcheck `/api/health`.

## External integrations
- PostgreSQL 18 (Docker). Env: `DATABASE_URL` (app/migrator), `POSTGRES_PASSWORD`, `APP_PORT` (compose), `FORM_TOKEN_SECRET` (app, required), `TRUSTED_PROXY_HOPS` (app, default 0).
- Planned: `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (003); optional notification channel (004).
- Env template: `env.example` (committed). Real values only in `.env` / VPS env.

## Known risks / tech debt
- PII (name/phone/address) in DB: must never reach logs/URLs; retention purge and encrypted backups planned (005).
- No CSP yet; no TLS in-repo (reverse proxy is a later ops task). Proxy must preserve `Host` (Server Action origin check) and set `TRUSTED_PROXY_HOPS`.
- In-memory rate limiting only valid for a single app instance; resets on restart.
- All business info, prices and policy text are SAMPLE until the owner replaces them (`siteConfig.isSample`).
