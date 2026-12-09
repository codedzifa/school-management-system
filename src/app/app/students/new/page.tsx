import { PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, listClasses } from "@/server/services/academics";
import { requireSchool } from "@/server/session";
import { createStudentAction } from "../actions";
import { StudentForm } from "../student-form";

export const metadata = { title: "Admit student" };

export default async function NewStudent() {
  const v = await requireSchool({ permission: "students.manage", feature: "students" });
  const classes = await tenant(v, (tx) => listClasses(tx));
  return (
    <>
      <PageHeader title="Admit a student" subtitle="A unique student ID is generated automatically using your school's ID format." back={{ href: "/app/students", label: "Students" }} />
      <StudentForm action={createStudentAction} isNew customFields={v.school.settings.studentCustomFields} classes={classes.map((c) => ({ value: c.cls.id, label: classLabel(c.cls) }))} />
    </>
  );
}
