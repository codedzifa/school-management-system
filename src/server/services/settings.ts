import { eq } from "drizzle-orm";
import { z } from "zod";
import { platformDb, schema } from "@/db";
import { validateIdFormat } from "@/lib/id-format";
import { normalizeSettings } from "@/lib/school-settings";
import { audit, type Actor } from "../audit";
import { withTenant } from "@/db";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1d4ed8");

export const profileInput = z.object({
  name: z.string().trim().min(3).max(120),
  motto: z.string().trim().max(160).optional(),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().max(120).optional().or(z.literal("")),
  website: z.string().trim().max(120).optional(),
  region: z.string().trim().max(60).optional(),
  city: z.string().trim().max(60).optional(),
  currency: z.string().trim().length(3).toUpperCase(),
  primaryColor: hex,
  secondaryColor: hex,
});

export const settingsInput = z.object({
  studentIdFormat: z.string().trim().max(40),
  staffIdFormat: z.string().trim().max(40),
  termLabel: z.string().trim().min(2).max(20),
  headTitle: z.string().trim().min(2).max(40),
  headName: z.string().trim().max(80),
  attendanceCodes: z
    .array(z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,3}$/), label: z.string().trim().min(2).max(30), countsPresent: z.boolean(), color: hex }))
    .min(2)
    .max(10),
  studentCustomFields: z
    .array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,30}$/), label: z.string().trim().min(1).max(40), type: z.enum(["text", "number", "date", "select"]), options: z.array(z.string()).optional(), showOnReport: z.boolean().optional() }))
    .max(20),
});

/**
 * The schools row is a platform table, so the update goes through the owner
 * connection, but always keyed by the actor's own school id. The audit entry
 * is written through the tenant connection.
 */
export async function updateSchoolProfile(actor: Actor, raw: z.input<typeof profileInput>) {
  const input = profileInput.parse(raw);
  const [before] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, actor.schoolId));
  await platformDb.update(schema.schools).set({ ...input, email: input.email || null, updatedAt: new Date() }).where(eq(schema.schools.id, actor.schoolId));
  await withTenant(actor, (tx) => audit(tx, actor, "school.profile", "school", actor.schoolId, { name: before?.name, primaryColor: before?.primaryColor }, input));
}

export async function updateSchoolSettings(actor: Actor, raw: z.input<typeof settingsInput>) {
  const input = settingsInput.parse(raw);
  for (const f of [input.studentIdFormat, input.staffIdFormat]) {
    const p = validateIdFormat(f);
    if (p) throw new Error(`${f}: ${p}`);
  }
  const codes = input.attendanceCodes.map((c) => c.code);
  if (new Set(codes).size !== codes.length) throw new Error("Attendance codes must be unique.");
  const [school] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, actor.schoolId));
  const merged = { ...(school.settings as object), ...normalizeSettings(school.settings), ...input };
  await platformDb.update(schema.schools).set({ settings: merged, updatedAt: new Date() }).where(eq(schema.schools.id, actor.schoolId));
  await withTenant(actor, (tx) => audit(tx, actor, "school.settings", "school", actor.schoolId, school.settings, input));
}

export async function setSchoolLogo(actor: Actor, key: string | null) {
  await platformDb.update(schema.schools).set({ logoKey: key, updatedAt: new Date() }).where(eq(schema.schools.id, actor.schoolId));
  await withTenant(actor, (tx) => audit(tx, actor, "school.logo", "school", actor.schoolId, undefined, { key }));
}
