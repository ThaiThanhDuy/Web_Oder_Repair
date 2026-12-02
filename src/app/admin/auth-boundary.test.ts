// Every admin entry point against the REAL auth module and the real
// redirect(). Only the edges are faked (cookie jar, config, DB functions), so
// these fail if a handler forgets its session check or runs anything before it.
// entry-inventory.test.ts lists the entry points that must be covered here.
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASSIGN_INITIAL_STATE,
  CHANGE_PASSWORD_INITIAL_STATE,
  UPDATE_INITIAL_STATE,
} from "@/lib/admin";
import {
  changeOwnPassword,
  getActivePasswordHash,
  listActiveTechnicians,
} from "@/server/admin/accounts-repo";
import { adminAvailable } from "@/server/admin/config";
import {
  countRequestsByStatus,
  getRepairRequest,
  listRepairRequests,
} from "@/server/admin/requests-repo";
import {
  assignRequest,
  updateRepairRequest,
} from "@/server/admin/requests-write-repo";
import { hashSessionToken } from "@/server/admin/session";
import {
  createSessionRow,
  deleteAccountSessions,
  deleteSession,
  findValidSession,
  type SessionAccount,
} from "@/server/admin/sessions-repo";
import UnknownPage from "./[...rest]/page";
import * as logoutActions from "./actions";
import LoginPage from "./dang-nhap/page";
import * as changePasswordActions from "./doi-mat-khau/actions";
import ChangePasswordPage from "./doi-mat-khau/page";
import ListPage from "./page";
import * as updateActions from "./yeu-cau/[id]/actions";
import DetailPage from "./yeu-cau/[id]/page";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({
  changeOwnPassword: vi.fn(),
  getActivePasswordHash: vi.fn(),
  listActiveTechnicians: vi.fn(),
}));
vi.mock("@/server/admin/config", () => ({ adminAvailable: vi.fn() }));
vi.mock("@/server/admin/requests-repo", () => ({
  countRequestsByStatus: vi.fn(),
  getRepairRequest: vi.fn(),
  listRepairRequests: vi.fn(),
}));
vi.mock("@/server/admin/requests-write-repo", () => ({
  assignRequest: vi.fn(),
  updateRepairRequest: vi.fn(),
}));
vi.mock("@/server/admin/sessions-repo", () => ({
  createSessionRow: vi.fn(),
  deleteAccountSessions: vi.fn(),
  deleteSession: vi.fn(),
  findValidSession: vi.fn(),
}));

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const TOKEN = "t".repeat(43);
const ACCOUNT: SessionAccount = {
  accountId: "11111111-1111-4111-8111-111111111111",
  username: "chucuahang",
  displayName: "Chủ cửa hàng",
  role: "admin",
  mustChangePassword: false,
};

const jar = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };

function sendCookie(value: string, cookieName = "admin_session"): void {
  jar.get.mockImplementation((name: string) =>
    name === cookieName ? { name, value } : undefined,
  );
}

