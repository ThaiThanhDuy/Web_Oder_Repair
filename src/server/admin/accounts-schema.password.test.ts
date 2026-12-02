import { describe, expect, it } from "vitest";
import { readChangePasswordForm } from "./accounts-schema";

// Boundaries of the own-password form: the policy applies to the NEW password
// only, after NFC; the raw 512 cap is checked before any normalisation.
const CURRENT = "old password 1";
const NEXT_ERROR =
  "Mật khẩu mới phải dài 12–128 ký tự và có ít nhất 6 ký tự khác nhau.";

function read(fields: { current?: string; next: string; repeat?: string }) {
  const fd = new FormData();
  fd.set("current", fields.current ?? CURRENT);
  fd.set("next", fields.next);
  fd.set("repeat", fields.repeat ?? fields.next);
  return readChangePasswordForm(fd);
}

const made = (n: number, distinct = 8) =>
  Array.from({ length: n }, (_, i) => "abcdefghij"[i % distinct]).join("");

describe("readChangePasswordForm password bounds", () => {
  it.each([
    [11, false],
    [12, true],
    [128, true],
    [129, false],
  ])("a new password of %i characters -> ok: %s", (length, ok) => {
    const result = read({ next: made(length) });
    expect(result.ok).toBe(ok);
    if (!result.ok) expect(result.fieldErrors).toEqual({ next: NEXT_ERROR });
  });

  it.each([
    [5, false],
    [6, true],
  ])("12 characters with %i different ones -> ok: %s", (distinct, ok) => {
    expect(read({ next: made(12, distinct) }).ok).toBe(ok);
  });

  it("keeps spaces: ten letters and two trailing spaces are twelve characters", () => {
    const next = "abcdefghij  ";
    expect(read({ next })).toEqual({
      ok: true,
      data: { current: CURRENT, next },
    });
  });

  it("accepts 128 composed letters sent decomposed, and refuses 129", () => {
    const composed = "ạẹịọụỵ".repeat(22).slice(0, 128);
    expect(read({ next: composed.normalize("NFD"), repeat: composed }).ok).toBe(
      true,
    );
    expect(read({ next: `${composed}ạ` }).ok).toBe(false);
  });

  it("refuses five composed letters even though their NFD form has six code points", () => {
    const next = "ạẹịọụ".repeat(3);
    expect(read({ next: next.normalize("NFD"), repeat: next })).toEqual({
      ok: false,
      fieldErrors: { next: NEXT_ERROR },
    });
  });

  it("returns the password as typed, not normalised", () => {
    const next = "ạẹịọụỵ".repeat(2).normalize("NFD");
    const result = read({ next });
    expect(result.ok && result.data.next).toBe(next);
  });
});

describe("readChangePasswordForm raw cap and current password", () => {
  it("lets the new password through the cap at 512 raw characters only to the policy", () => {
    // 512 raw characters pass the cap but fail the 128 maximum.
    expect(read({ next: made(512) })).toEqual({
      ok: false,
      fieldErrors: { next: NEXT_ERROR },
    });
  });

  it("refuses 513 raw characters in the new password and the repeat, without normalising", () => {
    const huge = made(513);
    const result = read({ next: huge });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(huge);
    expect(read({ next: made(20), repeat: huge })).toEqual({
      ok: false,
      fieldErrors: { repeat: "Hai mật khẩu mới không khớp." },
    });
  });

  it("does not hold the current password to the new policy: an old short one is fine", () => {
    const result = read({ current: "x", next: made(12) });
    expect(result.ok).toBe(true);
  });

  it("accepts a current password of exactly 512 and refuses 513", () => {
    expect(read({ current: made(512), next: made(12) }).ok).toBe(true);
    expect(read({ current: made(513), next: made(12) })).toEqual({
      ok: false,
      fieldErrors: { current: "Nhập mật khẩu hiện tại." },
    });
  });

  it("allows a new password that differs from the current only in case", () => {
    expect(read({ current: "Password-One-1", next: "password-one-1" }).ok).toBe(
      true,
    );
  });

  it("accepts a repeat that is the same text in the other Unicode form", () => {
    const next = "ạẹịọụỵ".repeat(2);
    expect(read({ next, repeat: next.normalize("NFD") }).ok).toBe(true);
  });

  it("reports the policy error, not the same-password error, when both apply", () => {
    expect(read({ current: "short", next: "short" })).toEqual({
      ok: false,
      fieldErrors: { next: NEXT_ERROR },
    });
  });
});
