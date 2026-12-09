import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { audit, type Actor } from "../audit";

export const announcementInput = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(5000),
  audience: z.enum(["all", "parents", "staff"]),
});

export async function createAnnouncement(tx: Tx, actor: Actor, raw: z.input<typeof announcementInput>) {
  const input = announcementInput.parse(raw);
  const [row] = await tx.insert(schema.announcements).values({ ...input, schoolId: actor.schoolId, createdBy: actor.userId }).returning();
  await audit(tx, actor, "announcement.create", "announcement", row.id, undefined, input);
  return row;
}

export const eventInput = z.object({
  title: z.string().trim().min(3).max(120),
  category: z.enum(["academic", "exam", "holiday", "meeting", "sports", "other"]),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
  description: z.string().trim().max(1000).optional(),
});

export async function createEvent(tx: Tx, actor: Actor, raw: z.input<typeof eventInput>) {
  const input = eventInput.parse(raw);
  const [row] = await tx.insert(schema.calendarEvents).values({ ...input, endsOn: input.endsOn ?? null, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "event.create", "calendar_event", row.id, undefined, input);
  return row;
}

export async function deleteById(tx: Tx, actor: Actor, kind: "announcement" | "event", id: string) {
  const table = kind === "announcement" ? schema.announcements : schema.calendarEvents;
  await tx.delete(table).where(eq(table.id, id));
  await audit(tx, actor, `${kind}.delete`, kind, id);
}

export const activityInput = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum(["club", "sport", "society", "music", "debate", "science", "leadership", "other"]),
  supervisorId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  description: z.string().trim().max(500).optional(),
});

export async function createActivity(tx: Tx, actor: Actor, raw: z.input<typeof activityInput>) {
  const input = activityInput.parse(raw);
  const [row] = await tx.insert(schema.activities).values({ ...input, supervisorId: input.supervisorId ?? null, schoolId: actor.schoolId }).returning();
  await audit(tx, actor, "activity.create", "activity", row.id, undefined, input);
  return row;
}

export async function addMember(tx: Tx, actor: Actor, activityId: string, studentId: string, role?: string, achievements?: string) {
  await tx
    .insert(schema.activityMemberships)
    .values({ schoolId: actor.schoolId, activityId, studentId, role: role || "Member", achievements: achievements || null, joinedOn: new Date().toISOString().slice(0, 10) })
    .onConflictDoUpdate({ target: [schema.activityMemberships.activityId, schema.activityMemberships.studentId], set: { role: role || "Member", achievements: achievements || null } });
  await audit(tx, actor, "activity.member", "activity", activityId, undefined, { studentId, role, achievements });
}

export async function removeMember(tx: Tx, actor: Actor, membershipId: string) {
  await tx.delete(schema.activityMemberships).where(eq(schema.activityMemberships.id, membershipId));
  await audit(tx, actor, "activity.member_remove", "activity_membership", membershipId);
}

export async function listActivities(tx: Tx) {
  const acts = await tx.select({ a: schema.activities, sup: schema.staff }).from(schema.activities).leftJoin(schema.staff, eq(schema.staff.id, schema.activities.supervisorId)).orderBy(asc(schema.activities.name));
  const members = await tx
    .select({ m: schema.activityMemberships, s: schema.students })
    .from(schema.activityMemberships)
    .innerJoin(schema.students, eq(schema.students.id, schema.activityMemberships.studentId))
    .orderBy(asc(schema.students.lastName));
  return acts.map((a) => ({ ...a, members: members.filter((m) => m.m.activityId === a.a.id) }));
}

export async function auditLog(tx: Tx, limit = 200, entity?: string) {
  const q = tx.select().from(schema.auditLogs).$dynamic();
  if (entity) q.where(eq(schema.auditLogs.entity, entity));
  return q.orderBy(desc(schema.auditLogs.createdAt)).limit(limit);
}
