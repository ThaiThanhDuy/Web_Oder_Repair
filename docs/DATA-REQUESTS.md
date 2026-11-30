# Data subject requests (access, correction, deletion)

For staff with shell access to the server. **All query output is personal data: never paste it into
chats, tickets, email drafts or logs.**

The admin page (`/admin`) lists requests by status and opens one by its id, but it has no search,
cannot verify identity, and cannot edit customer details or delete a request. Access, correction and
deletion requests still follow this runbook. A status or internal note change saved in the admin
counts as an update, so it restarts the 24-month retention period; saving with no change does not.

## 1. Check identity first
1. On the incoming call, disclose nothing, not even whether a record exists. Note the number given.
2. Look it up (sections 2 and 3).
3. Hang up and call back the number **stored** in the database, never one the caller dictates.
4. On that call, have the person confirm the name and the rough address or request date.
5. Do not read out a row whose name or address is not the caller's; only delete it if they ask.

These checks cover only the number you called back. For a live request, every change and deletion
below therefore also requires `phone`: set it to that stored number and no other. `UPDATE 0` or
`DELETE 0` means the id does not belong to it: check the id; never drop the phone condition.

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

### Erase one optional field
Only `preferred_time`, `description` and the internal `admin_note` can be emptied; every other
column is required. Do not use the command above with an empty value (it stores an empty string,
not "no value"). Replace `<column>` with one of the three names:

    \prompt 'Request id: ' rid
    begin; update repair_requests set <column> = null where id = :'rid' and phone = :'phone';

`UPDATE 1`: type `commit;`. Anything else: type `rollback;`. Check with the access query. Erasing a
value also counts as a change for the retention period; an already empty field changes nothing.

## 5. Deletion
### All requests of this phone number
This deletes every row on the number, also rows under another name: tell the caller which rows go.
If only some should go, delete them one by one (next part). Run the access query again, then:

    begin; delete from repair_requests where phone = :'phone';

`DELETE n` with `n` = the row count of the access query: type `commit;`. Any other count: type
`rollback;` and start again. Status history is deleted with its request (cascade).

### One live request
    \prompt 'Request id: ' rid
    begin; delete from repair_requests where id = :'rid' and phone = :'phone';

`DELETE 1`: type `commit;`. Anything else: type `rollback;`.

### Only after a backup restore: re-apply a recorded deletion
Use this id-only command **only** for an id in the offline record (section 7) of a deletion that was
already carried out, which a restore has brought back. **Never for a live or new request:** nothing
ties it to the caller, so one wrong id deletes another person's data.

    \prompt 'Request id from the offline record: ' rid
    begin; delete from repair_requests where id = :'rid';

`DELETE 1`: type `commit;`. Otherwise type `rollback;` (`DELETE 0`: the row is not there).

## 6. Errors and closing
- After **any** error inside `begin`, type `rollback;` and start that step again.
- Never leave a transaction open (the prompt shows `*` or `!` before `#`). Quit with `\q`.
- The production `db` log leaves out the failing statement and the error details, **but keeps the
  main error message, which can quote what you typed**: e.g. a phone or name pasted at an id prompt
  (`invalid input syntax for type uuid: "..."`), an invalid enum or date value, or the text next to
  a syntax error. The dev database logs the whole statement. These logs rotate by size only. Do not
  share `docker compose logs db` without checking it ([DEPLOY.md](DEPLOY.md), Logs).

## 7. Afterwards
- Record offline: date, request type, row count and the **deleted request ids** (UUIDs only, needed
  after a backup restore). Never record the phone number or name. A restore also brings back erased
  optional fields; this record does not cover them.
- Tell the person that older backups may still hold their data until those backups are deleted.

## Why this is safe
- psql quotes `:'var'` as an SQL literal, so a typed value cannot run as SQL.
- The shell command holds no personal data (no shell history leak); psql history is off.
- This does not cover your terminal's scrollback or recordings, or the `db` log noted above.
