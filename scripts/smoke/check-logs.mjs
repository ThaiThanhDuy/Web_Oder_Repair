// Checks the Caddy log (stdin) for scripts/smoke-proxy.sh.
// Usage: node check-logs.mjs <address that must not appear>...
// Exit 0: clean. 1: an address or an address field was logged. 3: an expected
// entry is not there (yet), so the address checks would prove nothing.
// Output names cases and fields only, never a log line or an address.
import { readFileSync } from "node:fs";

const uri = (entry) => entry.request?.uri;
const requestError = (entry, status, path) =>
  entry.logger === "http.log.error" &&
  entry.status === status &&
  uri(entry) === path;

// "old-tls" has no entry: Go's handshake errors are DEBUG messages in Caddy.
const EXPECTED = {
  "upstream-down 502": (e) => requestError(e, 502, "/smoke-502"),
  "stalled upload 504": (e) => requestError(e, 504, "/smoke-upload"),
  "dropped download": (e) =>
    e.logger === "http.handlers.reverse_proxy" && uri(e) === "/smoke-abort",
  "ACME TLS-ALPN probe": (e) =>
    e.logger === "tls" && e.level === "error" && e.server_name === "localhost",
};

// Fields that only ever hold a client address or the client's headers.
const FORBIDDEN_KEYS = new Set([
  "remote",
  "remote_addr",
  "remote_ip",
  "remote_port",
  "client_ip",
  "headers",
]);

// The test only has an IPv4 peer. What covers every other address form is that
// these loggers write no free text at all, so check that as well.
const FREE_TEXT = ["error", "errorVerbose", "errorCauses"];
const BANNED_BY_LOGGER = {
  "http.log.error": ["msg", ...FREE_TEXT],
  "http.stdlib": ["msg", ...FREE_TEXT],
  tls: ["msg", ...FREE_TEXT],
  "http.handlers.reverse_proxy": FREE_TEXT,
};

// What must stay, so that a failure can still be diagnosed.
const REQUEST_ERROR_FIELDS = (e) => e.err_trace && e.request.method;
const STILL_USEFUL = {
  "upstream-down 502": REQUEST_ERROR_FIELDS,
  "stalled upload 504": REQUEST_ERROR_FIELDS,
  "dropped download": (e) =>
    e.msg === "aborting with incomplete response" && e.upstream,
  "ACME TLS-ALPN probe": (e) => e.ts && e.server_name,
};

const addresses = process.argv.slice(2);
if (addresses.length === 0 || addresses.some((address) => !address)) {
  console.error("usage: check-logs.mjs <address>...");
  process.exit(2);
}

/** Paths ("request>uri") of forbidden keys and of values holding an address. */
function leaks(value, path = []) {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => [
      ...(FORBIDDEN_KEYS.has(key) ? [`field ${[...path, key].join(">")}`] : []),
      ...leaks(child, [...path, key]),
    ]);
  }
  const text = String(value);
  return addresses.some((address) => text.includes(address))
    ? [`address in ${path.join(">")}`]
    : [];
}

const seen = new Set();
const problems = new Set();
for (const line of readFileSync(0, "utf8").split("\n")) {
  let entry = null;
  try {
    entry = JSON.parse(line);
  } catch {
    // Not JSON: searched as plain text below.
  }
  if (entry === null || typeof entry !== "object") {
    if (addresses.some((address) => line.includes(address))) {
      problems.add("non-JSON line: address in text");
    }
    continue;
  }
  const names = Object.keys(EXPECTED).filter((name) => EXPECTED[name](entry));
  for (const name of names) seen.add(name);
  const label = names[0] ?? `logger "${entry.logger ?? ""}"`;
  for (const leak of leaks(entry)) problems.add(`${label}: ${leak}`);
  for (const key of BANNED_BY_LOGGER[entry.logger] ?? []) {
    if (key in entry) problems.add(`${label}: free-text field ${key}`);
  }
  for (const name of names) {
    if (!STILL_USEFUL[name](entry)) {
      problems.add(`${name}: a field needed for debugging is gone`);
    }
  }
}

const missing = Object.keys(EXPECTED).filter((name) => !seen.has(name));
if (missing.length > 0) {
  console.error(`missing log entries: ${missing.join(", ")}`);
  process.exit(3);
}
if (problems.size > 0) {
  console.error([...problems].join("\n"));
  process.exit(1);
}
console.log(`checked log entries: ${[...seen].join(", ")}`);
