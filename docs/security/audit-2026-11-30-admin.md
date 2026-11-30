# Security audit — admin feature (`feat/admin`) — 2026-11-30

Scope: `git diff -M --name-only main...HEAD` (admin pages, Server Actions, auth/session/login code, password core + hash CLI,
`admin_sessions` migration, `next.config.ts`, `compose.yaml`, `env.example`, `Dockerfile`, privacy page). Spec: `docs/specs/admin.md`.
Method: static reading and grep only. No server, Docker or DB was started; `.env*` was not read.

## Summary
The admin surface is well built. Every admin page and mutating Server Action calls `requireAdmin()` before it parses input or touches data.
Sessions are random 256-bit tokens, stored only as SHA-256, in a `__Host-` Secure HttpOnly Lax cookie, revocable through the credential tag.
Login is enumeration-safe, rate limited and bounded in argon2 concurrency. All SQL is parameterized. Customer text reaches the admin only as escaped React text.
No critical, high or medium issues. What remains: the accepted lockout DoS, the over-claiming privacy sentence, and defence-in-depth items (HSTS/CSP, password strength).

| Severity | Count |
|---|---|
| critical | 0 |
| high | 0 |
| medium | 0 |
| low | 5 |

## Findings

| ID | Severity | path:line | Issue | Impact | Fix recommendation |
|---|---|---|---|---|---|
| AD-01 | low | `src/server/admin/login.ts:16-22`, `src/server/admin/login.ts:139-144` | Lockout DoS of new logins (accepted in spec). Global cap 400 failures/h, per IP 10/15 min. 10 IPs can keep the global cap tripped for good. Over-length input is recorded as a failure **without** running argon2, so filling the cap costs the attacker almost nothing and the server no CPU. With LS-04 (all clients seen as one IP), a single visitor with 10 posts blocks every new login for 15 min. | The owner cannot log in on a new device, or after a 7-day idle expiry or a logout, while the attack runs. Existing sessions keep working, and `docker compose restart app` clears the counters. Bookings and customer phone calls are unaffected. | Accept for v1, as documented. If it happens: exempt a "known device" (a long-lived signed cookie set at the last successful login) from the global limiter, or count over-length posts per IP only. |
| AD-02 | low | `src/app/(site)/chinh-sach-bao-mat/page.tsx:89-90` | The sentence "Chỉ người quản lý của {name} xem được yêu cầu của bạn, sau khi đăng nhập vào trang quản trị" over-claims. Requests can also be seen by anyone with server/DB access: the psql runbooks in `docs/DATA-REQUESTS.md` and `docs/DEPLOY.md`, DB backups, the VPS provider, and the `db` container logs (LS-03). The policy also does not say whether technicians receive the customer's address and phone when sent to a job. The implementer's judgement is correct. | Untrue statement to data subjects (Decree 13/2023 transparency), not a technical exploit. | Reword, e.g. "Yêu cầu của bạn chỉ được xem bởi người quản lý của {name} (qua trang quản trị có đăng nhập) và người được giao xử lý yêu cầu; dữ liệu nằm trên máy chủ và bản sao lưu do {name} quản lý." Keep it consistent with the backup text. |
| AD-03 | low | `scripts/admin-password-core.mjs:52-57`, `env.example:11` | The password policy checks length only (12–128). There is no check against common or breached passwords, and none for repeats (`aaaaaaaaaaaa`, `123456789012`). `env.example` suggests the username `chucuahang`, which owners may keep. | Online guessing is bounded (about 9,600 tries/day globally), so only a very weak password matters. If the hash leaks (`docker inspect`, `/proc/*/environ`, a copied `.env`), offline cracking of a weak 12-char password against argon2id m=19 MiB is feasible. | In the CLI, reject passwords with fewer than about 6 distinct characters and those on a small bundled top-N list (no new dependency). Remove the example username or mark it as an example ("đổi tên này"). |
| AD-04 | low | `next.config.ts:3-11`, `Caddyfile` (no `header` directive) | SC-08 is still open. There is no `Strict-Transport-Security` and no CSP. The admin now adds a password login, so a missing HSTS lets an active network attacker (public Wi-Fi) catch a first `http://` navigation and serve a fake login page. The cookie itself is safe (`__Host-` + Secure). XSS: no sink exists today (React escaping only; the one `dangerouslySetInnerHTML` is static JSON-LD with no customer input), so CSP is defence in depth for the main stored-input path to the privileged user. Clickjacking is covered: global `X-Frame-Options: DENY` also applies to `/admin/*`. | Credential phishing on a hostile network, partly reduced by HTTPS-first defaults in current phone browsers. No current XSS. | In `Caddyfile`: `header Strict-Transport-Security "max-age=31536000"` (cheap, no app change). For `/admin/:path*` add at least `Content-Security-Policy: frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'`. |
| AD-05 | low | `src/server/admin/session.ts:39`, `src/server/admin/auth.ts:25` | The cookie security depends on `NODE_ENV === "production"`. Any other value (a misconfigured custom image, `next dev` exposed on a server) silently gives a non-`__Host-`, non-Secure cookie without failing closed. The `runner` image sets it (`Dockerfile:30`), so this does not apply to the documented deploy. | Only if deployed outside the documented image. The session cookie could then travel over http or be planted from a sibling subdomain. | Optionally log a fixed warning (or disable the admin) when `NODE_ENV !== "production"` and the request arrives via `x-forwarded-proto: https`. Otherwise document it. |

