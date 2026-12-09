"use server";

import { redirect } from "next/navigation";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { saveGradingScale, saveScheme } from "@/server/services/assessment";
import { assertSchool } from "@/server/session";

export async function saveSchemeAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "assessment.configure", feature: "assessment" });
    const payload = JSON.parse(str(fd, "payload"));
    await tenant(v, (tx, a) => saveScheme(tx, a, payload, id ?? undefined));
  } catch (e) {
    return toActionError(e);
  }
  redirect("/app/assessment?saved=1");
}

export async function saveScaleAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "assessment.configure", feature: "assessment" });
    const payload = JSON.parse(str(fd, "payload")) as { name: string; bands: never[] };
    await tenant(v, (tx, a) => saveGradingScale(tx, a, payload.name, payload.bands, id ?? undefined));
  } catch (e) {
    return toActionError(e);
  }
  redirect("/app/assessment?saved=1");
}
