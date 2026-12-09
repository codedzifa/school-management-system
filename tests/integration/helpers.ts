import { eq } from "drizzle-orm";
import { platformDb, schema, withTenant } from "@/db";
import { permissionsFor } from "@/lib/rbac";
import type { ScopedActor } from "@/server/services/attendance";

export async function schoolByCode(code: string) {
  const [s] = await platformDb.select().from(schema.schools).where(eq(schema.schools.code, code));
  if (!s) throw new Error(`school ${code} not seeded`);
  return s;
}

export async function actorFor(schoolId: string, username: string): Promise<ScopedActor> {
  const users = await withTenant(schoolId, (tx) => tx.select().from(schema.users).where(eq(schema.users.username, username)));
  const u = users[0];
  if (!u) throw new Error(`user ${username} not found`);
  return { schoolId, userId: u.id, userName: u.fullName, roles: u.roles, permissions: permissionsFor(u.roles), ip: null };
}
