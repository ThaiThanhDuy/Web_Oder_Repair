// Every admin entry point against the REAL auth module and the real
// redirect(). Only the edges are faked (cookie jar, config, DB functions), so
// these fail if a handler forgets requireAdmin() or runs anything before it.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UPDATE_INITIAL_STATE } from "@/lib/admin";
import { getAdminConfig } from "@/server/admin/config";
import {
  countRequestsByStatus,
  getRepairRequest,
  listRepairRequests,
  updateRepairRequest,
} from "@/server/admin/requests-repo";
import {
  createSessionRow,
  deleteAllSessions,
  deleteSession,
  findValidSession,
} from "@/server/admin/sessions-repo";
import * as logoutActions from "./actions";
import * as loginActions from "./dang-nhap/actions";
import LoginPage from "./dang-nhap/page";
import ListPage from "./page";
import * as updateActions from "./yeu-cau/[id]/actions";
import DetailPage from "./yeu-cau/[id]/page";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/config", () => ({ getAdminConfig: vi.fn() }));
vi.mock("@/server/admin/requests-repo", () => ({
  countRequestsByStatus: vi.fn(),
  getRepairRequest: vi.fn(),
  listRepairRequests: vi.fn(),
  updateRepairRequest: vi.fn(),
}));
vi.mock("@/server/admin/sessions-repo", () => ({
  createSessionRow: vi.fn(),
  deleteAllSessions: vi.fn(),
  deleteSession: vi.fn(),
  findValidSession: vi.fn(),
}));

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const TOKEN = "t".repeat(43);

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
  ["logoutAction", () => callWith(logoutActions.logoutAction)],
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

const STRANGERS: [string, () => void, boolean][] = [
  ["no cookie", () => {}, false],
  ["a malformed cookie", () => sendCookie("forged"), false],
  [
    "a well-formed token with no live session",
    () => sendCookie(TOKEN),
    true, // the session lookup is the only query allowed
  ],
  [
    "a token while the admin is not configured",
    () => {
      sendCookie(TOKEN);
      vi.mocked(getAdminConfig).mockReturnValue({ configured: false });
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
    createSessionRow,
    deleteSession,
    deleteAllSessions,
  ]) {
    expect(query).not.toHaveBeenCalled();
  }
  expect(revalidatePath).not.toHaveBeenCalled();
  expect(jar.set).not.toHaveBeenCalled();
  expect(jar.delete).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cookies).mockResolvedValue(
    jar as unknown as Awaited<ReturnType<typeof cookies>>,
  );
  vi.mocked(getAdminConfig).mockReturnValue({
    configured: true,
    username: "chucuahang",
    hash: {
      memory: 19456,
      passes: 2,
      parallelism: 1,
      salt: Buffer.alloc(16),
      tag: Buffer.alloc(32),
    },
    credentialTag: "a".repeat(32),
  });
  vi.mocked(findValidSession).mockResolvedValue(false);
});

describe.each(STRANGERS)(
  "a stranger with %s",
  (_who, arrange, looksUpSession) => {
    it.each(ENTRY_POINTS)(
      "is redirected to login from %s, with no data access",
      async (_name, enter) => {
        arrange();

        // The real redirect() error; the digest carries the target.
        await expect(enter()).rejects.toMatchObject({
          digest: expect.stringMatching(
            /^NEXT_REDIRECT;[a-z]+;\/admin\/dang-nhap;/,
          ),
        });

        expect(findValidSession).toHaveBeenCalledTimes(looksUpSession ? 1 : 0);
        expectNoDataAccess();
      },
    );
  },
);

describe("when the session lookup fails", () => {
  it.each(ENTRY_POINTS)(
    "%s fails closed with no data access",
    async (_name, enter) => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockRejectedValue(
        new Error("admin: findValidSession failed"),
      );

      await expect(enter()).rejects.toThrow("admin: findValidSession failed");

      expectNoDataAccess();
    },
  );
});

describe("the login page", () => {
  it("sends a signed-in admin to /admin only", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue(true);

    await expect(LoginPage()).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin;/),
    });
    expectNoDataAccess();
  });

  it.each(STRANGERS)("renders for a stranger with %s", async (_w, arrange) => {
    arrange();

    await expect(LoginPage()).resolves.toBeTruthy();
    expectNoDataAccess();
  });
});

// A new page or Server Action must be added above before these pass again.
describe("admin entry point inventory", () => {
  const SRC = fileURLToPath(new URL("../..", import.meta.url));
  const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\./.test(file))
    .sort();
  const adminRoutes = sources.filter((file) => file.startsWith("app/admin/"));

  it("has exactly these route files, and no route handler", () => {
    expect(adminRoutes).toEqual([
      "app/admin/actions.ts",
      "app/admin/dang-nhap/actions.ts",
      "app/admin/dang-nhap/page.tsx",
      "app/admin/error.tsx",
      "app/admin/layout.tsx",
      "app/admin/not-found.tsx",
      "app/admin/page.tsx",
      "app/admin/yeu-cau/[id]/actions.ts",
      "app/admin/yeu-cau/[id]/page.tsx",
    ]);
  });

  // A directive in src/server/admin would publish e.g. startAdminSession or a
  // repository function as an endpoint without any session check.
  it("declares 'use server' only in the known action files", () => {
    const withDirective = sources.filter((file) =>
      /^\s*["']use server["']/m.test(readFileSync(`${SRC}/${file}`, "utf8")),
    );

    expect(withDirective).toEqual([
      "app/(site)/dat-lich/actions.ts",
      "app/admin/actions.ts",
      "app/admin/dang-nhap/actions.ts",
      "app/admin/yeu-cau/[id]/actions.ts",
    ]);
  });

  it("exports exactly these admin Server Actions", () => {
    expect(Object.keys(logoutActions).sort()).toEqual([
      "logoutAction",
      "logoutAllAction",
    ]);
    expect(Object.keys(loginActions)).toEqual(["loginAction"]);
    expect(Object.keys(updateActions)).toEqual(["updateRequestAction"]);
  });

  it("reads no data in the layout, error or not-found files", () => {
    for (const file of ["layout.tsx", "error.tsx", "not-found.tsx"]) {
      expect(readFileSync(`${SRC}/app/admin/${file}`, "utf8")).not.toMatch(
        /@\/server\//,
      );
    }
  });
});