## Verified OK (no finding)
- **Authz on every handler:** `src/app/admin/page.tsx:79`, `src/app/admin/yeu-cau/[id]/page.tsx:25` (before `isRequestId` and the query), `src/app/admin/yeu-cau/[id]/actions.ts:16` (before `readUpdateForm`), `src/app/admin/actions.ts:7` (both logouts). The only unauthenticated action is `loginAction`. There are exactly 4 `"use server"` files. A forged POST with a known action id goes through the same `requireAdmin()`, and the `redirect()` sits outside any try/catch, so it cannot be swallowed. No layout or proxy check is relied on (so no CVE-2025-29927-class bypass). The admin `not-found.tsx`/`error.tsx` render no data and never `error.message`. An unmatched `/admin/x` shows a static 404 without data.
- **RSC/prefetch/caching:** all pages are `force-dynamic` and read cookies. Prefetched RSC payloads need the cookie. The built server sends `Cache-Control: private, no-cache, no-store` (T6 notes), so back/forward after logout and shared caches are covered. `getAdminSession` is `cache()`d per request only. The admin config cache holds no secrets beyond what is in env.
- **IDOR / param tampering:** single admin, so no cross-tenant objects. The id is a `z.uuid()` checked before the query, status is an enum, the version matches a strict regex, and the note is normalised and capped (`src/server/admin/requests-schema.ts:53-63`). A missing note is rejected rather than read as an erasure. List params fall back to defaults; page is capped at 10000.
- **SQL injection:** Drizzle query builder only. `sql` fragments hold constants as bound parameters (`sessions-repo.ts:14-16`), and `.for("update")` is used. No raw string SQL.
- **Errors/logs:** every repo call goes through `guard()` (code only, no `cause`). Log lines are fixed strings. `logging.serverFunctions: false` is set. No username, IP, token or field reaches the logs.
- **Sessions:** 32-byte `randomBytes` token; only the SHA-256 is stored; format checked before any DB call; new token per login (no fixation; `__Host-` blocks subdomain planting); 30 d absolute / 7 d idle from the DB clock; logout deletes the row and expires the cookie with Secure (T5/T6 fix); the credential tag revokes all sessions on a password change.
- **Login:** argon2 runs for a wrong username too; `timingSafeEqual` on digests; a single generic message; the raw length is capped before `normalize` (no NFC CPU abuse); gate of 2 concurrent argon2 (at most about 128 MiB even with the maximum m=65536); hash cost bounds stop config typos from causing DoS; the redirect target is fixed (no open redirect). The "busy" state cannot be held for long, because each attempt is a recorded failure.
- **CSRF:** POST-only Server Actions, Next's Origin vs `X-Forwarded-Host`/`Host` check (Caddy sets XFH itself; no `trusted_proxies`, no `allowedOrigins`), `SameSite=Lax`, and no state change on GET (the session `last_seen_at` touch is not attacker-useful). Login CSRF is blocked by the same Origin check.
- **XSS / tel:** customer name, address, description and preferred time are rendered as React text. The note is a textarea `defaultValue`. `tel:` hrefs are `tel:` + the stored E.164 (Zod-normalised at booking), and the fixed `tel:` prefix prevents scheme injection even for hand-inserted rows. The detail page has no `generateMetadata`, so customer names never reach tab titles or history.
- **Personal data in URLs/referrers:** only `status`, `page` and UUIDs. Admin `Referrer-Policy: strict-origin` sends no path.
- **Hash CLI:** no argv, TTY required, no echo, only the hash on stdout; password never in args, env or history.
- **Config fail-closed:** a missing or invalid username/hash, or missing argon2, gives `configured: false` → "unavailable" and no session lookup. Booking and health stay unaffected. The log line names variables only.
- **Secrets:** no committed secrets or `.env*` files in the diff. Compose interpolates `${ADMIN_*:-}` from the operator's env. `npm audit --omit=dev`: 0 vulnerabilities.

