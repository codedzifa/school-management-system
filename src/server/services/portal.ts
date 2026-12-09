import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { schema, type Tx } from "@/db";

/**
 * Parent portal queries. Every query starts from the guardian linked to the
 * signed-in user, so a parent can only ever reach their own children (and RLS
 * keeps them inside their school).
 */
export async function guardianChildren(tx: Tx, userId: string) {
  const [g] = await tx.select().from(schema.guardians).where(eq(schema.guardians.userId, userId));
  if (!g) return { guardian: null, children: [] };
  const children = await tx
    .select({ student: schema.students, cls: schema.classes })
    .from(schema.studentGuardians)
    .innerJoin(schema.students, eq(schema.students.id, schema.studentGuardians.studentId))
    .leftJoin(schema.classes, eq(schema.classes.id, schema.students.currentClassId))
    .where(eq(schema.studentGuardians.guardianId, g.id));
  return { guardian: g, children };
}

/** Throws unless the student is a child of this parent. */
export async function assertParentOf(tx: Tx, userId: string, studentId: string) {
  const { children } = await guardianChildren(tx, userId);
  const child = children.find((c) => c.student.id === studentId);
  if (!child) throw new Error("Not found");
  return child;
}

export async function publishedReportsFor(tx: Tx, studentId: string) {
  return tx
    .select({ r: schema.reportCards, term: schema.terms, year: schema.academicYears })
    .from(schema.reportCards)
    .innerJoin(schema.terms, eq(schema.terms.id, schema.reportCards.termId))
    .innerJoin(schema.academicYears, eq(schema.academicYears.id, schema.terms.academicYearId))
    .where(and(eq(schema.reportCards.studentId, studentId), eq(schema.reportCards.status, "published")))
    .orderBy(desc(schema.academicYears.startsOn), desc(schema.terms.sequence));
}

export async function announcementsFor(tx: Tx, audience: "parents" | "staff", limit = 20) {
  return tx
    .select()
    .from(schema.announcements)
    .where(inArray(schema.announcements.audience, ["all", audience]))
    .orderBy(desc(schema.announcements.publishedAt))
    .limit(limit);
}

export async function upcomingEvents(tx: Tx, from: string, limit = 30) {
  return tx
    .select()
    .from(schema.calendarEvents)
    .where(or(gte(schema.calendarEvents.startsOn, from), gte(schema.calendarEvents.endsOn, from)))
    .orderBy(schema.calendarEvents.startsOn)
    .limit(limit);
}
