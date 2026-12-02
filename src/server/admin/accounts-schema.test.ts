import { describe, expect, it } from "vitest";
import {
  isAccountId,
  readAccountEditForm,
  readAccountTargetForm,
  readChangePasswordForm,
  readCreateAccountForm,
} from "./accounts-schema";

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

const FORM_ERROR = "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.";
const USERNAME_ERROR =
  "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.";
const NAME_ERROR = "Nhập tên hiển thị (tối đa 60 ký tự).";
const ID = "123e4567-e89b-42d3-a456-426614174000";

describe("isAccountId", () => {
  it("accepts a uuid only", () => {
    expect(isAccountId(ID)).toBe(true);
    for (const bad of ["", "abc", ID + "x", "1; drop table", "../etc"]) {
      expect(isAccountId(bad)).toBe(false);
    }
  });
});

describe("readCreateAccountForm", () => {
  const GOOD_CREATE = {
    username: " Tho.An ",
    displayName: "  Thợ   An ",
    role: "technician",
  };

  it("normalises the username and cleans the display name", () => {
    expect(readCreateAccountForm(form(GOOD_CREATE))).toEqual({
      ok: true,
      data: { username: "tho.an", displayName: "Thợ An", role: "technician" },
    });
  });

  it("accepts each role and refuses others", () => {
    for (const role of ["admin", "collaborator", "technician"]) {
      expect(readCreateAccountForm(form({ ...GOOD_CREATE, role })).ok).toBe(
        true,
      );
    }
    for (const role of ["", "owner", "Admin", "technician "]) {
      expect(readCreateAccountForm(form({ ...GOOD_CREATE, role }))).toEqual({
        ok: false,
        fieldErrors: { role: FORM_ERROR },
        values: { username: " Tho.An ", displayName: "  Thợ   An ", role },
      });
    }
  });

  it.each(["ab", "a".repeat(33), "Thợ An", "an an", "an@x", ""])(
    "refuses the username %j",
    (username) => {
      const result = readCreateAccountForm(form({ ...GOOD_CREATE, username }));
      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { username: USERNAME_ERROR },
      });
    },
  );

  it("refuses an empty, control-only or over-long display name", () => {
    for (const displayName of ["", "   ", "\u0000‮", "x".repeat(61)]) {
      expect(
        readCreateAccountForm(form({ ...GOOD_CREATE, displayName })),
      ).toMatchObject({ ok: false, fieldErrors: { displayName: NAME_ERROR } });
    }
    expect(
      readCreateAccountForm(
        form({ ...GOOD_CREATE, displayName: "x".repeat(60) }),
      ).ok,
    ).toBe(true);
  });

  it("refuses over-long raw input and bounds the echoed values", () => {
    const huge = "a".repeat(5000);
    const result = readCreateAccountForm(
      form({ username: huge, displayName: huge, role: huge }),
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: {
        username: USERNAME_ERROR,
        displayName: NAME_ERROR,
        role: FORM_ERROR,
      },
    });
    if (result.ok) throw new Error("unreachable");
    expect(result.values.username.length).toBeLessThanOrEqual(64);
    expect(result.values.displayName.length).toBeLessThanOrEqual(120);
    expect(result.values.role.length).toBeLessThanOrEqual(32);
  });

  it("reports every field and treats missing fields and files as empty", () => {
    expect(
      readCreateAccountForm(form({ username: new File(["x"], "x.txt") })),
    ).toEqual({
      ok: false,
      fieldErrors: {
        username: USERNAME_ERROR,
        displayName: NAME_ERROR,
        role: FORM_ERROR,
      },
      values: { username: "", displayName: "", role: "" },
    });
  });
});

describe("readAccountEditForm", () => {
  const GOOD_EDIT = { id: ID, displayName: " Lan  Anh ", role: "collaborator" };

  it("returns the id, the cleaned name and the role", () => {
    expect(readAccountEditForm(form(GOOD_EDIT))).toEqual({
      ok: true,
      data: { id: ID, displayName: "Lan Anh", role: "collaborator" },
    });
  });

  it("refuses a bad id as a form error, without reading a username", () => {
    expect(
      readAccountEditForm(form({ ...GOOD_EDIT, id: "nope", username: "x" })),
    ).toEqual({
      ok: false,
      fieldErrors: { form: FORM_ERROR },
      values: { username: "", displayName: " Lan  Anh ", role: "collaborator" },
    });
  });

  it("refuses a bad name or role per field", () => {
    expect(
      readAccountEditForm(form({ ...GOOD_EDIT, displayName: "", role: "x" })),
    ).toMatchObject({
      ok: false,
      fieldErrors: { displayName: NAME_ERROR, role: FORM_ERROR },
    });
  });
});

describe("readAccountTargetForm", () => {
  it("requires a uuid id and confirm = yes", () => {
    expect(readAccountTargetForm(form({ id: ID, confirm: "yes" }))).toEqual({
      ok: true,
      data: { id: ID },
    });
    const bad: Record<string, string>[] = [
      { id: ID },
      { id: ID, confirm: "" },
      { id: ID, confirm: "YES" },
      { id: ID, confirm: "on" },
      { id: "x", confirm: "yes" },
      { confirm: "yes" },
    ];
    for (const fields of bad) {
      expect(readAccountTargetForm(form(fields))).toEqual({ ok: false });
    }
  });

  it("reads disabled = 1 or 0 for the disable form and refuses anything else", () => {
    const base = { id: ID, confirm: "yes" };
    expect(readAccountTargetForm(form({ ...base, disabled: "1" }))).toEqual({
      ok: true,
      data: { id: ID, disabled: true },
    });
    expect(readAccountTargetForm(form({ ...base, disabled: "0" }))).toEqual({
      ok: true,
      data: { id: ID, disabled: false },
    });
    for (const disabled of ["", "true", "2", "yes"]) {
      expect(readAccountTargetForm(form({ ...base, disabled }))).toEqual({
        ok: false,
      });
    }
  });
});
