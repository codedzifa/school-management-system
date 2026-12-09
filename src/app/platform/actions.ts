"use server";

import { refresh } from "next/cache";
import { str, toActionError, type ActionState } from "@/server/actions-util";
import { approveSchool, assignPlan, setFeatureOverride, setSchoolStatus, updatePlan } from "@/server/services/platform";
import { getViewer, ForbiddenError } from "@/server/session";
import { FEATURES } from "@/lib/features";

async function admin() {
  const v = await getViewer();
  if (!v || !v.roles.includes("super_admin")) throw new ForbiddenError();
  return { userId: v.userId, userName: v.userName };
}

const uuid = /^[0-9a-f-]{36}$/;

export async function schoolStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const a = await admin();
    const id = str(fd, "schoolId");
    const to = str(fd, "status");
    if (!uuid.test(id)) throw new Error("Invalid school");
    if (to === "approve") await approveSchool(id, a);
    else if (to === "active" || to === "suspended" || to === "rejected") await setSchoolStatus(id, to, a);
    else throw new Error("Invalid status");
    refresh();
    return { ok: true, message: "Updated." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function assignPlanAction(schoolId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const a = await admin();
    await assignPlan(
      schoolId,
      {
        planId: str(fd, "planId"),
        status: str(fd, "status") as "active",
        billingCycle: str(fd, "billingCycle") as "monthly",
        discountPct: str(fd, "discountPct") || "0",
        periodEnd: str(fd, "periodEnd") || undefined,
        note: str(fd, "note") || undefined,
      },
      a,
    );
    refresh();
    return { ok: true, message: "Package updated. The previous subscription is kept in the history; no school data was changed." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function featureOverrideAction(schoolId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const a = await admin();
    for (const code of Object.keys(FEATURES)) {
      const v = str(fd, `f_${code}`);
      if (v === "plan" || v === "on" || v === "off") {
        if (v !== str(fd, `was_${code}`)) await setFeatureOverride(schoolId, code, v, a);
      }
    }
    refresh();
    return { ok: true, message: "Feature access saved." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function updatePlanAction(planId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const a = await admin();
    await updatePlan(
      planId,
      {
        name: str(fd, "name"),
        description: str(fd, "description") || undefined,
        currency: str(fd, "currency"),
        baseFeeMonthly: str(fd, "baseFeeMonthly"),
        perStudentMonthly: str(fd, "perStudentMonthly"),
        studentLimit: str(fd, "studentLimit") ? str(fd, "studentLimit") : null,
        trialDays: str(fd, "trialDays"),
        graceDays: str(fd, "graceDays"),
        termlyMonths: str(fd, "termlyMonths"),
        termlyDiscountPct: str(fd, "termlyDiscountPct"),
        annualDiscountPct: str(fd, "annualDiscountPct"),
        features: fd.getAll("features").map(String).filter((c) => c in FEATURES),
        isActive: fd.get("isActive") === "on",
      },
      a,
    );
    refresh();
    return { ok: true, message: "Package saved. New prices apply to quotes immediately." };
  } catch (e) {
    return toActionError(e);
  }
}
