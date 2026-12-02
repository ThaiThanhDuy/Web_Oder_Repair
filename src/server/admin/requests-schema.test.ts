import { describe, expect, it } from "vitest";
import { ADMIN_STATUS_FILTERS } from "@/lib/admin";
import { REQUEST_STATUSES } from "@/lib/booking";
import { TECH_STATUS_FILTERS } from "@/lib/staff";
import {
  isRequestId,
  parseListParams,
  readAssignForm,
  readProgressForm,
  readUpdateForm,
} from "./requests-schema";

const ID = "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d";
const VERSION = "2026-11-30T07:05:00.123456Z";
const NOTE_ERROR = "Ghi chú tối đa 2000 ký tự.";
const FORM_ERROR = "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.";

describe("parseListParams", () => {
  it("defaults to the open filter and page 1", () => {
    expect(parseListParams({})).toEqual({ filter: "open", page: 1 });
  });

  it.each(ADMIN_STATUS_FILTERS)("accepts the filter %s", (filter) => {
    expect(parseListParams({ status: filter }).filter).toBe(filter);
  });

  it.each(["", "NEW", "new ", "deleted", "__proto__", "toString"])(
    "reads the unknown status %j as open",
    (status) => {
      expect(parseListParams({ status }).filter).toBe("open");
    },
  );

  it("uses the first value of an array", () => {
    expect(
      parseListParams({ status: ["done", "new"], page: ["3", "4"] }),
    ).toEqual({ filter: "done", page: 3 });
    expect(parseListParams({ status: ["junk", "done"], page: [] })).toEqual({
      filter: "open",
      page: 1,
    });
  });

  it.each([
    ["1", 1],
    ["2", 2],
    ["10000", 10000],
  ])("accepts page %j", (page, expected) => {
    expect(parseListParams({ page }).page).toBe(expected);
  });

  it.each([
    "0",
    "10001",
    "-1",
    "1.5",
    "2abc",
    "abc",
    "",
    " 2",
    "1e3",
    "0x10",
    "Infinity",
    "9".repeat(400),
  ])("reads page %j as 1", (page) => {
    expect(parseListParams({ page }).page).toBe(1);
  });
});

describe("parseListParams with an allowed list", () => {
  it.each(TECH_STATUS_FILTERS)("accepts the allowed filter %s", (filter) => {
    expect(
      parseListParams({ status: filter }, TECH_STATUS_FILTERS).filter,
    ).toBe(filter);
  });

  it.each(["new", "contacted", "scheduled", "in_progress", "junk"])(
    "reads the filter %s as open when it is not allowed",
    (status) => {
      expect(
        parseListParams({ status, page: "2" }, TECH_STATUS_FILTERS),
      ).toEqual({ filter: "open", page: 2 });
    },
  );
});

describe("isRequestId", () => {
  it("accepts a UUID", () => {
    expect(isRequestId(ID)).toBe(true);
    expect(isRequestId(crypto.randomUUID())).toBe(true);
  });

  it.each(["", "1", "abc", `${ID} `, `${ID}'`, ID.slice(1), `{${ID}}`])(
    "rejects %j",
    (value) => {
      expect(isRequestId(value)).toBe(false);
    },
  );
});

/** A valid form; `null` removes a field. */
function form(overrides: Record<string, string | Blob | null> = {}): FormData {
  const fields = {
    id: ID,
    status: "contacted",
    note: "Gọi lại buổi chiều",
    version: VERSION,
    ...overrides,
  };
  const fd = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value !== null) fd.set(name, value);
  }
  return fd;
}

function noteOf(note: string): string | null {
  const result = readUpdateForm(form({ note }));
  if (!result.ok) return expect.fail("form should be valid");
  return result.data.adminNote;
}

