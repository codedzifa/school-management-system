"use server";

import { redirect } from "next/navigation";
import { homeFor } from "@/lib/rbac";
import type { ActionState } from "@/server/actions-util";
import { verifyLogin } from "@/server/services/auth";
import { createSession, destroySession } from "@/server/session";

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const res = await verifyLogin(String(fd.get("school") ?? ""), String(fd.get("username") ?? ""), String(fd.get("password") ?? ""));
  if (!res.ok) return { ok: false, error: res.error };
  await createSession(res.user.id, res.user.schoolId);
  redirect(res.user.mustChangePassword ? "/account/password?first=1" : homeFor(res.user.roles));
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
