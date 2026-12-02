import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSIGN_INITIAL_STATE, UPDATE_INITIAL_STATE } from "@/lib/admin";
import { PROGRESS_INITIAL_STATE } from "@/lib/staff";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import {
  assignRequest,
  updateJobProgress,
  updateRepairRequest,
} from "@/server/admin/requests-write-repo";
import {
  assignRequestAction,
  progressAction,
  updateRequestAction,
} from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/server/admin/requests-write-repo", () => ({
  assignRequest: vi.fn(),
  updateJobProgress: vi.fn(),
  updateRepairRequest: vi.fn(),
}));

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const VERSION = "2026-11-30T07:05:00.123456Z";

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = {
    id: ID,
    status: "contacted",
    note: "  Hẹn 9h\r\nmang thang  ",
    version: VERSION,
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const submit = (fd = form()) => updateRequestAction(UPDATE_INITIAL_STATE, fd);
const VALUES = { status: "contacted", note: "Hẹn 9h\nmang thang" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(TEST_SESSION);
  vi.mocked(updateRepairRequest).mockResolvedValue("saved");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("updateRequestAction", () => {
  it("checks the session before writing", async () => {
    await submit();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(updateRepairRequest));
  });

  it("does nothing without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(submit()).rejects.toThrow("redirect:login");

    expect(updateRepairRequest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("saves the normalised form", async () => {
    await submit();

    expect(updateRepairRequest).toHaveBeenCalledExactlyOnceWith(
      {
        id: ID,
        status: "contacted",
        adminNote: VALUES.note,
        version: VERSION,
      },
      { scope: { kind: "all" }, actorId: TEST_SESSION.accountId },
    );
  });

  it.each(["technician"] as const)(
    "answers not_found for a %s without reading the form or writing",
    async (role) => {
      vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role });

      await expect(submit()).resolves.toEqual({ status: "not_found" });

      expect(updateRepairRequest).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("lets a collaborator save", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({
      ...TEST_SESSION,
      role: "collaborator",
    });

    await expect(submit()).resolves.toEqual({ status: "saved" });
  });

  it.each([
    ["bad id", { id: "nope" }],
    ["bad status", { status: "paid" }],
    ["bad version", { version: "yesterday" }],
  ])("rejects a %s without a repository call", async (_name, overrides) => {
    const state = await submit(form(overrides));

    expect(state).toMatchObject({
      status: "invalid",
      fieldErrors: {
        form: "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.",
      },
    });
    expect(updateRepairRequest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a note that is too long and echoes it", async () => {
    const note = "a".repeat(2001);

    await expect(submit(form({ note }))).resolves.toEqual({
      status: "invalid",
      fieldErrors: { note: "Ghi chú tối đa 2000 ký tự." },
      values: { status: "contacted", note },
    });
    expect(updateRepairRequest).not.toHaveBeenCalled();
  });

  it.each(["saved", "unchanged", "not_found"] as const)(
    "reports %s and refreshes the admin pages",
    async (outcome) => {
      vi.mocked(updateRepairRequest).mockResolvedValue(outcome);

      await expect(submit()).resolves.toEqual({ status: outcome });

      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
        "/admin",
        "layout",
      );
    },
  );

  it("keeps the input on a conflict and refreshes the page", async () => {
    vi.mocked(updateRepairRequest).mockResolvedValue("conflict");

    await expect(submit()).resolves.toEqual({
      status: "conflict",
      values: VALUES,
    });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/admin", "layout");
  });

  it("keeps an emptied note on a conflict", async () => {
    vi.mocked(updateRepairRequest).mockResolvedValue("conflict");

    await expect(submit(form({ note: "  " }))).resolves.toEqual({
      status: "conflict",
      values: { status: "contacted", note: "" },
    });
  });

  it("keeps the input on a server error and logs a fixed line only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(updateRepairRequest).mockRejectedValue(
      new Error(`query failed: ${VALUES.note}`),
    );

    await expect(submit()).resolves.toEqual({
      status: "server_error",
      values: VALUES,
    });
    expect(log.mock.calls).toEqual([["admin: update failed"]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

const TECH = "22222222-2222-4222-8222-222222222222";

function assignForm(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = { id: ID, assignee: TECH, version: VERSION, ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const assign = (fd = assignForm()) =>
  assignRequestAction(ASSIGN_INITIAL_STATE, fd);

describe("assignRequestAction", () => {
  beforeEach(() => {
    vi.mocked(assignRequest).mockResolvedValue("saved");
  });

  it("checks the session before writing", async () => {
    await assign();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(assignRequest));
  });

  it("does nothing without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(assign()).rejects.toThrow("redirect:login");

    expect(assignRequest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("assigns with the actor and the admin scope", async () => {
    await expect(assign()).resolves.toEqual({ status: "saved" });

    expect(assignRequest).toHaveBeenCalledExactlyOnceWith(
      { id: ID, assigneeId: TECH, version: VERSION },
      { scope: { kind: "all" }, actorId: TEST_SESSION.accountId },
    );
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/admin", "layout");
  });

  it("unassigns with an empty choice", async () => {
    await assign(assignForm({ assignee: "" }));

    expect(assignRequest).toHaveBeenCalledExactlyOnceWith(
      { id: ID, assigneeId: null, version: VERSION },
      expect.anything(),
    );
  });

  it("lets a collaborator assign", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({
      ...TEST_SESSION,
      role: "collaborator",
    });

    await expect(assign()).resolves.toEqual({ status: "saved" });
  });

  it("answers not_found for a technician without any repository call", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({
      ...TEST_SESSION,
      role: "technician",
    });

    await expect(assign()).resolves.toEqual({ status: "not_found" });

    expect(assignRequest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["bad id", { id: "nope" }, TECH],
    ["bad assignee", { assignee: "x" }, "x"],
    ["bad version", { version: "yesterday" }, TECH],
  ])("rejects a %s without a repository call", async (_n, overrides, echo) => {
    await expect(assign(assignForm(overrides))).resolves.toEqual({
      status: "invalid",
      assignee: echo,
    });

    expect(assignRequest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["unchanged", "not_found"] as const)(
    "reports %s and refreshes the admin pages",
    async (outcome) => {
      vi.mocked(assignRequest).mockResolvedValue(outcome);

      await expect(assign()).resolves.toEqual({ status: outcome });

      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
        "/admin",
        "layout",
      );
    },
  );

  it.each([
    ["conflict", "conflict"],
    ["invalid_assignee", "invalid"],
  ] as const)("maps %s to %s and keeps the choice", async (outcome, status) => {
    vi.mocked(assignRequest).mockResolvedValue(outcome);

    await expect(assign()).resolves.toEqual({ status, assignee: TECH });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/admin", "layout");
  });

  it("keeps the choice on a server error and logs a fixed line only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(assignRequest).mockRejectedValue(new Error(`failed: ${TECH}`));

    await expect(assign()).resolves.toEqual({
      status: "server_error",
      assignee: TECH,
    });
    expect(log.mock.calls).toEqual([["admin: assign failed"]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

const TECH_SESSION = {
  ...TEST_SESSION,
  accountId: TECH,
  role: "technician" as const,
};

function progressForm(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = { id: ID, to: "in_progress", version: VERSION, ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const progress = (fd = progressForm()) =>
  progressAction(PROGRESS_INITIAL_STATE, fd);

describe("progressAction", () => {
  beforeEach(() => {
    vi.mocked(requireAdmin).mockResolvedValue(TECH_SESSION);
    vi.mocked(updateJobProgress).mockResolvedValue("saved");
  });

  it("checks the session before writing", async () => {
    await progress();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(updateJobProgress));
  });

  it("does nothing without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(progress()).rejects.toThrow("redirect:login");

    expect(updateJobProgress).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("moves the job with the actor and the assigned scope", async () => {
    await expect(progress()).resolves.toEqual({ status: "saved" });

    expect(updateJobProgress).toHaveBeenCalledExactlyOnceWith(
      { id: ID, toStatus: "in_progress", version: VERSION },
      { scope: { kind: "assigned", accountId: TECH }, actorId: TECH },
    );
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/admin", "layout");
  });

  it.each(["admin", "collaborator"] as const)(
    "answers not_found for a %s without any repository call",
    async (role) => {
      vi.mocked(requireAdmin).mockResolvedValue({ ...TEST_SESSION, role });

      await expect(progress()).resolves.toEqual({ status: "not_found" });

      expect(updateJobProgress).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["bad id", { id: "nope" }],
    ["bad status", { to: "paid" }],
    ["bad version", { version: "yesterday" }],
  ])("rejects a %s without a repository call", async (_n, overrides) => {
    await expect(progress(progressForm(overrides))).resolves.toEqual({
      status: "not_allowed",
    });

    expect(updateJobProgress).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects an empty post", async () => {
    await expect(progress(new FormData())).resolves.toEqual({
      status: "not_allowed",
    });

    expect(updateJobProgress).not.toHaveBeenCalled();
  });

  it.each(["conflict", "not_found", "not_allowed"] as const)(
    "reports %s and refreshes the admin pages",
    async (outcome) => {
      vi.mocked(updateJobProgress).mockResolvedValue(outcome);

      await expect(progress()).resolves.toEqual({ status: outcome });

      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
        "/admin",
        "layout",
      );
    },
  );

  it("logs a fixed line only on a server error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(updateJobProgress).mockRejectedValue(new Error(`failed: ${ID}`));

    await expect(progress()).resolves.toEqual({ status: "server_error" });
    expect(log.mock.calls).toEqual([["admin: progress failed"]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
