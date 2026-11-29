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
