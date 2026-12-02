import { argon2Sync } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ARGON2_PARAMS,
  argon2Available,
  checkPasswordPolicy,
  hashAdminPassword,
  parseAdminHash,
  verifyAdminPassword,
} from "./admin-password-core.mjs";

const PASSWORD = "throwaway-test-password";
const SALT = "A".repeat(22);
const TAG = "B".repeat(43);
const stored = ({ m = "19456", t = "2", p = "1", salt = SALT, tag = TAG }) =>
  `argon2id.v19.m${m}.t${t}.p${p}.${salt}.${tag}`;

describe("argon2id in this Node", () => {
  // crypto.argon2 is new API. If this fails, do not change the expected value:
  // check it against RFC 9106 section 5.3.
  it("matches the RFC 9106 argon2id test vector", () => {
    const tag = argon2Sync("argon2id", {
      message: Buffer.alloc(32, 0x01),
      nonce: Buffer.alloc(16, 0x02),
      secret: Buffer.alloc(8, 0x03),
      associatedData: Buffer.alloc(12, 0x04),
      memory: 32,
      passes: 3,
      parallelism: 4,
      tagLength: 32,
    });

    expect(tag.toString("hex")).toBe(
      "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659",
    );
  });

  it("is reported as available", () => {
    expect(argon2Available()).toBe(true);
  });
});

describe("hashAdminPassword and verifyAdminPassword", () => {
  let hash;
  beforeAll(async () => {
    hash = await hashAdminPassword(PASSWORD);
  });

  it("produces a dollar-free value with the parameters for new hashes", () => {
    expect(hash).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(hash).not.toContain("$");
    expect(hash).toMatch(/^argon2id\.v19\.m19456\.t2\.p1\./);

    const parsed = parseAdminHash(hash);
    expect(parsed).toMatchObject({ memory: 19456, passes: 2, parallelism: 1 });
    expect(parsed.salt).toHaveLength(ARGON2_PARAMS.saltLength);
    expect(parsed.tag).toHaveLength(ARGON2_PARAMS.tagLength);
  });

  it("uses a new salt each time and is stable for a given salt", async () => {
    expect(await hashAdminPassword(PASSWORD)).not.toBe(hash);
    expect(await hashAdminPassword(PASSWORD, parseAdminHash(hash).salt)).toBe(
      hash,
    );
  });

  it("accepts the right password and rejects a wrong one", async () => {
    const parsed = parseAdminHash(hash);

    await expect(verifyAdminPassword(PASSWORD, parsed)).resolves.toBe(true);
    await expect(verifyAdminPassword(`${PASSWORD}x`, parsed)).resolves.toBe(
      false,
    );
    await expect(verifyAdminPassword("", parsed)).resolves.toBe(false);
  });

  it.each([
    ["NFC", "NFD"],
    ["NFD", "NFC"],
  ])("hashed as %s verifies when typed as %s", async (hashed, typed) => {
    const password = "Mật khẩu an toàn";
    expect(password.normalize("NFD")).not.toBe(password.normalize("NFC"));

    const parsed = parseAdminHash(
      await hashAdminPassword(password.normalize(hashed)),
    );

    await expect(
      verifyAdminPassword(password.normalize(typed), parsed),
    ).resolves.toBe(true);
  });
});

describe("parseAdminHash", () => {
  it.each([
    ["the lower bounds", {}],
    ["the upper bounds", { m: "65536", t: "10", p: "4" }],
  ])("accepts %s", (_name, parts) => {
    expect(parseAdminHash(stored(parts))).not.toBeNull();
  });

  it.each([
    ["m below the minimum", stored({ m: "19455" })],
    ["m above the maximum", stored({ m: "65537" })],
    ["a short m", stored({ m: "1024" })],
    ["a huge m", stored({ m: "1048576" })],
    ["t below the minimum", stored({ t: "1" })],
    ["t above the maximum", stored({ t: "11" })],
    ["p below the minimum", stored({ p: "0" })],
    ["p above the maximum", stored({ p: "8" })],
    ["a short salt", stored({ salt: SALT.slice(1) })],
    ["a long salt", stored({ salt: `${SALT}A` })],
    ["a short tag", stored({ tag: TAG.slice(1) })],
    ["a long tag", stored({ tag: `${TAG}B` })],
    ["non-base64url characters", stored({ salt: `+/${SALT.slice(2)}` })],
    ["trailing junk", `${stored({})}.x`],
    ["a trailing newline", `${stored({})}\n`],
    ["leading space", ` ${stored({})}`],
    ["quotes", `"${stored({})}"`],
    ["another algorithm", stored({}).replace("argon2id", "argon2i")],
    ["another version", stored({}).replace("v19", "v16")],
    ["the PHC $ form", `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${TAG}`],
    ["an empty string", ""],
    ["undefined", undefined],
    ["a number", 19456],
  ])("rejects %s", (_name, value) => {
    expect(parseAdminHash(value)).toBeNull();
  });
});

describe("checkPasswordPolicy", () => {
  const varied = (length) => "abcdefgh".repeat(20).slice(0, length);

  it.each([
    [11, "too_short"],
    [12, null],
    [128, null],
    [129, "too_long"],
  ])("%i characters -> %s", (length, expected) => {
    expect(checkPasswordPolicy(varied(length))).toBe(expected);
  });

  it.each(["aaaaaaaaaaaa", "abababababab", "abcdeabcdeabcde"])(
    "%s -> too_simple",
    (password) => {
      expect(checkPasswordPolicy(password)).toBe("too_simple");
    },
  );

  it("accepts six distinct characters", () => {
    expect(checkPasswordPolicy("abcdefabcdef")).toBeNull();
  });

  it("checks length before simplicity", () => {
    expect(checkPasswordPolicy("aaa")).toBe("too_short");
    expect(checkPasswordPolicy("a".repeat(129))).toBe("too_long");
  });

  it("counts distinct characters after NFC", () => {
    const decomposed = "ậậậậậậậậậậậậ".normalize("NFD");
    expect(checkPasswordPolicy(decomposed)).toBe("too_simple");
    const mixed = "ạăâêôơưđáàảãạ";
    expect(checkPasswordPolicy(mixed.normalize("NFD"))).toBe(
      checkPasswordPolicy(mixed.normalize("NFC")),
    );
  });

  it("counts the NFC length", () => {
    // 11 composed characters, 33 code units when decomposed.
    const decomposed = "ậ".repeat(11).normalize("NFD");
    expect(decomposed.length).toBeGreaterThan(12);

    expect(checkPasswordPolicy(decomposed)).toBe("too_short");
  });
});
