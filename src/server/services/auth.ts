import { and, eq, isNull, sql } from "drizzle-orm";
import { platformDb, schema } from "@/db";
import { verifyPassword } from "../passwords";

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export type LoginResult =
  | { ok: true; user: typeof schema.users.$inferSelect }
  | { ok: false; error: string };

/**
 * Verify credentials. School users sign in with their school code; platform
 * admins leave it blank. Accounts lock for 15 minutes after 5 failures.
 * Error messages never reveal whether the school or the user exists.
 */
export async function verifyLogin(schoolCode: string, username: string, password: string): Promise<LoginResult> {
  const generic = { ok: false as const, error: "Incorrect school code, username or password." };
  const code = schoolCode.trim().toLowerCase();
  const uname = username.trim().toLowerCase();
  if (!uname || !password) return generic;

  let schoolId: string | null = null;
  if (code) {
    const [school] = await platformDb.select().from(schema.schools).where(eq(schema.schools.code, code));
    if (!school) return generic;
    if (school.status === "pending") return { ok: false, error: "This school is awaiting approval. You will be able to sign in once it is approved." };
    if (school.status !== "active") return { ok: false, error: "This school's account is not active. Please contact support." };
    schoolId = school.id;
  }
  const [user] = await platformDb
    .select()
    .from(schema.users)
    .where(
      and(
        schoolId ? eq(schema.users.schoolId, schoolId) : isNull(schema.users.schoolId),
        sql`(lower(${schema.users.username}) = ${uname} or lower(${schema.users.email}) = ${uname})`,
      ),
    )
    .limit(1);
  if (!user) {
    await verifyPassword(password, "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5x8b1Zl0aJw1f8kH9b8Cq9k1QJ8iY4a"); // equalise timing
    return generic;
  }
  if (user.status !== "active") return { ok: false, error: "This account is disabled. Please contact your school administrator." };
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, error: "Too many failed attempts. Try again in a few minutes." };
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    const failed = user.failedLogins + 1;
    await platformDb
      .update(schema.users)
      .set({ failedLogins: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null })
      .where(eq(schema.users.id, user.id));
    return generic;
  }
  await platformDb.update(schema.users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  return { ok: true, user };
}
