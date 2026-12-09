import { describe, expect, it } from "vitest";
import { quoteSubscription, subscriptionState, type PlanPricing } from "@/lib/pricing";

const plan: PlanPricing = {
  currency: "GHS",
  baseFeeMonthly: 200,
  perStudentMonthly: 2.5,
  studentLimit: 500,
  billingCycles: { termly: { months: 4, discountPct: 5 }, annual: { months: 12, discountPct: 15 } },
};

describe("subscription pricing", () => {
  it("base + per student, monthly", () => {
    const q = quoteSubscription(plan, 300);
    expect(q.total).toBe(950);
  });
  it("applies cycle discount then school discount", () => {
    const q = quoteSubscription(plan, 100, "annual", 10);
    // (200 + 250) * 12 = 5400; -15% = 4590; -10% = 4131
    expect(q.subtotal).toBe(5400);
    expect(q.total).toBe(4131);
  });
  it("flags schools over the student limit", () => {
    expect(quoteSubscription(plan, 501).overLimit).toBe(true);
  });
  it("rejects cycles the plan does not offer", () => {
    expect(() => quoteSubscription({ ...plan, billingCycles: {} }, 10, "annual")).toThrow();
  });
  it("honours trial and grace periods", () => {
    const now = new Date("2026-03-10");
    expect(subscriptionState({ status: "trial", trialEndsAt: new Date("2026-03-20"), currentPeriodEnd: null }, 7, now).usable).toBe(true);
    expect(subscriptionState({ status: "trial", trialEndsAt: new Date("2026-03-05"), currentPeriodEnd: null }, 7, now).usable).toBe(true);
    expect(subscriptionState({ status: "trial", trialEndsAt: new Date("2026-02-01"), currentPeriodEnd: null }, 7, now).usable).toBe(false);
    expect(subscriptionState({ status: "cancelled", trialEndsAt: null, currentPeriodEnd: null }, 7, now).usable).toBe(false);
  });
});
