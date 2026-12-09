/**
 * Platform (Super Admin) operations. These run on the owner connection because
 * they span schools. School-scoped work never uses this module.
 */
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { platformDb, schema } from "@/db";
import { hashPassword, passwordProblem } from "../passwords";
import { bootstrapSchool } from "./bootstrap";
import { quoteSubscription, type BillingCycle, type PlanPricing, type Quote } from "@/lib/pricing";

export const registerSchoolInput = z.object({
  schoolName: z.string().trim().min(3).max(120),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,30}$/, "Use 2-31 lowercase letters, digits or hyphens"),
  schoolType: z.string().trim().max(60).optional(),
  region: z.string().trim().max(60).optional(),
  city: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().max(120),
  adminName: z.string().trim().min(3).max(100),
  adminUsername: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,60}$/, "3-60 characters: letters, digits, . _ @ -"),
  password: z.string().superRefine((p, ctx) => {
    const problem = passwordProblem(p);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
  planCode: z.string().default("basic"),
});

export type RegisterSchoolInput = z.input<typeof registerSchoolInput>;

/** Public self-registration. The school starts "pending" until a Super Admin approves it. */
export async function registerSchool(raw: RegisterSchoolInput) {
  const input = registerSchoolInput.parse(raw);
  const reserved = ["www", "app", "api", "admin", "platform", "portal", "login"];
  if (reserved.includes(input.code)) throw new Error("That school code is reserved.");
  const [exists] = await platformDb.select({ id: schema.schools.id }).from(schema.schools).where(eq(schema.schools.code, input.code));
  if (exists) throw new Error("That school code is already taken.");
  const [plan] = await platformDb.select().from(schema.plans).where(and(eq(schema.plans.code, input.planCode), eq(schema.plans.isActive, true)));
  if (!plan) throw new Error("Unknown package.");

  return platformDb.transaction(async (tx) => {
    const [school] = await tx
      .insert(schema.schools)
      .values({
        name: input.schoolName,
        code: input.code,
        schoolType: input.schoolType,
        region: input.region,
        city: input.city,
        phone: input.phone,
        email: input.email,
        status: "pending",
        settings: { requestedPlan: plan.code },
      })
      .returning();
    await tx.insert(schema.users).values({
      schoolId: school.id,
      username: input.adminUsername,
      email: input.email,
      fullName: input.adminName,
      passwordHash: await hashPassword(input.password),
      roles: ["proprietor"],
    });
    return school;
  });
}

async function platformAudit(actor: { userId: string; userName: string }, action: string, entity: string, entityId: string, detail?: unknown) {
  await platformDb.insert(schema.platformAuditLogs).values({ userId: actor.userId, userName: actor.userName, action, entity, entityId, detail: (detail ?? null) as object });
}

/** Approve a pending school: activate it, start its trial and give it starter configuration. */
export async function approveSchool(schoolId: string, actor: { userId: string; userName: string }) {
  await platformDb.transaction(async (tx) => {
    const [school] = await tx.select().from(schema.schools).where(eq(schema.schools.id, schoolId)).for("update");
    if (!school) throw new Error("School not found");
    if (school.status !== "pending") throw new Error("Only pending schools can be approved");
    const requested = (school.settings as { requestedPlan?: string }).requestedPlan ?? "basic";
    const [plan] = await tx.select().from(schema.plans).where(eq(schema.plans.code, requested));
    const [fallback] = plan ? [plan] : await tx.select().from(schema.plans).orderBy(schema.plans.tier).limit(1);
    await tx.update(schema.schools).set({ status: "active", approvedAt: new Date(), updatedAt: new Date() }).where(eq(schema.schools.id, schoolId));
    await tx.insert(schema.subscriptions).values({
      schoolId,
      planId: fallback.id,
      status: "trial",
      trialEndsAt: new Date(Date.now() + fallback.trialDays * 86_400_000),
    });
    await bootstrapSchool(tx, schoolId);
  });
  await platformAudit(actor, "school.approve", "school", schoolId);
}

export async function setSchoolStatus(schoolId: string, status: "active" | "suspended" | "rejected", actor: { userId: string; userName: string }) {
  const [school] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, schoolId));
  if (!school) throw new Error("School not found");
  if (school.status === "pending" && status === "active") return approveSchool(schoolId, actor);
  await platformDb.update(schema.schools).set({ status, updatedAt: new Date() }).where(eq(schema.schools.id, schoolId));
  if (status !== "active") await platformDb.delete(schema.sessions).where(eq(schema.sessions.schoolId, schoolId));
  await platformAudit(actor, `school.${status}`, "school", schoolId, { from: school.status });
}

