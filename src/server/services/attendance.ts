import { and, asc, between, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import type { Permission } from "@/lib/rbac";
import { attendanceSummary, type AttendanceCode } from "@/lib/school-settings";
import { decideSync } from "@/lib/sync";
import { audit, type Actor } from "../audit";
import { staffForUser } from "./academics";
import { activeStudentsInClass } from "./students";

export type ScopedActor = Actor & { permissions: Set<Permission> };

/** Class teachers may only take attendance for their own class unless they hold attendance.manage. */
export async function assertCanTakeAttendance(tx: Tx, actor: ScopedActor, classId: string) {
  if (actor.permissions.has("attendance.manage")) return;
  if (!actor.permissions.has("attendance.take")) throw new Error("You do not have permission to take attendance.");
  const me = await staffForUser(tx, actor.userId);
  const [cls] = await tx.select().from(schema.classes).where(eq(schema.classes.id, classId));
  if (!me || !cls || cls.classTeacherId !== me.id) throw new Error("You can only take attendance for your own class.");
}

export async function classRegister(tx: Tx, classId: string, date: string) {
  const students = await activeStudentsInClass(tx, classId);
  const records = await tx
    .select()
    .from(schema.attendanceRecords)
    .where(and(eq(schema.attendanceRecords.classId, classId), eq(schema.attendanceRecords.date, date)));
  const byStudent = new Map(records.map((r) => [r.studentId, r]));
  return students.map((s) => ({
    studentId: s.id,
    studentNo: s.studentNo,
    name: `${s.lastName}, ${s.firstName}${s.otherNames ? " " + s.otherNames : ""}`,
    gender: s.gender,
    status: byStudent.get(s.id)?.status ?? null,
    remark: byStudent.get(s.id)?.remark ?? null,
    version: byStudent.get(s.id)?.version ?? null,
  }));
}

export const attendanceEntry = z.object({
  studentId: z.string().uuid(),
  classId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.string().min(1).max(4),
  remark: z.string().max(200).nullish(),
  baseVersion: z.number().int().nullable(),
  clientUpdatedAt: z.coerce.date(),
});

export type AttendanceEntry = z.input<typeof attendanceEntry>;
export type EntryResult = { key: string; outcome: "saved" | "conflict"; version: number; serverValue?: unknown };

/**
 * Save attendance entries (from the online register or the offline queue).
 * Uses versioned conflict resolution; every change is audit-logged.
 */
export async function saveAttendance(tx: Tx, actor: ScopedActor, codes: AttendanceCode[], entries: AttendanceEntry[]): Promise<EntryResult[]> {
  const parsed = entries.map((e) => attendanceEntry.parse(e));
  const valid = new Set(codes.map((c) => c.code));
  const checkedClasses = new Set<string>();
  const results: EntryResult[] = [];
  const terms = await tx.select().from(schema.terms);
  for (const e of parsed) {
    if (!valid.has(e.status)) throw new Error(`Unknown attendance code "${e.status}"`);
    if (e.date > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) throw new Error("Attendance cannot be recorded for future dates.");
    if (!checkedClasses.has(e.classId)) {
      await assertCanTakeAttendance(tx, actor, e.classId);
      checkedClasses.add(e.classId);
    }
    const [student] = await tx.select({ classId: schema.students.currentClassId }).from(schema.students).where(eq(schema.students.id, e.studentId));
    if (!student) throw new Error("Student not found");
    const termId = terms.find((t) => t.startsOn <= e.date && t.endsOn >= e.date)?.id ?? null;
    const [existing] = await tx
      .select()
      .from(schema.attendanceRecords)
      .where(and(eq(schema.attendanceRecords.studentId, e.studentId), eq(schema.attendanceRecords.date, e.date)))
      .for("update");
    const decision = decideSync(existing ?? null, { baseVersion: e.baseVersion, clientUpdatedAt: e.clientUpdatedAt });
    const key = `${e.studentId}:${e.date}`;
    if (decision === "conflict") {
      results.push({ key, outcome: "conflict", version: existing!.version, serverValue: { status: existing!.status, remark: existing!.remark } });
      continue;
    }
    if (decision === "insert") {
      const [row] = await tx
        .insert(schema.attendanceRecords)
        .values({ schoolId: actor.schoolId, studentId: e.studentId, classId: e.classId, termId, date: e.date, status: e.status, remark: e.remark ?? null, recordedBy: actor.userId, clientUpdatedAt: e.clientUpdatedAt })
        .returning();
      results.push({ key, outcome: "saved", version: row.version });
    } else {
      if (existing!.status === e.status && (existing!.remark ?? null) === (e.remark ?? null)) {
        results.push({ key, outcome: "saved", version: existing!.version });
        continue;
      }
      const [row] = await tx
        .update(schema.attendanceRecords)
        .set({ status: e.status, remark: e.remark ?? null, recordedBy: actor.userId, version: existing!.version + 1, clientUpdatedAt: e.clientUpdatedAt, updatedAt: new Date() })
        .where(eq(schema.attendanceRecords.id, existing!.id))
        .returning();
      // Corrections to existing attendance are audit-logged individually.
      await audit(tx, actor, "attendance.update", "attendance", existing!.id, { status: existing!.status, remark: existing!.remark }, { status: e.status, remark: e.remark });
      results.push({ key, outcome: "saved", version: row.version });
    }
  }
  const inserted = results.filter((r) => r.outcome === "saved").length;
  if (inserted) await audit(tx, actor, "attendance.save", "class", [...checkedClasses].join(","), undefined, { entries: inserted, date: parsed[0]?.date });
  return results;
}

/** Month register: students x days grid plus per-student totals. */
export async function monthlyRegister(tx: Tx, classId: string, month: string, codes: AttendanceCode[]) {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const students = await activeStudentsInClass(tx, classId);
  const records = await tx
    .select()
    .from(schema.attendanceRecords)
    .where(and(eq(schema.attendanceRecords.classId, classId), between(schema.attendanceRecords.date, first, last)))
    .orderBy(asc(schema.attendanceRecords.date));
  const days = [...new Set(records.map((r) => r.date))].sort();
  const grid = students.map((s) => {
    const mine = records.filter((r) => r.studentId === s.id);
    const byDay = Object.fromEntries(mine.map((r) => [r.date, r.status]));
    return { student: s, byDay, summary: attendanceSummary(mine.map((r) => r.status), codes) };
  });
  return { days, grid, first, last };
}

/** Attendance totals for one student over a date range (used on report cards and the portal). */
export async function studentAttendance(tx: Tx, studentId: string, from: string, to: string, codes: AttendanceCode[]) {
  const rows = await tx
    .select({ status: schema.attendanceRecords.status, date: schema.attendanceRecords.date })
    .from(schema.attendanceRecords)
    .where(and(eq(schema.attendanceRecords.studentId, studentId), between(schema.attendanceRecords.date, from, to)))
    .orderBy(asc(schema.attendanceRecords.date));
  return { ...attendanceSummary(rows.map((r) => r.status), codes), rows };
}

/** Bulk version for a class (report generation). */
export async function attendanceForStudents(tx: Tx, studentIds: string[], from: string, to: string, codes: AttendanceCode[]) {
  if (!studentIds.length) return {};
  const rows = await tx
    .select({ studentId: schema.attendanceRecords.studentId, status: schema.attendanceRecords.status })
    .from(schema.attendanceRecords)
    .where(and(inArray(schema.attendanceRecords.studentId, studentIds), between(schema.attendanceRecords.date, from, to)));
  const out: Record<string, ReturnType<typeof attendanceSummary>> = {};
  for (const id of studentIds) out[id] = attendanceSummary(rows.filter((r) => r.studentId === id).map((r) => r.status), codes);
  return out;
}

/** Daily totals for the dashboard trend chart. */
export async function dailyAttendanceTrend(tx: Tx, from: string, to: string, presentCodes: string[]) {
  const rows = await tx
    .select({ date: schema.attendanceRecords.date, status: schema.attendanceRecords.status, n: sql<number>`count(*)::int` })
    .from(schema.attendanceRecords)
    .where(between(schema.attendanceRecords.date, from, to))
    .groupBy(schema.attendanceRecords.date, schema.attendanceRecords.status)
    .orderBy(asc(schema.attendanceRecords.date));
  const byDate = new Map<string, { date: string; total: number; present: number }>();
  for (const r of rows) {
    const d = byDate.get(r.date) ?? { date: r.date, total: 0, present: 0 };
    d.total += r.n;
    if (presentCodes.includes(r.status)) d.present += r.n;
    byDate.set(r.date, d);
  }
  return [...byDate.values()];
}

/* ---------------- Staff attendance ---------------- */

export const staffAttendanceEntry = z.object({
  staffId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.string().min(1).max(4),
  checkIn: z.string().regex(/^\d{2}:\d{2}$/).nullish().or(z.literal("").transform(() => null)),
  checkOut: z.string().regex(/^\d{2}:\d{2}$/).nullish().or(z.literal("").transform(() => null)),
  remark: z.string().max(200).nullish(),
});

export async function saveStaffAttendance(tx: Tx, actor: Actor, codes: AttendanceCode[], entries: z.input<typeof staffAttendanceEntry>[]) {
  const valid = new Set(codes.map((c) => c.code));
  for (const raw of entries) {
    const e = staffAttendanceEntry.parse(raw);
    if (!valid.has(e.status)) throw new Error(`Unknown attendance code "${e.status}"`);
    await tx
      .insert(schema.staffAttendance)
      .values({ schoolId: actor.schoolId, staffId: e.staffId, date: e.date, status: e.status, checkIn: e.checkIn ?? null, checkOut: e.checkOut ?? null, remark: e.remark ?? null, recordedBy: actor.userId })
      .onConflictDoUpdate({
        target: [schema.staffAttendance.staffId, schema.staffAttendance.date],
        set: { status: e.status, checkIn: e.checkIn ?? null, checkOut: e.checkOut ?? null, remark: e.remark ?? null, recordedBy: actor.userId, updatedAt: new Date() },
      });
  }
  await audit(tx, actor, "staff_attendance.save", "staff_attendance", null, undefined, { count: entries.length, date: entries[0]?.date });
}

export async function staffRegister(tx: Tx, date: string) {
  const staff = await tx.select().from(schema.staff).where(eq(schema.staff.status, "active")).orderBy(asc(schema.staff.lastName));
  const rows = await tx.select().from(schema.staffAttendance).where(eq(schema.staffAttendance.date, date));
  const by = new Map(rows.map((r) => [r.staffId, r]));
  return staff.map((s) => ({ staff: s, record: by.get(s.id) ?? null }));
}
