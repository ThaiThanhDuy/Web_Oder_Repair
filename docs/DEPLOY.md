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
  `npm run smoke:proxy` checks that a spoofed `X-Forwarded-For` is replaced and that the Caddy log
  holds no client address after the failures listed under Logs. Run it after every `Caddyfile`
  change or Caddy image update (`caddy:2-alpine` is a floating tag).
- Limits of the booking rate limit (per IP, IPv6 per /64: 5 per 10 min; all visitors: 50 per 10 min):
  - Users behind CGNAT or shared Wi-Fi share one quota (the hotline is still shown).
  - An attacker with 10 or more IPv4 addresses (or many /64s) can still use up the global cap.
  - Counters are in memory and reset when the app restarts.
  - Processes on the host itself (e.g. host root) can reach the app's bridge IP, bypassing Caddy.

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

## Checking repair requests (until admin ships)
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