export const assignPlanInput = z.object({
  planId: z.string().uuid(),
  status: z.enum(["trial", "active", "past_due"]),
  billingCycle: z.enum(["monthly", "termly", "annual"]),
  discountPct: z.coerce.number().min(0).max(100),
  periodEnd: z.string().optional(),
  note: z.string().max(300).optional(),
});

/**
 * Change a school's package. The old subscription row is closed (kept for
 * history); no school data is touched, so upgrades and downgrades never lose
 * records. Features outside the new package are hidden, not deleted.
 */
export async function assignPlan(schoolId: string, raw: z.input<typeof assignPlanInput>, actor: { userId: string; userName: string }) {
  const input = assignPlanInput.parse(raw);
  const [plan] = await platformDb.select().from(schema.plans).where(eq(schema.plans.id, input.planId));
  if (!plan) throw new Error("Plan not found");
  await platformDb.transaction(async (tx) => {
    await tx
      .update(schema.subscriptions)
      .set({ endedAt: new Date() })
      .where(and(eq(schema.subscriptions.schoolId, schoolId), isNull(schema.subscriptions.endedAt)));
    await tx.insert(schema.subscriptions).values({
      schoolId,
      planId: plan.id,
      status: input.status,
      billingCycle: input.billingCycle,
      discountPct: String(input.discountPct),
      trialEndsAt: input.status === "trial" ? new Date(Date.now() + plan.trialDays * 86_400_000) : null,
      currentPeriodEnd: input.periodEnd ? new Date(input.periodEnd) : null,
      note: input.note,
    });
  });
  await platformAudit(actor, "subscription.assign", "school", schoolId, input);
}

export async function setFeatureOverride(schoolId: string, featureCode: string, value: "plan" | "on" | "off", actor: { userId: string; userName: string }) {
  await platformDb
    .delete(schema.schoolFeatureOverrides)
    .where(and(eq(schema.schoolFeatureOverrides.schoolId, schoolId), eq(schema.schoolFeatureOverrides.featureCode, featureCode)));
  if (value !== "plan") {
    await platformDb.insert(schema.schoolFeatureOverrides).values({ schoolId, featureCode, enabled: value === "on" });
  }
  await platformAudit(actor, "feature.override", "school", schoolId, { featureCode, value });
}

export const planInput = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional(),
  currency: z.string().trim().length(3).toUpperCase(),
  baseFeeMonthly: z.coerce.number().min(0),
  perStudentMonthly: z.coerce.number().min(0),
  studentLimit: z.coerce.number().int().min(1).nullable(),
  trialDays: z.coerce.number().int().min(0).max(365),
  graceDays: z.coerce.number().int().min(0).max(120),
  termlyMonths: z.coerce.number().min(1).max(6),
  termlyDiscountPct: z.coerce.number().min(0).max(100),
  annualDiscountPct: z.coerce.number().min(0).max(100),
  features: z.array(z.string()),
  isActive: z.boolean(),
});

export async function updatePlan(planId: string, raw: z.input<typeof planInput>, actor: { userId: string; userName: string }) {
  const input = planInput.parse(raw);
  await platformDb.transaction(async (tx) => {
    await tx
      .update(schema.plans)
      .set({
        name: input.name,
        description: input.description,
        currency: input.currency,
        baseFeeMonthly: String(input.baseFeeMonthly),
        perStudentMonthly: String(input.perStudentMonthly),
        studentLimit: input.studentLimit,
        trialDays: input.trialDays,
        graceDays: input.graceDays,
        billingCycles: {
          termly: { months: input.termlyMonths, discountPct: input.termlyDiscountPct },
          annual: { months: 12, discountPct: input.annualDiscountPct },
        },
        isActive: input.isActive,
        updatedAt: new Date(),
      })
      .where(eq(schema.plans.id, planId));
    await tx.delete(schema.planFeatures).where(eq(schema.planFeatures.planId, planId));
    if (input.features.length) {
      await tx.insert(schema.planFeatures).values(input.features.map((featureCode) => ({ planId, featureCode })));
    }
  });
  await platformAudit(actor, "plan.update", "plan", planId, input);
}

/** Platform-wide numbers for the Super Admin dashboard. */
export async function platformStats() {
  const schools = await platformDb
    .select({ status: schema.schools.status, n: count() })
    .from(schema.schools)
    .groupBy(schema.schools.status);
  const [students] = await platformDb.select({ n: count() }).from(schema.students).where(eq(schema.students.status, "active"));
  const [staffCount] = await platformDb.select({ n: count() }).from(schema.staff).where(eq(schema.staff.status, "active"));
  const [reports] = await platformDb.select({ n: count() }).from(schema.reportCards);
  return {
    schoolsByStatus: Object.fromEntries(schools.map((s) => [s.status, s.n])) as Record<string, number>,
    activeStudents: students.n,
    activeStaff: staffCount.n,
    reportCards: reports.n,
  };
}

