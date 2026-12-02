// The permission matrix of docs/specs/roles.md, run against the REAL auth and
// permissions modules and the real redirect()/notFound(). Only the edges are
// faked (cookie jar, config, DB functions). The entry points are taken from the
// route files and their "use server" exports, so a new page or action without a
// row in MATRIX fails here until someone decides who may use it.
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetAccountPassword,
  setAccountDisabled,
  updateStaffAccount,
} from "@/server/admin/account-admin-repo";
import {
  changeOwnPassword,
  createStaffAccount,
  getActivePasswordHash,
  getStaffAccount,
  listActiveTechnicians,
  listStaffAccounts,
} from "@/server/admin/accounts-repo";
import { adminAvailable } from "@/server/admin/config";
import { hashAdminPassword } from "@/server/admin/password";
import {
  countRequestsByStatus,
  getJob,
  getRepairRequest,
  listRepairRequests,
} from "@/server/admin/requests-repo";
import {
  assignRequest,
  updateJobProgress,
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

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/account-admin-repo", () => ({
  resetAccountPassword: vi.fn(),
  setAccountDisabled: vi.fn(),
  updateStaffAccount: vi.fn(),
}));
vi.mock("@/server/admin/accounts-repo", () => ({
  changeOwnPassword: vi.fn(),
  createStaffAccount: vi.fn(),
  getActivePasswordHash: vi.fn(),
  getStaffAccount: vi.fn(),
  listActiveTechnicians: vi.fn(),
  listStaffAccounts: vi.fn(),
}));
vi.mock("@/server/admin/config", () => ({ adminAvailable: vi.fn() }));
vi.mock("@/server/admin/password", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/password")>()),
  hashAdminPassword: vi.fn(),
}));
vi.mock("@/server/admin/requests-repo", () => ({
  countRequestsByStatus: vi.fn(),
  getJob: vi.fn(),
  getRepairRequest: vi.fn(),
  listRepairRequests: vi.fn(),
}));
vi.mock("@/server/admin/requests-write-repo", () => ({
  assignRequest: vi.fn(),
  updateJobProgress: vi.fn(),
  updateRepairRequest: vi.fn(),
}));
vi.mock("@/server/admin/sessions-repo", () => ({
  createSessionRow: vi.fn(),
  deleteAccountSessions: vi.fn(),
  deleteSession: vi.fn(),
  findValidSession: vi.fn(),
}));

// --- Entry points, from the real files ---------------------------------------

const ADMIN_DIR = dirname(fileURLToPath(import.meta.url));

type Fn = (...args: unknown[]) => Promise<unknown>;

const files = readdirSync(ADMIN_DIR, {
  recursive: true,
  encoding: "utf8",
})
  .filter((f) => /(^|\/)(page\.tsx|actions\.ts)$/.test(f))
  .sort();

/** key -> function. Pages are `<dir>/page.tsx`; actions `<dir>/actions.ts#name`. */
const ENTRY_FUNCTIONS = new Map<string, Fn>();
for (const file of files) {
  const mod = (await import(`${ADMIN_DIR}/${file}`)) as Record<string, unknown>;
  if (file.endsWith("page.tsx")) {
    ENTRY_FUNCTIONS.set(file, mod.default as Fn);
  } else {
    for (const [name, value] of Object.entries(mod)) {
      ENTRY_FUNCTIONS.set(`${file}#${name}`, value as Fn);
    }
  }
}

// --- Principals --------------------------------------------------------------

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const TECH_ID = "22222222-2222-4222-8222-222222222222";
const TOKEN = "t".repeat(43);
const VERSION = "2026-11-30T07:05:00.123456Z";

type Role = "admin" | "collaborator" | "technician";
const ROLES: Role[] = ["admin", "collaborator", "technician"];

const ACCOUNT_IDS: Record<Role, string> = {
  admin: "11111111-1111-4111-8111-111111111111",
  collaborator: "33333333-3333-4333-8333-333333333333",
  technician: "44444444-4444-4444-8444-444444444444",
};

function account(role: Role, mustChangePassword = false): SessionAccount {
  return {
    accountId: ACCOUNT_IDS[role],
    username: `user.${role}`,
    displayName: `Name ${role}`,
    role,
    mustChangePassword,
  };
}

const jar = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };

function sendCookie(value: string): void {
  jar.get.mockImplementation((name: string) =>
    name === "admin_session" ? { name, value } : undefined,
  );
}

