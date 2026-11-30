import { describe, expect, it } from "vitest";
import {
  ADMIN_STATUS_FILTERS,
  FILTER_LABELS,
  OPEN_STATUSES,
  STATUS_LABELS,
} from "./admin";
import { REQUEST_STATUSES } from "./booking";
import { formatDateTimeVn } from "./format";
import { formatVnPhoneDisplay } from "./phone";

describe("formatDateTimeVn", () => {
  it("shows Vietnam time (UTC+7)", () => {
    expect(formatDateTimeVn(new Date("2026-11-30T07:05:00Z"))).toBe(
      "14:05 30/11/2026",
    );
  });

  it("moves to the next VN day late in the UTC day", () => {
    expect(formatDateTimeVn(new Date("2026-11-30T17:00:00Z"))).toBe(
      "00:00 01/12/2026",
    );
    expect(formatDateTimeVn(new Date("2026-12-31T23:59:00Z"))).toBe(
      "06:59 01/01/2027",
    );
  });

  it("pads hours, minutes, days and months", () => {
    expect(formatDateTimeVn(new Date("2026-01-02T00:07:00Z"))).toBe(
      "07:07 02/01/2026",
    );
  });

  it("keeps midnight UTC on the same VN date", () => {
    expect(formatDateTimeVn(new Date("2026-03-05T00:00:00Z"))).toBe(
      "07:00 05/03/2026",
    );
  });
});

describe("formatVnPhoneDisplay", () => {
  it("groups a nine-digit +84 number as 4-3-3 with a leading 0", () => {
    expect(formatVnPhoneDisplay("+84912345678")).toBe("0912 345 678");
    expect(formatVnPhoneDisplay("+84350000009")).toBe("0350 000 009");
  });

  it.each([
    "+842438251234", // landline: ten digits after +84
    "+8491234567",
    "0912345678",
    "84912345678",
    "+84 912 345 678",
    "+84912345678x",
    "+15551234567",
    "",
  ])("returns %j unchanged", (input) => {
    expect(formatVnPhoneDisplay(input)).toBe(input);
  });
});

describe("admin status constants", () => {
  it("offers one filter per status plus open and all", () => {
    expect([...ADMIN_STATUS_FILTERS].sort()).toEqual(
      [...REQUEST_STATUSES, "open", "all"].sort(),
    );
  });

  it("labels every filter, reusing the status labels", () => {
    for (const status of REQUEST_STATUSES) {
      expect(FILTER_LABELS[status]).toBe(STATUS_LABELS[status]);
    }
    expect(FILTER_LABELS.open).toBe("Đang xử lý");
    expect(FILTER_LABELS.all).toBe("Tất cả");
  });

  it("treats everything but done and cancelled as open", () => {
    expect(OPEN_STATUSES).toEqual(
      REQUEST_STATUSES.filter((s) => s !== "done" && s !== "cancelled"),
    );
  });
});
