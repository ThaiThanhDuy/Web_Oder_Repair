# Security audit — site-content (booking Server Action + anti-spam)

Date: 2026-11-29 · Branch: `feat/site-content` (diff `main...HEAD`) · Spec: `docs/specs/site-content.md` · Auditor: security-auditor (read-only)

## Summary
The booking pipeline is well built: there is no injection path, no PII in URLs, logs or thrown errors, HMAC tokens are checked in constant time, the limiters hold only hashes, and no secrets are committed.
The main real risk is availability. One host with a curl loop can use up the **global 50 / 10 min** limit, and then every real customer gets "rate limited" (the hotline is still shown). With today's `TRUSTED_PROXY_HOPS=0` there is no per-IP limit to slow that host. The same loop fills the DB with junk or third-party rows.
The second issue is the privacy text: it promises 24-month retention and deletion on request, but there is no mechanism behind either.
The rest is low-severity hardening.

| Severity | Count |
|---|---|
| critical | 0 |
| high | 0 |
| medium | 2 |
| low | 6 |

## Findings

| ID | Severity | path:line | Issue | Impact | Fix recommendation |
|---|---|---|---|---|---|
| SC-01 | medium | `src/server/booking/submit.ts:28`, `src/server/booking/submit.ts:101-104`, `compose.yaml:40`, `src/server/client-ip.ts:14` | One shared global limiter (50 / 10 min). The default `TRUSTED_PROXY_HOPS=0` turns off the per-IP limit, so one client can drain the global quota. To do it, the client fetches `/dat-lich` once (or posts any garbage and takes the fresh token from the `retry` reply), waits 3 s, then posts 50 valid forms with random valid VN mobile numbers. The token is reusable (SC-03), and the phone limiter does not apply to distinct numbers. The windows are fixed, so a burst at a window edge gets up to 2x. The limiters reset on restart. | Booking denial of service for all real users, 24/7, for the cost of about 50 requests per 10 min. Real urgent callers see "Bạn đã gửi nhiều yêu cầu…", which is misleading because they sent nothing, but Call + Zalo remain. About 7,200 junk rows per day go into `repair_requests`. Even with hops=1, 10 IPs (or one IPv6 /64) suffice. | Set `TRUSTED_PROXY_HOPS=1` as soon as the reverse proxy exists, and add proxy-level rate limiting on `POST /dat-lich`. Consider letting a request that passes the per-IP and per-phone limits bypass the global cap (or raising the cap), and keying IPv6 by /64. Show a neutral message for the global block. Long term: Turnstile/CAPTCHA only after a global trip (005). |
| SC-02 | medium | `src/app/chinh-sach-bao-mat/page.tsx:68-72`, `src/app/chinh-sach-bao-mat/page.tsx:78-83`, `src/app/chinh-sach-bao-mat/page.tsx:54-58` | The privacy policy promises "lưu trong 24 tháng sau khi yêu cầu hoàn tất". No purge job exists, and with no admin UI `status` never reaches `done`, so in practice retention has no end. The right to view, correct or delete "via hotline" has no documented procedure (DEPLOY.md only documents a `select`). The phone/IP "mã băm" claim is accurate but weak: unsalted SHA-256 of a VN phone number can be reversed by brute force. The values are only in memory, so this is informational. | False statements to data subjects once the site leaves `isSample`. This is a compliance exposure (Decree 13/2023 on personal data protection), not a technical exploit. Spam and third-party rows from SC-01/SC-05 also count as personal data. | Before launch, either ship the 005 purge (for example, delete `done`/`cancelled` rows more than 24 months after `updated_at`, plus a cap for rows that never reach completion) or reword the policy to what is true. Add a documented `psql` delete/correct runbook to `docs/DEPLOY.md`. Keep the "legal review" banner until then. |
| SC-03 | low | `src/server/form-token.ts:23-45`, `src/server/booking/submit.ts:81-91` | Form tokens are stateless and can be reused: one token is valid for unlimited submits for 2 h and is not bound to IP, session or form. Any invalid or garbage token gets a freshly signed token in the `retry` reply, so a bot never needs to load the page. | The "min fill time" check costs a bot one 3 s wait per 2 h and nothing more. It makes SC-01 easier but does not cause it. | Accepted by design (DECISIONS.md, stateless). If spam appears, keep a small in-memory set of used token signatures (TTL 2 h) to make tokens single-use, and do not issue a fresh token for `invalid` (as opposed to `expired`). |
| SC-04 | low | `env.example:4`, `src/server/env.ts:12` | The public dev `FORM_TOKEN_SECRET` (committed, 40 chars) passes the `min(32)` check, so a production `.env` copied from `env.example` would boot with a public signing key. | Anyone could forge tokens with any `issuedAt`, which skips the page load and the 3 s wait. Impact is low because valid tokens are free to get anyway (SC-03). It is still a misconfiguration trap, especially if the same secret is later reused for something stronger. | In `parseServerEnv`, reject the known dev value (or anything starting with `dev-only-`) when `NODE_ENV=production`. Say so in DEPLOY.md. |
| SC-05 | low | `src/server/booking/schema.ts:37-58`, `src/server/booking/submit.ts:27` | There is no phone-ownership check, and `consent_at` is set from a checkbox the submitter controls. Anyone can file requests in a third party's name, phone and address. Three such posts also lock that phone out of the web form for 60 min (targeted lockout). | Harassment: the business calls or visits a victim. The business also records "consent" that the data subject never gave. A real customer can be blocked from online booking if someone knows their number. | Accept for v1 (the call-back itself acts as verification). Document it in the privacy and ops notes. When admin ships (003), add a "spam/false request" status and a delete path. Consider clearing a phone's window once staff confirm a request. |
| SC-06 | low | `src/server/client-ip.ts:17-19`, `docs/DEPLOY.md:14-16` | XFF selection is correct for an appending proxy, but any hop count above the real one trusts client-supplied entries. The guidance "use 2 if Cloudflare is also in front" is only safe if the origin accepts traffic from Cloudflare IPs only. Otherwise an attacker hitting the origin directly controls `entries[len-2]`. With Cloudflare plus a proxy that overwrites XFF (Caddy without `trusted_proxies`), hops=1 yields a Cloudflare edge IP that many users share. | Per-IP limit bypass (global and phone limits still hold), or real users sharing an edge IP get blocked. | In DEPLOY.md: with Cloudflare, restrict the origin firewall to Cloudflare ranges, or have the proxy set XFF from `CF-Connecting-IP` with `trusted_proxies`, and verify the header shape once with a test request. Never set hops higher than the number of proxies that append. |
| SC-07 | low | `next.config.ts:13-25` | `serverActions.bodySizeLimit` is unset, so the Next default of 1 MB applies to an unauthenticated endpoint whose legitimate payload is under 3 KB. Next's built-in Origin vs Host check is present (no `allowedOrigins` widening), which is good, but it blocks only CSRF, not scripted clients. | Each request can make the server parse up to 1 MB of multipart data. Combined with no proxy limits, this adds cheap CPU and memory pressure. This is minor on its own. | Set `experimental`/`serverActions.bodySizeLimit` to something like `"32kb"` (check the key for Next 16.4) and cap request bodies at the reverse proxy. |
| SC-08 | low | `next.config.ts:3-11` | There is no `Content-Security-Policy` and no `Strict-Transport-Security`. Other headers are good: nosniff, DENY framing, Referrer-Policy, Permissions-Policy, `poweredByHeader:false`. CSP is out of scope per the spec, and TLS is not set up yet. | No current XSS sink exists (React escaping; JSON-LD is static config with `<` escaped), so this is defence in depth only. Without HSTS, the first visit can be downgraded once TLS exists. | When the proxy and TLS land: add HSTS (at the proxy or here) and a CSP. A nonce CSP makes pages dynamic; at minimum use `default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'`. |

