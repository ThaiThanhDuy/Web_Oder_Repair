# Deployment (Docker Compose)

## Prerequisites
- Linux host with Docker Engine and the Compose plugin (`docker compose`).
- This source tree on the host. Run all commands from the folder containing `compose.yaml`.

## Configure
- `POSTGRES_PASSWORD` is required and must be URL-safe. Generate it with `openssl rand -hex 24`.
- `FORM_TOKEN_SECRET` is required (min 32 chars, secret). Generate it with `openssl rand -hex 32`.
  Rotating it only makes already-open booking forms ask the visitor to press "Gửi lại".
  Production rejects the public sample values committed in this repo (e.g. from `env.example`).
- Put both in a `.env` file next to `compose.yaml` (`chmod 600 .env`) or export them in the shell.
  Every production `docker compose` command needs them. Never commit them.
- `APP_PORT` is optional (default `3000`).
- `TRUSTED_PROXY_HOPS` is optional (0-5, default `0`). Keep `0` until a reverse proxy appends
  `X-Forwarded-For`; then use `1`, or `2` if Cloudflare is also in front. The proxy must pass the
  original `Host` header, or Server Actions are rejected.
- Postgres applies the password only when the `pgdata` volume is first created. Changing the
  variable later does not change the database password.
- Local dev: add the `FORM_TOKEN_SECRET` and `# TRUSTED_PROXY_HOPS=0` lines from `env.example`
  to an existing `.env`.

## Start or update
    docker compose up -d --build
    curl -fsS http://127.0.0.1:3000/api/health   # {"status":"ok","db":"up"}
- Do not add `--wait`: the one-shot `migrate` service exits by design.
- The app listens on `127.0.0.1` only. The database publishes no port.

## Migrations
- Order: `db` becomes healthy, `migrate` applies the files in `drizzle/`, then `app` starts.
- If `migrate` fails, the new `app` does not start. Check `docker compose logs migrate`.
- Status: `docker compose ps -a` (`migrate` should show `Exited (0)`).

## Checking repair requests (until admin ships)
    # dev
    docker compose -f compose.dev.yaml exec db psql -U app -d app_dev -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
    # production
    docker compose exec db psql -U app -d app -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
- **Warning:** the output is personal data. Do not paste it into chats, tickets or logs.

## Logs
    docker compose logs -f app
    docker compose logs migrate db

## Backup
    docker compose exec -T db pg_dump -U app app > backup.sql
- Backups will contain personal data: store them encrypted, off the server, never in git.
- `docker compose down -v` deletes the database volume. Do not use `-v` in production.

## Not covered yet
- TLS, reverse proxy and domain setup are a later task. Do not expose the app port directly.
