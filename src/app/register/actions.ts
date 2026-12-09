"use server";

import { toActionError, type ActionState } from "@/server/actions-util";
import { registerSchool } from "@/server/services/platform";

export async function registerAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    if (fd.get("password") !== fd.get("confirm")) return { ok: false, error: "Passwords do not match.", fieldErrors: { confirm: "Passwords do not match" } };
    if (fd.get("consent") !== "on") return { ok: false, error: "Please accept the data processing terms.", fieldErrors: { consent: "Required" } };
    const school = await registerSchool({
      schoolName: String(fd.get("schoolName") ?? ""),
      code: String(fd.get("code") ?? ""),
      schoolType: String(fd.get("schoolType") ?? "") || undefined,
      region: String(fd.get("region") ?? "") || undefined,
      city: String(fd.get("city") ?? "") || undefined,
      phone: String(fd.get("phone") ?? "") || undefined,
      email: String(fd.get("email") ?? ""),
      adminName: String(fd.get("adminName") ?? ""),
      adminUsername: String(fd.get("adminUsername") ?? ""),
      password: String(fd.get("password") ?? ""),
      planCode: String(fd.get("plan") ?? "basic"),
    });
    return { ok: true, message: `Thank you! ${school.name} has been registered with code "${school.code}". We will review and activate your account shortly; you can then sign in with that school code.` };
  } catch (e) {
    return toActionError(e);
  }
}
