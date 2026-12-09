import { ActionForm, Checkbox, Input, Select, SubmitButton, Textarea } from "@/components/form";
import type { schema } from "@/db";
import type { ActionState } from "@/server/actions-util";

export function StaffForm({ action, s }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; s?: typeof schema.staff.$inferSelect }) {
  const quals = ((s?.qualifications ?? []) as { title: string; institution?: string; year?: string }[]).map((q) => [q.title, q.institution, q.year].filter(Boolean).join(", ")).join("\n");
  return (
    <ActionForm action={action} className="space-y-6">
      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4">
        <h2 className="text-sm font-semibold sm:col-span-4">Personal information</h2>
        <Select label="Title" name="title" defaultValue={s?.title ?? ""} placeholder="—" options={["Mr.", "Mrs.", "Ms.", "Miss", "Dr.", "Rev.", "Prof."].map((t) => ({ value: t, label: t }))} />
        <Input label="First name" name="firstName" required defaultValue={s?.firstName} />
        <Input label="Other names" name="otherNames" defaultValue={s?.otherNames ?? ""} />
        <Input label="Surname" name="lastName" required defaultValue={s?.lastName} />
        <Select label="Gender" name="gender" defaultValue={s?.gender ?? ""} placeholder="—" options={[{ value: "female", label: "Female" }, { value: "male", label: "Male" }]} />
        <Input label="Date of birth" name="dateOfBirth" type="date" defaultValue={s?.dateOfBirth ?? ""} />
        <Input label="Phone" name="phone" type="tel" defaultValue={s?.phone ?? ""} />
        <Input label="Email" name="email" type="email" defaultValue={s?.email ?? ""} />
        <Textarea label="Address" name="address" rows={2} defaultValue={s?.address ?? ""} className="sm:col-span-2" />
        <Input label="Emergency contact" name="emergencyContactName" defaultValue={s?.emergencyContactName ?? ""} />
        <Input label="Emergency phone" name="emergencyContactPhone" defaultValue={s?.emergencyContactPhone ?? ""} />
        <Input label="Photo" name="photo" type="file" accept="image/png,image/jpeg,image/webp" />
      </section>
      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4">
        <h2 className="text-sm font-semibold sm:col-span-4">Employment</h2>
        <Input label="Department" name="department" defaultValue={s?.department ?? ""} />
        <Input label="Position" name="position" defaultValue={s?.position ?? ""} />
        <Select label="Employment type" name="employmentType" defaultValue={s?.employmentType ?? ""} placeholder="—" options={["permanent", "contract", "part-time", "national service", "volunteer"].map((t) => ({ value: t, label: t }))} />
        <Input label="Date employed" name="dateEmployed" type="date" defaultValue={s?.dateEmployed ?? ""} />
        <Select label="Status" name="status" defaultValue={s?.status ?? "active"} options={[{ value: "active", label: "Active" }, { value: "on_leave", label: "On leave" }, { value: "left", label: "Left" }]} />
        <div className="flex items-end pb-2">
          <Checkbox name="isTeaching" defaultChecked={s?.isTeaching ?? true} label="Teaching staff" />
        </div>
        <Textarea label="Qualifications" name="qualifications" defaultValue={quals} className="sm:col-span-2" hint="One per line: Qualification, Institution, Year" />
        <Textarea label="Responsibilities" name="responsibilities" defaultValue={s?.responsibilities ?? ""} className="sm:col-span-4" rows={2} hint="e.g. Sports master, Exams officer" />
      </section>
      <SubmitButton>{s ? "Save changes" : "Register staff member"}</SubmitButton>
    </ActionForm>
  );
}