## Effect on earlier open findings
- **LS-06 (superuser DB role): stays low.** The admin adds authenticated read/write paths, but they are all parameterized, so no new injection exists. An admin account compromise gives data access through the UI, not SQL. The superuser now also holds `admin_sessions` (hashes only). `DEPLOY.md` adds a `psql -U app` session-revocation step, so it gains one more superuser consumer. Fixing it is still worthwhile before real data.
- **SC-08 (no CSP/HSTS): stays low, priority raised.** See AD-04. HSTS now protects a password form, and CSP would back up escaping on the stored-input path to the privileged user. Do the HSTS part in the Caddyfile before launch.
- **LS-04 (client IP not verified): stays low, impact widened.** If all clients appear as one address, a single attacker with 10 failed logins blocks all new admin logins for 15 min (AD-01). Logged-in sessions still work. The post-deploy check recommended in LS-04 should also cover a failed login from network A while network B can still log in.
- **LS-01:** unchanged. The admin lockout (AD-01) is the same class.

## Threat model notes
- **Assets:** customer personal data (name, phone, address, description), the admin credential/hash, session tokens, request status integrity.
- **Entry points:** `GET /admin`, `/admin/yeu-cau/[id]`, `/admin/dang-nhap`; the actions `loginAction` (anonymous), `updateRequestAction`, `logoutAction`, `logoutAllAction` (session); the hash CLI (VPS operator with a TTY); env and compose (host operator).
- **Spoofing:** password-only single admin, no 2FA (out of scope). Brute force is bounded (AD-01, AD-03).
- **Tampering:** forged posts are authz-checked and schema-validated. Status transitions are any-to-any by design, and every change is in the history.
- **Repudiation:** no actor column, so it is not needed with one admin.
- **Info disclosure:** no PII in URLs, logs or errors. Caching and referrers are controlled. The privacy text over-claims (AD-02).
- **DoS:** login lockout (AD-01); argon2 is bounded by the gate and the cost bounds.
- **Elevation of privilege:** none found. The admin has no path to SQL or the shell.

## What was NOT checked
- No running-server verification by me. I relied on the T6/T8/T9 notes for headers, `Set-Cookie`, the Origin behaviour behind Caddy and no-store. Behaviour behind real Caddy with a real domain/TLS was not observed.
- Next 16.4.x Server Action internals (action-id handling, Origin check when `Origin` is absent: Next allows it, and modern browsers always send it on cross-site POST) were not reviewed in `node_modules` source.
- The test files themselves (only their existence and the spec's test plan); `drizzle/0004` SQL only through the schema; `docs/DEPLOY.md` and `docs/DATA-REQUESTS.md` wording beyond the privacy-claim cross-check.
- iOS Safari, password-manager or autofill behaviour; Unicode bidi or homoglyph characters (category Cf) in customer names, which could visually confuse the admin (cosmetic).
- Host hardening, Docker daemon mode (LS-04), backups.

STATUS: done
FILES: docs/security/audit-2026-11-30-admin.md
RESULT: 0 critical, 0 high, 0 medium, 5 low. Top: AD-01 (cheap lockout of new logins), AD-02 (privacy sentence over-claims), AD-04 (no HSTS/CSP now guarding a login).
NEXT: Owner decides on AD-02 wording; add HSTS in Caddyfile (AD-04/SC-08); AD-01/AD-03/AD-05 optional before launch.
