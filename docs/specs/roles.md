# Spec: roles — staff accounts with three roles (admin, collaborator, technician)

Status: approved
Owner: architect · Approved by: user on 2026-11-30 (all 15 defaults accepted as written)
Branch: `feat/roles` (stacked on `feat/admin`) · Date: 2026-11-30
Supersedes in `docs/specs/admin.md`: single admin in env, credential tag, "no roles", "no actor column",
"Log out all devices = everyone", privacy section text. Everything else in admin.md stays valid.

## Goal
Staff log in on a phone with their own account. **Admin** (Quản trị viên): everything, plus creating, editing,
disabling accounts and resetting passwords. **Collaborator** (Cộng tác viên): all requests, call, status, note,
assign. **Technician** (Thợ): only requests assigned to them, call, mark progress. Every status/assignment change
records who did it. The privacy page states truthfully who can see customer data.

## Defaults for the user to confirm
Product choices the user did not make; each is implemented as written unless the user changes it.
1. Admin and collaborator may assign; only an active **technician** can be an assignee; one assignee per request;
   "Chưa giao" (unassigned) is allowed. Assignment does not change the status.
2. A technician sees name, phone, address, service, urgency, preferred time, description, status, creation time.
   Not the internal note, not the history, not who assigned, not the consent time.
3. Done/cancelled jobs stay visible to their technician for **3 days** after entering that status, then disappear
   from their view (the request itself is kept; retention unchanged).
4. Technician transitions: `new|contacted|scheduled → in_progress` ("Bắt đầu sửa"), `in_progress → done`
   ("Đã sửa xong"), `done → in_progress` ("Chưa xong, sửa tiếp", undo of a mis-tap, while still visible). Nothing
   else (no cancel). Admin/collaborator keep any-to-any.
5. Reassignment or unassignment: the previous technician loses access at their next request.
6. Disabling an account (or changing a technician to another role) logs it out everywhere and un-assigns its
   **open** jobs (they show "Chưa giao" for reassignment); done/cancelled jobs keep the name for the record.
   Re-enabling does not restore assignments.
7. New accounts and password resets get a **generated temporary password** shown once to the admin; the user must
   set their own password at first login. Unused temporary passwords do not expire.
8. Accounts are never deleted in the UI (only disabled); usernames cannot be changed. An admin cannot change their
   own role or disable/reset themselves (use "Đổi mật khẩu"). The last active admin can never be removed.
9. The env admin (`ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`) is retired. The first admin and lockout recovery use a
   server CLI (`staff:admin`). After the upgrade nobody can log in until the owner runs it once.
10. "Đăng xuất mọi thiết bị" now logs out only your own devices.
11. Password rule for staff-chosen passwords: 12–128 characters and at least 6 different characters.
12. A browser that logged in successfully gets a 180-day "known device" cookie that exempts that username from the
    per-account and global lockouts (not from the per-IP one).
13. Assignment changes count as an update: they restart the 24-month retention period of that request.
14. Collaborators see technicians' display names (assign list, history); only admins see the account list.
15. Staff are told about their own data by the owner (DATA-REQUESTS.md has the facts); the public privacy page
    covers customers only.

## Decisions

### Identity and bootstrap
- **Accounts in table `staff_accounts`** (username, display name, role, argon2id hash, must-change flag,
  disabled_at) — one credential store; every action has a real actor row.
- **Env admin retired, not kept as break-glass** — a second credential path doubles login code, has no actor
  row, and its hash sits in `docker inspect`/env (AD-03). Break-glass = server shell, which already has full power.
- **Bootstrap/recovery CLI** `scripts/staff-admin.mjs` (TTY-only, no arguments, runs in the `migrate` image like
  the old hash CLI): asks username, display name, password twice; creates an active admin, or makes an existing
  username an active admin with the new password, ends its sessions and un-assigns its open jobs if it was a
  technician. Prints no secrets. The app logs once if `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` are still set.
- **Last admin**: every account mutation locks all active admin rows plus actor and target (`for update`, order by
  id) and refuses (`last_admin`) a change that leaves zero active admins; the actor must still be an active admin
  inside that transaction. Self role change/disable/reset are refused (`self`).

### Authorization
- **Permission matrix in one pure module** (`permissions.ts`), checked from the role read from the DB on every
  request (session lookup joins `staff_accounts`, `disabled_at is null`). No role in the cookie.
- **Three enforcement layers**: (1) pages: `requirePermission()` → `notFound()`; (2) actions: `requireAdmin()` +
  `can()` → `{ status: "not_found" }` with no repository call; (3) every request repository function takes a
  required `RequestScope` and adds `scopeWhere(scope)` to its SQL, and functions meant for one scope kind return
  `null`/`"not_found"` for the other **without querying**. A technician gets the same 404 / `not_found` for an
  unassigned, invisible or non-existent id (no existence leak); lists and counts are scoped the same way.
- Function names `getAdminSession/requireAdmin/startAdminSession/endAdminSession` are kept ("admin" = the `/admin`
  area) — avoids churn in 850 tests; the session object now carries the account.

### Sessions
- `admin_sessions.account_id` (FK, `on delete cascade`) replaces `credential_tag`. Revocation is explicit: password
  change/reset, role change and disable delete the target's sessions **in the same transaction**; the join on
  `disabled_at is null` also rejects a disabled account immediately (e.g. after a backup restore).
- Lifetimes unchanged (30 d absolute, 7 d idle, touch hourly). Cookie name unchanged; old cookies simply find no row.
- **Migration safety**: `0005_staff_roles` is additive only (new tables/columns, all nullable, no `UPDATE` of
  `repair_requests`, so the `updated_at` trigger never fires and no retention clock moves). `0006_staff_sessions`
  starts with a hand-added `DELETE FROM "admin_sessions";` (old sessions have no account), drops `credential_tag`,
  sets `account_id` NOT NULL. Two migrations so the app compiles between tasks and drizzle-kit never asks the
  interactive rename question.

### Passwords
- Reuse `admin-password-core.mjs` (argon2id, stored dollar-free form) for DB hashes, column `password_hash`.
  An unparsable stored hash verifies as false (fixed log line), never throws.
- `checkPasswordPolicy` gains `"too_simple"` (< 6 distinct code points after NFC) — partly fixes AD-03; applies to
  the CLI and to "Đổi mật khẩu".
- Temporary passwords: 16 chars from `abcdefghjkmnpqrstuvwxyz23456789` via `crypto.randomInt`, grouped `xxxx-xxxx-
  xxxx-xxxx` (≈ 79 bits), regenerated until the policy passes. Returned only in the Server Action state of the
  POST response (no-store page), never in a URL, log, or DB in clear. `must_change_password = true`.
- Forced change: while `mustChangePassword`, `requireAdmin()` redirects every page and action to
  `/admin/doi-mat-khau` (only that page/action and logout pass `allowPasswordChange`).
- Own password change: verify current (gate + account limiter), new ≠ current, policy, repeat; one transaction
  updates the hash, clears the flag, deletes **all** sessions of the account and inserts a new one (rotation);
  then new cookie, `redirect("/admin")`. Admin create/reset hash without the login gate (authenticated, rare).

### Login
- Enumeration-safe as before, now with a DB lookup: unknown or disabled username → argon2 still runs against a
  constant dummy hash; one generic message; same limiter keys for existing and non-existing names.
- Limits (in-memory, failures only): per IP /64 `10 / 15 min` (unchanged, always applies); per account key
  `user:<normalized username>` `10 / 15 min`; global `400 / 60 min`. A **known-device cookie** (HMAC-signed,
  stateless, 180 d, `SameSite=Strict`, HttpOnly, `__Host-` in production) issued on successful login exempts that
  username from the account and global limits on that browser — a stranger cannot lock staff out of their own
  phones; only devices that never logged in can be locked out. It does not authenticate anything.
