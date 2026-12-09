import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { audit, type Actor } from "../audit";
import { nextId } from "./ids";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const guardianInput = z.object({
  fullName: z.string().trim().min(2).max(100),
  relationship: opt(30),
  phone: opt(30),
  altPhone: opt(30),
  email: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v.toLowerCase() : null))
    .pipe(z.string().email().nullable()),
  occupation: opt(60),
  address: opt(200),
  isPrimary: z.boolean().default(true),
});

export const studentInput = z.object({
  firstName: z.string().trim().min(1).max(60),
  otherNames: opt(80),
  lastName: z.string().trim().min(1).max(60),
  gender: z.enum(["male", "female"]),
  dateOfBirth: isoDate.optional().or(z.literal("").transform(() => undefined)),
  nationality: opt(40),
  hometown: opt(60),
  religion: opt(40),
  address: opt(200),
  previousSchool: opt(120),
  admissionDate: isoDate.optional().or(z.literal("").transform(() => undefined)),
  currentClassId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  medical: z
    .object({
      bloodGroup: opt(5),
      allergies: opt(300),
      conditions: opt(300),
      medications: opt(300),
      nhisNumber: opt(30),
      doctorName: opt(80),
      doctorPhone: opt(30),
    })
    .partial()
    .default({}),
  customFields: z.record(z.string(), z.string().max(200)).default({}),
  studentNo: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((v) => v || undefined),
});

export type StudentInput = z.input<typeof studentInput>;

export interface PossibleDuplicate {
  id: string;
  studentNo: string;
  name: string;
  dateOfBirth: string | null;
  status: string;
}

/** Same name and (if given) same date of birth = likely the same child. */
export async function findDuplicates(tx: Tx, input: { firstName: string; lastName: string; dateOfBirth?: string | null }, excludeId?: string): Promise<PossibleDuplicate[]> {
  const rows = await tx
    .select()
    .from(schema.students)
    .where(
      and(
        sql`lower(${schema.students.firstName}) = lower(${input.firstName.trim()})`,
        sql`lower(${schema.students.lastName}) = lower(${input.lastName.trim()})`,
        input.dateOfBirth ? or(eq(schema.students.dateOfBirth, input.dateOfBirth), isNull(schema.students.dateOfBirth)) : undefined,
        excludeId ? sql`${schema.students.id} <> ${excludeId}` : undefined,
      ),
    )
    .limit(5);
  return rows.map((r) => ({ id: r.id, studentNo: r.studentNo, name: `${r.firstName} ${r.lastName}`, dateOfBirth: r.dateOfBirth, status: r.status }));
}

/**
 * Admit a student: generate their ID, place them in a class (academic history),
 * link guardians. Refuses likely duplicates unless `allowDuplicate` is set.
 */
export async function createStudent(
  tx: Tx,
  actor: Actor,
  school: { code: string; settings: unknown },
  raw: StudentInput,
  guardiansRaw: z.input<typeof guardianInput>[] = [],
  opts: { allowDuplicate?: boolean; currentYearId?: string | null } = {},
) {
  const input = studentInput.parse(raw);
  const guardiansIn = guardiansRaw.map((g) => guardianInput.parse(g));
  if (!opts.allowDuplicate) {
    const dups = await findDuplicates(tx, input);
    if (dups.length) {
      const e = new Error(`Possible duplicate: ${dups.map((d) => `${d.name} (${d.studentNo})`).join(", ")}`) as Error & { duplicates?: PossibleDuplicate[] };
      e.duplicates = dups;
      throw e;
    }
  }
  const admissionDate = input.admissionDate ?? new Date().toISOString().slice(0, 10);
  let studentNo = input.studentNo;
  if (studentNo) {
    const [taken] = await tx.select({ id: schema.students.id }).from(schema.students).where(eq(schema.students.studentNo, studentNo));
    if (taken) throw new Error(`Student ID ${studentNo} is already in use.`);
  } else {
    studentNo = await nextId(tx, actor.schoolId, "student", school, Number(admissionDate.slice(0, 4)));
  }
  const [student] = await tx
    .insert(schema.students)
    .values({
      schoolId: actor.schoolId,
      studentNo,
      firstName: input.firstName,
      otherNames: input.otherNames,
      lastName: input.lastName,
      gender: input.gender,
      dateOfBirth: input.dateOfBirth ?? null,
      nationality: input.nationality ?? "Ghanaian",
      hometown: input.hometown,
      religion: input.religion,
      address: input.address,
      previousSchool: input.previousSchool,
      admissionDate,
      currentClassId: input.currentClassId ?? null,
      medical: input.medical,
      customFields: input.customFields,
    })
    .returning();
  if (input.currentClassId) {
    await tx.insert(schema.enrollments).values({
      schoolId: actor.schoolId,
      studentId: student.id,
      classId: input.currentClassId,
      academicYearId: opts.currentYearId ?? null,
      reason: "admission",
      startedOn: admissionDate,
    });
  }
  await tx.insert(schema.studentStatusHistory).values({ schoolId: actor.schoolId, studentId: student.id, fromStatus: null, toStatus: "active", effectiveOn: admissionDate, note: "Admitted", changedBy: actor.userId });
  for (const g of guardiansIn) {
    await linkGuardian(tx, actor, student.id, g);
  }
  await audit(tx, actor, "student.create", "student", student.id, undefined, student);
  return student;
}

