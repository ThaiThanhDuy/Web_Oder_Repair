import { describe, expect, it } from "vitest";
import { readChangePasswordForm } from "./accounts-schema";

const GOOD = {
  current: "old password 1",
  next: "new password 2",
  repeat: "new password 2",
};

function form(fields: Record<string, string | File> = GOOD): FormData {
  const fd = new FormData();
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const NEXT_POLICY =
  "Mật khẩu mới phải dài 12–128 ký tự và có ít nhất 6 ký tự khác nhau.";

describe("readChangePasswordForm", () => {
  it("returns the current and the new password as typed", () => {
    expect(readChangePasswordForm(form())).toEqual({
      ok: true,
      data: { current: "old password 1", next: "new password 2" },
    });
  });

  it("does not trim: spaces belong to the password", () => {
    const next = "  new password 2  ";
    expect(
      readChangePasswordForm(form({ ...GOOD, next, repeat: next })),
    ).toEqual({ ok: true, data: { current: GOOD.current, next } });
  });

  it("asks for the current password when it is empty or missing", () => {
    const missing = form();
    missing.delete("current");
    for (const fd of [form({ ...GOOD, current: "" }), missing]) {
      expect(readChangePasswordForm(fd)).toEqual({
        ok: false,
        fieldErrors: { current: "Nhập mật khẩu hiện tại." },
      });
    }
  });

  it("treats a file as an empty string", () => {
    const fd = form({ ...GOOD, current: new File(["x"], "x.txt") });
    expect(readChangePasswordForm(fd)).toMatchObject({
      ok: false,
      fieldErrors: { current: "Nhập mật khẩu hiện tại." },
    });
  });

  it.each([
    ["too short", "short pw"],
    ["too long", "a1b2c3".repeat(30)],
    ["too simple", "abababababab"],
  ])("refuses a new password that is %s", (_name, next) => {
    expect(
      readChangePasswordForm(form({ ...GOOD, next, repeat: next })),
    ).toEqual({ ok: false, fieldErrors: { next: NEXT_POLICY } });
  });

  it("counts the length after NFC", () => {
    // 12 composed letters, sent decomposed (24 code units).
    const composed = "ệăâêôơưđạộẹị";
    const next = composed.normalize("NFD");
    expect(next.length).toBeGreaterThan(composed.length);
    expect(
      readChangePasswordForm(form({ ...GOOD, next, repeat: composed })).ok,
    ).toBe(true);
  });

  it("refuses a new password equal to the current one, in either Unicode form", () => {
    const same = "new password 2";
    expect(
      readChangePasswordForm(form({ current: same, next: same, repeat: same })),
    ).toEqual({
      ok: false,
      fieldErrors: { next: "Mật khẩu mới phải khác mật khẩu hiện tại." },
    });
    const composed = "mật khẩu tiếng việt";
    expect(
      readChangePasswordForm(
        form({
          current: composed,
          next: composed.normalize("NFD"),
          repeat: composed,
        }),
      ),
    ).toMatchObject({
      ok: false,
      fieldErrors: { next: "Mật khẩu mới phải khác mật khẩu hiện tại." },
    });
  });

  it("refuses a repeat that does not match", () => {
    expect(
      readChangePasswordForm(form({ ...GOOD, repeat: "new password 3" })),
    ).toEqual({
      ok: false,
      fieldErrors: { repeat: "Hai mật khẩu mới không khớp." },
    });
  });

  it("reports every problem at once", () => {
    expect(
      readChangePasswordForm(form({ current: "", next: "short", repeat: "x" })),
    ).toEqual({
      ok: false,
      fieldErrors: {
        current: "Nhập mật khẩu hiện tại.",
        next: NEXT_POLICY,
        repeat: "Hai mật khẩu mới không khớp.",
      },
    });
  });

  it("refuses over-long raw input without echoing it", () => {
    const huge = "ab".repeat(300);
    const result = readChangePasswordForm(
      form({ current: huge, next: huge, repeat: huge }),
    );
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(huge);
  });

  it("never puts a password in the error result", () => {
    const result = readChangePasswordForm(
      form({ current: "secret-current", next: "short", repeat: "other" }),
    );
    expect(JSON.stringify(result)).not.toMatch(/secret-current|short"|other/);
  });
});
