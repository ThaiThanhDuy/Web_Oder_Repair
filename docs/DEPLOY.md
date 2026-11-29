# Deployment (Docker Compose)

## Prerequisites
- Linux host with Docker Engine and the Compose plugin (`docker compose`).
- This source tree on the host. Run all commands from the folder containing `compose.yaml`.

## Configure
- `POSTGRES_PASSWORD` is required and must be URL-safe. Generate it with `openssl rand -hex 24`.
- Put it in a `.env` file next to `compose.yaml` (`chmod 600 .env`) or export it in the shell.
  Every `docker compose` command needs it. Never commit it.
- `APP_PORT` is optional (default `3000`).
- Postgres applies the password only when the `pgdata` volume is first created. Changing the
  variable later does not change the database password.

## Start or update
    docker compose up -d --build
    curl -fsS http://127.0.0.1:3000/api/health   # {"status":"ok","db":"up"}
- Do not add `--wait`: the one-shot `migrate` service exits by design.
- The app listens on `127.0.0.1` only. The database publishes no port.

## Migrations
- Order: `db` becomes healthy, `migrate` applies the files in `drizzle/`, then `app` starts.
- If `migrate` fails, the new `app` does not start. Check `docker compose logs migrate`.
- Status: `docker compose ps -a` (`migrate` should show `Exited (0)`).

## Logs
    docker compose logs -f app
    docker compose logs migrate db

## Backup
    docker compose exec -T db pg_dump -U app app > backup.sql
- Backups will contain personal data: store them encrypted, off the server, never in git.
- `docker compose down -v` deletes the database volume. Do not use `-v` in production.

## Not covered yet
- TLS, reverse proxy and domain setup are a later task. Do not expose the app port directly.
