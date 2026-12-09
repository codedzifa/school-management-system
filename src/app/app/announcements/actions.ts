"use server";

import { refresh } from "next/cache";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { createAnnouncement, createEvent, deleteById } from "@/server/services/community";
import { assertSchool } from "@/server/session";

async function run(fn: Parameters<typeof tenant>[1], message: string): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "announcements.manage", feature: "announcements" });
    await tenant(v, fn);
    refresh();
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function announceAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => createAnnouncement(tx, a, { title: str(fd, "title"), body: str(fd, "body"), audience: str(fd, "audience") as "all" }), "Announcement posted.");
}
export async function eventAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => createEvent(tx, a, { title: str(fd, "title"), category: str(fd, "category") as "academic", startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn"), description: str(fd, "description") }), "Event added.");
}
export async function deleteAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => deleteById(tx, a, str(fd, "kind") as "event", str(fd, "id")), "Deleted.");
}
