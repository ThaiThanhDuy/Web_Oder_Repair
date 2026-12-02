import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_EDIT_INITIAL_STATE,
  CREATE_ACCOUNT_INITIAL_STATE,
  DISABLE_INITIAL_STATE,
  RESET_PASSWORD_INITIAL_STATE,
} from "@/lib/staff";
import {
  resetAccountPassword,
  setAccountDisabled,
  updateStaffAccount,
} from "@/server/admin/account-admin-repo";
import { createStaffAccount } from "@/server/admin/accounts-repo";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import { hashAdminPassword } from "@/server/admin/password";
import { generateTempPassword } from "@/server/admin/temp-password";
import {
  createAccountAction,
  resetPasswordAction,
  setDisabledAction,
  updateAccountAction,
} from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({
  createStaffAccount: vi.fn(),
}));
vi.mock("@/server/admin/account-admin-repo", () => ({
  resetAccountPassword: vi.fn(),
  setAccountDisabled: vi.fn(),
  updateStaffAccount: vi.fn(),
}));
vi.mock("@/server/admin/password", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/password")>()),
  hashAdminPassword: vi.fn(),
}));
vi.mock("@/server/admin/temp-password", () => ({
  generateTempPassword: vi.fn(),
}));

const TEMP = "k7mq-x2hd-p9wt-c4nr";
const HASH = "argon2-hash-of-temp";

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = {
    username: " Tho.An ",
    displayName: "Thợ An",
    role: "technician",
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const submit = (fd = form()) =>
  createAccountAction(CREATE_ACCOUNT_INITIAL_STATE, fd);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(requireAdmin).mockResolvedValue(TEST_SESSION);
  vi.mocked(generateTempPassword).mockReturnValue(TEMP);
  vi.mocked(hashAdminPassword).mockResolvedValue(HASH);
  vi.mocked(createStaffAccount).mockResolvedValue({ ok: true, id: "new" });
});

