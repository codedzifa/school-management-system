"use server";

import { refresh } from "next/cache";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { createAccount, resetPassword, updateRoles } from "@/server/services/users";
import { assertSchool, destroyAllSessionsFor } from "@/server/session";

export async function updateUserAction(userId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "users.manage" });
    const status = str(fd, "status") === "disabled" ? "disabled" : "active";
    await tenant(v, (tx, a) => updateRoles(tx, a, userId, fd.getAll("roles").map(String), status));
    if (status === "disabled") await destroyAllSessionsFor(userId);
    refresh();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function resetPasswordAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "users.manage" });
    const userId = str(fd, "userId");
    const pw = await tenant(v, (tx, a) => resetPassword(tx, a, userId));
    await destroyAllSessionsFor(userId);
    return { ok: true, message: `Temporary password: ${pw}` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createParentAccountAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "users.manage" });
    const res = await tenant(v, (tx, a) =>
      createAccount(tx, a, { fullName: str(fd, "fullName"), username: str(fd, "username"), email: str(fd, "email"), phone: str(fd, "phone"), roles: ["parent"] }, { guardianId: str(fd, "guardianId") }),
    );
    refresh();
    return { ok: true, message: `Parent account created. Username: ${res.user.username} · Temporary password: ${res.tempPassword}` };
  } catch (e) {
    return toActionError(e);
  }
}
