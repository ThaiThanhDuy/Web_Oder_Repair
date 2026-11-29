# Project: Web dịch vụ điện nước dân dụng 24/7 (web-order-repair)

<!-- Keep this file SHORT (< 80 lines). It is loaded into every agent on every turn. -->

## Language
- Reply to the user in Vietnamese. Code, comments, commits, specs: English.

## Stack
- Language/framework: TypeScript (strict), Next.js 16 App Router, React 19, Tailwind v4, Zod
- Package manager: npm (Node 24)
- Database: PostgreSQL 18 + Drizzle ORM (migrations in `drizzle/`)
- Tests/lint: Vitest + Testing Library, ESLint 9, Prettier
- Deploy: VPS + Docker Compose (see `docs/DEPLOY.md`)

## Commands
<!-- /kickoff fills this in. Agents run ONLY these, never guess. -->
- Install: `npm ci`
- Dev: `npm run dev`
- Test: `npm test`
- Lint/format: `npm run lint` (fix: `npm run format`)
- Type-check: `npm run typecheck`
- Build: `npm run build`
- DB tests (needs Docker): `npm run db:up`, `npm run db:migrate`, `npm run test:integration`; stop: `npm run db:down`
- Without a `.env` file, pass `DATABASE_URL` inline to `db:migrate` (dev value is in `env.example`).

## Structure
- `src/app/` routes only (pages, `api/`, robots, sitemap)
- `src/server/` server-only code: env, database (each module imports `server-only`)
- `src/config/` public business info (`site.ts`)
- `src/test/` test setup
- `drizzle/` generated SQL migrations (committed) · `scripts/` migrator
- `public/` static assets · `docs/` specs and shared memory (map: `docs/ARCHITECTURE.md`)

## Conventions
- Small focused files (< 300 lines). One responsibility per module.
- No new dependency without it being listed in the spec.
- Every feature ships with tests.

## Team (subagents) — how work flows
- `scout` (Haiku): find code, read docs/logs → returns a short map. Use BEFORE reading many files yourself.
- `architect` (Opus): writes specs in `docs/specs/`. Only for new features, design changes, or bugs Sonnet failed twice.
- `implementer` (Sonnet): implements ONE spec task or ONE scoped bug fix at a time.
- `verifier` (Haiku): runs lint/type-check/test/build, reports failures only.
- `reviewer` (Opus): reviews the diff against the spec before merge. Skip for trivial changes.
- `test-designer` (Sonnet): test plan + integration/e2e/edge-case tests for non-trivial features. Writes tests only.
- `security-auditor` (Opus): whole-system or feature-scoped security audit → `docs/security/`. Never edits code.

### Delegation rules
- Pick the right agent automatically; the user does not need to name it.
- Do questions, quick checks and trivial edits yourself, without agents.
- Before calling an agent, tell the user in one short line which agent and why.
- If you skip a step of the team workflow, say which one and why.

## Workflows (user-invoked skills)
/kickoff · /onboard · /feature · /fix · /continue · /pr · /test-plan · /audit · /sync-docs · /release
Never push, tag, merge or delete branches unless running /pr or /release with user approval.

## Shared memory (single source of truth)
- `docs/ARCHITECTURE.md` — system map. Read it (not the whole repo) to orient before scouting or designing.
- `<module>/CLAUDE.md` — local conventions for that folder.
- `docs/specs/<feature>.md` — the contract for a feature. Agents follow it, never improvise beyond it.
- `docs/DECISIONS.md` — one line per architectural decision. Read before designing.
- `docs/PROGRESS.md` — current feature, task status, blockers. Update after each task.

## Handoff format (every subagent reply ends with this, nothing longer)
```
STATUS: done | blocked | failed
FILES: <changed or relevant files>
RESULT: <≤3 lines>
NEXT: <what should happen next, ≤1 line>
```

## Token rules
- Pass file paths, not file contents, between agents.
- Delegate broad searches to `scout`; don't read whole directories in the main thread.
- After a feature is merged: suggest `/clear` to the user.
