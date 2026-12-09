import { ActionForm, Checkbox, Input, Select, SubmitButton, Textarea } from "@/components/form";
import type { ActionState } from "@/server/actions-util";
import type { CustomFieldDef } from "@/lib/school-settings";
import type { schema } from "@/db";

type Student = typeof schema.students.$inferSelect;

export function StudentForm({
  action,
  classes,
  student,
  customFields,
  isNew,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  classes: { value: string; label: string }[];
  student?: Student;
  customFields: CustomFieldDef[];
  isNew: boolean;
}) {
  const med = (student?.medical ?? {}) as Record<string, string | null>;
  const custom = (student?.customFields ?? {}) as Record<string, string>;
  return (
    <ActionForm action={action} className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">Biodata</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="First name" name="firstName" required defaultValue={student?.firstName} />
          <Input label="Other names" name="otherNames" defaultValue={student?.otherNames ?? ""} />
          <Input label="Surname" name="lastName" required defaultValue={student?.lastName} />
          <Select label="Gender" name="gender" required defaultValue={student?.gender ?? ""} placeholder="Select…" options={[{ value: "female", label: "Female" }, { value: "male", label: "Male" }]} />
          <Input label="Date of birth" name="dateOfBirth" type="date" defaultValue={student?.dateOfBirth ?? ""} />
          <Input label="Nationality" name="nationality" defaultValue={student?.nationality ?? "Ghanaian"} />
          <Input label="Hometown" name="hometown" defaultValue={student?.hometown ?? ""} />
          <Input label="Religion" name="religion" defaultValue={student?.religion ?? ""} />
          <Input label="Passport photograph" name="photo" type="file" accept="image/png,image/jpeg,image/webp" hint="PNG/JPEG/WebP, up to 2 MB." />
          <Textarea label="Residential address" name="address" defaultValue={student?.address ?? ""} className="sm:col-span-3" rows={2} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">Admission</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Class" name="currentClassId" defaultValue={student?.currentClassId ?? ""} placeholder="Not yet placed" options={classes} />
          <Input label="Admission date" name="admissionDate" type="date" defaultValue={student?.admissionDate ?? new Date().toISOString().slice(0, 10)} />
          <Input label="Previous school" name="previousSchool" defaultValue={student?.previousSchool ?? ""} />
          {isNew && <Input label="Student ID (optional)" name="studentNo" hint="Leave blank to generate automatically." />}
        </div>
      </section>

      {isNew && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold">Parent / guardian</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Full name" name="g_fullName" />
            <Select label="Relationship" name="g_relationship" placeholder="Select…" options={["Mother", "Father", "Guardian", "Grandparent", "Aunt", "Uncle", "Sibling", "Other"].map((r) => ({ value: r, label: r }))} />
            <Input label="Phone" name="g_phone" type="tel" />
            <Input label="Email" name="g_email" type="email" />
            <Input label="Occupation" name="g_occupation" />
            <Input label="Address" name="g_address" />
          </div>
          <p className="mt-2 text-xs text-slate-500">If a guardian with the same phone or email already exists (e.g. a sibling&apos;s parent), they are linked instead of duplicated.</p>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold">Medical information</h2>
        <p className="mb-4 text-xs text-slate-500">Sensitive health data: only staff with access to student records can see it.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Blood group" name="bloodGroup" defaultValue={med.bloodGroup ?? ""} />
          <Input label="NHIS number" name="nhisNumber" defaultValue={med.nhisNumber ?? ""} />
          <Input label="Allergies" name="allergies" defaultValue={med.allergies ?? ""} />
          <Input label="Medical conditions" name="conditions" defaultValue={med.conditions ?? ""} />
          <Input label="Medications" name="medications" defaultValue={med.medications ?? ""} />
          <Input label="Doctor / clinic" name="doctorName" defaultValue={med.doctorName ?? ""} />
          <Input label="Doctor phone" name="doctorPhone" defaultValue={med.doctorPhone ?? ""} />
        </div>
      </section>

      {customFields.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold">School-specific fields</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {customFields.map((f) =>
              f.type === "select" ? (
                <Select key={f.key} label={f.label} name={`custom_${f.key}`} defaultValue={custom[f.key] ?? ""} placeholder="Select…" options={(f.options ?? []).map((o) => ({ value: o, label: o }))} />
              ) : (
                <Input key={f.key} label={f.label} name={`custom_${f.key}`} type={f.type} defaultValue={custom[f.key] ?? ""} />
              ),
            )}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton>{isNew ? "Admit student" : "Save changes"}</SubmitButton>
        {isNew && <Checkbox name="allowDuplicate" label="This is a different child (skip the duplicate check)" />}
      </div>
    </ActionForm>
  );
}
