import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, platformDb, schema, withTenant } from "@/db";
import type { ReportCardData } from "@/lib/report/data";
import { currentTerm } from "@/server/services/academics";
import { assertCanEnterMarks } from "@/server/services/assessment";
import { assertCanTakeAttendance } from "@/server/services/attendance";
import { commitStudentImport, previewStudentImport } from "@/server/services/data";
import { assignPlan, schoolSubscription } from "@/server/services/platform";
import { assertParentOf, guardianChildren } from "@/server/services/portal";
import { generateReports } from "@/server/services/reports";
import { createStudent } from "@/server/services/students";
import { applySyncBatch } from "@/server/services/sync";
import { normalizeSettings } from "@/lib/school-settings";
import { actorFor, schoolByCode } from "./helpers";

let school: Awaited<ReturnType<typeof schoolByCode>>;
const codes = () => normalizeSettings(school.settings).attendanceCodes;

beforeAll(async () => {
  school = await schoolByCode("adom");
});
afterAll(() => closeDb());

async function classByName(name: string) {
  const [c] = await withTenant(school.id, (tx) => tx.select().from(schema.classes).where(eq(schema.classes.name, name)));
  return c;
}

describe("student IDs", () => {
  it("are unique under concurrent admissions", async () => {
    const actor = await actorFor(school.id, "admin");
    const made = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        withTenant(school.id, (tx) => createStudent(tx, actor, school, { firstName: `Conc${i}`, lastName: "Test", gender: "male", admissionDate: "2026-09-08" }, [], { allowDuplicate: true })),
      ),
    );
    const nos = made.map((s) => s.studentNo);
    expect(new Set(nos).size).toBe(12);
    expect(nos.every((n) => /^ADH\/26\/\d{4}$/.test(n))).toBe(true);
  });

  it("flags likely duplicates unless overridden", async () => {
    const actor = await actorFor(school.id, "admin");
    await withTenant(school.id, (tx) => createStudent(tx, actor, school, { firstName: "Dupli", lastName: "Cate", gender: "female", dateOfBirth: "2015-02-02" }));
    await expect(withTenant(school.id, (tx) => createStudent(tx, actor, school, { firstName: "dupli", lastName: "cate", gender: "female", dateOfBirth: "2015-02-02" }))).rejects.toThrow(/Possible duplicate/);
  });
});

describe("role scoping", () => {
  it("a class teacher can take attendance only for their own class", async () => {
    const teacher = await actorFor(school.id, "teacher");
    const jhs2 = await classByName("JHS 2");
    const b4 = await classByName("Basic 4");
    await withTenant(school.id, (tx) => assertCanTakeAttendance(tx, teacher, jhs2.id));
    await expect(withTenant(school.id, (tx) => assertCanTakeAttendance(tx, teacher, b4.id))).rejects.toThrow();
  });

  it("a teacher can only enter marks for subjects assigned to them", async () => {
    const teacher = await actorFor(school.id, "teacher");
    const rows = await withTenant(school.id, async (tx) => {
      const [me] = await tx.select().from(schema.staff).where(eq(schema.staff.userId, teacher.userId!));
      return tx.select().from(schema.classSubjects).where(eq(schema.classSubjects.schoolId, school.id)).then((all) => ({ mine: all.filter((r) => r.teacherId === me.id), other: all.filter((r) => r.teacherId && r.teacherId !== me.id) }));
    });
    expect(rows.mine.length).toBeGreaterThan(0);
    await withTenant(school.id, (tx) => assertCanEnterMarks(tx, teacher, rows.mine[0].classId, rows.mine[0].subjectId));
    await expect(withTenant(school.id, (tx) => assertCanEnterMarks(tx, teacher, rows.other[0].classId, rows.other[0].subjectId))).rejects.toThrow(/assigned to you/);
  });

  it("a parent can reach only their own children", async () => {
    const parent = await actorFor(school.id, "parent");
    const { children } = await withTenant(school.id, (tx) => guardianChildren(tx, parent.userId!));
    expect(children.length).toBeGreaterThan(0);
    await withTenant(school.id, (tx) => assertParentOf(tx, parent.userId!, children[0].student.id));
    const [other] = await withTenant(school.id, (tx) => tx.select().from(schema.students).limit(50)).then((all) => all.filter((s) => !children.some((c) => c.student.id === s.id)));
    await expect(withTenant(school.id, (tx) => assertParentOf(tx, parent.userId!, other.id))).rejects.toThrow();
  });
});