- HMAC key = `HMAC-SHA256(FORM_TOKEN_SECRET, "staff-device-cookie-v1")` (domain-separated; no new env).

### Data
- `repair_requests.assigned_to` (nullable FK `on delete restrict`), `request_status_events.actor_id` (nullable FK
  `restrict`), new `request_assignment_events` (from/to/actor nullable FKs `restrict`, request FK `cascade`).
  `restrict` makes accidental account deletion fail while history references it. Legacy events have `actor_id null`.
- Technician visibility: `assigned_to = me and (status in OPEN_STATUSES or exists(status event into the current
  status with changed_at > now() - 3 days))` — no new column, no backfill.
- Purge unchanged: deleting a request cascades both event tables; accounts are not purged automatically.
- Writes: one transaction each; account rows are always locked before request rows (no deadlock between
  assignment and disable). Status/assign forms share the optimistic `version` of the request.
- Logs: fixed strings only (`admin: <op> failed`); never usernames, display names, passwords, temp passwords.

### CSRF / caching
- Unchanged posture: Server Actions only (POST, Next Origin check, `SameSite=Lax` session cookie), no state change
  on GET, no `allowedOrigins`. New pages are `force-dynamic` (no-store). Account ids in URLs are UUIDs, validated
  before any query.

## Shared interfaces

### `src/lib/staff.ts` (T1, isomorphic)
Imported by `schema.ts`, so it uses **relative** imports only (`./booking`, `./admin`; drizzle-kit cannot resolve `@/`).
```ts
export const STAFF_ROLES = ["admin", "collaborator", "technician"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const ROLE_LABELS: Record<StaffRole, string> = { admin: "Quản trị viên", collaborator: "Cộng tác viên", technician: "Thợ" };
export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  admin: "Toàn quyền, kể cả quản lý tài khoản.",
  collaborator: "Xem mọi yêu cầu, gọi khách, đổi trạng thái, ghi chú, giao việc.",
  technician: "Chỉ xem việc được giao, gọi khách, cập nhật tiến độ.",
};
export const TECH_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  new: ["in_progress"], contacted: ["in_progress"], scheduled: ["in_progress"],
  in_progress: ["done"], done: ["in_progress"], cancelled: [],
};
export const TECH_ACTION_LABELS = { in_progress: "Bắt đầu sửa", done: "Đã sửa xong", reopen: "Chưa xong, sửa tiếp" } as const;
export const TECH_CLOSED_VISIBLE_DAYS = 3;
export const TECH_STATUS_FILTERS = ["open", "done", "cancelled", "all"] as const satisfies readonly AdminStatusFilter[];
export const STAFF_LIMITS = { usernameMin: 3, usernameMax: 32, displayNameMax: 60 } as const;

export type AssignFormState = { status: "idle" } | { status: "saved" | "unchanged" | "not_found" }
  | { status: "conflict" | "invalid" | "server_error"; assignee: string };
export type ProgressFormState = { status: "idle" }
  | { status: "saved" | "not_found" | "conflict" | "not_allowed" | "server_error" };
export type AccountValues = { username: string; displayName: string; role: string };
export type AccountFieldErrors = { username?: string; displayName?: string; role?: string; form?: string };
export type CreateAccountState = { status: "idle" } | { status: "created"; username: string; tempPassword: string }
  | { status: "invalid"; fieldErrors: AccountFieldErrors; values: AccountValues }
  | { status: "not_found" | "server_error"; values: AccountValues };
export type AccountEditState = { status: "idle" | "saved" | "unchanged" | "not_found" | "self" | "last_admin" }
  | { status: "invalid"; fieldErrors: AccountFieldErrors; values: AccountValues }
  | { status: "server_error"; values: AccountValues };
export type ResetPasswordState = { status: "idle" | "not_found" | "self" | "invalid" | "server_error" }
  | { status: "reset"; tempPassword: string };
export type DisableState = { status: "idle" | "saved" | "unchanged" | "not_found" | "self" | "last_admin" | "invalid" | "server_error" };
export type ChangePasswordState = { status: "idle" | "wrong_current" | "rate_limited" | "busy" | "server_error" }
  | { status: "invalid"; fieldErrors: { current?: string; next?: string; repeat?: string } };
// + an *_INITIAL_STATE constant ({ status: "idle" }) for each state type.
```
`LoginFormState` (lib/admin.ts) is unchanged.

### `scripts/staff-names.mjs` (T2, plain ESM; re-exported by `src/server/admin/staff-names.ts` with `server-only`)
```js
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
export function normalizeUsername(raw) /* : string */;      // NFC, trim, toLowerCase (no pattern check)
export function isValidUsername(normalized) /* : boolean */;
/** NFC, remove \p{Cc} and bidi controls U+202A–U+202E, U+2066–U+2069, collapse runs of spaces, trim;
 *  null if empty or longer than 60 UTF-16 units. */
export function cleanDisplayName(raw) /* : string | null */;
```

### Password additions (T2)
```js
// scripts/admin-password-core.mjs
export function checkPasswordPolicy(password) /* : null | "too_short" | "too_long" | "too_simple" */;
// too_simple: new Set(nfc).size < 6 (code points). Order: too_short, too_long, too_simple.
```
```ts
// src/server/admin/temp-password.ts
export const TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function generateTempPassword(rand?: (max: number) => number /* default crypto.randomInt */): string; // /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/, passes policy
```

### `src/server/admin/permissions.ts` (T1)
```ts
import "server-only";
export type Permission = "requests:read_all" | "requests:edit" | "requests:assign" | "jobs:progress" | "accounts:manage";
export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  admin: ["requests:read_all", "requests:edit", "requests:assign", "accounts:manage"],
  collaborator: ["requests:read_all", "requests:edit", "requests:assign"],
  technician: ["jobs:progress"],
};
export function can(role: StaffRole, p: Permission): boolean;
export type RequestScope = { kind: "all" } | { kind: "assigned"; accountId: string };
/** read_all → all; else assigned to the account. */
export function requestScope(s: { role: StaffRole; accountId: string }): RequestScope;
export function canTechMove(from: RequestStatus, to: RequestStatus): boolean; // TECH_TRANSITIONS
```

### DB (T3 → `0005_staff_roles`, T6 → `0006_staff_sessions`)
```ts
export const staffRoleEnum = pgEnum("staff_role", STAFF_ROLES);
export const staffAccounts = pgTable("staff_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: varchar("username", { length: 32 }).notNull().unique(),
  displayName: varchar("display_name", { length: 60 }).notNull(),
  role: staffRoleEnum("role").notNull(),
  passwordHash: varchar("password_hash", { length: 160 }).notNull(),
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("staff_accounts_username_check", sql`${t.username} ~ '^[a-z0-9._-]{3,32}$'`)]);
// repair_requests: assignedTo: uuid("assigned_to").references(() => staffAccounts.id, { onDelete: "restrict" })
//   + index repair_requests_assigned_to_idx
// request_status_events: actorId: uuid("actor_id").references(() => staffAccounts.id, { onDelete: "restrict" })
export const requestAssignmentEvents = pgTable("request_assignment_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull().references(() => repairRequests.id, { onDelete: "cascade" }),
  fromAccountId: uuid("from_account_id").references(() => staffAccounts.id, { onDelete: "restrict" }),
  toAccountId: uuid("to_account_id").references(() => staffAccounts.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").references(() => staffAccounts.id, { onDelete: "restrict" }), // null = CLI/system
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("request_assignment_events_request_id_idx").on(t.requestId)]);
// admin_sessions (T3): + accountId: uuid("account_id").references(() => staffAccounts.id, { onDelete: "cascade" })
//   + index admin_sessions_account_id_idx; credentialTag stays notNull until T6.
// admin_sessions (T6): accountId .notNull(); credentialTag removed.
```

