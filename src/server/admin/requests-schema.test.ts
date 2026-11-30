import { describe, expect, it } from "vitest";
import { ADMIN_STATUS_FILTERS } from "@/lib/admin";
import { REQUEST_STATUSES } from "@/lib/booking";
import {
  isRequestId,
  parseListParams,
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
