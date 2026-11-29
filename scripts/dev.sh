#!/usr/bin/env bash
# Local development in one command: start the DB, migrate, run the web app.
# Ctrl+C stops the web app and the DB. DB data is kept in its Docker volume.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

cleanup() {
  local status=$?
  # A second Ctrl+C must not interrupt the shutdown.
  trap '' INT TERM HUP
  trap - EXIT
  printf '\n==> Đang tắt database...\n'
  if npm run db:down; then
    echo "==> Đã tắt hết. Dữ liệu database vẫn được giữ."
  else
    echo "==> Chưa tắt được database. Hãy chạy lại: npm run db:down" >&2
  fi
  exit "$status"
}

if [[ ! -f .env ]]; then
  cp env.example .env
  echo "==> Chưa có .env, đã tạo từ env.example."
fi

# Registered before db:up so that an interrupted or failed start is cleaned up too.
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

echo "==> Bật database..."
npm run db:up

echo "==> Cập nhật cấu trúc database..."
npm run db:migrate

echo "==> Chạy web (bấm Ctrl+C để tắt hết)..."
npm run dev
