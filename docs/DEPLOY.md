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
- Local proof, no domain needed (needs Docker and port 8443): `npm run smoke:proxy` checks that a
  spoofed `X-Forwarded-For` is replaced and that a 502 log entry holds no client address.
- Limits of the booking rate limit (per IP, IPv6 per /64: 5 per 10 min; all visitors: 50 per 10 min):
  - Users behind CGNAT or shared Wi-Fi share one quota (the hotline is still shown).
  - An attacker with 10 or more IPv4 addresses (or many /64s) can still use up the global cap.
  - Counters are in memory and reset when the app restarts.
  - Processes on the host itself (e.g. host root) can reach the app's bridge IP, bypassing Caddy.

## Retention (24 months)
- `purge` hard-deletes requests not updated for 24 months (any status) with their status history.
  It runs at start, then every 24 h; after a failure it retries in 1 h. Nothing sends alerts:
  check `docker compose logs purge` regularly (counts and cutoff, or `purge: failed <code>`).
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
- Caddy's log filter deletes these fields: `request>remote_ip`, `request>remote_port`,
  `request>client_ip`, `request>headers`.
- **Limit (unverified risk):** the filter removes only those named fields. An address inside a message
  string or another field would stay. Only the upstream-down 502 was tested, so treat Caddy logs as
  possibly containing client addresses.
- **`db` logs are not filtered:** by default Postgres logs a failing statement. A failed manual
  statement includes the typed values (name, phone, address). Error details may also quote values.

## Backup
    (umask 077; docker compose exec -T db pg_dump -U app app > "../backup-$(date +%F).sql")
- Manual only. Keep backups out of this source tree and git; store them encrypted, off the server.
- Backups contain personal data. Nothing deletes them automatically, and the purge and manual
  corrections or deletions do not change existing backups.
- After a restore: run `docker compose restart purge`, then delete again, by request id, what was
  deleted on request after the backup date ([DATA-REQUESTS.md](DATA-REQUESTS.md)). A restore also
  undoes later corrections; the offline record does not hold the corrected values.
