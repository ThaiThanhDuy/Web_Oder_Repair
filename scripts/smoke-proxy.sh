#!/usr/bin/env bash
# Local proof of the production proxy setup (needs Docker, no domain, no public certificate):
# the real Caddyfile replaces a spoofed X-Forwarded-For, sends HSTS on a proxied response
# and, for the failures triggered below, logs no client address. Takes a bit over a minute.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# --env-file /dev/null: never load the developer's .env.
smoke() {
  docker compose --env-file /dev/null -p web-order-repair-smoke -f compose.smoke.yaml "$@"
}

fail() {
  echo "smoke: FAILED: $*" >&2
  exit 1
}

request() {
  curl -q --noproxy '*' -ksS --max-time 10 "$@"
}

readonly URL=https://localhost:8443
readonly SPOOF_1=203.0.113.66
readonly SPOOF_2=198.51.100.77
readonly SPOOF_HEADER="X-Forwarded-For: $SPOOF_1, $SPOOF_2"

# 1. Static checks on the production stack (reads the config only, starts nothing).
production_config=$(
  POSTGRES_PASSWORD=smoke FORM_TOKEN_SECRET=smoke SITE_DOMAIN=smoke.test \
    docker compose --env-file /dev/null -f compose.yaml config --format json
)
node -e '
  const assert = require("node:assert/strict");
  const { services, networks } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  assert.ok(services.app, "services.app is missing");
  assert.equal(services.app.ports, undefined, "app must not publish ports");
  assert.equal(services.app.environment.TRUSTED_PROXY_HOPS, "1", "TRUSTED_PROXY_HOPS must be 1");
  assert.equal(networks.backend.internal, true, "backend network must be internal");
' <<<"$production_config" || fail "production compose.yaml checks"

# 2. Start the smoke stack and validate the real Caddyfile with the real Caddy.
trap 'smoke down -v' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
smoke up -d
smoke exec -T caddy caddy version
smoke exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile ||
  fail "Caddyfile does not validate"

# 3. Wait until the proxy reaches the echo upstream (at most 30 s).
deadline=$((SECONDS + 30))
until [[ $(request --max-time 2 -o /dev/null -w '%{http_code}' "$URL/" 2>/dev/null) == 200 ]]; do
  if ((SECONDS >= deadline)); then
    smoke logs caddy >&2
    fail "no HTTP 200 from $URL within 30 s"
  fi
  sleep 1
done

# 4. A client-sent X-Forwarded-For is replaced by exactly one address: Caddy's TCP peer.
body=$(request -H "$SPOOF_HEADER" "$URL/dat-lich")
echo "smoke: upstream received: $body"
pattern='^xff=([0-9A-Fa-f:.]+) host=localhost:8443 proto=https$'
[[ $body =~ $pattern ]] || fail "unexpected upstream headers"
peer_ip=${BASH_REMATCH[1]}
node -e 'process.exit(require("node:net").isIP(process.argv[1]) ? 0 : 1)' "$peer_ip" ||
  fail "X-Forwarded-For is not one IP address"
[[ $body != *"$SPOOF_1"* && $body != *"$SPOOF_2"* ]] || fail "a spoofed address reached the upstream"

# A proxied response carries exactly one HSTS header with exactly this value
# (so no includeSubDomains and no preload). The echo upstream sends none itself.
headers=$(request -D - -o /dev/null "$URL/dat-lich" | tr -d '\r')
[[ $headers =~ ^HTTP/[0-9.]+\ 200 ]] || fail "no HTTP 200 for the HSTS check"
hsts=$(grep -i '^strict-transport-security:' <<<"$headers" || true)
echo "smoke: HSTS header: ${hsts:-(none)}"
[[ ${hsts,,} == "strict-transport-security: max-age=31536000" ]] ||
  fail "unexpected Strict-Transport-Security header"

# 5. Failures on the client connection: their Go error text can hold the client address.
# "stall-upload" waits for Caddy's 1 minute body read timeout.
for fault in abort-download acme-probe old-tls stall-upload; do
  echo "smoke: client fault: $fault"
  node scripts/smoke/client-faults.mjs "$fault" || fail "client fault $fault did not happen"
done

# 6. Upstream down: the error entry embeds the request.
smoke stop app
status=$(request -H "$SPOOF_HEADER" -o /dev/null -w '%{http_code}' "$URL/smoke-502")
[[ $status == 502 ]] || fail "expected HTTP 502 with the upstream stopped, got $status"

# 7. The whole log holds no client address and no address field. Waits (exit 3)
# until every expected entry is there. A failure names cases and fields only.
deadline=$((SECONDS + 15))
while true; do
  logs=$(smoke logs --no-color --no-log-prefix caddy 2>&1)
  result=0
  report=$(node scripts/smoke/check-logs.mjs "$peer_ip" "$SPOOF_1" "$SPOOF_2" 2>&1 <<<"$logs") ||
    result=$?
  ((result == 3 && SECONDS < deadline)) || break
  sleep 1
done
echo "$report"
((result == 0)) || fail "Caddy log check (exit $result)"

# 8.
echo "smoke: proxy OK"