type LiveP = Extract<Principal, { kind: "live" }>;
type Principal = { label: string; arrange: () => void } & (
  | { kind: "live"; role: Role; session: SessionAccount }
  | { kind: "must-change"; role: Role; session: SessionAccount }
  | { kind: "unknown" }
  | { kind: "stranger" }
);

function live(role: Role): LiveP {
  const session = account(role);
  return {
    kind: "live",
    role,
    session,
    label: `a signed-in ${role}`,
    arrange: () => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockResolvedValue(session);
    },
  };
}

function mustChange(role: Role): Extract<Principal, { kind: "must-change" }> {
  const session = account(role, true);
  return {
    kind: "must-change",
    role,
    session,
    label: `a ${role} with a temporary password`,
    arrange: () => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockResolvedValue(session);
    },
  };
}

// A disabled or deleted account: the session lookup (which joins the account
// and requires disabled_at is null) finds nothing, whatever the cookie says.
const UNKNOWN: Principal = {
  kind: "unknown",
  label: "a disabled or unknown account",
  arrange: () => sendCookie(TOKEN),
};
const STRANGER: Principal = {
  kind: "stranger",
  label: "a stranger with no cookie",
  arrange: () => {},
};

const LIVE = ROLES.map(live);
const MUST_CHANGE = ROLES.map(mustChange);
const NO_SESSION = [UNKNOWN, STRANGER];

// --- Spies and expectations --------------------------------------------------

const DATA_SPIES = [
  countRequestsByStatus,
  getJob,
  getRepairRequest,
  listRepairRequests,
  updateRepairRequest,
  assignRequest,
  updateJobProgress,
  listActiveTechnicians,
  listStaffAccounts,
  getStaffAccount,
  createStaffAccount,
  updateStaffAccount,
  resetAccountPassword,
  setAccountDisabled,
  getActivePasswordHash,
  changeOwnPassword,
  createSessionRow,
  deleteSession,
  deleteAccountSessions,
  hashAdminPassword,
];

type Expected = [spy: unknown, ...args: unknown[]];

/** Exactly these calls (each once, with these arguments) and no other data access. */
function expectCalls(expected: Expected[]): void {
  const spies = new Set<unknown>();
  for (const [spy, ...args] of expected) {
    spies.add(spy);
    expect(spy).toHaveBeenCalledExactlyOnceWith(...args);
  }
  for (const spy of DATA_SPIES) {
    if (!spies.has(spy)) expect(spy).not.toHaveBeenCalled();
  }
}

function expectNoDataAccess(): void {
  expectCalls([]);
  expect(revalidatePath).not.toHaveBeenCalled();
  expect(jar.set).not.toHaveBeenCalled();
}

const TO_LOGIN = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin\/dang-nhap;/),
};
const TO_CHANGE = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin\/doi-mat-khau;/),
};
const TO_LIST = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin;/),
};
const NOT_FOUND_PAGE = {
  digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
};

const scopeOf = (p: { role: Role; session: SessionAccount }) =>
  p.role === "technician"
    ? { kind: "assigned", accountId: p.session.accountId }
    : { kind: "all" };
const ctxOf = (p: { role: Role; session: SessionAccount }) => ({
  scope: scopeOf(p),
  actorId: p.session.accountId,
});

// --- Forms -------------------------------------------------------------------

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}
const updateForm = () =>
  form({ id: ID, status: "done", note: "forged", version: VERSION });
const assignForm = () => form({ id: ID, assignee: TECH_ID, version: VERSION });
const progressForm = () => form({ id: ID, to: "done", version: VERSION });
const accountForm = (extra: Record<string, string> = {}) =>
  form({ username: "new.user", displayName: "New", role: "admin", ...extra });
const targetForm = (extra: Record<string, string> = {}) =>
  form({ id: ID, confirm: "yes", ...extra });
const passwordForm = () =>
  form({
    current: "old password 1",
    next: "new password 2",
    repeat: "new password 2",
  });

// --- The matrix --------------------------------------------------------------

const DETAIL = { updatedAt: new Date(), assignee: null, timeline: [] };
const JOB = { id: ID, status: "scheduled" };
const STAFF = {
  id: ID,
  username: "someone",
  displayName: "Someone",
  role: "technician",
  disabled: false,
  mustChangePassword: false,
  createdAt: new Date(),
};

/** What each denied role gets: a 404 page, or the action state "not_found". */
type Denied = "404" | { status: string; [k: string]: unknown };

