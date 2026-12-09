import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, listClasses } from "@/server/services/academics";
import { studentProfile } from "@/server/services/students";
import { requireSchool } from "@/server/session";
import { updateStudentAction } from "../../actions";
import { StudentForm } from "../../student-form";

export default async function EditStudent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "students.manage" });
  const { p, classes } = await tenant(v, async (tx) => ({ p: await studentProfile(tx, id), classes: await listClasses(tx) }));
  if (!p) notFound();
  return (
    <>
      <PageHeader title={`Edit ${p.student.firstName} ${p.student.lastName}`} back={{ href: `/app/students/${id}`, label: "Profile" }} />
      <StudentForm action={updateStudentAction.bind(null, id)} isNew={false} student={p.student} customFields={v.school.settings.studentCustomFields} classes={classes.map((c) => ({ value: c.cls.id, label: classLabel(c.cls) }))} />
    </>
  );
}
