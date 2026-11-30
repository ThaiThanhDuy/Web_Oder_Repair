# Spec: launch-safety — trusted client IP (SC-01) and real data retention (SC-02)

Status: done
Owner: architect · Approved by: user on 2026-11-29
Branch: `feat/launch-safety` (stacked on `feat/site-content`) · Date: 2026-11-29
Fixes audit findings SC-01 and SC-02 in `docs/security/audit-2026-11-29-site-content.md`.

## Goal
In production the app is reachable only through Caddy (automatic HTTPS), so the per-IP booking limit uses an IP the
client cannot spoof. Every repair request is hard-deleted 24 months after its last update by a daily purge, a data
subject's access / correction / deletion request has a safe documented procedure, and the privacy page says exactly
what the system does. `scripts/dev.sh`, `npm test` and `npm run build` keep working with no env and no DB.

## Decisions

### SC-01 — reverse proxy and client IP
- Caddy (`caddy:2-alpine`, same major-tag style as `postgres:18-alpine`) runs as a compose service and is the only
  published entry (`80`, `443/tcp`, `443/udp`) — user decision; automatic HTTPS with one domain.
- `app` publishes **no** port (the `127.0.0.1:${APP_PORT}` mapping and `APP_PORT` are removed) — `TRUSTED_PROXY_HOPS=1`
  is only safe if nothing but Caddy can send requests to the app.
- Two compose networks: `edge` (caddy, app) and `backend` (`internal: true`: db, migrate, purge, app) — Caddy cannot
  reach the DB; DB-side containers have no internet egress.
- `TRUSTED_PROXY_HOPS: "1"` is hard-coded in `compose.yaml` (not read from `.env`) — the stack always has exactly one
  appending proxy, so a wrong value (0 = no per-IP limit, 2 = spoofable) cannot be configured by accident.
  `env.ts` default stays 0 for `next dev` / `next start` without a proxy.
