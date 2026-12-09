import { PageHeader } from "@/components/ui";
import { requireSchool } from "@/server/session";
import { createStaffAction } from "../actions";
import { StaffForm } from "../staff-form";

export const metadata = { title: "Register staff" };

export default async function NewStaff() {
  await requireSchool({ permission: "staff.manage", feature: "staff" });
  return (
    <>
      <PageHeader title="Register a staff member" subtitle="A staff ID is generated automatically." back={{ href: "/app/staff", label: "Staff" }} />
      <StaffForm action={createStaffAction} />
    </>
  );
}