### `scripts/staff-admin-core.mjs` + `scripts/staff-admin.mjs` (T4)
```js
/** Inside the caller's transaction (pg client). Never begins/commits. */
export async function upsertAdminAccount(client, { username, displayName, passwordHash }) /* : "created" | "updated" */;
```
`created`: insert role admin, `must_change_password = false`. `updated` (row `for update` by username): if role was
technician, un-assign its open jobs (`update repair_requests set assigned_to = null where assigned_to = $id and status
in (<OPEN>) returning id`, one `request_assignment_events` row each, `to` and `actor` null); set role admin, display
name, hash, `must_change_password = false`, `disabled_at = null`; `delete from admin_sessions where account_id = $id`.
CLI: any argv → usage, exit 2; no TTY → exit 2; empty `DATABASE_URL` → `staff-admin: DATABASE_URL is not set`,
exit 2; argon2 missing → exit 1. Prompts on stderr: `Username: ` and `Display name: ` (visible,
`readline/promises` with `output: process.stderr`, closed before the hidden prompts), `New password: `,
`Repeat password: ` (hidden, `readHiddenLine` moved to `scripts/tty-input.mjs`). Invalid username → `staff-admin:
username must be 3-32 characters a-z 0-9 . _ -`; bad display name → `staff-admin: display name must be 1-60
characters`; mismatch / policy → `staff-admin: passwords do not match` / `staff-admin: password must be 12-128
characters with at least 6 different characters`; all exit 1. Then `pg.Client` → `begin` → upsert → `commit`;
stderr `staff-admin: admin account created` or `staff-admin: admin account updated (its sessions were ended)`;
stdout empty. DB error → `rollback`, `staff-admin: failed (<safeErrorCode>)` (from `purge-core.mjs`), exit 1.

### `src/server/admin/accounts-repo.ts` (T5; `changeOwnPassword` added in T12)
```ts
export interface StaffAccount { id: string; username: string; displayName: string; role: StaffRole;
  mustChangePassword: boolean; disabled: boolean; createdAt: Date }
export async function findLoginAccount(username: string, db?): Promise<{ id: string; passwordHash: string; disabled: boolean } | null>;
export async function getActivePasswordHash(accountId: string, db?): Promise<string | null>;
/** Active first, then role in enum order, display_name, id. */
export async function listStaffAccounts(db?): Promise<StaffAccount[]>;
export async function getStaffAccount(id: string, db?): Promise<StaffAccount | null>;
export async function listActiveTechnicians(db?): Promise<{ id: string; displayName: string }[]>; // by display_name, id
export async function createStaffAccount(input: { username: string; displayName: string; role: StaffRole;
  passwordHash: string }, db?): Promise<{ ok: true; id: string } | { ok: false; reason: "username_taken" }>; // 23505 → taken; must_change true
/** T12. One transaction: update hash + must_change false where id and disabled_at is null (0 rows → false);
 *  delete all sessions of the account; insert the new session row (same expiry rule as createSessionRow). */
export async function changeOwnPassword(input: { accountId: string; passwordHash: string; newTokenHash: string }, db?): Promise<boolean>;
```
All functions go through `guard()` (code only).

### Login (T6 pure, wired in T7)
```ts
// src/server/admin/device-cookie.ts
export const DEVICE_COOKIE_DAYS = 180;
export function deviceCookie(nodeEnv: string): { name: "__Host-staff_device" | "staff_device"; options:
  { httpOnly: true; secure: boolean; sameSite: "strict"; path: "/"; maxAge: number } };
/** "v1.<expiry unix seconds, 10 digits>.<base64url HMAC-SHA256(key, "v1.<exp>.<username>"), 43 chars>" */
export function signDeviceToken(username: string, nowMs: number, secret: string): string;
/** Strict regex, expiry > now, timingSafeEqual. Never throws. */
export function verifyDeviceToken(value: string | undefined, username: string, nowMs: number, secret: string): boolean;

// src/server/admin/staff-login.ts (replaces login.ts in T7)
export const LOGIN_LIMITS = { ipFailures: 10, ipWindowMs: 15 * 60_000, accountFailures: 10,
  accountWindowMs: 15 * 60_000, globalFailures: 400, globalWindowMs: 60 * 60_000, maxConcurrent: 2 };
export function createGate(max: number): { tryAcquire(): boolean; release(): void }; // moved unchanged
export const loginLimiters: { ip: RateLimiter; account: RateLimiter; global: RateLimiter };
export const loginGate: ReturnType<typeof createGate>;
export const DUMMY_HASH: string; // a constant valid stored-form hash (random salt/tag literal, m19456 t2 p1)
/** parseAdminHash; unparsable → verify DUMMY_HASH (same timing), log "admin: stored password hash invalid", false. */
export async function verifyStoredPassword(password: string, storedHash: string): Promise<boolean>;
export type LoginResult = { ok: true; token: string; accountId: string; username: string }
  | { ok: false; state: Exclude<LoginFormState, { status: "idle" }> };
export interface LoginDeps {
  available: boolean;
  findAccount(username: string): Promise<{ id: string; passwordHash: string; disabled: boolean } | null>;
  verify(password: string, storedHash: string): Promise<boolean>;
  newToken(): string;
  isTrustedDevice(username: string): boolean;
  limiters: { ip: RateLimiter; account: RateLimiter; global: RateLimiter };
  gate: ReturnType<typeof createGate>;
}
export async function processLogin(fd: FormData, ctx: { nowMs: number; clientIp: string | null }, deps: LoginDeps): Promise<LoginResult>;
```
`processLogin` order (fields `username`, `password`; `state.username` = trimmed input sliced to 64, never the
password): 1. `!available` → `unavailable`. 2. empty trimmed username or empty password → `invalid_credentials`, no
record. 3. `overlong` = existing `exceedsLimit` on username (64) or password (128); `name = overlong ? null :
normalizeUsername(username)`; `trusted = name !== null && isTrustedDevice(name)`; `ipKey` as today;
`accountKey = "user:" + (name ?? "<overlong>")`. 4. Blocked if `!ip.isAllowed(ipKey)` or (`!trusted` and
(`!account.isAllowed(accountKey)` or `!global.isAllowed("global")`)) → log `admin: login rate limited`,
`rate_limited`. 5. `overlong` → record, `invalid_credentials`. 6. `account = await findAccount(name)`. 7.
`!gate.tryAcquire()` → `busy`. 8. `passwordOk = await verify(password, account && !account.disabled ?
account.passwordHash : DUMMY_HASH)`, `finally release`. 9. `account && !account.disabled && passwordOk` →
`{ ok: true, token: newToken(), accountId: account.id, username: name }`. 10. Else record → `invalid_credentials`.
"Record" = `ip.record(ipKey)` always; `account.record(accountKey)` and `global.record("global")` only if
`!trusted`. Exceptions propagate.

