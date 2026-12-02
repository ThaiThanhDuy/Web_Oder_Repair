# Deployment (Docker Compose)

## Prerequisites
- Linux host with Docker Engine and the Compose plugin (`docker compose`).
- This source tree on the host. Run all commands from the folder containing `compose.yaml`.

## Configure
- Put the three required values in a `.env` file next to `compose.yaml` (`chmod 600 .env`) or export
  them in the shell. Every production `docker compose` command needs them. Never commit them.
  - `POSTGRES_PASSWORD`: URL-safe, `openssl rand -hex 24`. Postgres applies it only when the `pgdata`
    volume is first created; changing it later does not change the database password.
  - `FORM_TOKEN_SECRET`: min 32 chars, secret, `openssl rand -hex 32`. Rotating it only makes open
    booking forms ask for "Gửi lại". Production rejects the sample values committed in this repo.
  - `SITE_DOMAIN`: hostname only (e.g. `suadiennuoc.vn`: no scheme, port or path). It must equal the
    host of `siteConfig.url` in `src/config/site.ts`.
- DNS: an **A** record to the VPS. No `AAAA` record unless Docker IPv6 is configured for the compose
  network: otherwise Docker's userland proxy forwards IPv6, every IPv6 visitor arrives with the same
  internal address, and they all share one per-IP quota.