interface Row {
  /** Page: `<dir>/page.tsx`. Action: `<dir>/actions.ts#<export>`. */
  key: string;
  /** Who may use it. Missing roles are denied. */
  allow: Role[];
  denied?: Denied;
  /** Passes while the password must be changed (change page and action). */
  duringPasswordChange?: boolean;
  call: (fn: Fn) => Promise<unknown>;
  /** Sets what the repositories return when the call is allowed. */
  arrange?: () => void;
  /** The exact data access of an allowed call, and its result. */
  calls?: (p: LiveP) => Expected[];
  result?: Record<string, unknown>;
}

const ALL_STAFF: Role[] = ROLES;
const OFFICE: Role[] = ["admin", "collaborator"];
const NOT_FOUND_STATE = { status: "not_found" } as const;

const MATRIX: Row[] = [
  {
    key: "page.tsx",
    allow: ALL_STAFF,
    call: (fn) => fn({ searchParams: Promise.resolve({}) }),
    arrange: () => {
      vi.mocked(listRepairRequests).mockResolvedValue({
        items: [],
        hasNext: false,
      });
      vi.mocked(countRequestsByStatus).mockResolvedValue({} as never);
    },
    calls: (p) => [
      [listRepairRequests, { filter: "open", page: 1 }, scopeOf(p)],
      [countRequestsByStatus, scopeOf(p)],
    ],
  },
  {
    key: "yeu-cau/[id]/page.tsx",
    allow: ALL_STAFF, // a technician gets the job view, or a 404 for a foreign id
    call: (fn) => fn({ params: Promise.resolve({ id: ID }) }),
    arrange: () => {
      vi.mocked(getRepairRequest).mockResolvedValue(DETAIL as never);
      vi.mocked(listActiveTechnicians).mockResolvedValue([]);
      vi.mocked(getJob).mockResolvedValue(JOB as never);
    },
    calls: (p) =>
      p.role === "technician"
        ? [[getJob, ID, scopeOf(p)]]
        : [[getRepairRequest, ID, scopeOf(p)], [listActiveTechnicians]],
  },
  {
    key: "yeu-cau/[id]/actions.ts#updateRequestAction",
    allow: OFFICE,
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, updateForm()),
    arrange: () => vi.mocked(updateRepairRequest).mockResolvedValue("saved"),
    calls: (p) => [
      [
        updateRepairRequest,
        expect.objectContaining({ id: ID, status: "done" }),
        ctxOf(p),
      ],
    ],
    result: { status: "saved" },
  },
  {
    key: "yeu-cau/[id]/actions.ts#assignRequestAction",
    allow: OFFICE,
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, assignForm()),
    arrange: () => vi.mocked(assignRequest).mockResolvedValue("saved"),
    calls: (p) => [
      [
        assignRequest,
        expect.objectContaining({ id: ID, assigneeId: TECH_ID }),
        ctxOf(p),
      ],
    ],
    result: { status: "saved" },
  },
  {
    key: "yeu-cau/[id]/actions.ts#progressAction",
    allow: ["technician"],
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, progressForm()),
    arrange: () => vi.mocked(updateJobProgress).mockResolvedValue("saved"),
    calls: (p) => [
      [
        updateJobProgress,
        expect.objectContaining({ id: ID, toStatus: "done" }),
        ctxOf(p),
      ],
    ],
    result: { status: "saved" },
  },
  {
    key: "tai-khoan/page.tsx",
    allow: ["admin"],
    denied: "404",
    call: (fn) => fn(),
    arrange: () => vi.mocked(listStaffAccounts).mockResolvedValue([]),
    calls: () => [[listStaffAccounts]],
  },
  {
    key: "tai-khoan/moi/page.tsx",
    allow: ["admin"],
    denied: "404",
    call: (fn) => fn(),
    calls: () => [],
  },
  {
    key: "tai-khoan/[id]/page.tsx",
    allow: ["admin"],
    denied: "404",
    call: (fn) => fn({ params: Promise.resolve({ id: ID }) }),
    arrange: () => vi.mocked(getStaffAccount).mockResolvedValue(STAFF as never),
    calls: () => [[getStaffAccount, ID]],
  },
  {
    key: "tai-khoan/actions.ts#createAccountAction",
    allow: ["admin"],
    denied: {
      status: "not_found",
      values: { username: "", displayName: "", role: "" },
    },
    call: (fn) => fn({ status: "idle" }, accountForm()),
    arrange: () => {
      vi.mocked(hashAdminPassword).mockResolvedValue("hash");
      vi.mocked(createStaffAccount).mockResolvedValue({ ok: true } as never);
    },
    calls: () => [
      [hashAdminPassword, expect.any(String)],
      [
        createStaffAccount,
        expect.objectContaining({ username: "new.user", role: "admin" }),
      ],
    ],
    result: { status: "created", username: "new.user" },
  },
  {
    key: "tai-khoan/actions.ts#updateAccountAction",
    allow: ["admin"],
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, accountForm({ id: ID })),
    arrange: () => vi.mocked(updateStaffAccount).mockResolvedValue("saved"),
    calls: (p) => [
      [
        updateStaffAccount,
        { id: ID, displayName: "New", role: "admin" },
        p.session.accountId,
      ],
    ],
    result: { status: "saved" },
  },
  {
    key: "tai-khoan/actions.ts#resetPasswordAction",
    allow: ["admin"],
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, targetForm()),
    arrange: () => {
      vi.mocked(hashAdminPassword).mockResolvedValue("hash");
      vi.mocked(resetAccountPassword).mockResolvedValue("saved");
    },
    calls: (p) => [
      [hashAdminPassword, expect.any(String)],
      [
        resetAccountPassword,
        { id: ID, passwordHash: "hash" },
        p.session.accountId,
      ],
    ],
    result: { status: "reset" },
  },
  {
    key: "tai-khoan/actions.ts#setDisabledAction",
    allow: ["admin"],
    denied: NOT_FOUND_STATE,
    call: (fn) => fn({ status: "idle" }, targetForm({ disabled: "1" })),
    arrange: () => vi.mocked(setAccountDisabled).mockResolvedValue("saved"),
    calls: (p) => [
      [setAccountDisabled, { id: ID, disabled: true }, p.session.accountId],
    ],
    result: { status: "saved" },
  },
  {
    key: "doi-mat-khau/page.tsx",
    allow: ALL_STAFF,
    duringPasswordChange: true,
    call: (fn) => fn(),
    calls: () => [],
  },
  {
    key: "doi-mat-khau/actions.ts#changePasswordAction",
    allow: ALL_STAFF,
    duringPasswordChange: true,
    call: (fn) => fn({ status: "idle" }, passwordForm()),
    // No stored hash: the action stops right after its own account lookup.
    arrange: () => vi.mocked(getActivePasswordHash).mockResolvedValue(null),
    calls: (p) => [[getActivePasswordHash, p.session.accountId]],
    result: { status: "server_error" },
  },
  {
    // Any /admin/* URL that nothing else matches: login first, then a 404.
    key: "[...rest]/page.tsx",
    allow: [],
    denied: "404",
    call: (fn) => fn(),
  },
];