/** Create or reuse a guardian (matched by phone or email) and link them. Siblings share guardians. */
export async function linkGuardian(tx: Tx, actor: Actor, studentId: string, g: z.output<typeof guardianInput>) {
  let guardianId: string | undefined;
  if (g.phone || g.email) {
    const [existing] = await tx
      .select()
      .from(schema.guardians)
      .where(or(g.phone ? eq(schema.guardians.phone, g.phone) : undefined, g.email ? eq(schema.guardians.email, g.email) : undefined))
      .limit(1);
    guardianId = existing?.id;
  }
  if (!guardianId) {
    const { isPrimary: _p, ...rest } = g;
    const [row] = await tx.insert(schema.guardians).values({ ...rest, schoolId: actor.schoolId }).returning();
    guardianId = row.id;
  }
  await tx
    .insert(schema.studentGuardians)
    .values({ schoolId: actor.schoolId, studentId, guardianId, isPrimary: g.isPrimary })
    .onConflictDoNothing();
  return guardianId;
}

export async function updateStudent(tx: Tx, actor: Actor, id: string, raw: StudentInput) {
  const input = studentInput.parse(raw);
  const [before] = await tx.select().from(schema.students).where(eq(schema.students.id, id));
  if (!before) throw new Error("Student not found");
  const { studentNo: _ignored, currentClassId, ...rest } = input;
  const [row] = await tx
    .update(schema.students)
    .set({ ...rest, dateOfBirth: rest.dateOfBirth ?? null, admissionDate: rest.admissionDate ?? before.admissionDate, updatedAt: new Date() })
    .where(eq(schema.students.id, id))
    .returning();
  if (currentClassId && currentClassId !== before.currentClassId) {
    await moveToClass(tx, actor, id, currentClassId, "class_change");
  }
  await audit(tx, actor, "student.update", "student", id, before, row);
  return row;
}

/** Move a student to a class, closing the previous placement (keeps history). */
export async function moveToClass(tx: Tx, actor: Actor, studentId: string, classId: string, reason: "promotion" | "repeat" | "class_change" | "transfer_in", yearId?: string | null) {
  const today = new Date().toISOString().slice(0, 10);
  await tx
    .update(schema.enrollments)
    .set({ endedOn: today })
    .where(and(eq(schema.enrollments.studentId, studentId), isNull(schema.enrollments.endedOn)));
  await tx.insert(schema.enrollments).values({ schoolId: actor.schoolId, studentId, classId, academicYearId: yearId ?? null, reason, startedOn: today });
  await tx.update(schema.students).set({ currentClassId: classId, updatedAt: new Date() }).where(eq(schema.students.id, studentId));
}

export const STUDENT_STATUSES = ["active", "graduated", "withdrawn", "transferred", "suspended"] as const;

export async function changeStatus(tx: Tx, actor: Actor, studentId: string, toStatus: (typeof STUDENT_STATUSES)[number], effectiveOn: string, note?: string) {
  const [before] = await tx.select().from(schema.students).where(eq(schema.students.id, studentId));
  if (!before) throw new Error("Student not found");
  if (!STUDENT_STATUSES.includes(toStatus)) throw new Error("Invalid status");
  await tx.update(schema.students).set({ status: toStatus, updatedAt: new Date() }).where(eq(schema.students.id, studentId));
  await tx.insert(schema.studentStatusHistory).values({ schoolId: actor.schoolId, studentId, fromStatus: before.status, toStatus, effectiveOn, note: note ?? null, changedBy: actor.userId });
  if (toStatus !== "active" && toStatus !== "suspended") {
    await tx.update(schema.enrollments).set({ endedOn: effectiveOn }).where(and(eq(schema.enrollments.studentId, studentId), isNull(schema.enrollments.endedOn)));
  }
  await audit(tx, actor, "student.status", "student", studentId, { status: before.status }, { status: toStatus, effectiveOn, note });
}

/**
 * End-of-year promotion for a class: each student is promoted to the target
 * class, repeats, or graduates. Decisions come from the caller (usually the
 * computed promotion decision, reviewed by the head).
 */
