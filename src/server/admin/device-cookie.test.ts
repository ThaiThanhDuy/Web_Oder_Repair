import { describe, expect, it } from "vitest";
import {
  DEVICE_COOKIE_DAYS,
  deviceCookie,
  signDeviceToken,
  verifyDeviceToken,
} from "./device-cookie";

const SECRET = "test-secret-test-secret-test-secret-0";
const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("device token", () => {
  it("has the documented shape", () => {
    expect(signDeviceToken("an", NOW, SECRET)).toMatch(
      /^v1\.\d{10}\.[A-Za-z0-9_-]{43}$/,
    );
  });

  it("round-trips for the same username", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    expect(verifyDeviceToken(token, "an", NOW + 1000, SECRET)).toBe(true);
  });

  it("is refused for another username", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    expect(verifyDeviceToken(token, "binh", NOW, SECRET)).toBe(false);
  });

  it("is refused under another secret", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    expect(verifyDeviceToken(token, "an", NOW, `${SECRET}x`)).toBe(false);
  });

  it("expires after 180 days", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    const last = NOW + DEVICE_COOKIE_DAYS * DAY_MS;
    expect(verifyDeviceToken(token, "an", last - 2000, SECRET)).toBe(true);
    expect(verifyDeviceToken(token, "an", last + 1000, SECRET)).toBe(false);
  });

  it("refuses a tampered expiry or MAC", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    const [v, exp, mac] = token.split(".") as [string, string, string];
    const later = String(Number(exp) + 86400);
    expect(verifyDeviceToken(`${v}.${later}.${mac}`, "an", NOW, SECRET)).toBe(
      false,
    );
    const flipped = (mac[0] === "A" ? "B" : "A") + mac.slice(1);
    expect(verifyDeviceToken(`${v}.${exp}.${flipped}`, "an", NOW, SECRET)).toBe(
      false,
    );
  });

  it.each([
    undefined,
    "",
    "garbage",
    "v1.1.2",
    "v2.1800000000.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "v1.1800000000.short",
    "v1.18000000000.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  ])("refuses malformed value %j without throwing", (value) => {
    expect(verifyDeviceToken(value, "an", NOW, SECRET)).toBe(false);
  });

  it("refuses a token with trailing content", () => {
    const token = signDeviceToken("an", NOW, SECRET);
    expect(verifyDeviceToken(`${token}\n`, "an", NOW, SECRET)).toBe(false);
    expect(verifyDeviceToken(`${token}.x`, "an", NOW, SECRET)).toBe(false);
  });
});

describe("deviceCookie", () => {
  it("is __Host- and Secure in production", () => {
    expect(deviceCookie("production")).toEqual({
      name: "__Host-staff_device",
      options: {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: 180 * 24 * 60 * 60,
      },
    });
  });

  it("is plain and not Secure outside production", () => {
    for (const env of ["development", "test"]) {
      const { name, options } = deviceCookie(env);
      expect(name).toBe("staff_device");
      expect(options.secure).toBe(false);
      expect(options.sameSite).toBe("strict");
      expect(options.httpOnly).toBe(true);
    }
  });
});