// Not behind requireAdmin(): see LOGOUT_ROWS and PUBLIC_ROWS.
const LOGOUT_ROWS = [
  { key: "actions.ts#logoutAction", scope: "current" },
  { key: "actions.ts#logoutAllAction", scope: "all" },
] as const;
const PUBLIC_ROWS = [
  "dang-nhap/page.tsx",
  // Before login there is no session to check. Its limits, lookups and
  // outcomes are covered by dang-nhap/{actions,login-pipeline}.test.ts.
  "dang-nhap/actions.ts#loginAction",
];

// --- Tests -------------------------------------------------------------------

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cookies).mockResolvedValue(
    jar as unknown as Awaited<ReturnType<typeof cookies>>,
  );
  vi.mocked(adminAvailable).mockReturnValue(true);
  vi.mocked(findValidSession).mockResolvedValue(null);
});

function entry(key: string): Fn {
  const fn = ENTRY_FUNCTIONS.get(key);
  if (!fn) throw new Error(`no such entry point: ${key}`);
  return fn;
}

describe("the entry point list", () => {
  it("has a row for every admin page and Server Action, and no stale row", () => {
    const rows = [
      ...MATRIX.map((r) => r.key),
      ...LOGOUT_ROWS.map((r) => r.key),
      ...PUBLIC_ROWS,
    ].sort();

    expect([...ENTRY_FUNCTIONS.keys()].sort()).toEqual(rows);
  });

  it("finds real functions behind every row", () => {
    for (const key of ENTRY_FUNCTIONS.keys()) {
      expect(typeof ENTRY_FUNCTIONS.get(key), key).toBe("function");
    }
  });

  it("gives the matrix the roles of the spec", () => {
    // Written out, not derived from permissions.ts: a changed permission must
    // be a deliberate change here as well.
    const roles = (suffix: string) =>
      MATRIX.find((r) => r.key.endsWith(suffix))?.allow;
    expect(roles("#updateRequestAction")).toEqual(OFFICE);
    expect(roles("#assignRequestAction")).toEqual(OFFICE);
    expect(roles("#progressAction")).toEqual(["technician"]);
    for (const key of ["tai-khoan/page.tsx", "#createAccountAction"]) {
      expect(roles(key)).toEqual(["admin"]);
    }
  });
});

