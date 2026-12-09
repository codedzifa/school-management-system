"use server";

import { refresh } from "next/cache";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { addMember, createActivity, removeMember } from "@/server/services/community";
import { assertSchool } from "@/server/session";

async function run(fn: Parameters<typeof tenant>[1], message: string): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "activities.manage", feature: "extracurricular" });
    await tenant(v, fn);
    refresh();
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createActivityAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => createActivity(tx, a, { name: str(fd, "name"), category: str(fd, "category") as "club", supervisorId: str(fd, "supervisorId"), description: str(fd, "description") }), "Activity created.");
}
export async function addMemberAction(activityId: string, _p: ActionState, fd: FormData) {
  return run((tx, a) => addMember(tx, a, activityId, str(fd, "studentId"), str(fd, "role"), str(fd, "achievements")), "Member saved.");
}
export async function removeMemberAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => removeMember(tx, a, str(fd, "id")), "Removed.");
}
