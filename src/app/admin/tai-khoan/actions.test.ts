import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CREATE_ACCOUNT_INITIAL_STATE } from "@/lib/staff";
import { createStaffAccount } from "@/server/admin/accounts-repo";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import { hashAdminPassword } from "@/server/admin/password";
import { generateTempPassword } from "@/server/admin/temp-password";
import { createAccountAction } from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({
  createStaffAccount: vi.fn(),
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
