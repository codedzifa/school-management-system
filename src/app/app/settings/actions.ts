"use server";

import { refresh } from "next/cache";
import { str, toActionError, actorFrom, type ActionState } from "@/server/actions-util";
import { setSchoolLogo, updateSchoolProfile, updateSchoolSettings } from "@/server/services/settings";
import { assertSchool, clientIp } from "@/server/session";
import { saveImage } from "@/server/storage";

export async function profileAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "school.settings" });
    const actor = actorFrom(v, await clientIp());
    await updateSchoolProfile(actor, {
      name: str(fd, "name"),
      motto: str(fd, "motto"),
      address: str(fd, "address"),
      phone: str(fd, "phone"),
      email: str(fd, "email"),
      website: str(fd, "website"),
      region: str(fd, "region"),
      city: str(fd, "city"),
      currency: str(fd, "currency"),
      primaryColor: str(fd, "primaryColor"),
      secondaryColor: str(fd, "secondaryColor"),
    });
    const logo = fd.get("logo");
    if (logo instanceof File && logo.size) await setSchoolLogo(actor, await saveImage(v.school.id, logo));
    refresh();
    return { ok: true, message: "School profile saved." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function settingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "school.settings" });
    await updateSchoolSettings(actorFrom(v, await clientIp()), JSON.parse(str(fd, "payload")));
    refresh();
    return { ok: true, message: "Settings saved." };
  } catch (e) {
    return toActionError(e);
  }
}
