/**
 * Subscription pricing. Every number comes from the plan row (set by the
 * Super Admin) or the school's subscription (cycle, discount). Nothing is
 * hardcoded.
 */
export type BillingCycle = "monthly" | "termly" | "annual";

export interface PlanPricing {
  currency: string;
  baseFeeMonthly: number;
  perStudentMonthly: number;
  studentLimit: number | null;
  /** e.g. { termly: { months: 4, discountPct: 0 }, annual: { months: 12, discountPct: 10 } } */
  billingCycles: Partial<Record<BillingCycle, { months: number; discountPct: number }>>;
}

export interface Quote {
  currency: string;
  cycle: BillingCycle;
  months: number;
  activeStudents: number;
  billableStudents: number;
  base: number;
  perStudent: number;
  subtotal: number;
  cycleDiscount: number;
  schoolDiscount: number;
  total: number;
  overLimit: boolean;
}

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function cycleMonths(plan: PlanPricing, cycle: BillingCycle): { months: number; discountPct: number } {
  if (cycle === "monthly") return { months: 1, discountPct: 0 };
  const c = plan.billingCycles[cycle];
  if (!c) throw new Error(`Billing cycle "${cycle}" is not offered on this plan`);
  return c;
}

export function quoteSubscription(
  plan: PlanPricing,
  activeStudents: number,
  cycle: BillingCycle = "monthly",
  schoolDiscountPct = 0,
): Quote {
  if (activeStudents < 0 || !Number.isFinite(activeStudents)) throw new Error("Invalid student count");
  const { months, discountPct } = cycleMonths(plan, cycle);
  const base = r2(plan.baseFeeMonthly * months);
  const perStudent = r2(plan.perStudentMonthly * activeStudents * months);
  const subtotal = r2(base + perStudent);
  const cycleDiscount = r2((subtotal * discountPct) / 100);
  const afterCycle = subtotal - cycleDiscount;
  const schoolDiscount = r2((afterCycle * Math.min(100, Math.max(0, schoolDiscountPct))) / 100);
  return {
    currency: plan.currency,
    cycle,
    months,
    activeStudents,
    billableStudents: activeStudents,
    base,
    perStudent,
    subtotal,
    cycleDiscount,
    schoolDiscount,
    total: r2(afterCycle - schoolDiscount),
    overLimit: plan.studentLimit !== null && activeStudents > plan.studentLimit,
  };
}

/** Is the subscription usable right now? Trial and grace periods count as usable. */
export function subscriptionState(
  sub: { status: string; trialEndsAt: Date | null; currentPeriodEnd: Date | null },
  graceDays: number,
  now = new Date(),
): { usable: boolean; reason: string } {
  const day = 86_400_000;
  if (sub.status === "cancelled") return { usable: false, reason: "Subscription cancelled" };
  if (sub.status === "trial") {
    if (!sub.trialEndsAt || sub.trialEndsAt >= now) return { usable: true, reason: "Trial" };
    if (sub.trialEndsAt.getTime() + graceDays * day >= now.getTime()) return { usable: true, reason: "Trial ended, in grace period" };
    return { usable: false, reason: "Trial expired" };
  }
  if (!sub.currentPeriodEnd || sub.currentPeriodEnd >= now) return { usable: true, reason: "Active" };
  if (sub.currentPeriodEnd.getTime() + graceDays * day >= now.getTime()) return { usable: true, reason: "Payment overdue, in grace period" };
  return { usable: false, reason: "Subscription expired" };
}
