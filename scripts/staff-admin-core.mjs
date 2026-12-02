// Bootstrap admin account: the database part of `npm run staff:admin`.
// Plain ESM without dependencies. Nothing here logs.

// Mirror of OPEN_STATUSES in src/lib/admin.ts (a test keeps them equal).
export const OPEN_STATUSES = ["new", "contacted", "scheduled", "in_progress"];

/**
 * Creates the admin account, or turns an existing account of any role into an
 * enabled admin with a new password. Runs inside the caller's transaction (a
 * pg client): it never begins or commits.
 *
 * On update: the open jobs of a former technician are un-assigned (one
 * assignment event each, no actor), the account is re-enabled and all of its
 * sessions are deleted.
 *
 * @param {{ query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> }} client
 * @param {{ username: string, displayName: string, passwordHash: string }} account
 * @returns {Promise<"created" | "updated">}
 */
export async function upsertAdminAccount(
  client,
  { username, displayName, passwordHash },
) {
  const existing = await client.query(
    "select id, role from staff_accounts where username = $1 for update",
    [username],
  );
  const row = existing.rows[0];

  if (!row) {
    await client.query(
      `insert into staff_accounts
         (username, display_name, role, password_hash, must_change_password)
       values ($1, $2, 'admin', $3, false)`,
      [username, displayName, passwordHash],
    );
    return "created";
  }

  if (row.role === "technician") {
    const freed = await client.query(
      `update repair_requests set assigned_to = null
        where assigned_to = $1 and status = any($2::request_status[])
        returning id`,
      [row.id, OPEN_STATUSES],
    );
    if (freed.rows.length > 0) {
      await client.query(
        `insert into request_assignment_events
           (request_id, from_account_id, to_account_id, actor_id)
         select unnest($1::uuid[]), $2, null, null`,
        [freed.rows.map((r) => r.id), row.id],
      );
    }
  }
  await client.query(
    `update staff_accounts
        set role = 'admin', display_name = $2, password_hash = $3,
            must_change_password = false, disabled_at = null
      where id = $1`,
    [row.id, displayName, passwordHash],
  );
  await client.query("delete from admin_sessions where account_id = $1", [
    row.id,
  ]);
  return "updated";
}
