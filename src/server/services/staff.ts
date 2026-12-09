import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { audit, type Actor } from "../audit";
import { nextId } from "./ids";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const optDate = isoDate.optional().or(z.literal("").transform(() => undefined)).transform((v) => v ?? null);

export const staffInput = z.object({
  title: opt(20),
  firstName: z.string().trim().min(1).max(60),
  otherNames: opt(80),
  lastName: z.string().trim().min(1).max(60),
  gender: z.enum(["male", "female"]).optional().or(z.literal("").transform(() => undefined)),
  dateOfBirth: optDate,
  phone: opt(30),
  email: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v.toLowerCase() : null))
    .pipe(z.string().email().nullable()),
  address: opt(200),
  isTeaching: z.boolean().default(true),
  department: opt(60),
  position: opt(60),
  employmentType: opt(30),
  dateEmployed: optDate,
  qualifications: z.array(z.object({ title: z.string().max(100), institution: z.string().max(100).optional(), year: z.string().max(4).optional() })).default([]),
  responsibilities: opt(300),
  emergencyContactName: opt(80),
  emergencyContactPhone: opt(30),
  status: z.enum(["active", "on_leave", "left"]).default("active"),
});

export type StaffInput = z.input<typeof staffInput>;

export async function createStaff(tx: Tx, actor: Actor, school: { code: string; settings: unknown }, raw: StaffInput) {
  const input = staffInput.parse(raw);
  const staffNo = await nextId(tx, actor.schoolId, "staff", school);
  const [row] = await tx
    .insert(schema.staff)
    .values({ ...input, gender: input.gender ?? null, schoolId: actor.schoolId, staffNo })
    .returning();
  await audit(tx, actor, "staff.create", "staff", row.id, undefined, row);
  return row;
}

export async function updateStaff(tx: Tx, actor: Actor, id: string, raw: StaffInput) {
  const input = staffInput.parse(raw);
  const [before] = await tx.select().from(schema.staff).where(eq(schema.staff.id, id));
  if (!before) throw new Error("Staff member not found");
  const [row] = await tx
    .update(schema.staff)
    .set({ ...input, gender: input.gender ?? null, updatedAt: new Date() })
    .where(eq(schema.staff.id, id))
    .returning();
  await audit(tx, actor, "staff.update", "staff", id, before, row);
  return row;
}

export async function listStaff(tx: Tx) {
  return tx.select().from(schema.staff).orderBy(asc(schema.staff.lastName), asc(schema.staff.firstName));
}

export async function staffProfile(tx: Tx, id: string) {
  const [s] = await tx.select().from(schema.staff).where(eq(schema.staff.id, id));
  if (!s) return null;
  const subjects = await tx
    .select({ cs: schema.classSubjects, subject: schema.subjects, cls: schema.classes })
    .from(schema.classSubjects)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.classSubjects.subjectId))
    .innerJoin(schema.classes, eq(schema.classes.id, schema.classSubjects.classId))
    .where(eq(schema.classSubjects.teacherId, id));
  const classTeacherOf = await tx.select().from(schema.classes).where(eq(schema.classes.classTeacherId, id));
  const user = s.userId ? (await tx.select().from(schema.users).where(eq(schema.users.id, s.userId)))[0] ?? null : null;
  return { staff: s, subjects, classTeacherOf, user };
}

export function staffName(s: { title?: string | null; firstName: string; lastName: string }) {
  return [s.title, s.firstName, s.lastName].filter(Boolean).join(" ");
}
