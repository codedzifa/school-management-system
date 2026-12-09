import { asc, eq } from "drizzle-orm";
import { schema } from "@/db";
import { ActionButton, ActionForm, Input, Select, SubmitButton } from "@/components/form";
import { Badge, Card, PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { listActivities } from "@/server/services/community";
import { listStaff, staffName } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { addMemberAction, createActivityAction, removeMemberAction } from "./actions";

export const metadata = { title: "Clubs & activities" };

export default async function Activities() {
  const v = await requireSchool({ permission: "activities.manage", feature: "extracurricular" });
  const d = await tenant(v, async (tx) => ({
    acts: await listActivities(tx),
    staff: await listStaff(tx),
    students: await tx.select().from(schema.students).where(eq(schema.students.status, "active")).orderBy(asc(schema.students.lastName)),
  }));
  const studentOpts = d.students.map((s) => ({ value: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentNo})` }));
  return (
    <>
      <PageHeader title="Clubs & activities" subtitle="Memberships and achievements appear on student profiles and report cards." />
      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="grid gap-4 md:grid-cols-2">
          {d.acts.map(({ a, sup, members }) => (
            <Card key={a.id} title={a.name} actions={<Badge>{a.category}</Badge>}>
              <p className="mb-2 text-xs text-slate-500">Supervisor: {sup ? staffName(sup) : "—"} · {members.length} members</p>
              <ul className="mb-3 max-h-56 divide-y divide-slate-100 overflow-y-auto text-sm">
                {members.map((m) => (
                  <li key={m.m.id} className="flex items-center justify-between gap-2 py-1">
                    <span>
                      {m.s.lastName}, {m.s.firstName} {m.m.role !== "Member" && <Badge tone="brand">{m.m.role}</Badge>}
                      {m.m.achievements && <span className="block text-xs text-slate-500">{m.m.achievements}</span>}
                    </span>
                    <ActionButton action={removeMemberAction} fields={{ id: m.m.id }} variant="ghost">
                      Remove
                    </ActionButton>
                  </li>
                ))}
              </ul>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-brand">Add / update member</summary>
                <ActionForm action={addMemberAction.bind(null, a.id)} className="mt-2 space-y-2" resetOnSuccess>
                  <Select label="Student" name="studentId" required placeholder="Choose…" options={studentOpts} />
                  <Input label="Role" name="role" placeholder="Member, Captain, President…" />
                  <Input label="Achievements / awards" name="achievements" />
                  <SubmitButton size="sm">Save</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          ))}
        </div>
        <Card title="New club or activity">
          <ActionForm action={createActivityAction} className="space-y-3" resetOnSuccess>
            <Input label="Name" name="name" required />
            <Select label="Type" name="category" options={["club", "sport", "society", "music", "debate", "science", "leadership", "other"].map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))} />
            <Select label="Supervisor" name="supervisorId" placeholder="—" options={d.staff.map((s) => ({ value: s.id, label: staffName(s) }))} />
            <Input label="Description" name="description" />
            <SubmitButton size="sm">Create</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