describe("offline sync", () => {
  it("applies a mutation once, replays return the same result, stale edits conflict", async () => {
    const teacher = await actorFor(school.id, "teacher");
    const jhs2 = await classByName("JHS 2");
    const [st] = await withTenant(school.id, (tx) => tx.select().from(schema.students).where(eq(schema.students.currentClassId, jhs2.id)).limit(1));
    const date = "2026-12-07";
    const existing = await withTenant(school.id, (tx) => tx.select().from(schema.attendanceRecords).where(and(eq(schema.attendanceRecords.studentId, st.id), eq(schema.attendanceRecords.date, date))));
    const base = existing[0]?.version ?? null;
    const id = `test-${Date.now()}`;
    const m = { id, kind: "attendance", payload: { studentId: st.id, classId: jhs2.id, date, status: "L", baseVersion: base, clientUpdatedAt: new Date().toISOString() } };
    const [first] = await withTenant(school.id, (tx) => applySyncBatch(tx, teacher, codes(), [m]));
    expect(first.outcome).toBe("saved");
    const [again] = await withTenant(school.id, (tx) => applySyncBatch(tx, teacher, codes(), [m]));
    expect(again).toEqual(first);
    const [row] = await withTenant(school.id, (tx) => tx.select().from(schema.attendanceRecords).where(and(eq(schema.attendanceRecords.studentId, st.id), eq(schema.attendanceRecords.date, date))));
    expect(row.status).toBe("L");
    // A different device edited from the old version, with an older timestamp: conflict, server value kept.
    const stale = { id: `${id}-stale`, kind: "attendance", payload: { ...m.payload, status: "A", baseVersion: base, clientUpdatedAt: new Date(Date.now() - 3600_000).toISOString() } };
    const [c] = await withTenant(school.id, (tx) => applySyncBatch(tx, teacher, codes(), [stale]));
    expect(c.outcome).toBe("conflict");
    const [after] = await withTenant(school.id, (tx) => tx.select().from(schema.attendanceRecords).where(eq(schema.attendanceRecords.id, row.id)));
    expect(after.status).toBe("L");
  });

  it("rejects offline marks for subjects the teacher does not teach", async () => {
    const teacher = await actorFor(school.id, "teacher");
    const b4 = await classByName("Basic 4");
    const [st] = await withTenant(school.id, (tx) => tx.select().from(schema.students).where(eq(schema.students.currentClassId, b4.id)).limit(1));
    const [cs] = await withTenant(school.id, (tx) => tx.select().from(schema.classSubjects).where(eq(schema.classSubjects.classId, b4.id)).limit(1));
    const [comp] = await withTenant(school.id, (tx) => tx.select().from(schema.assessmentComponents).limit(1));
    const t = await withTenant(school.id, (tx) => currentTerm(tx));
    const [r] = await withTenant(school.id, (tx) =>
      applySyncBatch(tx, teacher, codes(), [{ id: `mk-${Date.now()}`, kind: "mark", payload: { termId: t!.term.id, classId: b4.id, subjectId: cs.subjectId, studentId: st.id, componentId: comp.id, itemNo: 1, score: 5, baseVersion: null, clientUpdatedAt: new Date().toISOString() } }]),
    );
    expect(r.outcome).toBe("error");
  });
});