### Sessions and auth (T7)
```ts
// sessions-repo.ts
export interface SessionAccount { accountId: string; username: string; displayName: string; role: StaffRole; mustChangePassword: boolean }
export async function createSessionRow(tokenHash: string, accountId: string, db?): Promise<void>; // tx: delete expired/idle rows (all accounts), insert
/** Inner join staff_accounts on account_id, disabled_at is null, not expired, not idle; touch as today. */
export async function findValidSession(tokenHash: string, db?): Promise<SessionAccount | null>;
export async function deleteSession(tokenHash: string, db?): Promise<void>;
export async function deleteAccountSessions(accountId: string, db?): Promise<void>;
// config.ts (replaces parseAdminConfig/getAdminConfig)
/** argon2Available(), cached. Logs once "admin: disabled (argon2 unavailable)" when false, and once
 *  "admin: ADMIN_USERNAME and ADMIN_PASSWORD_HASH are ignored (staff accounts are in the database)" when either is non-empty. */
export function adminAvailable(): boolean;
// auth.ts
export type AdminSession = { tokenHash: string } & SessionAccount;
export const getAdminSession: () => Promise<AdminSession | null>; // cache(); no/malformed cookie or !adminAvailable() → null, no DB call
/** none → redirect("/admin/dang-nhap"); mustChangePassword && !opts.allowPasswordChange → redirect("/admin/doi-mat-khau"). */
export async function requireAdmin(opts?: { allowPasswordChange?: boolean }): Promise<AdminSession>;
/** Pages only: requireAdmin(), then notFound() unless can(role, p). */
export async function requirePermission(p: Permission): Promise<AdminSession>;
export async function startAdminSession(accountId: string, token: string): Promise<void>;
/** As today; "all" = deleteAccountSessions(session.accountId) (own devices only). */
export async function endAdminSession(scope: "current" | "all"): Promise<void>;
```
`loginAction`: as today plus `findAccount: (n) => findLoginAccount(n)`, `verify: verifyStoredPassword`,
`available: adminAvailable()`, `isTrustedDevice: (n) => verifyDeviceToken(jar.get(deviceCookie(NODE_ENV).name)?.value,
n, now, getServerEnv().FORM_TOKEN_SECRET)`. On ok: `startAdminSession(accountId, token)`, then set the device cookie
(`signDeviceToken(username, now, secret)`), `redirect("/admin")` outside the try. Logout never clears the device cookie.

### Requests (T8 reads, T9 writes)
```ts
// src/server/admin/request-scope.ts
/** all → undefined. assigned → assigned_to = id AND (status IN OPEN_STATUSES OR EXISTS (select 1 from
 *  request_status_events e where e.request_id = repair_requests.id and e.to_status = repair_requests.status and
 *  e.changed_at > now() - make_interval(days => TECH_CLOSED_VISIBLE_DAYS))). */
export function scopeWhere(scope: RequestScope): SQL | undefined;

// requests-repo.ts (reads)
export interface RequestListItem { /* existing fields */ assigneeName: string | null }
export async function listRepairRequests(q: { filter: AdminStatusFilter; page: number }, scope: RequestScope, db?): Promise<{ items: RequestListItem[]; hasNext: boolean }>;
export async function countRequestsByStatus(scope: RequestScope, db?): Promise<Record<RequestStatus, number>>;
export type TimelineEvent =
  | { kind: "status"; fromStatus: RequestStatus | null; toStatus: RequestStatus; actorName: string | null; at: Date }
  | { kind: "assignment"; fromName: string | null; toName: string | null; actorName: string | null; at: Date };
export interface RequestDetail extends RequestListItem { description: string | null; adminNote: string | null;
  consentAt: Date; updatedAt: Date; version: string;
  assignee: { id: string; displayName: string; disabled: boolean } | null;
  timeline: TimelineEvent[] /* newest first: at desc, then status before assignment, then id desc */ } // replaces `events`
/** scope.kind !== "all" → null without a query. */
export async function getRepairRequest(id: string, scope: RequestScope, db?): Promise<RequestDetail | null>;
export interface JobDetail { id: string; createdAt: Date; customerName: string; phone: string; address: string;
  serviceCategory: ServiceCategory; urgency: Urgency; preferredTime: string | null; status: RequestStatus;
  description: string | null; version: string }
/** scope.kind !== "assigned" → null without a query; where id = $1 and scopeWhere(scope). */
export async function getJob(id: string, scope: RequestScope, db?): Promise<JobDetail | null>;

// requests-write-repo.ts (updateRepairRequest moves here from requests-repo.ts)
type WriteCtx = { scope: RequestScope; actorId: string };
export type UpdateOutcome = "saved" | "unchanged" | "conflict" | "not_found";
/** scope all only (else "not_found", no query). As today + event actor_id. */
export async function updateRepairRequest(input: { id: string; status: RequestStatus; adminNote: string | null; version: string }, ctx: WriteCtx, db?): Promise<UpdateOutcome>;
export type AssignOutcome = UpdateOutcome | "invalid_assignee";
/** scope all only. Tx: if assigneeId, lock that account `for share`; lock request `for update`; none → not_found;
 *  version ≠ → conflict; same assignee → unchanged; assignee missing/not technician/disabled → invalid_assignee;
 *  update assigned_to; insert assignment event (from, to, actor). */
export async function assignRequest(input: { id: string; assigneeId: string | null; version: string }, ctx: WriteCtx, db?): Promise<AssignOutcome>;
export type ProgressOutcome = "saved" | "conflict" | "not_found" | "not_allowed";
/** scope assigned only. Tx: select … where id and scopeWhere(scope) for update (of repair_requests); none → not_found;
 *  version ≠ → conflict; !canTechMove → not_allowed; update status; event (from, to, actor). */
export async function updateJobProgress(input: { id: string; toStatus: RequestStatus; version: string }, ctx: WriteCtx, db?): Promise<ProgressOutcome>;

// requests-schema.ts additions
export function parseListParams(sp, allowed?: readonly AdminStatusFilter[] /* default ADMIN_STATUS_FILTERS */): { filter; page }; // not allowed → "open"
export function readAssignForm(fd: FormData): { ok: true; data: { id: string; assigneeId: string | null; version: string } } | { ok: false; assignee: string };
// fields id, assignee ("" → null, else uuid), version
export function readProgressForm(fd: FormData): { ok: true; data: { id: string; toStatus: RequestStatus; version: string } } | { ok: false };
// fields id, to (enum), version
```

### Accounts admin repo (T13) — `src/server/admin/account-admin-repo.ts`
```ts
export type AccountOutcome = "saved" | "unchanged" | "not_found" | "self" | "last_admin";
export async function updateStaffAccount(input: { id: string; displayName: string; role: StaffRole }, actorId: string, db?): Promise<AccountOutcome>;
export async function setAccountDisabled(input: { id: string; disabled: boolean }, actorId: string, db?): Promise<AccountOutcome>;
export async function resetAccountPassword(input: { id: string; passwordHash: string }, actorId: string, db?): Promise<"saved" | "not_found" | "self">;
```
Every function, one transaction: (1) `select id, role, disabled_at from staff_accounts where id in ($actor, $target)
or (role = 'admin' and disabled_at is null) order by id for update`; (2) actor not an active admin in that result →
`not_found`; target missing → `not_found`; (3) `self` when target = actor and: role changes (update), any
disable/enable, any reset; own display-name-only change is allowed; (4) `last_admin` if the change would leave zero
active admins; (5) apply. Effects: role change → delete target sessions; role leaves `technician` →
`unassignOpenJobs(tx, target, actor)`; disable → `disabled_at = now()`, delete sessions, `unassignOpenJobs`; enable
→ `disabled_at = null`; already in that state / same values → `unchanged`; reset → hash, `must_change_password =
true`, delete sessions (disabled targets stay disabled). `unassignOpenJobs`: open requests of the target `for update`,
set `assigned_to = null`, one assignment event each (`from` = target, `to` null, actor). Account rows are locked
before request rows.

