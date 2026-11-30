# Data subject requests (access, correction, deletion)

For staff with shell access to the server. **All query output is personal data: never paste it into
chats, tickets, email drafts or logs.**

## 1. Check identity first
1. On the incoming call, disclose nothing, not even whether a record exists. Note the number given.
2. Look it up (sections 2 and 3).
3. Hang up and call back the number **stored** in the database, never one the caller dictates.
4. On that call, have the person confirm the name and the rough address or request date.
5. Do not read out a row whose name or address is not the caller's; only delete it if they ask.

If there is no matching row, or the checks fail, disclose and change nothing.

## 2. Open a session (production)
    docker compose exec -e PSQL_HISTORY=/dev/null db psql -U app -d app

Type all later commands at the psql prompt; answer `\prompt` without quotes. Stored phones are
E.164: `0912 345 678` is `+84912345678`.

    \prompt 'Phone (E.164, e.g. +84912345678): ' phone
    \x auto

## 3. Access
All columns, including the internal `admin_note` (note the row count and ids):

    select * from repair_requests where phone = :'phone' order by created_at;

## 4. Correction
    \prompt 'Request id: ' rid
    \prompt 'New value: ' new_value

Replace `<column>` with one column name, e.g. `customer_name`, `address`, `phone`, `preferred_time`,
`description`. A new phone must be E.164 `+84…` with no spaces: the database does not check this.
Check that the new value is not empty and fits (name 80, address 200, preferred time 100,
description 1000 characters).

    begin; update repair_requests set <column> = :'new_value' where id = :'rid' and phone = :'phone';

`UPDATE 1`: type `commit;`. Anything else: type `rollback;`.

A real change restarts the 24-month retention period for that request. After changing a phone, set
`phone` again (`\prompt`, section 2) with the new number before further commands.

## 5. Deletion
Run the access query again, then:

    begin; delete from repair_requests where phone = :'phone';

`DELETE n` with `n` = the row count of the access query: type `commit;`. Any other count: type
`rollback;` and start again. Status history is deleted with its request (cascade).

To delete one request by id (also used to re-apply a deletion after a backup restore):

    \prompt 'Request id: ' rid
    begin; delete from repair_requests where id = :'rid';

`DELETE 1`: type `commit;`. Otherwise type `rollback;` (`DELETE 0`: no such request).

## 6. Errors and closing
- After **any** error inside `begin`, type `rollback;` and start that step again.
- Never leave a transaction open (the prompt shows `*` or `!` before `#`). Quit with `\q`.
- A failed statement is written to the `db` container log **with the values you typed** (phone, new
  value). This log rotates by size only. Do not share `docker compose logs db` without checking it.

## 7. Afterwards
- Record offline: date, request type, row count and the **deleted request ids** (UUIDs only, needed
  after a backup restore). Never record the phone number or name.
- Tell the person that older backups may still hold their data until those backups are deleted.

## Why this is safe
- psql quotes `:'var'` as an SQL literal, so a typed value cannot run as SQL.
- The shell command holds no personal data (no shell history leak); psql history is off.
- This does not cover your terminal's scrollback or recordings, or the error log noted above.