describe("report generation", () => {
  it("produces a stored snapshot with positions, grades and attendance", async () => {
    const admin = await actorFor(school.id, "head");
    const jhs2 = await classByName("JHS 2");
    const t = await withTenant(school.id, (tx) => currentTerm(tx));
    await withTenant(school.id, (tx) => generateReports(tx, admin, { ...school, settings: normalizeSettings(school.settings) } as never, t!.term.id, jhs2.id));
    const reps = await withTenant(school.id, (tx) => tx.select().from(schema.reportCards).where(and(eq(schema.reportCards.termId, t!.term.id), eq(schema.reportCards.classId, jhs2.id))));
    expect(reps.length).toBeGreaterThanOrEqual(16);
    const data = reps.map((r) => r.data as ReportCardData);
    for (const d of data) {
      expect(d.subjects.length).toBeGreaterThan(5);
      expect(d.attendance.total).toBeGreaterThan(0);
      for (const s of d.subjects) if (s.total !== null) expect(s.grade).not.toBeNull();
    }
    // JHS ranks by aggregate: position 1 has the lowest aggregate.
    const ranked = data.filter((d) => d.summary.position !== null && d.summary.aggregate !== null).sort((a, b) => a.summary.position! - b.summary.position!);
    expect(ranked[0].summary.position).toBe(1);
    expect(ranked[0].summary.aggregate!).toBeLessThanOrEqual(ranked[ranked.length - 1].summary.aggregate!);
  });
});

describe("CSV import", () => {
  it("previews without writing, then imports valid rows and skips bad ones", async () => {
    const admin = await actorFor(school.id, "admin");
    const csv = "First Name,Surname,Sex,DOB,Class\nImpo,Rted,F,01/02/2016,Basic 4\nBad,Date,M,32/01/2016,Basic 4\nNo,Class,M,,Form 9\n";
    const before = await withTenant(school.id, (tx) => tx.select().from(schema.students));
    const p = await withTenant(school.id, (tx) => previewStudentImport(tx, csv));
    expect(p.missingColumns).toEqual([]);
    expect(p.rows.map((r) => r.errors.length > 0)).toEqual([false, true, true]);
    const mid = await withTenant(school.id, (tx) => tx.select().from(schema.students));
    expect(mid.length).toBe(before.length);
    const res = await withTenant(school.id, (tx) => commitStudentImport(tx, admin, school, csv, { includeDuplicates: false }));
    expect(res.created).toBe(1);
    expect(res.skipped).toHaveLength(2);
    const [s] = await withTenant(school.id, (tx) => tx.select().from(schema.students).where(eq(schema.students.firstName, "Impo")));
    expect(s.dateOfBirth).toBe("2016-02-01");
    expect(s.currentClassId).toBe((await classByName("Basic 4")).id);
  });
});

describe("subscriptions", () => {
  it("changing package keeps history and never touches school data", async () => {
    const before = await schoolSubscription(school.id);
    const students = await withTenant(school.id, (tx) => tx.select().from(schema.students));
    const premium = before.plans.find((p) => p.code === "premium")!;
    await assignPlan(school.id, { planId: premium.id, status: "active", billingCycle: "annual", discountPct: 5 }, { userId: school.id, userName: "test" });
    const after = await schoolSubscription(school.id);
    expect(after.current?.plan.code).toBe("premium");
    expect(after.history.length).toBe(before.history.length + 1);
    expect(after.history.filter((h) => !h.sub.endedAt)).toHaveLength(1);
    expect(after.quote?.months).toBe(12);
    const studentsAfter = await withTenant(school.id, (tx) => tx.select().from(schema.students));
    expect(studentsAfter.length).toBe(students.length);
    // restore
    const std = before.plans.find((p) => p.code === "standard")!;
    await assignPlan(school.id, { planId: std.id, status: "trial", billingCycle: "monthly", discountPct: 0 }, { userId: school.id, userName: "test" });
    await platformDb.select().from(schema.schools).limit(1);
  });
});
