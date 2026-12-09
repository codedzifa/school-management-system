"use server";

import { refresh } from "next/cache";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { saveStaffAttendance } from "@/server/services/attendance";
import { assertSchool } from "@/server/session";

export async function saveStaffAttendanceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "staff_attendance.manage", feature: "staff_attendance" });
    const date = str(fd, "date");
    const entries = fd
      .getAll("staffId")
      .map(String)
      .filter((id) => str(fd, `status_${id}`))
      .map((staffId) => ({ staffId, date, status: str(fd, `status_${staffId}`), checkIn: str(fd, `in_${staffId}`), checkOut: str(fd, `out_${staffId}`), remark: str(fd, `remark_${staffId}`) }));
    await tenant(v, (tx, a) => saveStaffAttendance(tx, a, v.school.settings.attendanceCodes, entries));
    refresh();
    return { ok: true, message: `Saved ${entries.length} records for ${date}.` };
  } catch (e) {
    return toActionError(e);
  }
}