export async function promoteClass(
  tx: Tx,
  actor: Actor,
  decisions: { studentId: string; action: "promote" | "repeat" | "graduate"; toClassId?: string | null }[],
  yearId?: string | null,
) {
  const today = new Date().toISOString().slice(0, 10);
  for (const d of decisions) {
    if (d.action === "promote") {
      if (!d.toClassId) throw new Error("Choose the class to promote into");
      await moveToClass(tx, actor, d.studentId, d.toClassId, "promotion", yearId);
    } else if (d.action === "repeat") {
      const [s] = await tx.select().from(schema.students).where(eq(schema.students.id, d.studentId));
      if (s?.currentClassId) await moveToClass(tx, actor, d.studentId, s.currentClassId, "repeat", yearId);
    } else {
      await changeStatus(tx, actor, d.studentId, "graduated", today, "Graduated");
    }
  }
  await audit(tx, actor, "students.promote", "class", null, undefined, decisions);
}

export interface StudentSearch {
  q?: string;
  classId?: string;
  status?: string;
  admissionYear?: string;
  page?: number;
}

export async function searchStudents(tx: Tx, f: StudentSearch, pageSize = 25) {
  const q = f.q?.trim();
  const where = and(
    q
      ? or(
          ilike(schema.students.firstName, `%${q}%`),
          ilike(schema.students.lastName, `%${q}%`),
          ilike(schema.students.otherNames, `%${q}%`),
          ilike(schema.students.studentNo, `%${q}%`),
          sql`(${schema.students.firstName} || ' ' || ${schema.students.lastName}) ilike ${"%" + q + "%"}`,
        )
      : undefined,
    f.classId ? eq(schema.students.currentClassId, f.classId) : undefined,
    f.status ? eq(schema.students.status, f.status) : undefined,
    f.admissionYear && /^\d{4}$/.test(f.admissionYear) ? sql`extract(year from ${schema.students.admissionDate}) = ${Number(f.admissionYear)}` : undefined,
  );
  const page = Math.max(1, f.page ?? 1);
  const rows = await tx
    .select({ student: schema.students, cls: schema.classes })
    .from(schema.students)
    .leftJoin(schema.classes, eq(schema.classes.id, schema.students.currentClassId))
    .where(where)
    .orderBy(asc(schema.students.lastName), asc(schema.students.firstName))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ n }] = await tx.select({ n: count() }).from(schema.students).where(where);
  return { rows, total: n, page, pageSize };
}

export async function studentProfile(tx: Tx, id: string) {
  const [row] = await tx
    .select({ student: schema.students, cls: schema.classes })
    .from(schema.students)
    .leftJoin(schema.classes, eq(schema.classes.id, schema.students.currentClassId))
    .where(eq(schema.students.id, id));
  if (!row) return null;
  const guardians = await tx
    .select({ g: schema.guardians, link: schema.studentGuardians })
    .from(schema.studentGuardians)
    .innerJoin(schema.guardians, eq(schema.guardians.id, schema.studentGuardians.guardianId))
    .where(eq(schema.studentGuardians.studentId, id));
  const history = await tx
    .select({ e: schema.enrollments, cls: schema.classes, year: schema.academicYears })
    .from(schema.enrollments)
    .innerJoin(schema.classes, eq(schema.classes.id, schema.enrollments.classId))
    .leftJoin(schema.academicYears, eq(schema.academicYears.id, schema.enrollments.academicYearId))
    .where(eq(schema.enrollments.studentId, id))
    .orderBy(desc(schema.enrollments.startedOn), desc(schema.enrollments.createdAt));
  const statusHistory = await tx.select().from(schema.studentStatusHistory).where(eq(schema.studentStatusHistory.studentId, id)).orderBy(desc(schema.studentStatusHistory.createdAt));
  const activities = await tx
    .select({ m: schema.activityMemberships, a: schema.activities })
    .from(schema.activityMemberships)
    .innerJoin(schema.activities, eq(schema.activities.id, schema.activityMemberships.activityId))
    .where(eq(schema.activityMemberships.studentId, id));
  const reports = await tx
    .select({ r: schema.reportCards, term: schema.terms, year: schema.academicYears })
    .from(schema.reportCards)
    .innerJoin(schema.terms, eq(schema.terms.id, schema.reportCards.termId))
    .innerJoin(schema.academicYears, eq(schema.academicYears.id, schema.terms.academicYearId))
    .where(eq(schema.reportCards.studentId, id))
    .orderBy(desc(schema.academicYears.startsOn), desc(schema.terms.sequence));
  return { ...row, guardians, history, statusHistory, activities, reports };
}

export async function activeStudentsInClass(tx: Tx, classId: string) {
  return tx
    .select()
    .from(schema.students)
    .where(and(eq(schema.students.currentClassId, classId), inArray(schema.students.status, ["active", "suspended"])))
    .orderBy(asc(schema.students.lastName), asc(schema.students.firstName));
}

export function fullName(s: { firstName: string; otherNames?: string | null; lastName: string }) {
  return [s.firstName, s.otherNames, s.lastName].filter(Boolean).join(" ");
}