function updateForm(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = {
    id: ID,
    status: "done",
    note: "forged",
    version: "2026-11-30T07:05:00.123456Z",
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

function assignForm(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = {
    id: ID,
    assignee: "22222222-2222-4222-8222-222222222222",
    version: "2026-11-30T07:05:00.123456Z",
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

function passwordForm(): FormData {
  const fd = new FormData();
  fd.set("current", "old password 1");
  fd.set("next", "new password 2");
  fd.set("repeat", "new password 2");
  return fd;
}

/** Server Actions are public endpoints: extra arguments are attacker input. */
function callWith(action: unknown, ...args: unknown[]): Promise<unknown> {
  return (action as (...a: unknown[]) => Promise<unknown>)(...args);
}

const ENTRY_POINTS: [string, () => Promise<unknown>][] = [
  ["the list page", () => ListPage({ searchParams: Promise.resolve({}) })],
  [
    "the list page with a tampered query",
    () =>
      ListPage({
        searchParams: Promise.resolve({
          status: ["all", "x"],
          page: "-1",
          next: "https://evil.example",
        }),
      }),
  ],
  ["a detail page", () => DetailPage({ params: Promise.resolve({ id: ID }) })],
  // Not a 404: a stranger must not learn which ids are well formed or exist.
  [
    "a detail page with a junk id",
    () => DetailPage({ params: Promise.resolve({ id: "'; --" }) }),
  ],
  [
    "updateRequestAction with a valid forged post",
    () => updateActions.updateRequestAction(UPDATE_INITIAL_STATE, updateForm()),
  ],
  // Redirects before validation, so no form state is handed to a stranger.
  [
    "updateRequestAction with an invalid forged post",
    () =>
      updateActions.updateRequestAction(
        { status: "saved" },
        updateForm({ id: "nope", note: "a".repeat(2001) }),
      ),
  ],
  [
    "updateRequestAction with an empty post",
    () =>
      updateActions.updateRequestAction(UPDATE_INITIAL_STATE, new FormData()),
  ],
  [
    "assignRequestAction with a valid forged post",
    () => updateActions.assignRequestAction(ASSIGN_INITIAL_STATE, assignForm()),
  ],
  [
    "assignRequestAction with an invalid forged post",
    () =>
      updateActions.assignRequestAction(
        { status: "saved" },
        assignForm({ id: "nope", assignee: "x" }),
      ),
  ],
  [
    "assignRequestAction with an empty post",
    () =>
      updateActions.assignRequestAction(ASSIGN_INITIAL_STATE, new FormData()),
  ],
  // Login, not a 404: a stranger must not learn which admin URLs exist.
  ["an unknown admin URL", () => UnknownPage()],
  ["the change password page", () => ChangePasswordPage()],
  [
    "changePasswordAction with a valid forged post",
    () =>
      changePasswordActions.changePasswordAction(
        CHANGE_PASSWORD_INITIAL_STATE,
        passwordForm(),
      ),
  ],
  [
    "changePasswordAction with an empty post",
    () =>
      changePasswordActions.changePasswordAction(
        CHANGE_PASSWORD_INITIAL_STATE,
        new FormData(),
      ),
  ],
];

// No requireAdmin() here: a stranger's logout still clears its own cookie.
const LOGOUTS: [string, () => Promise<unknown>][] = [
  ["logoutAction", () => callWith(logoutActions.logoutAction)],
  [
    "logoutAction with forged arguments",
    () => callWith(logoutActions.logoutAction, "all", updateForm()),
  ],
  ["logoutAllAction", () => callWith(logoutActions.logoutAllAction)],
  [
    "logoutAllAction with forged arguments",
    () =>
      callWith(
        logoutActions.logoutAllAction,
        { tokenHash: "forged" },
        updateForm(),
      ),
  ],
];

// The real redirect() error; the digest carries the target.
const TO_LOGIN = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin\/dang-nhap;/),
};

const STRANGERS: [string, () => void, boolean][] = [
  ["no cookie", () => {}, false],
  ["a malformed cookie", () => sendCookie("forged"), false],
  [
    "a well-formed token with no live session",
    () => sendCookie(TOKEN),
    true, // the session lookup is the only query allowed
  ],
  [
    "a token while the admin is unavailable",
    () => {
      sendCookie(TOKEN);
      vi.mocked(adminAvailable).mockReturnValue(false);
    },
    false,
  ],
];

function expectNoDataAccess(): void {
  for (const query of [
    countRequestsByStatus,
    getRepairRequest,
    listRepairRequests,
    updateRepairRequest,
    assignRequest,
    listActiveTechnicians,
    getActivePasswordHash,
    changeOwnPassword,
    createSessionRow,
    deleteSession,
    deleteAccountSessions,
  ]) {
    expect(query).not.toHaveBeenCalled();
  }
  expect(revalidatePath).not.toHaveBeenCalled();
  expect(jar.set).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cookies).mockResolvedValue(
    jar as unknown as Awaited<ReturnType<typeof cookies>>,
  );
  vi.mocked(adminAvailable).mockReturnValue(true);
  vi.mocked(findValidSession).mockResolvedValue(null);
});

