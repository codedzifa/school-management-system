import { describe, expect, it } from "vitest";
import { csvRecords, parseCsv, toCsv } from "@/lib/csv";
import { normaliseDate } from "@/server/services/data";

describe("csv", () => {
  it("parses quotes, escaped quotes, CRLF and BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });
  it("auto-detects Excel semicolon files and skips blank lines", () => {
    expect(parseCsv("a;b\n1;2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("normalises headers", () => {
    expect(csvRecords("First Name,Date-of-Birth\nAma,2015-01-01").records[0]).toEqual({ first_name: "Ama", date_of_birth: "2015-01-01" });
  });
  it("rejects unclosed quotes", () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/unclosed/);
  });
  it("neutralises spreadsheet formulas on export", () => {
    expect(toCsv(["n"], [["=HYPERLINK(1)"]])).toContain("'=HYPERLINK(1)");
  });
  it("reads day-first dates and rejects impossible ones", () => {
    expect(normaliseDate("5/6/2015")).toBe("2015-06-05");
    expect(normaliseDate("2015-06-05")).toBe("2015-06-05");
    expect(normaliseDate("31/02/2015")).toBeNull();
    expect(normaliseDate("")).toBeUndefined();
  });
});
