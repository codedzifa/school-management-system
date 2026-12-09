"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { bool, str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { currentTerm } from "@/server/services/academics";
import { changeStatus, createStudent, linkGuardian, guardianInput, updateStudent, type StudentInput } from "@/server/services/students";
import { assertSchool } from "@/server/session";
import { saveImage } from "@/server/storage";
import { audit } from "@/server/audit";

function studentFromForm(fd: FormData, customKeys: string[]): StudentInput {
  const custom: Record<string, string> = {};
  for (const k of customKeys) custom[k] = str(fd, `custom_${k}`);
  return {
    firstName: str(fd, "firstName"),
    otherNames: str(fd, "otherNames"),
    lastName: str(fd, "lastName"),
    gender: str(fd, "gender") as "male" | "female",
    dateOfBirth: str(fd, "dateOfBirth"),
    nationality: str(fd, "nationality"),
    hometown: str(fd, "hometown"),
    religion: str(fd, "religion"),
    address: str(fd, "address"),
    previousSchool: str(fd, "previousSchool"),
    admissionDate: str(fd, "admissionDate"),
    currentClassId: str(fd, "currentClassId"),
    studentNo: str(fd, "studentNo") || undefined,
    medical: {
      bloodGroup: str(fd, "bloodGroup"),
      allergies: str(fd, "allergies"),
      conditions: str(fd, "conditions"),
      medications: str(fd, "medications"),
      nhisNumber: str(fd, "nhisNumber"),
      doctorName: str(fd, "doctorName"),
      doctorPhone: str(fd, "doctorPhone"),
    },
    customFields: custom,
  };
}

async function maybePhoto(fd: FormData, schoolId: string) {
  const f = fd.get("photo");
  if (f instanceof File && f.size > 0) return saveImage(schoolId, f);
  return undefined;
}

export async function createStudentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const v = await assertSchool({ permission: "students.manage", feature: "students" });
    const photoKey = await maybePhoto(fd, v.school.id);
    const guardians = str(fd, "g_fullName")
      ? [{ fullName: str(fd, "g_fullName"), relationship: str(fd, "g_relationship"), phone: str(fd, "g_phone"), email: str(fd, "g_email"), occupation: str(fd, "g_occupation"), address: str(fd, "g_address"), isPrimary: true }]
      : [];
    const student = await tenant(v, async (tx, actor) => {
      const term = await currentTerm(tx);
      const s = await createStudent(tx, actor, v.school, studentFromForm(fd, v.school.settings.studentCustomFields.map((f) => f.key)), guardians, {
        allowDuplicate: bool(fd, "allowDuplicate"),
        currentYearId: term?.year.id ?? null,
      });
      if (photoKey) await tx.update(schema.students).set({ photoKey }).where(eq(schema.students.id, s.id));
      return s;
    });
    id = student.id;
  } catch (e) {
    const dups = (e as { duplicates?: unknown[] }).duplicates;
    if (dups) return { ok: false, error: `${(e as Error).message}. If this is a different child, tick "This is a different child" and save again.`, data: { duplicates: dups } };
    return toActionError(e);
  }
  redirect(`/app/students/${id}?created=1`);
}

export async function updateStudentAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "students.manage" });
    const photoKey = await maybePhoto(fd, v.school.id);
    await tenant(v, async (tx, actor) => {
      await updateStudent(tx, actor, id, studentFromForm(fd, v.school.settings.studentCustomFields.map((f) => f.key)));
      if (photoKey) await tx.update(schema.students).set({ photoKey }).where(eq(schema.students.id, id));
    });
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/app/students/${id}`);
}

export async function changeStatusAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "students.manage" });
    await tenant(v, (tx, actor) => changeStatus(tx, actor, id, str(fd, "status") as never, str(fd, "effectiveOn") || new Date().toISOString().slice(0, 10), str(fd, "note")));
    refresh();
    return { ok: true, message: "Status updated." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function addGuardianAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "students.manage" });
    await tenant(v, async (tx, actor) => {
      const g = guardianInput.parse({ fullName: str(fd, "g_fullName"), relationship: str(fd, "g_relationship"), phone: str(fd, "g_phone"), email: str(fd, "g_email"), occupation: str(fd, "g_occupation"), address: str(fd, "g_address"), isPrimary: bool(fd, "g_primary") });
      const gid = await linkGuardian(tx, actor, id, g);
      await audit(tx, actor, "guardian.link", "student", id, undefined, { guardianId: gid });
    });
    refresh();
    return { ok: true, message: "Guardian added." };
  } catch (e) {
    return toActionError(e);
  }
}