- Firewall: open `80/tcp`, `443/tcp` and `443/udp`. Caddy gets and renews the HTTPS certificate itself.
- Staff logins are database accounts, not env values. After the first start, create the first admin with
  the CLI ([Admin](#admin)). `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` are retired: remove them from `.env`.
- `TRUSTED_PROXY_HOPS` is fixed to `1` in `compose.yaml` (a `.env` value has no effect). Do not change
  it. A CDN or second proxy in front of Caddy is not supported by this setup.
- Local dev: add the `FORM_TOKEN_SECRET` and `# TRUSTED_PROXY_HOPS=0` lines from `env.example`
  to an existing `.env`.

## Start or update
    docker compose up -d --build
    docker compose ps                              # app should become "healthy"
    curl -fsS https://$SITE_DOMAIN/api/health      # {"status":"ok","db":"up"}
- If `SITE_DOMAIN` is only in `.env`, type the domain in the `curl` command.
- Do not add `--wait`: the one-shot `migrate` service exits by design.
- Only `caddy` publishes ports. The app and the database publish none.

## Migrations
- Order: `db` becomes healthy, `migrate` applies the files in `drizzle/`, then `app` and `purge` start.
- If `migrate` fails, the new `app` does not start. Check `docker compose logs migrate`.
- Status: `docker compose ps -a` (`migrate` should show `Exited (0)`).

## Proxy (Caddy)
- Volume `caddy_data` holds the TLS private keys and the ACME account key: secret. Keep it, back it up
  (encrypted, outside this source tree) and never delete it (Let's Encrypt rate limits).
  `caddy_config` is Caddy's saved configuration. In production never run `docker compose down -v`:
  it also deletes the database volume.
- After editing `Caddyfile`: `docker compose restart caddy`. After changing `SITE_DOMAIN`:
  `docker compose up -d`.
- Local proof, no domain needed (needs Docker, Node and port 8443; a bit over a minute):
  `npm run smoke:proxy` checks that a spoofed `X-Forwarded-For` is replaced, that the
  [HSTS](#https-only-hsts) header is sent and that the Caddy log holds no client address after the
  failures listed under Logs. Run it after every `Caddyfile` change or Caddy image update
  (`caddy:2-alpine` is a floating tag).
- Limits of the booking rate limit (per IP, IPv6 per /64: 5 per 10 min; all visitors: 50 per 10 min):
  - Users behind CGNAT or shared Wi-Fi share one quota (the hotline is still shown).
  - An attacker with 10 or more IPv4 addresses (or many /64s) can still use up the global cap.
  - Counters are in memory and reset when the app restarts.
  - Processes on the host itself (e.g. host root) can reach the app's bridge IP, bypassing Caddy.

### HTTPS only (HSTS)
Caddy sends `Strict-Transport-Security: max-age=31536000` with the site's HTTPS responses.
On a server that is already running, apply it with `docker compose restart caddy`, then check:
`curl -sI https://$SITE_DOMAIN/ | grep -i strict-transport-security`.

- **This is a one-year commitment.** A browser that has received the header over HTTPS with a
  trusted certificate will insist on HTTPS for this domain for a year; each later response starts
  the year again. It turns `http://` into `https://` by itself, and if the certificate is expired or
  invalid it shows an error the visitor **cannot click through**. Until HTTPS works again, those
  visitors (the owner too) cannot open the site. So keep ports 80 and 443 open, keep `caddy_data`
  and check `docker compose logs caddy` for certificate errors.
- Removing the line from `Caddyfile` or going back to plain http does **not** undo it. To end it,
  send `max-age=0` instead, over working HTTPS: each browser forgets only when it next gets that
  response, so keep HTTPS running for up to a year after the change.
- Only the exact host name in `SITE_DOMAIN` is covered. There is no `includeSubDomains`, so
  subdomains are not affected.
- There is no `preload`: a browser that has never received the header (or whose year has ended) is
  not protected on a first `http://` visit.
- No `Content-Security-Policy` is sent.
- Tested only locally (`npm run smoke:proxy`: one proxied HTTP 200, Caddy's internal certificate).
  Not tested: a real domain and certificate, the port 80 redirect and Caddy's own error responses.

## Retention (24 months)
- `purge` hard-deletes requests not updated for 24 months (any status) with their status history.
  It runs at start, then every 24 h; after a failure it retries in 1 h. Nothing sends alerts:
  check `docker compose logs purge` regularly (counts and cutoff, or `purge: failed <code>`).
- A stuck run fails instead of hanging: lock wait 10 s (`55P03`), one statement 60 s (`57014`),
  no answer from the database 70 s (`CLIENT_QUERY_TIMEOUT`), connecting 10 s (`CONNECT_TIMEOUT`).
  A timeout during the commit can leave it unknown whether rows were deleted; the retry is safe.
- Count what is due without deleting:

      docker compose run --rm purge node scripts/purge.mjs --dry-run   # production
      npm run db:purge -- --dry-run                                    # dev

- It trusts the database clock: keep NTP on. A clock far ahead deletes data too early.

## Admin
Staff log in at `/admin` with accounts stored in the database (table `staff_accounts`). Three roles:
- **Quản trị viên (admin):** all requests, status and internal note, assign technicians, manage accounts.
- **Cộng tác viên (collaborator):** all requests, one-tap call, status and internal note, assign
  technicians. No account pages.
- **Thợ (technician):** only requests assigned to them (name, phone, address, description), and only
  progress (in progress, done). No internal note, no history, no other pages. A request assigned to
  someone else, or done/cancelled for more than 3 days, is gone from their view.

An admin creates, edits, resets, disables and enables accounts under "Tài khoản". A new or reset
account gets a temporary password shown once; the person must choose their own at first login.
The environment admin (`ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`) is **retired**: the app ignores both and
logs `admin: ADMIN_USERNAME and ADMIN_PASSWORD_HASH are ignored (staff accounts are in the database)`
once per start if they are still set. Remove them from `.env` and from exported variables.

### Bootstrap CLI (first admin and lockout recovery)
`staff:admin` is the only way to create the first admin, and the recovery path when every admin is
locked out or has forgotten the password. It asks for a user name (3-32 characters from `a-z`, `0-9`,
`.`, `_`, `-`; capitals and spaces at the ends are ignored), a display name (1-60 characters) and the
password twice (12-128 characters, at least 6 different ones; nothing is shown while you type).
- If the user name is new, it creates an active **admin** who does not have to change the password.
- If it exists (any role, also disabled), the account becomes an active **admin** with the new
  password, and its sessions end. A technician's open jobs become unassigned (with a history entry);
  done jobs keep the name.
- It takes no arguments, needs an interactive terminal (a TTY: no pipe, no `-T`, no redirect) and
  prints no password or hash. **Never** put the password on a command line or in an env file.

Production (Docker; with `ssh host '<command>'` add `-t`):

    docker compose build migrate        # only if the image is older than this version
    docker compose run --rm --no-deps migrate node scripts/staff-admin.mjs

`db` must be running (`docker compose up -d` first). Dev: `npm run db:up`, `npm run db:migrate`, then
`npm run staff:admin`. After it prints `admin account created` or `updated`, log in at `/admin`.

### Upgrade from the single env admin
Migrations `0005_staff_roles` (new tables and nullable columns only; request rows and their
retention dates do not change) and `0006_staff_sessions` (**deletes every existing admin session**,
drops the old credential tag) are applied by `migrate`. After the upgrade **nobody can log in until
the owner runs the CLI once**, so do both steps in one sitting:
1. `docker compose up -d --build`; check `docker compose ps -a` (`migrate` is `Exited (0)`).
2. `docker compose run --rm --no-deps migrate node scripts/staff-admin.mjs`, then log in and create
   the other accounts. Remove `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` from `.env`.
   Choose a new password for the first admin; do not reuse the old env admin password. Compose no longer
   passes `ADMIN_*` to the app, so the "ignored" warning will not show in the Docker deploy: remove
   `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` from `.env` by hand.

### Local `npm start` (production mode over plain http)
- `FORM_TOKEN_SECRET` must be your own value (`openssl rand -hex 32`). Production mode rejects the
  sample from `env.example`: booking, `/api/health` and admin login then fail.
- The session cookie is `Secure` here. Chrome and Firefox accept it on `http://localhost` (only
  Chrome was tested); Safari may not, and login then ends on the login page again. Do not expect it
  to work on any other `http://` address. Use `npm run dev` (its cookie is not `Secure`) or HTTPS.

### Passwords
- Own password: "Đổi mật khẩu" in the admin. It ends all the account's sessions and signs this device in again.
- Forgotten by a non-admin: an admin resets it ("Đặt lại mật khẩu"), which shows a new temporary
  password once and ends that account's sessions.
- Forgotten by the last admin, or every admin: run the [CLI](#bootstrap-cli-first-admin-and-lockout-recovery).
- An admin cannot change their own role, disable or reset themselves, and the last active admin can
  never be removed or demoted.

### Disable or delete a staff account
- **Disable** ("Khóa tài khoản", for a person who left): immediate. Sessions end, login is refused, and
  the next request of an open session is rejected. A technician's open jobs become unassigned with a
  history entry. Names stay on past history. "Mở khóa" enables it again but does not restore jobs.
- **Delete:** not in the admin. The row cannot be deleted while request history refers to it. To
  remove a person's name, anonymise the account: see "Staff accounts" in
  [DATA-REQUESTS.md](DATA-REQUESTS.md).

### Log out everyone
- "Đăng xuất mọi thiết bị" at the bottom of the list page ends only **your own** sessions.
  "Đăng xuất" at the top ends this device's session.
- To end every session of every account, on the server, effective from the next request:

      docker compose exec db psql -U app -d app -c "delete from admin_sessions;"        # production
      docker compose -f compose.dev.yaml exec db psql -U app -d app_dev -c "delete from admin_sessions;"   # dev

- A database restore can bring back sessions that were ended after the backup date. Run the
  command above after a restore.

### Session length
A login lasts at most 30 days, and ends earlier after 7 days without use. The time of last use is
saved at most once an hour, so this can happen up to an hour early. Each device logs in separately.

### Lockout (too many failed logins)
- Only failed logins count: 10 per client address (IPv6: per /64) in 15 minutes, 10 per user name in
  15 minutes, and 400 from all addresses together in 60 minutes. Each period starts at its first
  counted failure. Without a trusted proxy (local runs), all clients share one per-address quota.
- Over a limit, new logins are refused even with the right password, and the app logs
  `admin: login rate limited`. The page says the wait can be up to 60 minutes.
- **Known devices:** a browser that logged in successfully keeps a 180-day cookie (`SameSite=Strict`,
  HttpOnly) that exempts that user name from the per-user-name and the all-address limits, so a
  stranger cannot lock staff out of their own phones. It does not log anyone in, and the per-address
  limit still applies. A new phone, a cleared browser or an expired cookie is **not** exempt and can
  be locked out for up to an hour: wait, or run `docker compose restart app`.
- Phones and computers already logged in keep working.
- `docker compose restart app` clears the counters at once (the booking rate limits too).
- At most 2 passwords are checked at the same time; a further attempt shows "Hệ thống đang bận"
  and can be retried after a few seconds.
- If an account's password is lost, the limits do not matter: use the CLI above.

### Fallback: list requests with psql
If the admin cannot be used:

    # dev
    docker compose -f compose.dev.yaml exec db psql -U app -d app_dev -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
    # production
    docker compose exec db psql -U app -d app -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
- **Warning:** the output is personal data. Do not paste it into chats, tickets or logs.
- To show, correct or delete a customer's data on request, follow [DATA-REQUESTS.md](DATA-REQUESTS.md).

## Logs
    docker compose logs -f app      # also: caddy, purge, migrate, db
- Every service uses `json-file` rotation (10 MB x 3). This limits size, not age.
- No access log. The messages written by the app and `purge` code carry no personal data.

### Caddy log (`Caddyfile`)
- Client address and request header fields are deleted from all three configured logs. Go error text
  can also hold the client IP and port, and Caddy cannot filter `msg`, so free text is removed:
  - Request errors, TLS handshakes and every logger not named below: no message, no error text.
    Diagnose with `logger`, `status`, `err_trace`, `duration` and `request` (method, host, uri).
  - `http.handlers.reverse_proxy`: keeps its fixed message, no error text.
  - Certificates (`tls.obtain`, `tls.renew`, `tls.issuance`, `tls.cache`): message and error text
    stay, to repair HTTPS.
- Tested (`npm run smoke:proxy`, Caddy v2.11.9, one IPv4 client): no address after a dropped
  download, a stalled upload (504), an ACME TLS-ALPN probe and a 502. A refused TLS version logged
  nothing. IPv6 was not run: request and handshake errors carry no free text and the address fields
  are deleted whole, so the address form does not matter there.
- **Not tested:** that the certificate logs hold no visitor address comes from reading the Caddy
  2.11.9 and certmagic 0.25.6 source (visitor addresses only in the deleted `remote*` fields), not
  from a run with a real certificate authority. Output of Go's standard `log` package does not pass
  these filters (no `Caddyfile` setting for it); the calls seen in the Caddy source are background
  TLS tasks. Text a visitor sends (URL, host name, TLS server name) is logged as sent.

### Database log
- Production Postgres runs with `log_min_error_statement=panic`, `log_error_verbosity=terse` and
  `log_parameter_max_length_on_error=0` (`compose.yaml`; `docker compose up -d` recreates `db` to
  apply a change). `compose.dev.yaml` keeps the defaults, which log typed values.
- Tested on PostgreSQL 18.7: no failing statement, error DETAIL or bind value was logged; unique,
  check, not-null and too-long errors showed no value.
- **Still logged:** the main error message, which can quote input, also a bind value: invalid enum,
  uuid or timestamp input (e.g. a phone pasted where an id belongs), the text next to a syntax error
  or an unclosed quote, and a value typed without quotes (reported as a column name). So the `db`
  log can still contain personal data: check it before sharing `docker compose logs db`.

## Backup
    (umask 077; docker compose exec -T db pg_dump -U app app > "../backup-$(date +%F).sql")
- Manual only. Keep backups out of this source tree and git; store them encrypted, off the server.
- Backups contain personal data. Nothing deletes them automatically, and the purge and manual
  corrections or deletions do not change existing backups.
- After a restore: run `docker compose restart purge`, then delete again, by request id, what was
  deleted on request after the backup date ([DATA-REQUESTS.md](DATA-REQUESTS.md)). A restore also
  undoes later corrections; the offline record does not hold the corrected values.