/** Schools with their current plan and active student count. */
export async function listSchools() {
  const rows = await platformDb.execute(sql`
    select s.id, s.name, s.code, s.status, s.city, s.region, s.created_at as "createdAt",
           p.name as "planName", p.id as "planId", sub.status as "subStatus", sub.billing_cycle as "billingCycle",
           sub.discount_pct as "discountPct", sub.trial_ends_at as "trialEndsAt",
           (select count(*) from students st where st.school_id = s.id and st.status = 'active')::int as "activeStudents",
           (select count(*) from users u where u.school_id = s.id)::int as "users"
    from schools s
    left join lateral (
      select * from subscriptions x where x.school_id = s.id and x.ended_at is null order by x.starts_at desc limit 1
    ) sub on true
    left join plans p on p.id = sub.plan_id
    order by s.created_at desc`);
  return rows.rows as {
    id: string;
    name: string;
    code: string;
    status: string;
    city: string | null;
    region: string | null;
    createdAt: string;
    planName: string | null;
    planId: string | null;
    subStatus: string | null;
    billingCycle: string | null;
    discountPct: string | null;
    trialEndsAt: string | null;
    activeStudents: number;
    users: number;
  }[];
}

export async function recentPlatformAudit(limit = 20) {
  return platformDb.select().from(schema.platformAuditLogs).orderBy(desc(schema.platformAuditLogs.createdAt)).limit(limit);
}

export function planPricing(p: typeof schema.plans.$inferSelect): PlanPricing {
  return {
    currency: p.currency,
    baseFeeMonthly: Number(p.baseFeeMonthly),
    perStudentMonthly: Number(p.perStudentMonthly),
    studentLimit: p.studentLimit,
    billingCycles: (p.billingCycles ?? {}) as PlanPricing["billingCycles"],
  };
}

/** One school's subscription: current plan, price quote, feature list and history. Read-only. */
export async function schoolSubscription(schoolId: string) {
  const history = await platformDb
    .select({ sub: schema.subscriptions, plan: schema.plans })
    .from(schema.subscriptions)
    .innerJoin(schema.plans, eq(schema.plans.id, schema.subscriptions.planId))
    .where(eq(schema.subscriptions.schoolId, schoolId))
    .orderBy(desc(schema.subscriptions.startsAt));
  const current = history.find((h) => !h.sub.endedAt) ?? null;
  const [students] = await platformDb
    .select({ n: count() })
    .from(schema.students)
    .where(and(eq(schema.students.schoolId, schoolId), eq(schema.students.status, "active")));
  const plans = await platformDb.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(schema.plans.tier);
  const pf = await platformDb.select().from(schema.planFeatures);
  const overrides = await platformDb.select().from(schema.schoolFeatureOverrides).where(eq(schema.schoolFeatureOverrides.schoolId, schoolId));
  const featuresOf = (planId: string) => pf.filter((f) => f.planId === planId).map((f) => f.featureCode);
  let quote: Quote | null = null;
  if (current) {
    try {
      quote = quoteSubscription(planPricing(current.plan), students.n, current.sub.billingCycle as BillingCycle, Number(current.sub.discountPct));
    } catch {
      quote = quoteSubscription(planPricing(current.plan), students.n, "monthly", Number(current.sub.discountPct));
    }
  }
  return { current, history, activeStudents: students.n, quote, plans: plans.map((p) => ({ ...p, features: featuresOf(p.id), pricing: planPricing(p) })), overrides };
}

export async function schoolDetail(schoolId: string) {
  const [school] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, schoolId));
  if (!school) return null;
  const admins = await platformDb
    .select({ id: schema.users.id, fullName: schema.users.fullName, username: schema.users.username, email: schema.users.email, roles: schema.users.roles, lastLoginAt: schema.users.lastLoginAt })
    .from(schema.users)
    .where(and(eq(schema.users.schoolId, schoolId), sql`${schema.users.roles} && array['proprietor','headteacher','school_admin']::text[]`));
  const audit = await platformDb
    .select()
    .from(schema.platformAuditLogs)
    .where(eq(schema.platformAuditLogs.entityId, schoolId))
    .orderBy(desc(schema.platformAuditLogs.createdAt))
    .limit(30);
  return { school, admins, audit, ...(await schoolSubscription(schoolId)) };
}
