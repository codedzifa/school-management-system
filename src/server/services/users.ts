import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { isValidRole, type Role } from "@/lib/rbac";
import { audit, type Actor } from "../audit";
import { hashPassword, passwordProblem, temporaryPassword } from "../passwords";

export const accountInput = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._@-]{3,60}$/, "3-60 characters: letters, digits, . _ @ -"),
  email: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v.toLowerCase() : null))
    .pipe(z.string().email().nullable()),
  phone: z.string().trim().max(30).optional(),
  roles: z.array(z.string()).min(1, "Choose at least one role"),
});

/**
 * Create a login for a staff member or parent. Returns a temporary password
 * which the user must change on first sign in.
 */
export async function createAccount(
  tx: Tx,
  actor: Actor,
  raw: z.input<typeof accountInput>,
  link?: { staffId?: string; guardianId?: string },
) {
  const input = accountInput.parse(raw);
  const roles = input.roles.filter(isValidRole) as Role[];
  if (roles.includes("super_admin")) throw new Error("Super Administrator is a platform role.");
  if (roles.length !== input.roles.length) throw new Error("Unknown role");
  // Only owners/heads may create other owner/head accounts.
  const privileged: Role[] = ["proprietor", "headteacher"];
  if (roles.some((r) => privileged.includes(r)) && !actor.roles?.some((r) => privileged.includes(r as Role))) {
    throw new Error("Only the proprietor or headteacher can create that kind of account.");
  }
  const [taken] = await tx.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.username}) = ${input.username}`);
  if (taken) throw new Error("That username is already used in your school.");
  const tempPassword = temporaryPassword();
  const [user] = await tx
    .insert(schema.users)
    .values({
      schoolId: actor.schoolId,
      fullName: input.fullName,
      username: input.username,
      email: input.email,
      phone: input.phone,
      roles,
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
    })
    .returning();
  if (link?.staffId) await tx.update(schema.staff).set({ userId: user.id }).where(eq(schema.staff.id, link.staffId));
  if (link?.guardianId) await tx.update(schema.guardians).set({ userId: user.id }).where(eq(schema.guardians.id, link.guardianId));
  await audit(tx, actor, "user.create", "user", user.id, undefined, { username: user.username, roles });
  return { user, tempPassword };
}

export async function updateRoles(tx: Tx, actor: Actor, userId: string, roles: string[], status: "active" | "disabled") {
  const valid = roles.filter(isValidRole).filter((r) => r !== "super_admin");
  if (!valid.length) throw new Error("Choose at least one role");
  if (userId === actor.userId && status === "disabled") throw new Error("You cannot disable your own account.");
  const [before] = await tx.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!before) throw new Error("User not found");
  await tx.update(schema.users).set({ roles: valid, status, updatedAt: new Date() }).where(eq(schema.users.id, userId));
  await audit(tx, actor, "user.update", "user", userId, { roles: before.roles, status: before.status }, { roles: valid, status });
}

export async function resetPassword(tx: Tx, actor: Actor, userId: string) {
  const tempPassword = temporaryPassword();
  await tx
    .update(schema.users)
    .set({ passwordHash: await hashPassword(tempPassword), mustChangePassword: true, failedLogins: 0, lockedUntil: null })
    .where(eq(schema.users.id, userId));
  await audit(tx, actor, "user.reset_password", "user", userId);
  return tempPassword;
}

export async function changeOwnPassword(tx: Tx, userId: string, newPassword: string) {
  const problem = passwordProblem(newPassword);
  if (problem) throw new Error(problem);
  await tx
    .update(schema.users)
    .set({ passwordHash: await hashPassword(newPassword), mustChangePassword: false, updatedAt: new Date() })
    .where(eq(schema.users.id, userId));
}

export async function listUsers(tx: Tx) {
  return tx.select().from(schema.users).orderBy(asc(schema.users.fullName));
}

export async function guardianForUser(tx: Tx, userId: string) {
  const [g] = await tx.select().from(schema.guardians).where(eq(schema.guardians.userId, userId));
  return g ?? null;
}

export async function usernameAvailable(tx: Tx, username: string) {
  const [r] = await tx.select({ id: schema.users.id }).from(schema.users).where(and(sql`lower(${schema.users.username}) = ${username.toLowerCase()}`));
  return !r;
}
