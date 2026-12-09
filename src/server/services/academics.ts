import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { audit, type Actor } from "../audit";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().uuid().nullable());

/* ---------------- Academic years & terms ---------------- */

export const yearInput = z
  .object({ name: z.string().trim().min(4).max(20), startsOn: isoDate, endsOn: isoDate, isCurrent: z.boolean().default(false) })
  .refine((v) => v.startsOn < v.endsOn, { message: "The year must end after it starts", path: ["endsOn"] });

export async function createYear(tx: Tx, actor: Actor, raw: z.input<typeof yearInput>) {
  const input = yearInput.parse(raw);
  if (input.isCurrent) await tx.update(schema.academicYears).set({ isCurrent: false }).where(eq(schema.academicYears.schoolId, actor.schoolId));
  const [row] = await tx.insert(schema.academicYears).values({ ...input, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "academic_year.create", "academic_year", row.id, undefined, row);
  return row;
}

export const termInput = z
  .object({
    academicYearId: z.string().uuid(),
    name: z.string().trim().min(2).max(30),
    sequence: z.coerce.number().int().min(1).max(6),
    startsOn: isoDate,
    endsOn: isoDate,
    nextTermBegins: isoDate.optional().or(z.literal("").transform(() => undefined)),
    isCurrent: z.boolean().default(false),
  })
  .refine((v) => v.startsOn < v.endsOn, { message: "The term must end after it starts", path: ["endsOn"] });

export async function upsertTerm(tx: Tx, actor: Actor, raw: z.input<typeof termInput>, termId?: string) {
  const input = termInput.parse(raw);
  if (input.isCurrent) {
    await tx.update(schema.terms).set({ isCurrent: false }).where(eq(schema.terms.schoolId, actor.schoolId));
    await tx.update(schema.academicYears).set({ isCurrent: false }).where(eq(schema.academicYears.schoolId, actor.schoolId));
    await tx.update(schema.academicYears).set({ isCurrent: true }).where(eq(schema.academicYears.id, input.academicYearId));
  }
  const values = { ...input, nextTermBegins: input.nextTermBegins ?? null, schoolId: actor.schoolId };
  if (termId) {
    const [before] = await tx.select().from(schema.terms).where(eq(schema.terms.id, termId));
    const [row] = await tx.update(schema.terms).set(values).where(eq(schema.terms.id, termId)).returning();
    await audit(tx, actor, "term.update", "term", termId, before, row);
    return row;
  }
  const [row] = await tx.insert(schema.terms).values(values).returning();
  await audit(tx, actor, "term.create", "term", row.id, undefined, row);
  return row;
}

export async function setCurrentTerm(tx: Tx, actor: Actor, termId: string) {
  const [term] = await tx.select().from(schema.terms).where(eq(schema.terms.id, termId));
  if (!term) throw new Error("Term not found");
  await tx.update(schema.terms).set({ isCurrent: false }).where(ne(schema.terms.id, termId));
  await tx.update(schema.terms).set({ isCurrent: true }).where(eq(schema.terms.id, termId));
  await tx.update(schema.academicYears).set({ isCurrent: false }).where(ne(schema.academicYears.id, term.academicYearId));
  await tx.update(schema.academicYears).set({ isCurrent: true }).where(eq(schema.academicYears.id, term.academicYearId));
  await audit(tx, actor, "term.set_current", "term", termId);
}

export async function listTerms(tx: Tx) {
  return tx
    .select({ term: schema.terms, year: schema.academicYears })
    .from(schema.terms)
    .innerJoin(schema.academicYears, eq(schema.academicYears.id, schema.terms.academicYearId))
    .orderBy(asc(schema.academicYears.startsOn), asc(schema.terms.sequence));
}

export async function currentTerm(tx: Tx) {
  const [row] = await tx
    .select({ term: schema.terms, year: schema.academicYears })
    .from(schema.terms)
    .innerJoin(schema.academicYears, eq(schema.academicYears.id, schema.terms.academicYearId))
    .where(eq(schema.terms.isCurrent, true))
    .limit(1);
  return row ?? null;
}

/* ---------------- Levels ---------------- */

export const levelInput = z.object({
  name: z.string().trim().min(2).max(60),
  sort: z.coerce.number().int().default(0),
  assessmentSchemeId: optionalUuid,
  reportTemplateId: optionalUuid,
});

export async function upsertLevel(tx: Tx, actor: Actor, raw: z.input<typeof levelInput>, id?: string) {
  const input = levelInput.parse(raw);
  if (id) {
    const [before] = await tx.select().from(schema.levels).where(eq(schema.levels.id, id));
    const [row] = await tx.update(schema.levels).set(input).where(eq(schema.levels.id, id)).returning();
    await audit(tx, actor, "level.update", "level", id, before, row);
    return row;
  }
  const [row] = await tx.insert(schema.levels).values({ ...input, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "level.create", "level", row.id, undefined, row);
  return row;
}

/* ---------------- Classes ---------------- */

export const classInput = z.object({
  levelId: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
  stream: z.string().trim().max(10).optional().transform((v) => v || null),
  sort: z.coerce.number().int().default(0),
  classTeacherId: optionalUuid,
  capacity: z.coerce.number().int().min(1).max(500).optional().or(z.literal("").transform(() => undefined)),
  nextClassId: optionalUuid,
});

export async function upsertClass(tx: Tx, actor: Actor, raw: z.input<typeof classInput>, id?: string) {
  const input = classInput.parse(raw);
  const values = { ...input, capacity: input.capacity ?? null };
  if (id) {
    const [before] = await tx.select().from(schema.classes).where(eq(schema.classes.id, id));
    const [row] = await tx.update(schema.classes).set(values).where(eq(schema.classes.id, id)).returning();
    await audit(tx, actor, "class.update", "class", id, before, row);
    return row;
  }
  const [row] = await tx.insert(schema.classes).values({ ...values, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "class.create", "class", row.id, undefined, row);
  return row;
}

export function classLabel(c: { name: string; stream: string | null }) {
  return c.stream ? `${c.name} ${c.stream}` : c.name;
}

export async function listClasses(tx: Tx) {
  return tx
    .select({ cls: schema.classes, level: schema.levels, teacher: schema.staff })
    .from(schema.classes)
    .innerJoin(schema.levels, eq(schema.levels.id, schema.classes.levelId))
    .leftJoin(schema.staff, eq(schema.staff.id, schema.classes.classTeacherId))
    .where(eq(schema.classes.isActive, true))
    .orderBy(asc(schema.levels.sort), asc(schema.classes.sort), asc(schema.classes.name), asc(schema.classes.stream));
}

/* ---------------- Subjects ---------------- */

export const subjectInput = z.object({
  name: z.string().trim().min(2).max(60),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,12}$/, "2-12 letters/digits"),
  isCore: z.boolean().default(true),
  sort: z.coerce.number().int().default(0),
});

export async function upsertSubject(tx: Tx, actor: Actor, raw: z.input<typeof subjectInput>, id?: string) {
  const input = subjectInput.parse(raw);
  if (id) {
    const [row] = await tx.update(schema.subjects).set(input).where(eq(schema.subjects.id, id)).returning();
    await audit(tx, actor, "subject.update", "subject", id, undefined, row);
    return row;
  }
  const [row] = await tx.insert(schema.subjects).values({ ...input, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "subject.create", "subject", row.id, undefined, row);
  return row;
}

/** Set the subjects a class offers and who teaches each one. */
export async function setClassSubjects(tx: Tx, actor: Actor, classId: string, assignments: { subjectId: string; teacherId: string | null }[]) {
  const before = await tx.select().from(schema.classSubjects).where(eq(schema.classSubjects.classId, classId));
  const keep = new Set(assignments.map((a) => a.subjectId));
  for (const b of before) {
    if (!keep.has(b.subjectId)) await tx.delete(schema.classSubjects).where(eq(schema.classSubjects.id, b.id));
  }
  for (const a of assignments) {
    await tx
      .insert(schema.classSubjects)
      .values({ schoolId: actor.schoolId, classId, subjectId: a.subjectId, teacherId: a.teacherId })
      .onConflictDoUpdate({ target: [schema.classSubjects.classId, schema.classSubjects.subjectId], set: { teacherId: a.teacherId } });
  }
  await audit(tx, actor, "class_subjects.set", "class", classId, before, assignments);
}

export async function classSubjects(tx: Tx, classId: string) {
  return tx
    .select({ cs: schema.classSubjects, subject: schema.subjects, teacher: schema.staff })
    .from(schema.classSubjects)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.classSubjects.subjectId))
    .leftJoin(schema.staff, eq(schema.staff.id, schema.classSubjects.teacherId))
    .where(eq(schema.classSubjects.classId, classId))
    .orderBy(asc(schema.subjects.sort), asc(schema.subjects.name));
}

/** The staff record linked to a user account (teachers). */
export async function staffForUser(tx: Tx, userId: string | null) {
  if (!userId) return null;
  const [row] = await tx.select().from(schema.staff).where(eq(schema.staff.userId, userId)).limit(1);
  return row ?? null;
}

/** Classes where the staff member is class teacher. */
export async function classesTaughtAsClassTeacher(tx: Tx, staffId: string) {
  return tx.select().from(schema.classes).where(and(eq(schema.classes.classTeacherId, staffId), eq(schema.classes.isActive, true)));
}