describe("createAccountAction", () => {
  it("hashes the generated password, stores only the hash and returns the plain one once", async () => {
    const state = await submit();

    expect(state).toEqual({
      status: "created",
      username: "tho.an",
      tempPassword: TEMP,
    });
    expect(hashAdminPassword).toHaveBeenCalledExactlyOnceWith(TEMP);
    expect(createStaffAccount).toHaveBeenCalledExactlyOnceWith({
      username: "tho.an",
      displayName: "Thợ An",
      role: "technician",
      passwordHash: HASH,
    });
    expect(
      JSON.stringify(vi.mocked(createStaffAccount).mock.calls),
    ).not.toContain(TEMP);
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it.each(["collaborator", "technician"] as const)(
    "answers not_found for a %s without reading the form or touching the repo",
    async (role) => {
      vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role });

      const state = await submit();

      expect(state).toEqual({
        status: "not_found",
        values: { username: "", displayName: "", role: "" },
      });
      expect(generateTempPassword).not.toHaveBeenCalled();
      expect(hashAdminPassword).not.toHaveBeenCalled();
      expect(createStaffAccount).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("sends invalid input back with the values and no repo call", async () => {
    const state = await submit(form({ username: "Bad Name", role: "boss" }));

    expect(state).toMatchObject({
      status: "invalid",
      fieldErrors: { username: expect.any(String), role: expect.any(String) },
      values: { displayName: "Thợ An", role: "boss" },
    });
    expect(createStaffAccount).not.toHaveBeenCalled();
    expect(hashAdminPassword).not.toHaveBeenCalled();
  });

  it("reports a taken username on the field and keeps the input", async () => {
    vi.mocked(createStaffAccount).mockResolvedValue({
      ok: false,
      reason: "username_taken",
    });

    const state = await submit();

    expect(state).toEqual({
      status: "invalid",
      fieldErrors: { username: "Tên đăng nhập này đã có người dùng." },
      values: { username: "tho.an", displayName: "Thợ An", role: "technician" },
    });
    expect(JSON.stringify(state)).not.toContain(TEMP);
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("returns server_error and logs fixed text only when the repo throws", async () => {
    vi.mocked(createStaffAccount).mockRejectedValue(
      new Error(`boom ${TEMP} ${HASH}`),
    );

    const state = await submit();

    expect(state).toEqual({
      status: "server_error",
      values: { username: "tho.an", displayName: "Thợ An", role: "technician" },
    });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "admin: create account failed",
    );
    expect(JSON.stringify(state)).not.toContain(TEMP);
  });

  it("returns server_error when hashing fails, without a repo call", async () => {
    vi.mocked(hashAdminPassword).mockRejectedValue(new Error(TEMP));

    await expect(submit()).resolves.toMatchObject({ status: "server_error" });
    expect(createStaffAccount).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "admin: create account failed",
    );
  });
});

const TARGET = "22222222-2222-4222-8222-222222222222";

function fields(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [name, value] of Object.entries(values)) fd.set(name, value);
  return fd;
}

const editForm = (overrides: Record<string, string> = {}) =>
  fields({
    id: TARGET,
    displayName: " Thợ  An ",
    role: "technician",
    ...overrides,
  });
const resetForm = (overrides: Record<string, string> = {}) =>
  fields({ id: TARGET, confirm: "yes", ...overrides });
const disableForm = (overrides: Record<string, string> = {}) =>
  fields({ id: TARGET, confirm: "yes", disabled: "1", ...overrides });

const denied = ["collaborator", "technician"] as const;

describe("updateAccountAction", () => {
  const run = (fd = editForm()) =>
    updateAccountAction(ACCOUNT_EDIT_INITIAL_STATE, fd);

  it("passes the cleaned input and the actor id to the repo", async () => {
    vi.mocked(updateStaffAccount).mockResolvedValue("saved");

    await expect(run()).resolves.toEqual({ status: "saved" });

    expect(updateStaffAccount).toHaveBeenCalledExactlyOnceWith(
      { id: TARGET, displayName: "Thợ An", role: "technician" },
      TEST_SESSION.accountId,
    );
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it.each(["unchanged", "not_found", "self", "last_admin"] as const)(
    "returns the repo outcome %s",
    async (outcome) => {
      vi.mocked(updateStaffAccount).mockResolvedValue(outcome);

      await expect(run()).resolves.toEqual({ status: outcome });
      expect(revalidatePath).toHaveBeenCalled();
    },
  );

  it.each(denied)("answers not_found for a %s with no repo call", async (r) => {
    vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role: r });

    await expect(run()).resolves.toEqual({ status: "not_found" });
    expect(updateStaffAccount).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("sends invalid input back with the values and no repo call", async () => {
    const state = await run(editForm({ id: "nope", role: "boss" }));

    expect(state).toMatchObject({
      status: "invalid",
      fieldErrors: { form: expect.any(String), role: expect.any(String) },
      values: { role: "boss" },
    });
    expect(updateStaffAccount).not.toHaveBeenCalled();
  });

  it("returns server_error and logs fixed text when the repo throws", async () => {
    vi.mocked(updateStaffAccount).mockRejectedValue(new Error("boom"));

    await expect(run()).resolves.toMatchObject({
      status: "server_error",
      values: { displayName: "Thợ An", role: "technician" },
    });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "admin: update account failed",
    );
  });
});

describe("resetPasswordAction", () => {
  const run = (fd = resetForm()) =>
    resetPasswordAction(RESET_PASSWORD_INITIAL_STATE, fd);

  beforeEach(() => {
    vi.mocked(resetAccountPassword).mockResolvedValue("saved");
  });

  it("hashes the generated password, stores only the hash, shows the plain one once", async () => {
    const state = await run();

    expect(state).toEqual({ status: "reset", tempPassword: TEMP });
    expect(hashAdminPassword).toHaveBeenCalledExactlyOnceWith(TEMP);
    expect(resetAccountPassword).toHaveBeenCalledExactlyOnceWith(
      { id: TARGET, passwordHash: HASH },
      TEST_SESSION.accountId,
    );
    expect(
      JSON.stringify(vi.mocked(resetAccountPassword).mock.calls),
    ).not.toContain(TEMP);
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it.each(["self", "not_found"] as const)(
    "returns %s without a password",
    async (outcome) => {
      vi.mocked(resetAccountPassword).mockResolvedValue(outcome);

      const state = await run();

      expect(state).toEqual({ status: outcome });
      expect(JSON.stringify(state)).not.toContain(TEMP);
    },
  );

  it.each(denied)("answers not_found for a %s with no hashing", async (r) => {
    vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role: r });

    await expect(run()).resolves.toEqual({ status: "not_found" });
    expect(generateTempPassword).not.toHaveBeenCalled();
    expect(hashAdminPassword).not.toHaveBeenCalled();
    expect(resetAccountPassword).not.toHaveBeenCalled();
  });

  it.each([
    ["no confirmation", resetForm({ confirm: "" })],
    ["a bad id", resetForm({ id: "nope" })],
    ["a stray disabled field", resetForm({ disabled: "1" })],
    ["an empty post", new FormData()],
  ])("is invalid with %s and writes nothing", async (_n, fd) => {
    await expect(run(fd)).resolves.toEqual({ status: "invalid" });
    expect(hashAdminPassword).not.toHaveBeenCalled();
    expect(resetAccountPassword).not.toHaveBeenCalled();
  });

  it("logs fixed text only when the repo throws", async () => {
    vi.mocked(resetAccountPassword).mockRejectedValue(
      new Error(`boom ${TEMP} ${HASH}`),
    );

    const state = await run();

    expect(state).toEqual({ status: "server_error" });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "admin: reset password failed",
    );
  });

  it("returns server_error when hashing fails, without a repo call", async () => {
    vi.mocked(hashAdminPassword).mockRejectedValue(new Error(TEMP));

    await expect(run()).resolves.toEqual({ status: "server_error" });
    expect(resetAccountPassword).not.toHaveBeenCalled();
  });
});

describe("setDisabledAction", () => {
  const run = (fd = disableForm()) =>
    setDisabledAction(DISABLE_INITIAL_STATE, fd);

  it.each([
    ["1", true],
    ["0", false],
  ])("disabled=%s calls the repo with %s", async (value, disabled) => {
    vi.mocked(setAccountDisabled).mockResolvedValue("saved");

    await expect(run(disableForm({ disabled: value }))).resolves.toEqual({
      status: "saved",
    });

    expect(setAccountDisabled).toHaveBeenCalledExactlyOnceWith(
      { id: TARGET, disabled },
      TEST_SESSION.accountId,
    );
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it.each(["unchanged", "not_found", "self", "last_admin"] as const)(
    "returns the repo outcome %s",
    async (outcome) => {
      vi.mocked(setAccountDisabled).mockResolvedValue(outcome);

      await expect(run()).resolves.toEqual({ status: outcome });
    },
  );

  it.each(denied)("answers not_found for a %s with no repo call", async (r) => {
    vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role: r });

    await expect(run()).resolves.toEqual({ status: "not_found" });
    expect(setAccountDisabled).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["no confirmation", disableForm({ confirm: "no" })],
    ["a bad id", disableForm({ id: "nope" })],
    ["no disabled field", resetForm()],
    ["a junk disabled field", disableForm({ disabled: "true" })],
  ])("is invalid with %s and writes nothing", async (_n, fd) => {
    await expect(run(fd)).resolves.toEqual({ status: "invalid" });
    expect(setAccountDisabled).not.toHaveBeenCalled();
  });

  it("returns server_error and logs fixed text when the repo throws", async () => {
    vi.mocked(setAccountDisabled).mockRejectedValue(new Error("boom"));

    await expect(run()).resolves.toEqual({ status: "server_error" });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "admin: set disabled failed",
    );
  });
});
