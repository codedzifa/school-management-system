"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { platformDb, schema } from "@/db";
import { homeFor } from "@/lib/rbac";
import type { ActionState } from "@/server/actions-util";
import { hashPassword, passwordProblem, verifyPassword } from "@/server/passwords";
import { getViewer } from "@/server/session";

export async function changePasswordAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await getViewer();
  if (!v) return { ok: false, error: "Please sign in again." };
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  if (next !== fd.get("confirm")) return { ok: false, error: "The new passwords do not match." };
  const problem = passwordProblem(next);
  if (problem) return { ok: false, error: problem };
  const [u] = await platformDb.select().from(schema.users).where(eq(schema.users.id, v.userId));
  if (!(await verifyPassword(current, u.passwordHash))) return { ok: false, error: "Your current password is incorrect." };
  await platformDb.update(schema.users).set({ passwordHash: await hashPassword(next), mustChangePassword: false, updatedAt: new Date() }).where(eq(schema.users.id, v.userId));
  redirect(homeFor(v.roles));
}