## Verified OK (no finding)
- **Honeypot** (`submit.ts:79`): checked first, fakes success, counts and saves nothing. Off-screen wrapper, not `display:none`.
- **Token crypto** (`form-token.ts`): HMAC-SHA256, strict regex, length check before `timingSafeEqual`, compares the encoded text (no alternate spellings), rejects issue times more than 60 s in the future. The secret is never rendered (covered by a test).
- **Rate limiter**: check-all-then-record has no `await` in between, so parallel submits cannot race. Keys are SHA-256. Key-map overflow ("allow without recording") cannot be reached in practice, because every record also needs the global limiter (at most about 300 records per hour).
- **PII in logs/errors**: only fixed strings plus a pg/socket code matching `^[A-Z0-9_]{1,64}$`. The repository rethrows without `cause`. The action's catch logs a fixed string. `error.tsx` neither shows nor logs the error. The idle pool error is not logged. `logging.serverFunctions:false` stops `next dev` from printing the action arguments (it has no effect in production, where they are not printed anyway).
- **URLs**: the success redirect has no query string, and the success page is static.
- **Injection**: all DB writes go through Drizzle parameterized inserts. Column lengths and enums are enforced by Zod and the DB. Echoed values are rendered by React (escaped). The only `dangerouslySetInnerHTML` is JSON-LD built from static `siteConfig` with `<` escaped, and it is returned as `null` while `isSample` is true.
- **Secrets**: no `.env*`, keys or private keys are tracked. `.gitignore` and `.dockerignore` exclude `.env*`. `compose.yaml` requires `FORM_TOKEN_SECRET` (`:?`) and passes it only to `app`. The app is bound to `127.0.0.1` and the DB has no published port. Test files hold only obvious test secrets.
- **Env errors** list variable names only, never values.
- **Dependencies**: `npm audit --omit=dev` found 0 vulnerabilities (next 16.4.6). `package.json` and the lockfile are unchanged in this diff.

## Threat model notes
- **Entry points in scope:** `GET /dat-lich` (anonymous, dynamic, issues a token, no limit) and the `submitBooking` Server Action (anonymous, the only `"use server"` export; it is called with the action ID from the page HTML, and the `prev` argument is ignored). Everything else is static content.
- **Assets:** customer PII in Postgres (name, phone, address, free text), the availability of web booking for urgent callers, and `FORM_TOKEN_SECRET`.
- **Trust:** nothing in the form is trusted. XFF is trusted only to the configured hop count. Origin/Host is checked by Next and depends on the proxy forwarding `Host` (documented).
- **STRIDE-lite:**
  - Spoofing: identity and consent are self-asserted (SC-05).
  - Tampering: tokens are HMAC-protected.
  - Repudiation: no IP is stored, by design.
  - Information disclosure: none found.
  - DoS: SC-01, SC-07.
  - Elevation of privilege: there is no privileged surface in this feature (no admin).

## What was NOT checked
- Runtime behaviour. No server was started, and no Docker or DB access was used. Next's Server Action Origin check and the default 1 MB body limit were taken from Next 16 defaults, not tested live.
- The reverse proxy, TLS, firewall and Cloudflare setup. They do not exist yet and are out of scope (spec).
- Files outside the diff: the `/api/health` route, the Dockerfile and `compose.dev.yaml`, except where they are referenced above.
- `.env` and `.env.*` files were deliberately not read. Git history before `main` was not scanned for secrets.
- Legal adequacy of the privacy text under Vietnamese law. That needs the owner or a lawyer.
