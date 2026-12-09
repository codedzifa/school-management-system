import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, ne } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { platformDb, schema } from "@/db";
import { resolveFeatures, type FeatureCode } from "@/lib/features";
import { permissionsFor, type Permission } from "@/lib/rbac";
import { normalizeSettings, type SchoolSettings } from "@/lib/school-settings";
import { subscriptionState } from "@/lib/pricing";

const COOKIE = "sms_session";
const SESSION_HOURS = 12;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string, schoolId: string | null) {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await platformDb.insert(schema.sessions).values({
    tokenHash: sha256(token),
    userId,
    schoolId,
    expiresAt,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await platformDb.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

export async function destroyAllSessionsFor(userId: string) {
  await platformDb.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

export interface SchoolInfo {
  id: string;
  name: string;
  code: string;
  status: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  city: string | null;
  region: string | null;
  logoKey: string | null;
  primaryColor: string;
  secondaryColor: string;
  currency: string;
  settings: SchoolSettings;
}

export interface Viewer {
  userId: string;
  userName: string;
  username: string;
  roles: string[];
  permissions: Set<Permission>;
  mustChangePassword: boolean;
  school: SchoolInfo | null;
  features: Set<string>;
  plan: { code: string; name: string; tier: number } | null;
  subscription: { usable: boolean; reason: string } | null;
}

/** Resolve the logged-in user for this request (memoised per request). */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await platformDb
    .select({ session: schema.sessions, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.user.status !== "active") return null;
  const { user } = row;

  let school: SchoolInfo | null = null;
  let features = new Set<string>();
  let plan: Viewer["plan"] = null;
  let subscription: Viewer["subscription"] = null;
  if (user.schoolId) {
    const [s] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, user.schoolId));
    if (!s || s.status !== "active") return null;
    school = { ...s, settings: normalizeSettings(s.settings) };
    const [sub] = await platformDb
      .select({ sub: schema.subscriptions, plan: schema.plans })
      .from(schema.subscriptions)
      .innerJoin(schema.plans, eq(schema.plans.id, schema.subscriptions.planId))
      .where(and(eq(schema.subscriptions.schoolId, s.id), isNull(schema.subscriptions.endedAt), ne(schema.subscriptions.status, "cancelled")))
      .orderBy(desc(schema.subscriptions.startsAt))
      .limit(1);
    if (sub) {
      plan = { code: sub.plan.code, name: sub.plan.name, tier: sub.plan.tier };
      subscription = subscriptionState(sub.sub, sub.plan.graceDays);
      const pf = await platformDb
        .select({ code: schema.planFeatures.featureCode })
        .from(schema.planFeatures)
        .where(eq(schema.planFeatures.planId, sub.plan.id));
      const overrides = await platformDb
        .select()
        .from(schema.schoolFeatureOverrides)
        .where(eq(schema.schoolFeatureOverrides.schoolId, s.id));
      features = subscription.usable ? resolveFeatures(pf.map((p) => p.code), overrides) : new Set();
    } else {
      subscription = { usable: false, reason: "No subscription" };
    }
  }
  return {
    userId: user.id,
    userName: user.fullName,
    username: user.username,
    roles: user.roles,
    permissions: permissionsFor(user.roles),
    mustChangePassword: user.mustChangePassword,
    school,
    features,
    plan,
    subscription,
  };
});

export type SchoolViewer = Viewer & { school: SchoolInfo };

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/login");
  return v;
}

export async function requirePlatformAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.roles.includes("super_admin")) redirect("/login?error=forbidden");
  return v;
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
  }
}

/** School user with an optional permission and feature requirement. Redirects on failure (pages). */
export async function requireSchool(opts: { permission?: Permission; anyOf?: Permission[]; feature?: FeatureCode } = {}): Promise<SchoolViewer> {
  const v = await requireViewer();
  if (!v.school) redirect("/login?error=forbidden");
  if (opts.permission && !v.permissions.has(opts.permission)) redirect("/app?error=forbidden");
  if (opts.anyOf && !opts.anyOf.some((p) => v.permissions.has(p))) redirect("/app?error=forbidden");
  if (opts.feature && !v.features.has(opts.feature)) redirect(`/app/upgrade?feature=${opts.feature}`);
  return v as SchoolViewer;
}

/** Same checks for server actions / route handlers: throws instead of redirecting. */
export async function assertSchool(opts: { permission?: Permission; anyOf?: Permission[]; feature?: FeatureCode } = {}): Promise<SchoolViewer> {
  const v = await getViewer();
  if (!v || !v.school) throw new ForbiddenError("Please sign in again.");
  if (opts.permission && !v.permissions.has(opts.permission)) throw new ForbiddenError();
  if (opts.anyOf && !opts.anyOf.some((p) => v.permissions.has(p))) throw new ForbiddenError();
  if (opts.feature && !v.features.has(opts.feature)) throw new ForbiddenError("This feature is not included in your school's package.");
  return v as SchoolViewer;
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

export async function purgeExpiredSessions() {
  await platformDb.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
}
