# Architecture decisions

<!-- One line each, newest last: YYYY-MM-DD — decision — reason — spec link -->
2026-11-29 — Next.js (latest stable, App Router, `src/`) + React 19 + TypeScript strict — SSR/SSG for SEO, Server Actions for forms, single deployable — docs/specs/000-foundation.md
2026-11-29 — npm with committed package-lock.json, Node 24 LTS — only package manager available; matches local + Docker image — docs/specs/000-foundation.md
2026-11-29 — Tailwind CSS v4 via @tailwindcss/postcss, system font stack — mobile-first utilities; no build-time font fetch — docs/specs/000-foundation.md
2026-11-29 — PostgreSQL 18 + Drizzle ORM + drizzle-kit SQL migrations (committed) + pg driver — TS-first schema, reviewable SQL, slim runtime — docs/specs/000-foundation.md
2026-11-29 — Zod for env, form and Server Action validation; env validated lazily, errors list names only — no DB/env needed at build/test; no secret leakage — docs/specs/000-foundation.md
2026-11-29 — Vitest + Testing Library; `npm test` never touches DB, `*.integration.test.ts` via `npm run test:integration` — verifier runs without infrastructure — docs/specs/000-foundation.md
2026-11-29 — ESLint flat config (eslint-config-next + prettier) + Prettier with tailwind plugin — Next 16 dropped `next lint` — docs/specs/000-foundation.md
2026-11-29 — Server-only code in `src/server/` guarded by `server-only` — prevents DB/PII code leaking into client bundles — docs/specs/000-foundation.md
2026-11-29 — Committed env template is `env.example`; `.env*` gitignored and unreadable by agents — no secrets in repo — docs/specs/000-foundation.md
2026-11-29 — Public business info (name, phone, Zalo, URL) in `src/config/site.ts`, not env — not secret; avoids NEXT_PUBLIC build-time inlining — docs/specs/000-foundation.md
2026-11-29 — Docker: standalone Next image (non-root) + one-shot `migrate` service + Postgres with no published port, volume at /var/lib/postgresql — explicit migrations, DB never public — docs/specs/000-foundation.md
2026-11-29 — Service/price content as typed TS files in `src/content/` (no CMS) — static SEO pages; no content admin in v1 — docs/specs/000-foundation.md
2026-11-29 — Admin auth direction: single admin, argon2id hash in env, DB-backed revocable sessions, checks in every admin handler — no technician/customer accounts in v1 — docs/specs/000-foundation.md
2026-11-29 — Anti-spam direction: honeypot + min fill time + IP/phone rate limit; no CAPTCHA unless spam appears — urgent callers must not face friction — docs/specs/000-foundation.md
2026-11-29 — PII (name/phone/address) only in Postgres, never in logs/URLs/analytics, admin-only, retention purge later; no field-level encryption in v1 — proportionate protection for a single-admin system — docs/specs/000-foundation.md
2026-11-29 — Pin TypeScript ~6.0 and ESLint ^9 — lint plugins do not yet accept TS 7 / ESLint 10 peers — specs/000-foundation.md
2026-11-29 — Roadmap 001 + 002 merged into one feature `site-content` — user wants UI, animation and backend together — docs/specs/site-content.md
2026-11-29 — Animation is CSS-only (reduced-motion gated, scroll-driven reveal via @supports) + one tiny CountUp island; no animation/icon library; only 3 "use client" files — Motion would add 15–35 KB gz per page; content and hotline must work without JS — docs/specs/site-content.md
2026-11-29 — Vietnamese URL slugs (/sua-dien, /sua-nuoc, /bang-gia, /dat-lich, /chinh-sach-bao-mat) — SEO for Vietnamese queries — docs/specs/site-content.md
2026-11-29 — Sample-data policy: `siteConfig.isSample` drives a visible banner and suppresses JSON-LD; no testimonials/ratings/counts; JSON-LD never carries prices/ratings — no misleading claims or structured data — docs/specs/site-content.md
2026-11-29 — Booking = useActionState Server Action → logic in src/server/booking → redirect to static success page; Zod only server-side — works without JS, no PII in URLs, no Zod in client bundle — docs/specs/site-content.md
2026-11-29 — Min fill time via HMAC-signed timestamp token, secret `FORM_TOKEN_SECRET` (required env); token failures ask the user to resubmit, honeypot fakes success — stateless, no friction for real users — docs/specs/site-content.md
2026-11-29 — Client IP only from X-Forwarded-For with `TRUSTED_PROXY_HOPS` ≥ 1 (default 0 = unknown → per-IP limit skipped; phone + global limits remain); IPs never stored — App Router exposes no socket address; spoofable headers must not be trusted by default — docs/specs/site-content.md
2026-11-29 — Every spam/limit/error state shows Call + Zalo and keeps the user's input — urgent callers must never lose the hotline — docs/specs/site-content.md
2026-11-29 — Caddy (`caddy:2-alpine`) in the compose stack is the only published entry (80/443); `app` publishes no port; networks `edge` (caddy, app) + internal `backend` (db, migrate, purge, app) — automatic HTTPS, and XFF is trustworthy only if nothing but Caddy reaches the app — docs/specs/launch-safety.md
2026-11-29 — `TRUSTED_PROXY_HOPS: "1"` hard-coded in compose.yaml; Caddyfile has no `trusted_proxies`/`header_up X-Forwarded-*` so Caddy replaces client XFF with the peer address — a wrong hop count cannot be configured; spoofed entries never reach the app — docs/specs/launch-safety.md
2026-11-29 — Per-IP rate-limit key: IPv4 as is, IPv6 by /64 — one IPv6 host owns a whole /64 — docs/specs/launch-safety.md
2026-11-29 — No proxy access log; Caddy log filter deletes client IP/port/headers; Docker json-file rotation 10 MB x 3 on every service — the proxy must not add personal-data retention not stated in the policy — docs/specs/launch-safety.md
2026-11-29 — `repair_requests.updated_at` maintained by a BEFORE UPDATE trigger (DB clock, only on real changes, no backdating via UPDATE); Drizzle `$onUpdate` removed — manual psql updates must count as "last update" — docs/specs/launch-safety.md
2026-11-29 — Retention: hard delete (request + cascaded events) when `updated_at < now() - 24 months`, any status; daily `purge` compose service (plain ESM + pg, migrator image); fixed floor, override cutoff may only be older, dry run, counts-only logs — user decision; no cron/new deps; misconfiguration cannot shorten retention — docs/specs/launch-safety.md
2026-11-29 — DB tests run in BEGIN…ROLLBACK and assert relative to a baseline; no test commits deletes of rows it did not create — dev DB may hold the user's own rows — docs/specs/launch-safety.md
2026-11-29 — Data subject requests via `docs/DATA-REQUESTS.md` until admin: call back the stored number, psql with `\prompt` + `:'var'` and history off, writes in begin/commit with expected counts; backups stay manual and no backup retention is promised — truthful policy with no new code surface — docs/specs/launch-safety.md