### Account form readers (T14) — `src/server/admin/accounts-schema.ts`
```ts
export function isAccountId(v: string): boolean;                       // z.uuid()
export function readCreateAccountForm(fd): { ok: true; data: { username; displayName; role: StaffRole } } | { ok: false; fieldErrors: AccountFieldErrors; values: AccountValues };
export function readAccountEditForm(fd): { ok: true; data: { id; displayName; role: StaffRole } } | { ok: false; fieldErrors; values };
export function readAccountTargetForm(fd): { ok: true; data: { id: string; disabled?: boolean } } | { ok: false }; // id, confirm === "yes" required, disabled "1"|"0" for the disable form
export function readChangePasswordForm(fd): { ok: true; data: { current: string; next: string } } | { ok: false; fieldErrors: { current?; next?; repeat? } };
```
Messages: username → "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch
ngang."; taken → "Tên đăng nhập này đã có người dùng."; display name → "Nhập tên hiển thị (tối đa 60 ký tự).";
role/form → "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang."; current empty → "Nhập mật khẩu hiện tại.";
next policy → "Mật khẩu mới phải dài 12–128 ký tự và có ít nhất 6 ký tự khác nhau."; same as current → "Mật khẩu
mới phải khác mật khẩu hiện tại."; repeat → "Hai mật khẩu mới không khớp." Raw caps before NFC as in login (512).

### Routes and permission matrix
| Route / action | File | admin | collab | tech |
|---|---|---|---|---|
| `/admin` | `src/app/admin/page.tsx` | all, 8 chips | all, 8 chips | scoped, `TECH_STATUS_FILTERS`, heading "Việc được giao" |
| `/admin/yeu-cau/[id]` | `.../yeu-cau/[id]/page.tsx` | full + assign | full + assign | `getJob` → job view, else 404 |
| `updateRequestAction` | `.../yeu-cau/[id]/actions.ts` | ✓ | ✓ | `not_found` |
| `assignRequestAction` | same file | ✓ | ✓ | `not_found` |
| `progressAction` | same file | `not_found` | `not_found` | ✓ (scoped) |
| `/admin/tai-khoan`, `/moi`, `/[id]` | `src/app/admin/tai-khoan/**` | ✓ | 404 | 404 |
| `createAccountAction`, `updateAccountAction`, `resetPasswordAction`, `setDisabledAction` | `src/app/admin/tai-khoan/actions.ts` | ✓ | `not_found` | `not_found` |
| `/admin/doi-mat-khau` + `changePasswordAction` | `src/app/admin/doi-mat-khau/{page.tsx,actions.ts}` | ✓ | ✓ | ✓ (also while must-change) |
| logout / logout-all (own) | `src/app/admin/actions.ts` | ✓ | ✓ | ✓ |
Every page: `export const dynamic = "force-dynamic"`; `requireAdmin()`/`requirePermission()` first line; ids
validated before any query. Every action: `requireAdmin()` first, `can()` before reading the form, denial = the
listed state with no repository call; errors → fixed `console.error("admin: <action> failed")` + `server_error`;
`revalidatePath("/admin", "layout")` after any write attempt that reached the repo.

## UI design
Tokens, card, button and input classes as in admin.md. Mobile-first, ≥ 44 px targets, inputs `text-base`, all forms
are Server Actions with `useActionState` and work without JS. Copy exactly as given.

- **AdminHeader** (T10): prop `user: { displayName; role }`; second line `{displayName} · {ROLE_LABELS[role]}`
  (truncate) instead of the shop name.
- **List page** (T10): collab/admin unchanged + card row 3 adds `· Thợ: {assigneeName}` or muted `· Chưa giao`
  (`showAssignee` prop). Technician: `<h1>Việc được giao</h1>`, chips `TECH_STATUS_FILTERS` (StatusFilter gets a
  `filters` prop), no assignee text, empty state "Chưa có việc nào được giao cho bạn." Section "Tài khoản" at the
  bottom: link "Đổi mật khẩu" (`/admin/doi-mat-khau`), admin only link "Quản lý tài khoản" (`/admin/tai-khoan`),
  then the existing logout-all block with text "Đăng xuất tài khoản này trên mọi điện thoại và máy tính.".
