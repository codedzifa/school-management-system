"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { bool, str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { createStaff, updateStaff, type StaffInput } from "@/server/services/staff";
import { createAccount } from "@/server/services/users";
import { assertSchool } from "@/server/session";
import { saveImage } from "@/server/storage";

function fromForm(fd: FormData): StaffInput {
  const quals = str(fd, "qualifications")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [title, institution, year] = l.split(",").map((x) => x.trim());
      return { title, institution, year };
    });
  return {
    title: str(fd, "title"),
    firstName: str(fd, "firstName"),
    otherNames: str(fd, "otherNames"),
    lastName: str(fd, "lastName"),
    gender: str(fd, "gender") as "male" | "female",
    dateOfBirth: str(fd, "dateOfBirth"),
    phone: str(fd, "phone"),
    email: str(fd, "email"),
    address: str(fd, "address"),
    isTeaching: bool(fd, "isTeaching"),
    department: str(fd, "department"),
    position: str(fd, "position"),
    employmentType: str(fd, "employmentType"),
    dateEmployed: str(fd, "dateEmployed"),
    qualifications: quals,
    responsibilities: str(fd, "responsibilities"),
    emergencyContactName: str(fd, "emergencyContactName"),
    emergencyContactPhone: str(fd, "emergencyContactPhone"),
    status: (str(fd, "status") || "active") as "active",
  };
}

export async function createStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const v = await assertSchool({ permission: "staff.manage", feature: "staff" });
    const photo = fd.get("photo");
    const photoKey = photo instanceof File && photo.size ? await saveImage(v.school.id, photo) : null;
    const row = await tenant(v, async (tx, actor) => {
      const s = await createStaff(tx, actor, v.school, fromForm(fd));
      if (photoKey) await tx.update(schema.staff).set({ photoKey }).where(eq(schema.staff.id, s.id));
      return s;
    });
    id = row.id;
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/app/staff/${id}?created=1`);
}

export async function updateStaffAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "staff.manage" });
    const photo = fd.get("photo");
    const photoKey = photo instanceof File && photo.size ? await saveImage(v.school.id, photo) : null;
    await tenant(v, async (tx, actor) => {
      await updateStaff(tx, actor, id, fromForm(fd));
      if (photoKey) await tx.update(schema.staff).set({ photoKey }).where(eq(schema.staff.id, id));
    });
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/app/staff/${id}`);
}

export async function createStaffLoginAction(staffId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "users.manage" });
    const res = await tenant(v, (tx, actor) =>
      createAccount(tx, actor, { fullName: str(fd, "fullName"), username: str(fd, "username"), email: str(fd, "email"), roles: fd.getAll("roles").map(String) }, { staffId }),
    );
    refresh();
    return { ok: true, message: `Account created. Username: ${res.user.username} · Temporary password: ${res.tempPassword} (shown once; they must change it at first sign-in).` };
  } catch (e) {
    return toActionError(e);
  }
}
