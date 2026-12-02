import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DEVICE_COOKIE_DAYS,
  signDeviceToken,
  verifyDeviceToken,
} from "./device-cookie";

const SECRET = "edge-secret-edge-secret-edge-secret-0";
const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parts(token: string) {
  const [v, exp, mac] = token.split(".") as [string, string, string];
  return { v, exp, mac };
}

describe("device token expiry", () => {
  it("is valid up to the last millisecond before the expiry second, then not", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    const expiresAt = Number(parts(token).exp) * 1000;

    expect(expiresAt).toBe(
      Math.floor(NOW / 1000) * 1000 + DEVICE_COOKIE_DAYS * DAY_MS,
    );
    expect(verifyDeviceToken(token, "an", expiresAt - 1, SECRET)).toBe(true);
    expect(verifyDeviceToken(token, "an", expiresAt, SECRET)).toBe(false);
    expect(verifyDeviceToken(token, "an", expiresAt + 1, SECRET)).toBe(false);
  });

  it("pads the expiry to ten digits for early dates", () => {
    const token = signDeviceToken("an", 0, SECRET);
    expect(parts(token).exp).toBe("0015552000");
    expect(verifyDeviceToken(token, "an", 1000, SECRET)).toBe(true);
  });

  it("does not trust a token far in the past even with a valid MAC", () => {
    const old = signDeviceToken("an", NOW - 400 * DAY_MS, SECRET);
    expect(verifyDeviceToken(old, "an", NOW, SECRET)).toBe(false);
  });
});

describe("device token binding", () => {
  it("is the documented HMAC under a domain-separated key", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    const { exp, mac } = parts(token);
    const key = createHmac("sha256", SECRET)
      .update("staff-device-cookie-v1")
      .digest();
    const expected = createHmac("sha256", key)
      .update(`v1.${exp}.an`)
      .digest("base64url");

    expect(mac).toBe(expected);
  });

  it("refuses a MAC made straight from the secret (no domain separation)", () => {
    const { exp } = parts(signDeviceToken("an", NOW, SECRET));
    const direct = createHmac("sha256", SECRET)
      .update(`v1.${exp}.an`)
      .digest("base64url");

    expect(verifyDeviceToken(`v1.${exp}.${direct}`, "an", NOW, SECRET)).toBe(
      false,
    );
  });

  it.each(["AN", "an ", " an", "a", "an.x", "ân", ""])(
    "is refused for the different username %j",
    (other) => {
      const token = signDeviceToken("an", NOW, SECRET);
      expect(verifyDeviceToken(token, other, NOW, SECRET)).toBe(false);
    },
  );

  it("does not mix up usernames that contain the separator", () => {
    const token = signDeviceToken("a.b", NOW, SECRET);
    expect(verifyDeviceToken(token, "a.b", NOW, SECRET)).toBe(true);
    expect(verifyDeviceToken(token, "a", NOW, SECRET)).toBe(false);
    expect(verifyDeviceToken(token, "b", NOW, SECRET)).toBe(false);
  });

  it("is refused when the expiry is moved to the future, even re-padded", () => {
    const { v, mac } = parts(signDeviceToken("an", NOW, SECRET));
    for (const exp of ["9999999999", "0000000001", "1800000000"]) {
      expect(verifyDeviceToken(`${v}.${exp}.${mac}`, "an", NOW, SECRET)).toBe(
        false,
      );
    }
  });

  it.each(["=", "==", "%3D", " ", "\u0000"])(
    "is refused with %j appended to the MAC",
    (tail) => {
      const token = signDeviceToken("an", NOW, SECRET);
      expect(verifyDeviceToken(token + tail, "an", NOW, SECRET)).toBe(false);
    },
  );

  it("is refused for an empty or whitespace secret mismatch without throwing", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    for (const secret of ["", " ", SECRET.toUpperCase()]) {
      expect(verifyDeviceToken(token, "an", NOW, secret)).toBe(false);
    }
  });
});
