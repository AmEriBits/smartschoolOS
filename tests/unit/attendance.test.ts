import { describe, expect, it } from "vitest";
import { attendanceDate, attendanceScope } from "../../apps/api/src/modules/school-setup/attendance.service";

describe("attendance register dates and periods", () => {
  it("accepts real calendar dates and rejects rollover dates", () => {
    expect(attendanceDate("2028-02-29").toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(() => attendanceDate("2026-02-29")).toThrow();
    expect(() => attendanceDate("2026-12-32")).toThrow();
  });
  it("keeps daily and lesson periods distinct", () => {
    expect(attendanceScope("DAILY", "class", "offering", 0)).toBe("daily:class");
    expect(attendanceScope("LESSON", "class", "offering", 2)).toBe("lesson:offering:2");
    expect(() => attendanceScope("DAILY", "class", "offering", 1)).toThrow();
    expect(() => attendanceScope("LESSON", "class", "offering", 0)).toThrow();
  });
});