describe.each(STRANGERS)(
  "a stranger with %s",
  (_who, arrange, looksUpSession) => {
    it.each(ENTRY_POINTS)(
      "is redirected to login from %s, with no data access",
      async (_name, enter) => {
        arrange();

        await expect(enter()).rejects.toMatchObject(TO_LOGIN);

        expect(findValidSession).toHaveBeenCalledTimes(looksUpSession ? 1 : 0);
        expectNoDataAccess();
        expect(jar.delete).not.toHaveBeenCalled();
      },
    );

    // In particular logoutAll must not delete anyone's session row.
    it.each(LOGOUTS)(
      "gets only the cookie cleared by %s",
      async (_name, enter) => {
        arrange();

        await expect(enter()).rejects.toMatchObject(TO_LOGIN);

        expect(findValidSession).toHaveBeenCalledTimes(looksUpSession ? 1 : 0);
        expectNoDataAccess();
        expect(jar.delete).toHaveBeenCalledExactlyOnceWith({
          name: "admin_session",
          httpOnly: true,
          secure: false,
          sameSite: "lax",
          path: "/",
        });
      },
    );
  },
);

// So that the checks above cannot pass because logout never deletes anything.
describe("logout with a live session", () => {
  beforeEach(() => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue(ACCOUNT);
  });

  it("deletes only its own row from logoutAction", async () => {
    await expect(logoutActions.logoutAction()).rejects.toMatchObject(TO_LOGIN);

    expect(deleteSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
    );
    expect(deleteAccountSessions).not.toHaveBeenCalled();
  });

  it("deletes only its own account's rows from logoutAllAction", async () => {
    await expect(logoutActions.logoutAllAction()).rejects.toMatchObject(
      TO_LOGIN,
    );

    expect(deleteAccountSessions).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT.accountId,
    );
    expect(deleteSession).not.toHaveBeenCalled();
  });
});

describe("when the session lookup fails", () => {
  it.each([...ENTRY_POINTS, ...LOGOUTS])(
    "%s fails closed with no data access",
    async (_name, enter) => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockRejectedValue(
        new Error("admin: findValidSession failed"),
      );

      await expect(enter()).rejects.toThrow("admin: findValidSession failed");

      expectNoDataAccess();
      expect(jar.delete).not.toHaveBeenCalled();
    },
  );
});

describe("the login page", () => {
  it("sends a signed-in admin to /admin only", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue(ACCOUNT);

    await expect(LoginPage()).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin;/),
    });
    expectNoDataAccess();
    expect(jar.delete).not.toHaveBeenCalled();
  });

  it.each(STRANGERS)("renders for a stranger with %s", async (_w, arrange) => {
    arrange();

    await expect(LoginPage()).resolves.toBeTruthy();
    expectNoDataAccess();
    expect(jar.delete).not.toHaveBeenCalled();
  });
});

// Only the change password page and action, and logout, are open to an account
// with a temporary password: everything else sends it to the change page.
describe("an account that must change its password", () => {
  const TO_CHANGE = {
    digest: expect.stringMatching(
      /^NEXT_REDIRECT;[a-z]+;\/admin\/doi-mat-khau;/,
    ),
  };

  beforeEach(() => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue({
      ...ACCOUNT,
      mustChangePassword: true,
    });
  });

  it.each(ENTRY_POINTS.filter(([name]) => !/change ?password/i.test(name)))(
    "is sent to the change page from %s, with no data access",
    async (_name, enter) => {
      await expect(enter()).rejects.toMatchObject(TO_CHANGE);

      expectNoDataAccess();
    },
  );

  it("reaches the change password page", async () => {
    await expect(ChangePasswordPage()).resolves.toBeTruthy();
  });

  it("reaches changePasswordAction, which validates the form first", async () => {
    await expect(
      changePasswordActions.changePasswordAction(
        CHANGE_PASSWORD_INITIAL_STATE,
        new FormData(),
      ),
    ).resolves.toMatchObject({ status: "invalid" });
    expectNoDataAccess();
  });

  it("can log out", async () => {
    await expect(logoutActions.logoutAction()).rejects.toMatchObject(TO_LOGIN);

    expect(deleteSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
    );
  });
});
