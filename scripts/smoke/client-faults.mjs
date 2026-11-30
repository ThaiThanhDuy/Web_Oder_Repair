// Client-side failures for scripts/smoke-proxy.sh. Each one makes the proxy handle
// an error on the client connection, where Go error text can hold the client
// address. Usage: node client-faults.mjs <case>   (smoke stack on 127.0.0.1:8443)
import tls from "node:tls";

const TARGET = {
  host: "127.0.0.1",
  port: 8443,
  servername: "localhost",
  // Caddy's internal CA; this only ever talks to the local smoke stack.
  rejectUnauthorized: false,
};

/** Opens a TLS connection; rejects when the handshake fails. */
function connect(options = {}) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ ...TARGET, ...options }, () =>
      resolve(socket),
    );
    socket.on("error", reject);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const STALLED_UPLOADS = 24;

/** Resolves with everything the proxy answers before it closes the connection. */
async function stalledUpload() {
  const socket = await connect({ ALPNProtocols: ["http/1.1"] });
  socket.write(
    "POST /smoke-upload HTTP/1.1\r\nHost: localhost\r\n" +
      "Content-Length: 100000\r\n\r\npartial",
  );
  let reply = "";
  socket.setEncoding("latin1").on("data", (chunk) => (reply += chunk));
  await new Promise((resolve) => socket.on("close", resolve));
  return reply;
}

/** The handshake itself must fail; succeeding means the case tested nothing. */
async function expectHandshakeFailure(options) {
  try {
    await connect(options);
  } catch {
    return;
  }
  throw new Error("the TLS handshake unexpectedly succeeded");
}

const CASES = {
  // Reads the first bytes of a large response, then drops the connection.
  async "abort-download"() {
    const socket = await connect({ ALPNProtocols: ["http/1.1"] });
    socket.write("GET /smoke-abort HTTP/1.1\r\nHost: localhost\r\n\r\n");
    await new Promise((resolve) => socket.once("data", resolve));
    socket.pause();
    // Lets the buffers fill, so the proxy is still writing when we leave.
    await sleep(500);
    socket.destroy();
  },

  // Sends part of a request body, then goes silent until the proxy gives up
  // (Caddy's default body read idle timeout is 1 minute). Inside the proxy the
  // timeout races the cancellation of the request: it answers 504 and logs the
  // network error, or 499 and logs nothing. Hence many uploads at once.
  async "stall-upload"() {
    const replies = await Promise.all(
      Array.from({ length: STALLED_UPLOADS }, stalledUpload),
    );
    const logged = replies.filter((reply) => reply.startsWith("HTTP/1.1 504 "));
    console.log(
      `stall-upload: ${logged.length}/${replies.length} got HTTP 504`,
    );
    if (logged.length === 0) throw new Error("no upload got HTTP 504");
  },

  // Anyone can offer the ACME TLS-ALPN protocol; no challenge is active here.
  async "acme-probe"() {
    await expectHandshakeFailure({ ALPNProtocols: ["acme-tls/1"] });
  },

  // A protocol version the proxy refuses.
  async "old-tls"() {
    await expectHandshakeFailure({
      minVersion: "TLSv1",
      maxVersion: "TLSv1.1",
      ciphers: "DEFAULT@SECLEVEL=0",
    });
  },
};

const run = CASES[process.argv[2]];
if (!run) {
  console.error(`unknown case; one of: ${Object.keys(CASES).join(", ")}`);
  process.exit(2);
}
const giveUp = setTimeout(() => {
  console.error(`${process.argv[2]}: timed out`);
  process.exit(1);
}, 90_000);
try {
  await run();
} catch (error) {
  console.error(`${process.argv[2]}: ${error.message}`);
  process.exitCode = 1;
} finally {
  clearTimeout(giveUp);
}
// Open TLS sockets must not keep the process alive.
process.exit();