- No `trusted_proxies` and no `header_up X-Forwarded-*` in the Caddyfile. Caddy's documented `reverse_proxy` default
  (since v2.5): it ignores client-sent `X-Forwarded-For/-Proto/-Host` unless the peer is a trusted proxy and sets
  `X-Forwarded-For` to the peer address; `Host` is passed through unchanged (Next's Server Action origin check needs it).
  So the app receives a single-entry XFF = the TCP peer of Caddy; spoofed entries are dropped. T5 proves this for the
  pinned image.
- Domain = new env var `SITE_DOMAIN` (hostname only, e.g. `suadiennuoc.vn`), required by compose for `caddy` only;
  DNS **A** record → VPS. No `AAAA` record unless Docker IPv6 is configured for the compose network — otherwise
  Docker's userland proxy forwards IPv6 and every IPv6 visitor arrives with one internal address (one shared quota).
- Caddy state in named volumes `caddy_data:/data` (certificates, ACME account key — secret, never delete: Let's
  Encrypt rate limits) and `caddy_config:/config`. Caddyfile is bind-mounted read-only; change → `docker compose restart caddy`.
- Per-IP rate-limit key: IPv4 as is, IPv4-mapped IPv6 as the IPv4, other IPv6 as its `/64` — one IPv6 host usually
  owns a whole /64 (audit SC-01). Only the limiter key changes; `getClientIp` is unchanged.
- Logs: no `log` directive in the site block (Caddy access logs are off by default). Every global logger uses a
  `filter` encoder deleting the client address and header fields (`request>remote_ip|remote_port|client_ip|headers`,
  top-level `remote`, `remote_addr`, `remote_ip`, `remote_port`, `client_ip`). Go error text also holds client
  addresses and Caddy cannot filter `msg`, so free text is removed, not rewritten by regexp (LS-02): the default
  logger has `message_key ""` and no error text; `http.handlers.reverse_proxy` keeps its fixed messages without error
  text; only `tls.obtain|renew|issuance|cache` keep both (source reading: no visitor address; not run against a real
  CA). Every service gets Docker `json-file` rotation (10 MB x 3).
- Production `db` (LS-03): `log_min_error_statement=panic`, `log_error_verbosity=terse`,
  `log_parameter_max_length_on_error=0`. The primary error message is still logged and can quote input.
  `compose.dev.yaml` keeps the defaults.
- Honest limits (documented in DEPLOY.md, not fixed here): CGNAT / shared Wi-Fi users share one IPv4 and one 5 / 10 min
  quota (they still get the hotline); an attacker with ≥ 10 IPv4 addresses (or many /64s) can still drain the global
  50 / 10 min cap; limits reset on restart. No proxy-level rate limit: Caddy needs a custom build/plugin for it.

### SC-02 — retention, purge, data requests
- "Last update" = the latest `UPDATE` that changed the row, set by a DB trigger on the DB clock; Drizzle's
  `$onUpdate` (app clock, Drizzle-update-only, verified in `schema.ts`) is removed — manual `psql` updates must bump
  it too, and one clock source keeps the purge consistent. A no-op update keeps `updated_at`; trying to set
  `updated_at` by hand sets it to `now()` (no backdating via UPDATE). INSERT may still set it (tests need old rows).
- Index on `updated_at` (purge filter).
- Hard delete when `updated_at < now() - 24 months` (DB `now()`), any status; status events go by the existing
  `ON DELETE CASCADE` — user decisions 2 and 3.
- Purge = plain ESM `scripts/purge.mjs` (+ `scripts/purge-core.mjs`), only `pg`, run by a long-lived compose service
  `purge` built from the existing `migrator` image stage: runs at start, then every 24 h; after a failure retries in
  1 h — runs in the slim stack, no cron, no new dependency, no code in the Next app.
- A stuck purge run must fail, not hang (R1): every wait on the database is bounded, the socket is dropped if closing
  hangs, TCP keepalive is on. Limits are constants, not env.
- Safety: retention (24) is a constant, not env. An optional `--cutoff=<ISO with offset>` may only be **older** than
  the 24-month floor (else exit 2, nothing deleted); `--repeat` cannot be combined with `--cutoff`. `--dry-run` counts
  inside the transaction and rolls back. Idempotent (a second run deletes 0). Residual risk: a host clock jumped
  ≥ 24 months forward would purge too much (NTP; backups).
- Purge logs one line with counts and the cutoff only; errors log a fixed string + a code matching
  `^[A-Z0-9_]{1,64}$` or `unknown` — pg messages and the connection string can carry secrets/personal data.
- DB tests run inside `BEGIN … ROLLBACK` on their own client and only assert on rows they inserted (counts relative
  to a baseline) — the dev DB may hold the user's trial rows; nothing a test does is ever committed, except the
  existing repository test which deletes only its own row.
- Data subject requests: runbook `docs/DATA-REQUESTS.md`: identity by **calling back the stored number** and
  confirming request details; `psql` run with `PSQL_HISTORY=/dev/null`, values read with `\prompt` and used as
  `:'var'` (psql literal quoting → no SQL injection; no personal data on the shell command line → no shell history
  leak); every write inside `begin … commit` with an expected row count. Every live change or deletion by id is also
  bound to the verified phone (R3); id-only deletion is only for re-applying recorded deletions after a restore.
- Backups stay manual (`pg_dump`); purge and deletions do not touch existing backups. Docs and policy say exactly that
  and promise no backup retention period (none is implemented).
- Privacy text stays a SAMPLE requiring legal review (banner kept).

## Shared interfaces

### `src/server/client-ip.ts` (T1) — add, keep `getClientIp` as is
```ts
/** Rate-limit key for an IP that passed isIP(): IPv4 unchanged; IPv4-mapped IPv6 (dotted or hex form) -> the IPv4;
 *  other IPv6 -> first 4 hextets, lowercase, no leading zeros, + "::/64". Zone ids ("%eth0") are ignored. */
export function rateLimitIpKey(ip: string): string;
// "203.0.113.5" -> "203.0.113.5"; "::ffff:203.0.113.5" and "::ffff:cb00:7105" -> "203.0.113.5"
// "2001:0DB8:0000:0001:aaaa::1" -> "2001:db8:0:1::/64"; "2001:db8:0:1::b" -> "2001:db8:0:1::/64"
// "::1" -> "0:0:0:0::/64"; "fe80::1%eth0" -> "fe80:0:0:0::/64"; "64:ff9b::192.0.2.1" -> "64:ff9b:0:0::/64"
```
`submit.ts`: `const keys = { ip: ctx.clientIp === null ? null : rateLimitIpKey(ctx.clientIp), phone: parsed.data.phone };`

### DB (T2)
- `schema.ts` `updatedAt`: `timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()` (drop
  `$onUpdate`; comment: "Maintained by the DB trigger repair_requests_touch_updated_at (DB clock)."); add
  `index("repair_requests_updated_at_idx").on(t.updatedAt)`.
- `npm run db:generate -- --name=updated_at_index` → `drizzle/0002_updated_at_index.sql`, then
  `npx drizzle-kit generate --custom --name=updated_at_trigger` → `drizzle/0003_updated_at_trigger.sql` filled with:
```sql
CREATE OR REPLACE FUNCTION repair_requests_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER repair_requests_touch_updated_at
BEFORE UPDATE ON repair_requests
FOR EACH ROW EXECUTE FUNCTION repair_requests_touch_updated_at();
```

### `scripts/purge-core.mjs` (T3, plain ESM, JSDoc types, no imports besides node built-ins)
```js
export const RETENTION_MONTHS = 24;
export class UsageError extends Error {}   // bad CLI input -> exit 2
export class GuardError extends Error {}   // cutoff later than the floor -> exit 2
/** argv = process.argv.slice(2). Flags: --dry-run, --repeat, --cutoff=<ISO 8601 with Z or ±hh:mm>.
 *  Unknown flag, repeated flag, unparsable/zone-less cutoff, or --repeat with --cutoff -> UsageError. */
export function parsePurgeArgs(argv) /* : { dryRun: boolean; repeat: boolean; cutoff: string | null } */;
/** `client` has query(text, params) (pg Client) and is INSIDE a transaction opened by the caller.
 *  Never begins/commits. Returns counts; deletes nothing when dryRun. */
export async function purgeExpired(client, { cutoff, dryRun }) /* : Promise<{ requests: number; events: number; cutoff: Date }> */;
/** pg/socket code if it matches /^[A-Z0-9_]{1,64}$/; pg's code-less client timeouts, matched on the whole message:
 *  "Query read timeout" -> "CLIENT_QUERY_TIMEOUT", "timeout expired" -> "CONNECT_TIMEOUT"; else "unknown". */
export function safeErrorCode(error) /* : string */;
```
SQL in `purgeExpired`, params always exactly `[RETENTION_MONTHS, cutoff]` (`cutoff` = ISO string or `null`),
`C` = `coalesce($2::timestamptz, now() - make_interval(months => $1::int))` (same transaction → same `now()`):
1. `select ($2::timestamptz is null or $2::timestamptz <= now() - make_interval(months => $1::int)) as allowed, C as cutoff` → `allowed` false → throw `GuardError`.
2. `with doomed as (select id from repair_requests where updated_at < C for update) select (select count(*) from doomed)::int as requests, (select count(*) from request_status_events where request_id in (select id from doomed))::int as events`
3. If not `dryRun`: `delete from repair_requests where updated_at < C` (events cascade); `requests` = its `rowCount`.

### `scripts/purge.mjs` (T3, CLI)
- `DATABASE_URL` missing → `console.error("DATABASE_URL is not set")`, exit 2. `UsageError` → print
  `usage: purge.mjs [--dry-run] [--cutoff=<ISO>] | --repeat`, exit 2.
- One run: new `pg.Client` → connect → `begin` → `purgeExpired` → `rollback` if dry run else `commit` → `end`.
  On error: try `rollback`, `end`. Client options besides `connectionString`: `connectionTimeoutMillis: 10_000`,
  `lock_timeout: 10_000`, `statement_timeout: 60_000`, `idle_in_transaction_session_timeout: 60_000`,
  `query_timeout: 70_000`, `keepAlive: true`, `keepAliveInitialDelayMillis: 10_000`. The rollback after an error has
  `query_timeout: 5_000`; if `end()` has not returned after 5 s the socket is destroyed. A timeout on `commit` leaves
  the outcome unknown (safe: the purge is idempotent).
- Output (stdout, exactly one line per run):
  `purge: deleted requests=<n> events=<m> cutoff=<ISO>` or `purge: dry run requests=<n> events=<m> cutoff=<ISO>`.
  Errors (stderr): `purge: refused, cutoff is later than the 24-month retention floor` (GuardError, exit 2) or
  `purge: failed <safeErrorCode>` (exit 1). Never log rows, ids, SQL params other than the cutoff, or `error.message`.
- `--repeat`: run now; next run after 24 h on success, 1 h on failure; never exits on its own. `SIGTERM`/`SIGINT`:
  clear the timer; exit 0 right away if idle, else after the current run.
- Runs as `main` only when executed directly (`process.argv[1] === fileURLToPath(import.meta.url)`), so tests can import it safely.

### `Caddyfile` (T4, repo root)
The file itself is the contract (see "Decisions", Logs). Snippet `log_client_fields` (address and header fields) is
imported by three global logs, all `format filter` wrapping `json`:

| Log | Loggers | `msg` | `error`, `errorVerbose`, `errorCauses` |
|-----|---------|-------|-----------------------------------------|
| `default` | all not listed below (also deletes a field named `msg`) | removed (`message_key ""`) | deleted |
| `proxy` | `include http.handlers.reverse_proxy` | kept (fixed strings) | deleted |
| `certificates` | `include tls.obtain tls.renew tls.issuance tls.cache` | kept | kept |

`default` must `exclude` exactly the loggers the other two include. Site block: `{$SITE_DOMAIN}` with only
`reverse_proxy app:3000`.

### `compose.yaml` (T4) — target shape
```yaml
x-logging: &logging
  driver: json-file
  options: { max-size: "10m", max-file: "3" }
services:
  db:      { …unchanged…, command: ["postgres", "-c", "log_min_error_statement=panic", "-c", "log_error_verbosity=terse",
             "-c", "log_parameter_max_length_on_error=0"], logging: *logging, networks: [backend] }
  migrate: { …unchanged…, logging: *logging, networks: [backend] }
  purge:
    build: { context: ., target: migrator }
    command: ["node", "scripts/purge.mjs", "--repeat"]
    restart: unless-stopped
    environment: { DATABASE_URL: "postgres://app:${POSTGRES_PASSWORD}@db:5432/app" }
    depends_on: { migrate: { condition: service_completed_successfully } }
    logging: *logging
    networks: [backend]
  app:
    # …build, restart, depends_on unchanged; NO "ports" (only Caddy reaches the app)
    environment:
      DATABASE_URL: …unchanged…
      FORM_TOKEN_SECRET: …unchanged…
      # Fixed: exactly one proxy (Caddy) appends X-Forwarded-For. Do not raise it.
      TRUSTED_PROXY_HOPS: "1"
    logging: *logging
    networks: [backend, edge]
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    environment: { SITE_DOMAIN: "${SITE_DOMAIN:?SITE_DOMAIN is required}" }
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile:ro", "caddy_data:/data", "caddy_config:/config"]
    depends_on: { app: { condition: service_healthy } }
    logging: *logging
    networks: [edge]
networks:
  backend: { internal: true }
  edge: {}
volumes: { pgdata: {}, caddy_data: {}, caddy_config: {} }
```
Dockerfile `migrator` stage: also `COPY scripts/purge.mjs scripts/purge-core.mjs ./scripts/` (comment: migration +
retention purge image). `package.json` scripts: `"db:purge": "node --env-file-if-exists=.env scripts/purge.mjs"`,
`"smoke:proxy": "bash scripts/smoke-proxy.sh"` (T5).

### Env (T6)
`env.example`: remove `# APP_PORT=3000`; reword the `TRUSTED_PROXY_HOPS` comment to "Local `next dev`/`next start`
without a proxy: keep 0. The production compose stack sets 1 itself (Caddy)."; add under Production:
`# Public hostname served by Caddy (DNS A record -> VPS), e.g. SITE_DOMAIN=suadiennuoc.vn` and `# SITE_DOMAIN=`.
No new app env var; `env.ts` unchanged.

## Tasks
Each task: `npm run lint`, `typecheck`, `npm test`, `npm run build` pass with no `.env` and no DB; no new npm
dependency; `scripts/dev.sh`, `compose.dev.yaml` unchanged.

| ID | Task | Files | Depends on |
|----|------|-------|------------|
| T1 | IPv6 /64 rate-limit key | `src/server/client-ip.ts`, `src/server/client-ip.test.ts`, `src/server/booking/submit.ts`, `src/server/booking/submit.test.ts` | — |
| T2 | `updated_at` trigger + index | `src/server/db/schema.ts`, `drizzle/**` (0002 generated, 0003 custom), `src/server/db/updated-at.integration.test.ts` | — |
| T3 | Purge core + CLI + tests | `scripts/purge-core.mjs`, `scripts/purge.mjs`, `scripts/purge-core.test.mjs`, `scripts/purge.integration.test.mjs`, `vitest.config.mts`, `vitest.integration.config.mts` | T2 |
| T4 | Production stack: Caddy, networks, purge service | `Caddyfile`, `compose.yaml`, `Dockerfile`, `package.json` (`db:purge`) | T3 |
| T5 | Proxy smoke test | `compose.smoke.yaml`, `scripts/smoke/echo.Caddyfile`, `scripts/smoke-proxy.sh`, `package.json` (`smoke:proxy`) | T4 |
| T6 | Privacy text + ops docs | `src/app/chinh-sach-bao-mat/page.tsx`, `src/components/pages.test.tsx`, `docs/DEPLOY.md`, `docs/DATA-REQUESTS.md`, `env.example` | T4 |

T1 and T2 can run in parallel; T5 and T6 can run in parallel.

### T1 — IPv6 /64 key
Implement `rateLimitIpKey` per Shared interfaces (manual expansion: strip zone, convert a trailing dotted quad to two
hextets, expand `::`). Use it in `submit.ts` only. Tests: every example in the interface; `getClientIp` with a
Caddy-shaped header (`x-forwarded-for: "203.0.113.5"`, hops 1) → `"203.0.113.5"`. `submit.test.ts`: same
`clientIp` + 5 valid submits with 5 distinct phones → saved; 6th → `rate_limited`; `2001:db8:0:1::a` and
`2001:db8:0:1::b` share one quota; `2001:db8:0:2::a` has its own.

### T2 — Trigger + index
Per Shared interfaces (`drizzle-kit` writes journal/snapshot; never `push`). Integration test with its own
`pg.Client` (`process.env.DATABASE_URL`), each case in `begin … rollback` (in `finally`), seeding rows with
`updated_at = '2000-01-01T00:00:00Z'`: real change (`set status = 'contacted'`) → `updated_at = now()` of the
transaction; no-op (`set status = status`) → still 2000-01-01; `set updated_at = '1990-01-01Z'` → `now()`.
Verify `npm run db:migrate` twice (second = no-op) on the dev DB.

### T3 — Purge
Per Shared interfaces. `scripts/purge-core.test.mjs` (in `npm test`; no DB): `parsePurgeArgs` valid/invalid cases
(listed in its JSDoc); `purgeExpired` with a fake client that records `(text, params)` and returns scripted rows:
dry run issues no `delete`; `allowed=false` → `GuardError`, no `delete`; params are always `[24, cutoff|null]`;
`safeErrorCode` (`"23505"` kept, `"bad code!"`/missing → `"unknown"`).
`scripts/purge.integration.test.mjs`: own `pg.Client`, every case in `begin … rollback`; seed A (`updated_at`
1999-12-31Z, + 2 events), B (2000-12-31Z), C (default `now()`); `cutoff = "2000-06-01T00:00:00Z"`; take a
baseline count of pre-existing rows older than the cutoff first and assert relative to it. Cases: delete → requests =
baseline+1, events = baselineEvents+2, A and its events gone, B and C kept; dry run → same counts, A kept; second
run in the same transaction → 0; `cutoff` = now → `GuardError`, C and A kept; `cutoff: null` → returned cutoff equals
`select now() - interval '24 months'`. CLI: spawn `node scripts/purge.mjs --dry-run` (env `DATABASE_URL`) → exit 0,
stdout matches `^purge: dry run requests=\d+ events=\d+ cutoff=\S+\n$`; spawn with `--cutoff=2999-01-01T00:00:00Z`
→ exit 2, refusal line. Never spawn a non-dry-run CLI. Vitest configs: unit `include` adds `scripts/**/*.test.mjs`
(integration files stay excluded); integration `include` adds `scripts/**/*.integration.test.mjs`.

### T4 — Production stack
`Caddyfile`, `compose.yaml`, Dockerfile line, `db:purge` script per Shared interfaces. Check:
`POSTGRES_PASSWORD=x FORM_TOKEN_SECRET=y SITE_DOMAIN=example.test docker compose config -q` passes; without
`SITE_DOMAIN` it fails with "SITE_DOMAIN is required"; `docker compose build` succeeds.

### T5 — Proxy smoke (local, no domain, no public certificate)
`compose.smoke.yaml` (project `web-order-repair-smoke`): `caddy` = same image tag as `compose.yaml`, same
`./Caddyfile:ro`, `SITE_DOMAIN: localhost` (Caddy's internal CA issues the cert), ports `127.0.0.1:8443:443` only;
`app` = same Caddy image with `./scripts/smoke/echo.Caddyfile` mounted as `/etc/caddy/Caddyfile` (global
`auto_https off`, `admin off`; site `:3000 { respond "xff={header.X-Forwarded-For} host={hostport} proto={header.X-Forwarded-Proto}" 200 }`),
so the real Caddyfile proxies to the echo. `scripts/smoke-proxy.sh` (`set -euo pipefail`, trap → `down -v`):
1. Static: with dummy env, `docker compose -f compose.yaml config --format json` → assert (`node -e`) `services.app`
   has no `ports`, `TRUSTED_PROXY_HOPS` is `"1"`, `backend` is internal.
2. `up -d`; `exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`.
3. Poll `curl -ksS https://localhost:8443/` (≤ 30 s).
4. Spoof: `curl -ksS -H 'X-Forwarded-For: 203.0.113.66, 198.51.100.77' https://localhost:8443/dat-lich` → body
   matches `^xff=<one IPv4/IPv6, no comma> host=localhost:8443 proto=https$` and contains neither spoofed address.
   Together with T1 (single-entry XFF + hops 1 → that IP; 6th submit from one IP blocked across phones) this is the
   deterministic proof that a spoofed XFF cannot escape the per-IP limit.
5. Client faults (`scripts/smoke/client-faults.mjs`): `abort-download` (drop `/smoke-abort`, a large file, halfway;
   HTTP/1.1), `acme-probe` (ALPN `acme-tls/1`), `old-tls` (TLS 1.1, refused), `stall-upload` (24 partial uploads to
   `/smoke-upload`, then silence until Caddy's 1 min body read timeout; at least one 504 — inside Caddy the timeout
   races request cancellation, which answers 499 and logs nothing). The echo server sets `read_body_idle 5m` so that
   its own timeout cannot race the proxy's.
6. `stop app`; request again → HTTP 502.
7. `scripts/smoke/check-logs.mjs` on `docker compose logs caddy`: the entries for the abort, the 504, the ACME probe
   and the 502 exist and keep their debugging fields; no line contains the peer IP from step 4 or a spoofed address;
   no address or header field; no `msg`/error text on `http.log.error`, `http.stdlib`, `tls`; no error text on
   `http.handlers.reverse_proxy`.
8. Print `smoke: proxy OK`. Not part of `npm test` (needs Docker).

### T6 — Privacy text and ops docs
1. Privacy page (keep the sample notice, sections and layout). Exact Vietnamese:
   - After the IP paragraph in "Dữ liệu được thu thập": "Máy chủ web không ghi nhật ký truy cập và được cấu hình để
     bỏ địa chỉ IP khỏi nhật ký lỗi kỹ thuật. Nhật ký của ứng dụng không ghi họ tên, số điện thoại hay địa chỉ."
   - "Thời gian lưu giữ" (replaces the old sentence): "Mỗi yêu cầu được lưu tối đa 24 tháng kể từ lần cập nhật gần
     nhất (ví dụ: khi đổi trạng thái hoặc sửa thông tin theo đề nghị của bạn), dù yêu cầu đã hoàn tất hay chưa. Sau
     thời hạn này, hệ thống tự động xóa hẳn yêu cầu cùng lịch sử trạng thái của nó. Việc xóa chạy mỗi ngày một lần,
     nên dữ liệu có thể còn thêm khoảng một ngày sau khi hết hạn." + new paragraph: "Bản sao lưu cơ sở dữ liệu được
     tạo trước thời điểm xóa vẫn có thể chứa dữ liệu đó cho đến khi bản sao lưu ấy bị xóa."
   - "Quyền của bạn" (replaces): "Bạn có thể yêu cầu xem, chỉnh sửa hoặc xóa dữ liệu cá nhân của mình bằng cách gọi
     hotline {siteConfig.phoneDisplay}. Để tránh người khác giả danh bạn, chúng tôi sẽ gọi lại đúng số điện thoại đã
     dùng khi gửi yêu cầu và hỏi lại một vài thông tin trong yêu cầu đó trước khi cung cấp, sửa hoặc xóa dữ liệu.
     Việc sửa thông tin được tính là một lần cập nhật yêu cầu."
   `pages.test.tsx`: replace the old "24 tháng sau khi yêu cầu hoàn tất" assertion with "kể từ lần cập nhật gần
   nhất", "xóa hẳn", "bản sao lưu", "gọi lại đúng số điện thoại", "không ghi nhật ký truy cập"; assert the old phrase is gone.
2. `docs/DEPLOY.md` (≤ ~120 lines): Configure — `SITE_DOMAIN` (required, hostname only, A record, no AAAA unless
   Docker IPv6 is set up and why, ports 80/443 tcp + 443 udp open, must equal the host of `siteConfig.url`);
   `TRUSTED_PROXY_HOPS` fixed to 1 in `compose.yaml`, do not change; `APP_PORT` gone. Start — health:
   `curl -fsS https://$SITE_DOMAIN/api/health` and `docker compose ps` (app healthy); app port is not published, the
   DB publishes none. Proxy — Caddy volumes (`caddy_data` holds the TLS private key: keep, back up, never `-v`),
   Caddyfile change → `docker compose restart caddy`, local proof `npm run smoke:proxy`, honest limits (CGNAT /
   shared IPs, distributed attackers vs global cap, restart reset, host root can reach the app's bridge IP).
   Retention — `purge` service runs at start and daily, `docker compose logs purge` shows counts only; dry run
   `docker compose run --rm purge node scripts/purge.mjs --dry-run`; dev `npm run db:purge -- --dry-run`.
   Logs — json-file rotation 10 MB x 3 per service; no access log; what each Caddy logger keeps, what the smoke test
   proved and what it did not; app and purge log no personal data; the `db` settings and what the `db` log can still
   quote. Backup — manual only, nothing deletes backups automatically, purge/deletions do not
   change existing backups; store encrypted off-server; after a restore run `docker compose restart purge` and
   re-apply deletions made after the backup date (by request id, see DATA-REQUESTS.md). Link to DATA-REQUESTS.md.
3. `docs/DATA-REQUESTS.md` (new, ≤ ~110 lines, English): identity check (do not disclose anything on the inbound
   call; look up the number; hang up and call back the **stored** number, never one the caller dictates; confirm
   name and rough address/date; rows whose name/address is not the caller's are not read out, only deleted on
   request); session: `docker compose exec -e PSQL_HISTORY=/dev/null db psql -U app -d app`, then
   `\prompt 'Phone (E.164, e.g. +84912345678): ' phone`; access query (all columns of `repair_requests` incl.
   `admin_note`, `where phone = :'phone' order by created_at`); correction (`\prompt` request id and new value;
   `begin; update repair_requests set <column> = :'new_value' where id = :'rid' and phone = :'phone';` expect
   `UPDATE 1` then `commit;` else `rollback;`; a new phone must be E.164 `+84…`); erase one optional field
   (`preferred_time`, `description`, `admin_note` only: `set <column> = null where id = :'rid' and phone = :'phone'`,
   expect `UPDATE 1`); deletion of all rows of the number (`begin; delete from repair_requests where phone = :'phone';`
   expect `DELETE n` = rows from access, then `commit;` else `rollback;`; tell the caller which rows go; events
   cascade); one live request (`where id = :'rid' and phone = :'phone'`, expect `DELETE 1`); separately, id-only
   delete only for re-applying a recorded deletion after a backup restore; the identity section says every live write
   is bound to the called-back number; the errors section says what the `db` log can still quote; after any error
   inside `begin` type `rollback;`. Why it is safe: `:'var'` is quoted by psql as a
   literal; the shell command holds no personal data; psql history off. Record offline: date, request type, row
   count and deleted request ids (UUIDs only, needed after a backup restore; never phone/name); tell the person
   that older backups may still hold the data until deleted. Output is personal data: never paste it anywhere.
4. `env.example` per Shared interfaces.

## Acceptance criteria
- [ ] `package.json` dependency lists and lockfile unchanged; `scripts/dev.sh` and `compose.dev.yaml` unchanged.
- [ ] `npm run lint`, `typecheck`, `npm test`, `npm run build` pass with no `.env` and no DB; `npm test` runs `scripts/purge-core.test.mjs`.
- [ ] `docker compose config` (dummy env) shows: `app` without `ports`, `TRUSTED_PROXY_HOPS: "1"`, only `caddy` publishes ports (80, 443/tcp, 443/udp), `backend` internal, `db` not on `edge`; without `SITE_DOMAIN` it fails with "SITE_DOMAIN is required".
- [ ] `npm run smoke:proxy` passes: spoofed XFF replaced by one peer address, `Host` and `proto=https` preserved, Caddyfile validates, Caddy log after the T5 client faults and a 502 contains no client IP.
- [ ] `rateLimitIpKey` examples pass; 6th valid submit from one IP (distinct phones) is `rate_limited`; one /64 shares a quota.
- [ ] After `npm run db:migrate` (twice OK): trigger bumps `updated_at` on real changes and manual backdating, not on no-op updates; index `repair_requests_updated_at_idx` exists.
- [ ] Purge integration tests pass inside rolled-back transactions; dry run deletes nothing; second run deletes 0; later-than-floor cutoff exits 2 deleting nothing; output lines contain only counts and the cutoff.
- [ ] `npm run test:integration` leaves every pre-existing dev DB row unchanged (row count and max `updated_at` of rows not created by tests identical before/after).
- [ ] Privacy page contains the exact T6 texts and no longer says "sau khi yêu cầu hoàn tất"; sample notice still shown.
- [ ] `docs/DEPLOY.md` and `docs/DATA-REQUESTS.md` cover every T6 item; `SITE_DOMAIN` is in `env.example`, `compose.yaml`, `docs/DEPLOY.md`; `APP_PORT` appears nowhere except history.

## Out of scope
- Admin UI (003), notifications (004), CSP / HSTS / body-size limit (SC-07, SC-08), SC-03..SC-06 fixes, Turnstile/CAPTCHA, proxy-level or DB-backed rate limiting, changing the global cap or its message.
- Cloudflare / CDN, `www` redirect, multiple domains, Docker IPv6 setup, actual deployment to a real VPS.
- Automated backups or backup rotation, field-level encryption, legal review of the privacy text.
- Changing `scripts/dev.sh`, `compose.dev.yaml`, `CLAUDE.md`, `.claude/**`.

## Notes from implementation / review
<!-- agents append here: blockers, diagnoses, follow-ups -->
- Architect: Caddy's XFF default is taken from the official `reverse_proxy` docs ("Defaults": X-Forwarded-* from
  untrusted peers are ignored; `trusted_proxies` opt-in since v2.5). Not run live during design; T5 is the proof
  for the pinned `caddy:2-alpine` image, and step 5 likewise proves the log filter syntax/effect.
- T5: proven on Caddy v2.11.9, `Caddyfile` unchanged (validates without a `fields` wrapper). Spoofed XFF replaced by
  the single peer address; the 502 entry keeps `request` {proto, method, host, uri, tls} with no client address or
  headers. Not run: negative controls against a deliberately broken Caddyfile / compose.yaml (the harness denied the
  command); assertion code was only checked offline with made-up strings. Follow-up (unverified): the filter removes
  fields only, so another proxy error type could still put a client address inside a message string.
- T6: unverified risk, still open. The Caddy log filter removes named `request>...` fields only; another kind of proxy
  error could keep a client address inside a message string or another field (only the upstream-down 502 was tested).
  The privacy page keeps the exact spec text ("được cấu hình để bỏ địa chỉ IP khỏi nhật ký lỗi kỹ thuật"); DEPLOY.md
  makes no wider guarantee and lists this as a limit. Reviewer / legal review: confirm the wording before launch.
- T6: verified on the dev DB (fake rows, then removed): a failed manual `psql` statement is logged by Postgres (`db`
  container log) with the substituted literals (phone, new value). Documented in DEPLOY.md and DATA-REQUESTS.md; `db`
  logging is unchanged. Follow-up (not in spec): decide whether to restrict Postgres error-statement logging. The
  privacy sentence about logs covers the application's logs, not the database's.
- T6: the runbook psql commands ran interactively on the dev DB (`-d app_dev`). The production commands in DEPLOY.md
  (health `curl`, `docker compose run --rm purge ... --dry-run`, backup, restart) were not run. DEPLOY.md words the
  bridge-IP limit as "processes on the host (e.g. host root)" because it is not presented as root-only.
- T6: gap for later: the offline record holds deleted ids only, so corrections lost in a backup restore cannot be
  re-applied from it (DEPLOY.md says so).

- Fix LS-02 (2026-11-30). Supersedes the "unverified risk" notes above. Reproduced with the extended smoke test on the
  unchanged Caddyfile (Caddy v2.11.9, one IPv4 peer), client address in: `error` (dropped HTTP/1.1 download), `msg`
  (stalled upload, 504), `remote_addr` (ACME TLS-ALPN probe, any visitor can send it). No client address: the 502; a
  refused TLS 1.1 handshake (no entry: Go's handshake errors are DEBUG on `http.stdlib`; only its panic message is
  ERROR). Seen in exploratory runs only: HTTP/2 download abort (`client disconnected`), upload closed early (upstream
  addresses only), upload reset over HTTP/1.1 or HTTP/2 and a non-TLS payload (no entry). After the fix the smoke test
  passes. Not run live: IPv6, HTTP/3, the `http.stdlib` panic message, certificate issuance against a real CA.
  Limits: certificate loggers keep free text (source reading only); Go standard `log` output bypasses the filters
  (source reading; no Caddyfile option for the sink logger). The privacy sentence is unchanged.
- Fix R1: besides the unit tests, run with real `pg`: `--dry-run` against the dev DB while another session held
  `lock table repair_requests in exclusive mode` (rolled back) -> `purge: failed 55P03`, exit 1, about 10 s;
  `--dry-run` against a local TCP stub that finishes the handshake, then neither answers nor closes (not a database)
  -> `purge: failed CLIENT_QUERY_TIMEOUT`, exit 1, 75 s. Not run: real network loss, keepalive probes, a real
  `statement_timeout` or idle-in-transaction timeout.
- Fix R2/R3: the runbook commands were typed into interactive psql on the dev DB with 3 fake rows, then removed (0
  rows before and after): 20 checks passed, including `UPDATE 0` / `DELETE 0` for another number's id. A first run of
  the test driver, which also created its rows through the pty, reported `DELETE 3` where 1 was expected and left one
  fake row (removed by id and phone); its cause was not established. The rerun created rows with fixed ids over a
  separate psql, checked that 3 existed, and got `DELETE 1`. LS-07 is only partly addressed: writes are bound to the
  phone; the knowledge check (name and rough address or date) is unchanged. A restore does not re-apply field erasures.
- Fix LS-03: a throwaway `postgres:18-alpine` (18.7) with the `db` command read from `compose.yaml`, real migrations,
  fake data: no STATEMENT/DETAIL/CONTEXT/HINT/QUERY line; unique, check, not-null, too-long (also with bind values):
  no value. Value still logged in the primary message: invalid enum, uuid (also as bind value), timestamp,
  unterminated quote, syntax error, unquoted value. The full production stack was not started.

## Test plan

Per acceptance criterion, in the order listed above (AC1-AC10):
- AC1 deps and dev files unchanged: review of the diff; no test.
- AC2 lint/typecheck/test/build with no env or DB: commands (`npm test` includes all `scripts/**/*.test.mjs`).
- AC3 compose shape: static assertions in `smoke-proxy.sh` plus manual `docker compose config`.
- AC4 proxy: `npm run smoke:proxy` (e2e, Docker). AC5 /64 key: unit `client-ip.test.ts`, `submit.test.ts`.
- AC6 trigger and index: integration `updated-at.integration.test.ts`, `db:migrate` twice.
- AC7 purge: unit `purge-core.test.mjs`; integration `purge.integration.test.mjs` (rolled back, CLI `--dry-run` only).
  - CLI transaction, unit `purge.test.mjs` (fake pg, sockets blocked): commit vs dry-run rollback; refusal exit 2;
    failure at connect/begin/guard/count/delete/commit/rollback/end; code-only logs; no client on bad argv or no URL.
  - Schedule, unit `purge-repeat.test.mjs` (fake timers): 24 h / 1 h boundaries, recovery, no overlap, dry run
    persists; SIGTERM/SIGINT idle, mid-run, mid-failure, repeated. Real child: `--dry-run`, closed port, signals.
  - Stuck runs (R1), same fake, `purge-timeouts.test.mjs` (client options in `purge.test.mjs`): lock, statement, client query and connect timeouts give their code;
    own limit on the rollback; `end()` that never returns -> socket destroyed after 5 s; 1 h retry after it.
  - Not covered: a real committed purge (forbidden against a DB); a commit whose reply is lost.
- AC8 dev rows unchanged: manual before/after count and max `updated_at` around `test:integration`.
- AC9 privacy text: `pages.test.tsx`. AC10 docs and `APP_PORT`: review and grep.

### Final review (2026-11-30)
- reviewer: approved, no blockers/majors, 7 minors. Most relevant, still open: (R1) `purge.mjs` has no query/lock timeout, so a hung run silently stops retention; (R2) DATA-REQUESTS.md cannot erase a single optional field; (R3) delete-by-id is not bound to the phone number.
- Fixed after this review (see notes above): R1, R2, R3; LS-02 (within the stated limits); LS-03 partly (primary error
  messages and log age remain). The two lines below describe the state at review time.
- security-auditor: 0 critical, 0 high, 1 medium, 8 low. SC-01 partly fixed, SC-02 fixed with low residuals. See `docs/security/audit-2026-11-30-launch-safety.md`. Open: LS-01 (medium, about 10 IPs can drain the global cap), LS-02 (Caddy `error` message can contain the client IP, so the privacy sentence is misleading), LS-03 (db log values), LS-04 (real client IP not verified on the VPS), LS-05..LS-09.
- Orchestrator: `npm run db:migrate` + `npm run test:integration` 18/18 on the final code; dev DB had 0 rows before and after.
- Not verified: full production stack never started; no real VPS/domain/certificate; mutation checks for the purge tests and smoke script (commands were denied by permissions); build with no `.env` file on disk.

### Follow-up fixes (2026-11-30)
- Fixed: LS-02 (free text removed from request-path Caddy logs), R1 (bounded purge timeouts), R2 and R3 (runbook). LS-03 is only partly fixed: the primary Postgres ERROR message can still quote a typed value, and db log age is not bounded.
- Orchestrator verification on the final code: verifier lint/typecheck/build and 416/416 tests; `npm run test:integration` 18/18 (0 rows before and after; every CLI call in the integration test adds `--dry-run`); `npm run smoke:proxy` passed.
- Not separately reviewed by reviewer or security-auditor. One unexplained `DELETE 3` was reported during a scripted runbook trial; a delete by primary key cannot match 3 rows, so it was probably misread driver output (not proven).