describe.each(MATRIX)("$key", (row) => {
  const fn = (): Fn => entry(row.key);

  describe.each(LIVE)("for $label", (p) => {
    const allowed = row.allow.includes(p.role);

    it(
      allowed
        ? "is allowed, and reads or writes exactly what the role may"
        : "is denied, with no data access",
      async () => {
        p.arrange();
        row.arrange?.();

        if (allowed) {
          const result = await row.call(fn());
          if (row.result) expect(result).toMatchObject(row.result);
          else expect(result).toBeTruthy();
          expectCalls(row.calls?.(p as LiveP) ?? []);
          expect(findValidSession).toHaveBeenCalledExactlyOnceWith(
            hashSessionToken(TOKEN),
          );
        } else if (row.denied === "404") {
          await expect(row.call(fn())).rejects.toMatchObject(NOT_FOUND_PAGE);
          expectNoDataAccess();
        } else {
          await expect(row.call(fn())).resolves.toEqual(row.denied);
          expectNoDataAccess();
        }
        expect(jar.delete).not.toHaveBeenCalled();
      },
    );
  });

  describe.each(MUST_CHANGE)("for $label", (p) => {
    it(
      row.duringPasswordChange
        ? "is still allowed"
        : "is sent to the change password page, with no data access",
      async () => {
        p.arrange();
        row.arrange?.();

        if (row.duringPasswordChange) {
          await expect(row.call(fn())).resolves.toBeTruthy();
          expectCalls(row.calls?.({ ...p, kind: "live" } as LiveP) ?? []);
        } else {
          await expect(row.call(fn())).rejects.toMatchObject(TO_CHANGE);
          expectNoDataAccess();
        }
      },
    );
  });

  describe.each(NO_SESSION)("for $label", (p) => {
    it("is sent to the login page, with no data access", async () => {
      p.arrange();
      row.arrange?.();

      await expect(row.call(fn())).rejects.toMatchObject(TO_LOGIN);

      // The session lookup is the only query a stranger may cause.
      expect(findValidSession).toHaveBeenCalledTimes(
        p.kind === "unknown" ? 1 : 0,
      );
      expectNoDataAccess();
    });
  });
});

describe.each(LOGOUT_ROWS)("$key", ({ key, scope }) => {
  it.each([...LIVE, ...MUST_CHANGE])(
    "ends only the own session of $label",
    async (p) => {
      p.arrange();

      await expect(entry(key)()).rejects.toMatchObject(TO_LOGIN);

      if (scope === "current") {
        expectCalls([[deleteSession, hashSessionToken(TOKEN)]]);
      } else {
        expectCalls([[deleteAccountSessions, p.session.accountId]]);
      }
      expect(jar.delete).toHaveBeenCalledTimes(1);
    },
  );

  it.each(NO_SESSION)(
    "deletes no session row for $label, and clears only the cookie",
    async (p) => {
      p.arrange();

      await expect(entry(key)()).rejects.toMatchObject(TO_LOGIN);

      expectNoDataAccess();
      expect(jar.delete).toHaveBeenCalledTimes(1);
    },
  );
});

describe("dang-nhap/page.tsx", () => {
  it.each([...LIVE, ...MUST_CHANGE])(
    "sends $label to /admin only, with no data access",
    async (p) => {
      p.arrange();

      await expect(entry("dang-nhap/page.tsx")()).rejects.toMatchObject(
        TO_LIST,
      );

      expectNoDataAccess();
    },
  );

  it.each(NO_SESSION)("renders for $label, with no data access", async (p) => {
    p.arrange();

    await expect(entry("dang-nhap/page.tsx")()).resolves.toBeTruthy();

    expectNoDataAccess();
  });
});

