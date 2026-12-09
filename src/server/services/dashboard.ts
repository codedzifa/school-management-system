import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";

export async function schoolDashboard(tx: Tx, today: string, presentCodes: string[]) {
  const byStatus = await tx.select({ status: schema.students.status, n: count() }).from(schema.students).groupBy(schema.students.status);
  const byGender = await tx
    .select({ gender: schema.students.gender, n: count() })
    .from(schema.students)
    .where(eq(schema.students.status, "active"))
    .groupBy(schema.students.gender);
  const perClass = await tx
    .select({ id: schema.classes.id, name: schema.classes.name, stream: schema.classes.stream, sort: schema.classes.sort, n: sql<number>`count(${schema.students.id})::int` })
    .from(schema.classes)
    .leftJoin(schema.students, and(eq(schema.students.currentClassId, schema.classes.id), eq(schema.students.status, "active")))
    .where(eq(schema.classes.isActive, true))
    .groupBy(schema.classes.id)
    .orderBy(schema.classes.sort, schema.classes.name);
  const staffRows = await tx
    .select({ teaching: schema.staff.isTeaching, n: count() })
    .from(schema.staff)
    .where(eq(schema.staff.status, "active"))
    .groupBy(schema.staff.isTeaching);
  const todayRows = await tx
    .select({ status: schema.attendanceRecords.status, n: count() })
    .from(schema.attendanceRecords)
    .where(eq(schema.attendanceRecords.date, today))
    .groupBy(schema.attendanceRecords.status);
  const classesMarkedToday = await tx
    .select({ n: sql<number>`count(distinct ${schema.attendanceRecords.classId})::int` })
    .from(schema.attendanceRecords)
    .where(eq(schema.attendanceRecords.date, today));
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const [admissions] = await tx.select({ n: count() }).from(schema.students).where(gte(schema.students.admissionDate, yearStart));
  const [withdrawals] = await tx
    .select({ n: count() })
    .from(schema.studentStatusHistory)
    .where(and(sql`${schema.studentStatusHistory.toStatus} in ('withdrawn','transferred')`, gte(schema.studentStatusHistory.effectiveOn, yearStart)));
  const recent = await tx.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(8);
  const todayTotal = todayRows.reduce((s, r) => s + r.n, 0);
  const todayPresent = todayRows.filter((r) => presentCodes.includes(r.status)).reduce((s, r) => s + r.n, 0);
  return {
    students: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Record<string, number>,
    byGender: Object.fromEntries(byGender.map((r) => [r.gender, r.n])) as Record<string, number>,
    perClass,
    teaching: staffRows.find((r) => r.teaching)?.n ?? 0,
    nonTeaching: staffRows.find((r) => !r.teaching)?.n ?? 0,
    today: { total: todayTotal, present: todayPresent, rate: todayTotal ? Math.round((todayPresent / todayTotal) * 1000) / 10 : null, classesMarked: classesMarkedToday[0]?.n ?? 0 },
    admissionsThisYear: admissions.n,
    withdrawalsThisYear: withdrawals.n,
    recent,
  };
}

/** Average score per subject for a term (academic performance panel). */
export async function subjectPerformance(tx: Tx, termId: string) {
  const rows = await tx
    .select({ data: schema.reportCards.data })
    .from(schema.reportCards)
    .where(eq(schema.reportCards.termId, termId));
  const agg = new Map<string, { name: string; sum: number; n: number }>();
  for (const r of rows) {
    const d = r.data as { subjects: { code: string; name: string; total: number | null }[] };
    for (const s of d.subjects) {
      if (s.total === null) continue;
      const a = agg.get(s.code) ?? { name: s.name, sum: 0, n: 0 };
      a.sum += s.total;
      a.n++;
      agg.set(s.code, a);
    }
  }
  return [...agg.entries()].map(([code, a]) => ({ code, name: a.name, average: Math.round((a.sum / a.n) * 10) / 10, students: a.n })).sort((a, b) => b.average - a.average);
}
