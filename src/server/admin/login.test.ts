import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMBINED,
  PASSWORD,
  TOKEN,
  NOW,
  attempt,
  makeDeps,
  rejected,
  resetVerify,
  verify,
} from "./login.test-helpers";
import { processLogin } from "./login";

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  resetVerify();
});

afterEach(() => vi.restoreAllMocks());

describe("processLogin", () => {
  it("returns a new token for the right credentials", async () => {
    await expect(attempt(makeDeps())).resolves.toEqual({
      ok: true,
      token: TOKEN,
    });
    expect(verify).toHaveBeenCalledWith(PASSWORD, expect.anything());
  });

  it("is unavailable without a configured admin", async () => {
    const result = await attempt(makeDeps({ config: { configured: false } }));

    expect(result).toEqual(rejected("unavailable"));
    expect(verify).not.toHaveBeenCalled();
  });

  it("rejects empty or non-text fields without hashing or recording", async () => {
    const deps = makeDeps();
    const record = vi.spyOn(deps.limiters.ip, "record");
    const files = new FormData();
    files.set("username", new Blob(["chucuahang"]));
    files.set("password", new Blob([PASSWORD]));

    await expect(attempt(deps, { username: "   " })).resolves.toEqual(
      rejected("invalid_credentials", ""),
    );
    await expect(attempt(deps, { password: "" })).resolves.toEqual(
      rejected("invalid_credentials"),
    );
    await expect(
      processLogin(files, { nowMs: NOW, clientIp: null }, deps),
    ).resolves.toEqual(rejected("invalid_credentials", ""));
    expect(verify).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("still verifies the password for a wrong username", async () => {
    const result = await attempt(makeDeps(), { username: "someone" });

    expect(result).toEqual(rejected("invalid_credentials", "someone"));
    expect(verify).toHaveBeenCalledOnce();
  });

  it("gives the same answer for a wrong password", async () => {
    await expect(
      attempt(makeDeps(), { password: "wrong password 1" }),
    ).resolves.toEqual(rejected("invalid_credentials"));
  });

  it("ignores case and outer spaces of the username", async () => {
    await expect(
      attempt(makeDeps(), { username: "  ChuCuaHang " }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("does not trim the password", async () => {
    await expect(
      attempt(makeDeps(), { password: ` ${PASSWORD} ` }),
    ).resolves.toEqual(rejected("invalid_credentials"));
  });

  it("never puts the password in the state or the log", async () => {
    const secret = "never-echo-this-secret";
    const deps = makeDeps();
    const results = [];
    for (let i = 0; i < 11; i += 1) {
      results.push(await attempt(deps, { password: secret }));
    }
    results.push(
      await attempt(makeDeps({ config: { configured: false } }), {
        password: secret,
      }),
    );

    expect(JSON.stringify(results)).not.toContain(secret);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
  });
});

describe("processLogin length limits", () => {
  async function expectRefusedAndRecorded(
    fields: { username?: string; password?: string },
    echoed = "chucuahang",
  ) {
    const deps = makeDeps();
    const ip = vi.spyOn(deps.limiters.ip, "record");
    const global = vi.spyOn(deps.limiters.global, "record");

    await expect(attempt(deps, fields)).resolves.toEqual(
      rejected("invalid_credentials", echoed),
    );
    expect(verify).not.toHaveBeenCalled();
    expect(ip).toHaveBeenCalledOnce();
    expect(global).toHaveBeenCalledOnce();
  }

  it("verifies a password of 128 characters and refuses 129", async () => {
    await attempt(makeDeps(), { password: "a".repeat(128) });
    expect(verify).toHaveBeenCalledOnce();
    verify.mockClear();

    await expectRefusedAndRecorded({ password: "a".repeat(129) });
  });

  it("measures a decomposed password after NFC", async () => {
    const composed = COMBINED.repeat(128);
    const decomposed = composed.normalize("NFD");
    expect(decomposed).toHaveLength(384);
    verify.mockImplementation(
      async (password) => password.normalize("NFC") === composed,
    );

    await expect(
      attempt(makeDeps(), { password: decomposed }),
    ).resolves.toMatchObject({ ok: true });
    // Normalising is left to the verifier.
    expect(verify).toHaveBeenCalledWith(decomposed, expect.anything());
  });

  it("refuses a decomposed password that is too long after NFC", async () => {
    await expectRefusedAndRecorded({
      password: COMBINED.repeat(129).normalize("NFD"),
    });
  });

  it("allows the widest decomposition up to the raw cap", async () => {
    // U+1F82 decomposes into 4 code units, the maximum under NFD.
    const widest = "ᾂ".repeat(128).normalize("NFD");
    expect(widest).toHaveLength(512);

    await attempt(makeDeps(), { password: widest });
    expect(verify).toHaveBeenCalledOnce();
  });

  it("refuses huge input without normalising it", async () => {
    const normalize = vi.spyOn(String.prototype, "normalize");

    await expectRefusedAndRecorded({ password: "a".repeat(513) });
    expect(normalize.mock.contexts).toEqual(["chucuahang"]);
    normalize.mockClear();

    const username = "u".repeat(257);
    await expectRefusedAndRecorded({ username }, "u".repeat(64));
    expect(normalize).not.toHaveBeenCalled();
  });

  it("measures the trimmed username after NFC", async () => {
    // 64 characters composed, 192 decomposed: within the limit, so verified.
    const username = ` ${COMBINED.repeat(64).normalize("NFD")} `;

    await attempt(makeDeps(), { username });
    expect(verify).toHaveBeenCalledOnce();
  });

  it("refuses a 65-character username and echoes only 64", async () => {
    await expectRefusedAndRecorded(
      { username: "u".repeat(65) },
      "u".repeat(64),
    );
  });

  it("accepts a configured username however much space surrounds it", async () => {
    await expect(
      attempt(makeDeps(), { username: `${" ".repeat(300)}chucuahang` }),
    ).resolves.toMatchObject({ ok: true });
  });
});