- **Detail (admin/collab)** (T11): card "Giao việc" between "Cập nhật" and history: "Đang giao: {name}" (+ " (đã
  khóa)") or "Chưa giao"; `AssignForm` (`"use client"`): hidden `id`, `version` (fresh prop), `<select
  name="assignee">` `min-h-12 text-base` label "Giao cho thợ", options "Chưa giao" (`""`), active technicians, and
  the current assignee if disabled ("{name} (đã khóa)"); selected = `state.assignee ?? current`; button "Lưu giao
  việc" / "Đang lưu…". Alerts: saved "Đã lưu giao việc."; unchanged "Không có gì thay đổi."; conflict "Yêu cầu vừa
  được cập nhật ở nơi khác. Thông tin mới nhất đã được tải lại; kiểm tra rồi lưu lần nữa."; invalid "Thợ này không
  còn nhận việc được. Vui lòng chọn lại."; not_found "Yêu cầu không còn tồn tại."; server_error "Không lưu được do
  lỗi máy chủ. Vui lòng thử lại." No technicians → muted "Chưa có tài khoản thợ nào." (+ admin: link "Thêm tài
  khoản"). History card renamed "Lịch sử": status rows as today; assignment rows "Giao cho {to}" / "Bỏ giao
  {from}" / "Giao lại: {from} → {to}"; second line `<time>` + ` · {actorName}`; assignment with null actor →
  ` · Hệ thống`; status with null actor → time only.
- **Job view (technician)** (T12): back link "‹ Việc được giao"; `RequestSummary` + `RequestInfo` (consent row hidden:
  `consentAt` optional in `RequestDetailsData`); card "Tiến độ": current `StatusBadge`; one `JobProgressForm` per
  allowed target (hidden `id`, `version`, `to`), full-width buttons: to `in_progress` from open → primary "Bắt đầu
  sửa"; to `done` → `bg-emerald-700` "Đã sửa xong"; to `in_progress` from `done` → outline "Chưa xong, sửa tiếp".
  None allowed (cancelled) → muted "Yêu cầu đã hủy, không cần cập nhật." Alerts: saved "Đã cập nhật tiến độ.";
  conflict "Yêu cầu vừa được cập nhật ở nơi khác. Trạng thái mới nhất đã được tải lại."; not_allowed "Không thể
  chuyển sang trạng thái này từ trạng thái hiện tại."; not_found "Việc này không còn được giao cho bạn."; server_error
  as above. Muted footer "Gọi khách trước khi đến. Liên hệ người giao việc nếu cần đổi lịch hoặc hủy."
- **Accounts list** `/admin/tai-khoan` (T15): back "‹ Danh sách yêu cầu"; `<h1>Tài khoản nhân viên</h1>`; primary
  link-button "Thêm tài khoản"; `<ul>` of cards (whole card links to `/admin/tai-khoan/<id>`): display name bold,
  `@username` muted, role pill (admin `bg-sky-100 text-sky-900`, collaborator `bg-indigo-100 text-indigo-900`,
  technician `bg-amber-100 text-amber-900`), "Đã khóa" `bg-slate-200 text-slate-700`, "Chưa đổi mật khẩu"
  `text-amber-800 text-sm`, "Bạn" pill for self.
- **Create** `/admin/tai-khoan/moi` (T15): back "‹ Tài khoản"; `<h1>Thêm tài khoản</h1>`; "Tên hiển thị"
  (`autoComplete="off"`, maxLength 60), "Tên đăng nhập" (`autoCapitalize="none" autoCorrect="off"
  spellCheck={false}` maxLength 32, hint "3–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.
  Không đổi được sau khi tạo."), fieldset "Vai trò" radio cards (label + `ROLE_DESCRIPTIONS`, default technician);
  "Tạo tài khoản" / "Đang tạo…". On `created` the form is replaced by **TempPasswordNotice**: `role="status"` card
  "Đã tạo tài khoản @{username}." / "Mật khẩu tạm thời (chỉ hiện một lần):" / the password in `font-mono text-2xl
  tracking-wider select-all` / "Hãy đưa mật khẩu này trực tiếp hoặc qua điện thoại cho đúng người dùng. Khi đăng
  nhập lần đầu, họ phải đặt mật khẩu mới." / links "Về danh sách tài khoản", "Thêm tài khoản khác".
- **Account detail** `/admin/tai-khoan/[id]` (T16): summary card (name, @username, role pill, "Đang hoạt động"/"Đã
  khóa", "Tạo lúc {time}"). Card "Thông tin": edit form (display name + role radios; for self the role is shown as
  text with hidden `role` = current and "Bạn không thể đổi vai trò của chính mình."), "Lưu thay đổi". Not self:
  card "Mật khẩu": "Tạo mật khẩu tạm thời mới. Người dùng bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi
  đăng nhập lại." + required checkbox "Tôi chắc chắn" (`name="confirm" value="yes"`) + outline "Đặt lại mật khẩu" →
  TempPasswordNotice (without the "Thêm" link). Card "Khóa tài khoản" (active): "Người dùng bị đăng xuất ngay và
  không đăng nhập được nữa. Việc chưa xong đang giao cho người này sẽ được bỏ giao để giao lại." + checkbox + danger
  "Khóa tài khoản"; (disabled): "Mở khóa để người này đăng nhập lại. Việc cũ không được giao lại." + checkbox +
  "Mở khóa". Self: muted "Đây là tài khoản của bạn." + link "Đổi mật khẩu". Alerts: saved "Đã lưu."; unchanged
  "Không có gì thay đổi."; self "Bạn không thể làm việc này với tài khoản của chính mình."; last_admin "Phải còn ít
  nhất một quản trị viên đang hoạt động."; not_found "Không tìm thấy tài khoản."; invalid (checkbox missing) "Hãy
  đánh dấu "Tôi chắc chắn" rồi bấm lại."; server_error "Không lưu được do lỗi máy chủ. Vui lòng thử lại."
- **Change password** `/admin/doi-mat-khau` (T13): AdminHeader; `<h1>` "Đặt mật khẩu mới" when must-change (with
  amber note "Bạn đang dùng mật khẩu tạm thời. Hãy đặt mật khẩu mới để tiếp tục.") else "Đổi mật khẩu" (+ back link).
  Hidden `<input autoComplete="username" value={username} readOnly className="hidden">`; "Mật khẩu hiện tại"
  (`current-password`), "Mật khẩu mới" (`new-password`, hint "12–128 ký tự, ít nhất 6 ký tự khác nhau."), "Nhập lại
  mật khẩu mới" (`new-password`); all `type="password"`, never pre-filled, maxLength 512; "Lưu mật khẩu mới" /
  "Đang lưu…". Alerts: wrong_current "Mật khẩu hiện tại không đúng."; rate_limited "Có quá nhiều lần nhập sai. Vui
  lòng thử lại sau 15 phút."; busy / server_error as login; field errors under fields.
- **Login** (T7): `<h1>Đăng nhập</h1>`; footnote "Trang dành riêng cho nhân viên của cửa hàng."; unavailable
  message "Đăng nhập tạm thời không dùng được do lỗi cấu hình máy chủ."

## Tasks
Every task: lint, typecheck, `npm test`, build pass with no DB; no new dependency; never read `.env*`; DB tests only
as `*.integration.test.ts`/`.mjs` inside `db.transaction(… tx.rollback())` (pg-only CLI tests: `begin` … `rollback`),
asserting only on rows they created (usernames `t-<8 random hex>`, requests with year-2999 `created_at`). A task that
adds/removes a `"use server"` export updates `src/app/admin/entry-inventory.test.ts`. Update obsolete tests of
changed modules in the same task (listed per task where known). Files < 300 lines (split helpers if needed).

| ID | Task | Files | Depends on |
|----|------|-------|------------|
| T1 | Lib + permission matrix | `src/lib/staff.ts`, `src/server/admin/permissions.ts`, `src/server/admin/permissions.test.ts` | — |
| T2 | Names, password policy, temp password | `scripts/staff-names.mjs`, `scripts/staff-names.test.mjs`, `src/server/admin/staff-names.ts`, `scripts/admin-password-core.mjs` (+ test), `src/server/admin/temp-password.ts` (+ test) | — |
| T3 | Schema + `0005_staff_roles` (additive) | `src/server/db/schema.ts`, `drizzle/**`, `src/server/db/staff-schema.integration.test.ts` | T1 |
| T4 | Bootstrap CLI | `scripts/staff-admin.mjs`, `scripts/staff-admin-core.mjs`, `scripts/tty-input.mjs`, `scripts/staff-admin.test.mjs`, `scripts/staff-admin.integration.test.mjs`; delete `scripts/admin-hash.mjs` + test (move `readHiddenLine` tests to `scripts/tty-input.test.mjs`); `package.json`, `Dockerfile` | T2, T3 |
| T5 | Accounts read repo + create | `src/server/admin/accounts-repo.ts`, `src/server/admin/accounts-repo.integration.test.ts` | T3 |
| T6 | Login logic (pure, not wired) | `src/server/admin/device-cookie.ts`, `src/server/admin/staff-login.ts`, `src/server/admin/{device-cookie,staff-login}.test.ts` | T1, T2 |
| T7 | Switch sessions/auth/login to accounts + `0006` | `schema.ts`, `drizzle/**`, `sessions-repo.ts`, `auth.ts`, `config.ts`, `src/app/admin/dang-nhap/actions.ts`, `login-form.tsx`; delete `login.ts` + `login*.test*.ts`; update `auth.test.ts`, `config.test.ts`, `sessions-repo.integration.test.ts`, `admin-flow.*`, `auth-boundary.test.ts`, `login-pipeline.test.ts`, `login-form*.test.tsx` | T4, T5, T6 |
| T8 | Request reads with scope | `src/server/admin/request-scope.ts`, `requests-repo.ts`, `requests-schema.ts`, `requests-repo.integration.test.ts` (+ new `request-scope.integration.test.ts`), `requests-schema.test.ts` | T3, T1 |
| T9 | Request writes: actor, assign, progress | `src/server/admin/requests-write-repo.ts` (+ `requests-repo-update.integration.test.ts`, `requests-repo-transaction.test.ts` moved to it), `requests-assign.integration.test.ts`, `requests-progress.integration.test.ts` | T8 |
| T10 | List page by role + header + card | `src/app/admin/page.tsx`, `admin-header.tsx`, `request-card.tsx`, `status-filter.tsx`, `page.test.tsx`, `admin-ui.test.tsx` | T7, T8 |
| T11 | Detail (admin/collab): assign + timeline + actor | `yeu-cau/[id]/{page.tsx,actions.ts}`, `assign-form.tsx`, `status-history.tsx` → `timeline.tsx`, tests (`actions.test.ts`, `page.test.tsx`, `assign-form.test.tsx`) | T9, T10 |
| T12 | Technician job view + progress | `yeu-cau/[id]/page.tsx` (branch), `actions.ts` (`progressAction`), `job-view.tsx`, `job-progress-form.tsx`, `request-details.tsx`, tests | T11 |
| T13 | Change password + forced change | `accounts-repo.ts` (`changeOwnPassword` + integration case), `accounts-schema.ts` (`readChangePasswordForm`), `doi-mat-khau/{page.tsx,actions.ts}`, `change-password-form.tsx`, tests | T7 |
| T14 | Account admin repo | `src/server/admin/account-admin-repo.ts`, `account-admin-repo.integration.test.ts`, `accounts-schema.ts` (remaining readers + `accounts-schema.test.ts`) | T5, T9, T13 |
| T15 | Accounts list + create UI | `tai-khoan/{page.tsx,actions.ts}`, `tai-khoan/moi/page.tsx`, `account-card.tsx`, `create-account-form.tsx`, `temp-password-notice.tsx`, tests | T13, T14 |
| T16 | Account detail UI | `tai-khoan/[id]/page.tsx`, `tai-khoan/actions.ts` (update/reset/disable), `account-edit-form.tsx`, `account-danger-forms.tsx`, tests | T15 |
| T17 | Role boundary test | `src/app/admin/role-boundary.test.ts` (+ `entry-inventory.test.ts`) | T12, T16 |
| T18 | Privacy, docs, config cleanup | `src/app/(site)/chinh-sach-bao-mat/page.tsx`, `src/components/pages.test.tsx`, `docs/DEPLOY.md`, `docs/DATA-REQUESTS.md`, `compose.yaml`, `env.example` | T17 |

Parallel: T1 ∥ T2; T4 ∥ T5 ∥ T6 after T3; T8 ∥ T7; T13 ∥ T9–T12 (T13 creates `accounts-schema.ts`, so T14
waits for it). **User can try**: after T7 (CLI admin logs
in, existing pages), T10 (list per role), T12 (technician flow), T16 (account screens). Do not deploy before T18.

### Task notes
- **T1** tests: matrix table for every role × permission; `requestScope`; `canTechMove` for all 36 pairs.
- **T2** tests: username normalisation (`" Tho.An "` → `"tho.an"`, Vietnamese letters invalid), display name (bidi
  and control chars removed, 60/61); policy `aaaaaaaaaaaa` / `abababababab` too_simple, 6 distinct ok, NFD = NFC;
  temp password format, policy-valid, uses only the alphabet, regenerates when a fake `rand` first yields a
  too-simple value.
- **T3**: `npm run db:generate -- --name=staff_roles`; check the SQL has no `UPDATE`/`DEFAULT` on `repair_requests`;
  `db:migrate` twice; on a dev DB with rows, record in Notes `count(*)` and `max(updated_at)` of `repair_requests`
  before/after (must be equal). Integration test: username check rejects `Bad Name`; FK restrict blocks deleting a
  referenced account; deleting a request cascades both event tables (all in rollback).
- **T4** tests: argv/TTY/env refusals; prompts via injected `io` (as `admin-hash`'s `main(argv, io)`); stdout
  empty; integration: create → row admin, must_change false; existing technician with an open and a done job →
  updated, open job un-assigned with one event (actor null), done job kept, its session rows gone, disabled_at null.
  Dockerfile: replace the admin-hash COPY with `staff-admin.mjs staff-admin-core.mjs staff-names.mjs tty-input.mjs
  admin-password-core.mjs purge-core.mjs`. `package.json`: remove `admin:hash`, add
  `"staff:admin": "node --env-file-if-exists=.env scripts/staff-admin.mjs"`.
- **T5** integration: create → must_change true; duplicate → `username_taken`; `findLoginAccount` disabled flag;
  `getActivePasswordHash` null when disabled; list order; technicians list excludes disabled and other roles.
- **T6** tests: device token round trip, other username false, expired false, tampered/malformed false, cookie
  options per `NODE_ENV`; `processLogin`: every step of the order (verify called for unknown and disabled accounts
  with `DUMMY_HASH`; disabled + right password → invalid; 10 failures on one username from 10 IPs → 11th
  rate_limited; same with trusted device → allowed; global 400 → rate_limited unless trusted; per-IP applies even
  when trusted; state never contains the password); `verifyStoredPassword` with a garbage hash → false + log line.
- **T7**: in `0006` put `DELETE FROM "admin_sessions";--> statement-breakpoint` first. Remove `ADMIN_*` use from
  code only (compose/env docs in T18). Tests to cover: disabled account's existing session → `null` at next
  request; must-change redirect for pages and actions except `allowPasswordChange`; `endAdminSession("all")` deletes
  only own sessions; login sets both cookies; device cookie not cleared on logout. Manual (Notes): built server +
  CLI-created admin: login, logout, `Set-Cookie` attributes of both cookies.
- **T8** integration: technician scope list/count/getJob: assigned open visible; assigned done with a done event 2 days
  ago visible, 4 days ago invisible; unassigned and another tech's invisible; `getRepairRequest` with assigned scope
  → null and `getJob` with all scope → null (spy: no query); timeline order and names.
- **T9** integration: actor on status events; assign saved/unchanged/conflict/not_found/invalid_assignee (collaborator,
  disabled, unknown uuid) and events; progress per transition, not_allowed, conflict, foreign job → not_found with
  no write; `updated_at` moves on assign (retention note).
- **T10–T12, T15, T16**: page/action unit tests with mocked auth/repos: role-specific rendering, denial states without
  repo calls, alerts per state, no-JS form fields (names/hidden inputs). Manual phone check at 375 px, JS off, per
  page (Notes).
- **T13** tests: wrong current → recorded on the account limiter; 11th → rate_limited without verify; success
  rotates the session (old row gone, cookie replaced) and clears must-change; must-change user reaches only this page.
- **T14** integration: every outcome incl. two-admin case (`last_admin` impossible via UI, test by passing an actor who
  is not an admin → `not_found`), self rules, role change revokes sessions, disable un-assigns open jobs with events,
  enable leaves assignments, reset sets must-change and revokes sessions.
- **T17**: one table-driven test over every page and action × {admin, collaborator, technician, must-change user,
  no session}: allowed → repo called with the right scope; denied → 404 / `not_found` / redirect and **no** repo
  call; forged technician posts to `updateRequestAction`/`assignRequestAction` and to `progressAction` for an
  unassigned id return `not_found` and write nothing.
- **T18**: privacy text below; `DEPLOY.md` "Admin" rewritten (upgrade: `up -d --build` then the CLI at once; first
  admin; recovery = CLI; remove `ADMIN_*` from `.env`; roles; disable vs. delete; log out everyone =
  `delete from admin_sessions;`; lockout incl. known devices); `DATA-REQUESTS.md`: access query also lists status and
  assignment history with the actor's **role** (not name), and a "Staff accounts" section (stored: username, display
  name, role, password hash, must-change flag, created/disabled time, session rows without IP, actor references in
  request history which are deleted with the request 24 months after its last update; limiter counters in memory;
  device cookie on the staff phone. Leaving staff: disable at once. Deletion: anonymise in a transaction
  `update staff_accounts set display_name = 'Nhân viên cũ', username = 'old-' || left(id::text, 8),
  password_hash = '<a fresh hash>' , disabled_at = coalesce(disabled_at, now()) where id = :'sid'`; deleting the row
  only works once no history references it). `compose.yaml`/`env.example`: remove `ADMIN_*`.

### Privacy text (T18, exact; replaces the "Ai xem được dữ liệu" section; `{name}` = `siteConfig.name`)
"Ai xem được dữ liệu":
1. "Nhân viên của {name} xem yêu cầu của bạn qua trang quản trị có đăng nhập, theo ba mức quyền:"
2. List: "Quản trị viên: xem mọi yêu cầu, cập nhật trạng thái và ghi chú nội bộ, giao việc cho thợ, quản lý tài
   khoản nhân viên." / "Cộng tác viên: xem mọi yêu cầu, gọi điện cho bạn, cập nhật trạng thái và ghi chú nội bộ, giao
   việc cho thợ." / "Thợ: chỉ xem các yêu cầu được giao cho mình, gồm họ tên, số điện thoại, địa chỉ và nội dung
   yêu cầu, để liên hệ và đến sửa; thợ cập nhật tiến độ (đang sửa, hoàn thành). Thợ không xem được ghi chú nội bộ.
   Khi yêu cầu được giao cho người khác, thợ trước đó không xem được nữa; yêu cầu đã hoàn thành hoặc đã hủy chỉ còn
   hiện với thợ trong 3 ngày."
3. "Tài khoản nhân viên bị khóa mất quyền truy cập ngay. Hệ thống ghi lại ai đã đổi trạng thái hoặc giao việc; lịch
   sử này được lưu cùng yêu cầu và bị xóa cùng yêu cầu. Ghi chú nội bộ và lịch sử này cũng là dữ liệu bạn có thể
   yêu cầu xem."
4. "Khi nhân viên gọi điện cho bạn, số điện thoại của bạn sẽ có trong nhật ký cuộc gọi trên điện thoại của họ."
5. "Ngoài trang quản trị, người có quyền truy cập máy chủ, cơ sở dữ liệu hoặc bản sao lưu cũng có thể xem dữ liệu:
   người quản lý kỹ thuật của {name} (ví dụ khi xử lý yêu cầu xem, sửa hoặc xóa dữ liệu của bạn) và nhà cung cấp
   dịch vụ máy chủ nơi đặt hệ thống."
Retention section: the example becomes "(ví dụ: khi đổi trạng thái, giao việc cho thợ hoặc sửa thông tin theo đề
nghị của bạn)". `pages.test.tsx` asserts each sentence piece and that "Chỉ người quản lý" is gone.

## Acceptance criteria
- [ ] Dependencies and lockfile unchanged; lint, typecheck, `npm test`, build pass without DB.
- [ ] Migrations: `0005` leaves `repair_requests` count and `max(updated_at)` unchanged; `0006` deletes old sessions;
      `db:migrate` twice is a no-op; existing requests are unassigned, existing events have `actor_id null`.
- [ ] `staff:admin` creates the first admin and recovers a locked-out one; refuses args/no TTY; prints no secret.
- [ ] Login works for every active role; unknown, disabled and wrong-password attempts give the same message and all
      run argon2; per-IP, per-account and global limits as specified; a known-device browser is not locked out by
      account/global limits; the 3rd concurrent attempt is "busy".
- [ ] Role, disabled state and must-change are read from the DB on every request; disable, role change and password
      reset/change end the affected sessions at once; disabled accounts cannot log in.
- [ ] Technician: list, counts, detail and every action only reach assigned requests within the visibility rule;
      any other id (existing or not) gives the same 404 / `not_found` and no write; no note, history or consent shown.
- [ ] Technician transitions exactly as `TECH_TRANSITIONS`; admin/collaborator any-to-any + note + assign.
- [ ] Every status and assignment event stores the actor; history shows names; legacy events still render.
- [ ] Collaborator and technician get 404 on account pages and `not_found` from account actions without a repo call.
- [ ] Admin can create (temporary password shown once, never in URL/log), edit name/role, reset, disable, enable;
      self-role/self-disable/self-reset refused; the last active admin cannot be removed.
- [ ] Must-change users can reach only `/admin/doi-mat-khau` and logout; the change rotates the session.
- [ ] Reassignment/disable: previous technician loses access at the next request; open jobs of a disabled
      technician become unassigned with an event.
- [ ] Privacy page has the exact new text; DEPLOY.md and DATA-REQUESTS.md cover the T18 items; no `ADMIN_*` left in
      compose/env template.
- [ ] `test:integration` passes and leaves pre-existing rows of all tables unchanged.
- [ ] 375 px phone check, JS on and off: login, forced change, list per role, assign, progress buttons, account
      create/reset/disable.

## Out of scope
- More roles, per-permission editing, teams/areas, multiple assignees, self-assignment by technicians, technician
  notes/photos/signatures, scheduling calendar, notifications (004), assignee filter on the list.
- 2FA, password reset by e-mail/SMS, temp-password expiry, account deletion in the UI, username change, audit log of
  account changes or note edits (only status/assignment events have actors), "log out everyone" button.
- DB-backed rate limits, CSP (AD-04 rest), LS-06 (DB superuser), maps/Zalo links for customers.
- Changing `scripts/dev.sh`, `compose.dev.yaml`, `CLAUDE.md`, `.claude/**`; reading or editing `.env*`.

## Notes from implementation / review
<!-- agents append here: blockers, diagnoses, follow-ups -->
- Orchestrator (2026-11-30): approved; build not started (user will resume with /continue). `feat/roles` is stacked on
  `feat/admin`, which is not merged into `main` yet. Lessons from earlier features:
  - Implementers have a 40-turn limit. T7 is large: consider running it as two implementer calls, or tell it to do
    code and unit tests first and the built-server check last.
  - Built-server checks that log in must use a temporary database inside the dev Postgres, never `app_dev` (login
    deletes session rows). Pass env values inline; never read `.env*`.
  - Commands that copy the repo to a scratch folder with `rm -rf`, and mutation checks on copies, were denied by the
    permission system: do not attempt them. The "build with no .env file" check stays unverified.
  - The user may be running `scripts/dev.sh`; stopping it also stops the dev DB.
- T7 part 2 (implementer, 2026-12-02): temp DB `t7b_<random>` in the dev Postgres, all 7 migrations applied, dropped at
  the end (app_dev untouched, no `.env*` read by me). No production code changed.
  - `npm run test:integration` on the temp DB: 12 files, 111 tests, all passed.
  - Built server: `npm run build` ok; run with `node .next/standalone/server.js` (`next start` warns with `output:
    standalone`), `NODE_ENV=production`, inline env. In production `FORM_TOKEN_SECRET` must not be the public sample
    from env.example (health showed `db: down` until a random one was used). Next itself logs the "ADMIN_USERNAME and
    ADMIN_PASSWORD_HASH are ignored" line because it loads `.env` at start.
  - `staff:admin` refuses without a TTY (exit 2, "run this in an interactive terminal"), as specified. Accounts were
    created by a scratchpad script that calls `hashAdminPassword` + `upsertAdminAccount` (the CLI's own core) for the
    admin, plus a plain insert for a collaborator with `must_change_password = true`.
  - Login (no-JS multipart POST via `curl --form-string`): 303 to `/admin`; wrong password: 200 + the single generic
    alert, no Set-Cookie. Set-Cookie on success:
    `__Host-admin_session=<43 chars>; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=lax` and
    `__Host-staff_device=v1.<exp>.<43 chars>; Path=/; Max-Age=15552000 (180 d); Secure; HttpOnly; SameSite=strict`.
  - Logout ("Đăng xuất" form): 303 to `/admin/dang-nhap`; only `__Host-admin_session` is cleared (expired 1970); no
    Set-Cookie for the device cookie. Old token afterwards: 307 to login; `admin_sessions` row count 0.
  - Must-change account: login 303 to `/admin`, then `/admin` and `/admin/yeu-cau/<id>` give 307 to
    `/admin/doi-mat-khau`. Note: until T13 `/admin/doi-mat-khau` is not a 404 but a self-redirect loop, because the
    catch-all `src/app/admin/[...rest]/page.tsx` calls `requireAdmin()` without `allowPasswordChange`. T13 replaces it
    with the real page; no action needed before then.
- Orchestrator (2026-12-02): review + security audit done (docs/security/audit-2026-12-02-roles.md). Fixed: RO-01 (separate
  `pwchange:<accountId>` limiter), role check on the progress actor lock, docs sentences. Open, need the owner before launch:
  RO-02 (technician can reopen/redo a done job, restarting the 3-day window and 24-month retention; contradicts the privacy text)
  and RO-07 (is "Nhân viên" right if collaborators/technicians are outside contractors). Follow-ups, not fixed here: RO-03
  (device cookie tied to username only, cannot be revoked), RO-04 (small races: login vs reset; status/assign do not re-check
  actor active), RO-05 (admins can reset other admins, no change log), RO-06 (create/reset skip the argon2 gate), RO-08, RO-09,
  RO-10. Not done: manual 375 px / JS-off check of /admin/doi-mat-khau and /admin/tai-khoan/[id]; tests for device-cookie through
  the real loginAction and for log redaction across all repos. Reviewer accepted: not_allowed for malformed progress posts,
  position-keyed JobProgressForm, '!'||uuid placeholder in the anonymise SQL, combined commits, unreachable last_admin branch.