describe("readUpdateForm", () => {
  it("returns the data of a valid form and nothing else", () => {
    expect(readUpdateForm(form({ extra: "ignored" }))).toEqual({
      ok: true,
      data: {
        id: ID,
        status: "contacted",
        adminNote: "Gọi lại buổi chiều",
        version: VERSION,
      },
    });
  });

  it.each(REQUEST_STATUSES)("accepts the status %s", (status) => {
    expect(readUpdateForm(form({ status })).ok).toBe(true);
  });

  it("turns CRLF into LF", () => {
    expect(noteOf("một\r\nhai\r\n\r\nba")).toBe("một\nhai\n\nba");
  });

  it("removes control characters but keeps newlines and tabs", () => {
    expect(noteOf("a\u0000b\u0007c\rd\u001be\u007ff\u0085g\th\ni")).toBe(
      "abcdefg\th\ni",
    );
  });

  it("trims the note", () => {
    expect(noteOf("  \n ghi chú \t\r\n ")).toBe("ghi chú");
  });

  it.each(["", "   ", " \r\n\t\n ", "\u0000\u0007", " \u0000 "])(
    "reads the blank note %j as null",
    (note) => {
      expect(noteOf(note)).toBeNull();
    },
  );

  it("accepts 2000 characters, counted after normalisation", () => {
    expect(noteOf("a".repeat(2000))).toHaveLength(2000);
    expect(noteOf(`  ${"a".repeat(2000)}\u0000  `)).toHaveLength(2000);
    // 1000 CRLF pairs are submitted as 3000 units but count as 2000.
    expect(noteOf(`${"a\r\n".repeat(999)}aa`)).toHaveLength(2000);
  });

  it("rejects 2001 characters and echoes the input as submitted", () => {
    const note = ` ${"a".repeat(2001)}\r\n`;

    expect(readUpdateForm(form({ note }))).toEqual({
      ok: false,
      fieldErrors: { note: NOTE_ERROR },
      values: { status: "contacted", note },
    });
  });

  it.each([
    ["id", "not-a-uuid"],
    ["id", null],
    ["status", "open"],
    ["status", "all"],
    ["status", ""],
    ["status", null],
    ["version", ""],
    ["version", "2026-11-30T07:05:00.123Z"],
    ["version", "2026-11-30 07:05:00.123456Z"],
    ["version", "2026-11-30T07:05:00.123456+07:00"],
    ["version", `${VERSION}\n`],
    ["version", null],
  ])("gives a form error when %s is %j", (field, value) => {
    const result = readUpdateForm(form({ [field]: value }));

    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { form: FORM_ERROR },
    });
    expect(result).not.toHaveProperty("fieldErrors.note");
    expect(result).toHaveProperty("values.note", "Gọi lại buổi chiều");
  });

  it.each([
    ["missing", null],
    ["a file", new Blob(["x"])],
  ])("rejects a note that is %s instead of clearing it", (_name, note) => {
    expect(readUpdateForm(form({ note }))).toEqual({
      ok: false,
      fieldErrors: { form: FORM_ERROR },
      values: { status: "contacted", note: "" },
    });
  });

  it("reports both errors together", () => {
    const note = "a".repeat(2001);

    expect(readUpdateForm(form({ status: "junk", note }))).toEqual({
      ok: false,
      fieldErrors: { note: NOTE_ERROR, form: FORM_ERROR },
      values: { status: "junk", note },
    });
  });
});

const TECH_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

function formOf(fields: Record<string, string | undefined>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) fd.set(key, value);
  }
  return fd;
}

describe("readAssignForm", () => {
  it("reads an assignee", () => {
    expect(
      readAssignForm(formOf({ id: ID, assignee: TECH_ID, version: VERSION })),
    ).toEqual({
      ok: true,
      data: { id: ID, assigneeId: TECH_ID, version: VERSION },
    });
  });

  it("reads an empty assignee as unassign", () => {
    expect(
      readAssignForm(formOf({ id: ID, assignee: "", version: VERSION })),
    ).toEqual({
      ok: true,
      data: { id: ID, assigneeId: null, version: VERSION },
    });
  });

  it.each([
    ["a missing assignee", { id: ID, version: VERSION }, ""],
    [
      "a non-uuid assignee",
      { id: ID, assignee: "abc", version: VERSION },
      "abc",
    ],
    [
      "a padded assignee",
      { id: ID, assignee: ` ${TECH_ID}`, version: VERSION },
      ` ${TECH_ID}`,
    ],
    ["a bad id", { id: "x", assignee: TECH_ID, version: VERSION }, TECH_ID],
    ["a missing id", { assignee: TECH_ID, version: VERSION }, TECH_ID],
    ["a bad version", { id: ID, assignee: TECH_ID, version: "1" }, TECH_ID],
    ["a missing version", { id: ID, assignee: "" }, ""],
  ])("rejects %s and echoes the assignee", (_name, fields, assignee) => {
    expect(readAssignForm(formOf(fields))).toEqual({ ok: false, assignee });
  });

  it("echoes an empty assignee for a file upload", () => {
    const fd = formOf({ id: ID, version: VERSION });
    fd.set("assignee", new File(["x"], "a.txt"));
    expect(readAssignForm(fd)).toEqual({ ok: false, assignee: "" });
  });
});

describe("readProgressForm", () => {
  it.each(REQUEST_STATUSES)("reads the target status %s", (to) => {
    expect(readProgressForm(formOf({ id: ID, to, version: VERSION }))).toEqual({
      ok: true,
      data: { id: ID, toStatus: to, version: VERSION },
    });
  });

  it.each([
    ["an unknown status", { id: ID, to: "finished", version: VERSION }],
    ["a missing status", { id: ID, version: VERSION }],
    ["a bad id", { id: "x", to: "done", version: VERSION }],
    ["a bad version", { id: ID, to: "done", version: "now" }],
    ["a missing version", { id: ID, to: "done" }],
  ])("rejects %s", (_name, fields) => {
    expect(readProgressForm(formOf(fields))).toEqual({ ok: false });
  });
});