// The matrix above sends one well-formed request. These are the ways a signed-in
// role could reach beyond its rows.
describe("a signed-in role cannot widen its own reach", () => {
  const tech = live("technician");
  const collab = live("collaborator");

  it("gives a technician only its own scope, whatever the query string says", async () => {
    tech.arrange();
    vi.mocked(listRepairRequests).mockResolvedValue({
      items: [],
      hasNext: false,
    });
    vi.mocked(countRequestsByStatus).mockResolvedValue({} as never);

    await entry("page.tsx")({
      searchParams: Promise.resolve({
        status: "new", // an office-only chip
        scope: "all",
        assignee: "all",
        accountId: ACCOUNT_IDS.admin,
      }),
    });

    const scope = { kind: "assigned", accountId: ACCOUNT_IDS.technician };
    expectCalls([
      [listRepairRequests, { filter: "open", page: 1 }, scope],
      [countRequestsByStatus, scope],
    ]);
  });

  it("lets an office role use every chip", async () => {
    collab.arrange();
    vi.mocked(listRepairRequests).mockResolvedValue({
      items: [],
      hasNext: false,
    });
    vi.mocked(countRequestsByStatus).mockResolvedValue({} as never);

    await entry("page.tsx")({
      searchParams: Promise.resolve({ status: "new" }),
    });

    expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
      { filter: "new", page: 1 },
      { kind: "all" },
    );
  });

  it("answers a technician's job that is not assigned to it with a 404", async () => {
    tech.arrange();
    vi.mocked(getJob).mockResolvedValue(null);

    await expect(
      entry("yeu-cau/[id]/page.tsx")({ params: Promise.resolve({ id: ID }) }),
    ).rejects.toMatchObject(NOT_FOUND_PAGE);

    expectCalls([
      [getJob, ID, { kind: "assigned", accountId: ACCOUNT_IDS.technician }],
    ]);
  });

  it.each([...LIVE])(
    "answers $label with a 404 for a junk request id, before any query",
    async (p) => {
      p.arrange();

      await expect(
        entry("yeu-cau/[id]/page.tsx")({
          params: Promise.resolve({ id: "'; --" }),
        }),
      ).rejects.toMatchObject(NOT_FOUND_PAGE);

      expectNoDataAccess();
    },
  );

  it("passes a forged progress post for a foreign job on as not_found, scoped to the technician", async () => {
    tech.arrange();
    // The repository decides: an unassigned, closed-long-ago or unknown id.
    vi.mocked(updateJobProgress).mockResolvedValue("not_found");

    const result = await entry("yeu-cau/[id]/actions.ts#progressAction")(
      { status: "idle" },
      // Extra fields a client may add to widen the scope or the actor.
      form({
        id: ID,
        to: "done",
        version: VERSION,
        scope: "all",
        actorId: ACCOUNT_IDS.admin,
        accountId: ACCOUNT_IDS.admin,
      }),
    );

    expect(result).toEqual({ status: "not_found" });
    expectCalls([
      [
        updateJobProgress,
        { id: ID, toStatus: "done", version: VERSION },
        {
          scope: { kind: "assigned", accountId: ACCOUNT_IDS.technician },
          actorId: ACCOUNT_IDS.technician,
        },
      ],
    ]);
  });

  it("denies a forged technician post that carries a role or actor field", async () => {
    tech.arrange();
    const extra = {
      role: "admin",
      scope: "all",
      actorId: ACCOUNT_IDS.admin,
    };

    for (const [key, fd] of [
      [
        "yeu-cau/[id]/actions.ts#updateRequestAction",
        form({ id: ID, status: "done", note: "x", version: VERSION, ...extra }),
      ],
      [
        "yeu-cau/[id]/actions.ts#assignRequestAction",
        form({ id: ID, assignee: TECH_ID, version: VERSION, ...extra }),
      ],
    ] as const) {
      await expect(entry(key)({ status: "idle" }, fd)).resolves.toEqual(
        NOT_FOUND_STATE,
      );
    }

    expectNoDataAccess();
  });

  it("takes the actor and scope of an office write from the session, not the form", async () => {
    collab.arrange();
    vi.mocked(updateRepairRequest).mockResolvedValue("saved");

    await entry("yeu-cau/[id]/actions.ts#updateRequestAction")(
      { status: "idle" },
      form({
        id: ID,
        status: "done",
        note: "x",
        version: VERSION,
        actorId: ACCOUNT_IDS.admin,
        scope: "assigned",
      }),
    );

    expect(updateRepairRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ID }),
      { scope: { kind: "all" }, actorId: ACCOUNT_IDS.collaborator },
    );
  });
});
