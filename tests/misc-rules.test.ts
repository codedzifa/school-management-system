import { describe, expect, it } from "vitest";
import { formatId, sequenceScope, validateIdFormat } from "@/lib/id-format";
import { can, homeFor, permissionsFor } from "@/lib/rbac";
import { resolveFeatures } from "@/lib/features";
import { decideSync } from "@/lib/sync";
import { attendanceSummary, DEFAULT_ATTENDANCE_CODES } from "@/lib/school-settings";
import { defaultLayout, expandColumns, parseLayout } from "@/lib/report/template";

describe("ID formats", () => {
  it("formats tokens", () => {
    expect(formatId("{CODE}/{YYYY}/{SEQ:4}", { code: "demo", year: 2026, seq: 7 })).toBe("DEMO/2026/0007");
    expect(formatId("{CODE}{YY}{SEQ:3}", { code: "AB", year: 2026, seq: 12 })).toBe("AB26012");
  });
  it("validates formats", () => {
    expect(validateIdFormat("{CODE}-{SEQ:4}")).toBeNull();
    expect(validateIdFormat("{CODE}-2026")).toMatch(/SEQ/);
    expect(validateIdFormat("{FOO}{SEQ}")).toMatch(/Unknown/);
  });
  it("resets sequences per year only when the year is in the format", () => {
    expect(sequenceScope("{CODE}{YY}{SEQ}", 2026)).toBe("2026");
    expect(sequenceScope("{CODE}{SEQ}", 2026)).toBe("all");
  });
});

describe("permissions", () => {
  it("teachers enter marks but cannot change grading configuration", () => {
    expect(can(["subject_teacher"], "marks.enter")).toBe(true);
    expect(can(["subject_teacher"], "assessment.configure")).toBe(false);
    expect(can(["class_teacher"], "marks.manage")).toBe(false);
  });
  it("parents only get the parent portal", () => {
    expect([...permissionsFor(["parent"])]).toEqual(["portal.parent"]);
  });
  it("roles combine", () => {
    expect(can(["class_teacher", "academic_coordinator"], "assessment.configure")).toBe(true);
  });
  it("routes users to their dashboard", () => {
    expect(homeFor(["super_admin"])).toBe("/platform");
    expect(homeFor(["parent"])).toBe("/portal");
    expect(homeFor(["class_teacher", "parent"])).toBe("/app");
  });
});

describe("feature flags", () => {
  it("applies school overrides on top of plan features", () => {
    const f = resolveFeatures(["students", "attendance"], [
      { featureCode: "messaging", enabled: true },
      { featureCode: "attendance", enabled: false },
    ]);
    expect([...f].sort()).toEqual(["messaging", "students"]);
  });
});

describe("offline sync conflict rules", () => {
  const t = (s: string) => new Date(s);
  it("inserts new records", () => {
    expect(decideSync(null, { baseVersion: null, clientUpdatedAt: t("2026-01-01") })).toBe("insert");
  });
  it("applies when nobody else changed the record", () => {
    expect(decideSync({ version: 3, updatedAt: t("2026-01-05") }, { baseVersion: 3, clientUpdatedAt: t("2026-01-01") })).toBe("apply");
  });
  it("newer offline edit wins over an older server change", () => {
    expect(decideSync({ version: 4, updatedAt: t("2026-01-05T08:00") }, { baseVersion: 3, clientUpdatedAt: t("2026-01-05T09:00") })).toBe("apply");
  });
  it("older offline edit loses and is reported as a conflict", () => {
    expect(decideSync({ version: 4, updatedAt: t("2026-01-05T10:00") }, { baseVersion: 3, clientUpdatedAt: t("2026-01-05T09:00") })).toBe("conflict");
  });
});

describe("attendance statistics", () => {
  it("counts late as present and excused as not present", () => {
    const s = attendanceSummary(["P", "P", "L", "A", "E"], DEFAULT_ATTENDANCE_CODES);
    expect(s.present).toBe(3);
    expect(s.rate).toBe(60);
  });
});

describe("report templates", () => {
  it("default layout is valid", () => {
    expect(parseLayout(defaultLayout())).toEqual(defaultLayout());
  });
  it("falls back to default for invalid layouts", () => {
    expect(parseLayout({ nonsense: true }).title).toBe("Terminal Report");
  });
  it("expands component and category columns from the scheme", () => {
    const cols = expandColumns(
      [{ key: "subject", label: "Subject" }, { key: "components", label: "" }, { key: "category:continuous", label: "Class Score" }, { key: "category:practical", label: "Practical" }],
      [
        { id: "a", shortName: "CT", name: "Class Test", weight: 20, category: "continuous" },
        { id: "b", shortName: "HW", name: "Homework", weight: 10, category: "continuous" },
        { id: "c", shortName: "EX", name: "Exam", weight: 70, category: "exam" },
      ],
    );
    expect(cols.map((c) => c.label)).toEqual(["Subject", "CT (20%)", "HW (10%)", "EX (70%)", "Class Score (30%)"]);
  });
});
