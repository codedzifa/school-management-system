import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { staffProfile } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { updateStaffAction } from "../../actions";
import { StaffForm } from "../../staff-form";

export default async function EditStaff({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "staff.manage" });
  const p = await tenant(v, (tx) => staffProfile(tx, id));
  if (!p) notFound();
  return (
    <>
      <PageHeader title={`Edit ${p.staff.firstName} ${p.staff.lastName}`} back={{ href: `/app/staff/${id}`, label: "Profile" }} />
      <StaffForm action={updateStaffAction.bind(null, id)} s={p.staff} />
    </>
  );
}
