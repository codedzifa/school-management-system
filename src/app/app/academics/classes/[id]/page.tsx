import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { schema } from "@/db";
import { ActionForm, Input, Select, SubmitButton } from "@/components/form";
import { Card, PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, classSubjects, listClasses } from "@/server/services/academics";
import { listStaff, staffName } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { saveClassAction, setClassSubjectsAction } from "../../actions";

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "academics.manage" });
  const d = await tenant(v, async (tx) => {
    const [cls] = await tx.select().from(schema.classes).where(eq(schema.classes.id, id));
    if (!cls) return null;
    return {
      cls,
      assigned: await classSubjects(tx, id),
      subjects: await tx.select().from(schema.subjects).orderBy(asc(schema.subjects.sort)),
      staff: await listStaff(tx),
      levels: await tx.select().from(schema.levels).orderBy(asc(schema.levels.sort)),
      classes: await listClasses(tx),
    };
  });
  if (!d) notFound();
  const teachers = d.staff.filter((s) => s.isTeaching && s.status === "active").map((s) => ({ value: s.id, label: staffName(s) }));
  const byId = new Map(d.assigned.map((a) => [a.subject.id, a]));
  return (
    <>
      <PageHeader title={classLabel(d.cls)} back={{ href: "/app/academics?tab=classes", label: "Classes" }} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Subjects offered & subject teachers" className="lg:col-span-2">
          <ActionForm action={setClassSubjectsAction.bind(null, id)} className="space-y-2">
            <p className="mb-2 text-xs text-slate-500">Tick the subjects this class takes. Subject teachers can only enter marks for subjects assigned to them here.</p>
            {d.subjects.map((s) => (
              <div key={s.id} className="grid items-center gap-2 rounded-lg border border-slate-100 p-2 sm:grid-cols-[1fr_16rem]">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="subject" value={s.id} defaultChecked={byId.has(s.id)} className="h-4 w-4 accent-[var(--brand)]" />
                  {s.name} <span className="font-mono text-xs text-slate-400">{s.code}</span>
                </label>
                <select name={`teacher_${s.id}`} defaultValue={byId.get(s.id)?.cs.teacherId ?? ""} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" aria-label={`Teacher for ${s.name}`}>
                  <option value="">— teacher —</option>
                  {teachers.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <SubmitButton>Save subjects</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Class settings">
          <ActionForm action={saveClassAction} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <Select label="Level" name="levelId" defaultValue={d.cls.levelId} options={d.levels.map((l) => ({ value: l.id, label: l.name }))} />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Name" name="name" defaultValue={d.cls.name} required />
              <Input label="Stream" name="stream" defaultValue={d.cls.stream ?? ""} />
            </div>
            <Select label="Class teacher" name="classTeacherId" defaultValue={d.cls.classTeacherId ?? ""} placeholder="— none —" options={teachers} />
            <Select label="Promotes into" name="nextClassId" defaultValue={d.cls.nextClassId ?? ""} placeholder="— final class —" options={d.classes.filter((c) => c.cls.id !== id).map((c) => ({ value: c.cls.id, label: classLabel(c.cls) }))} />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Capacity" name="capacity" type="number" defaultValue={d.cls.capacity ?? ""} />
              <Input label="Order" name="sort" type="number" defaultValue={d.cls.sort} />
            </div>
            <SubmitButton size="sm">Save</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
