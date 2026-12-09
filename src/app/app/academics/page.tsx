import Link from "next/link";
import { asc } from "drizzle-orm";
import { schema } from "@/db";
import { ActionButton, ActionForm, Checkbox, Input, Select, SubmitButton } from "@/components/form";
import { Badge, Card, LinkButton, PageHeader, Table, Td, Th, cx, fmtDate } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, listClasses, listTerms } from "@/server/services/academics";
import { listStaff, staffName } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { createYearAction, saveClassAction, saveLevelAction, saveSubjectAction, saveTermAction, setCurrentTermAction } from "./actions";

export const metadata = { title: "Classes, subjects & terms" };

const TABS = [
  ["calendar", "Years & terms"],
  ["levels", "Levels"],
  ["classes", "Classes"],
  ["subjects", "Subjects"],
] as const;

export default async function Academics({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const v = await requireSchool({ permission: "academics.manage", feature: "academics" });
  const tab = (await searchParams).tab ?? "calendar";
  const d = await tenant(v, async (tx) => ({
    years: await tx.select().from(schema.academicYears).orderBy(asc(schema.academicYears.startsOn)),
    terms: await listTerms(tx),
    levels: await tx.select().from(schema.levels).orderBy(asc(schema.levels.sort)),
    classes: await listClasses(tx),
    subjects: await tx.select().from(schema.subjects).orderBy(asc(schema.subjects.sort), asc(schema.subjects.name)),
    staff: await listStaff(tx),
    schemes: await tx.select().from(schema.assessmentSchemes),
    templates: await tx.select().from(schema.reportTemplates),
  }));
  const teachers = d.staff.filter((s) => s.isTeaching && s.status === "active").map((s) => ({ value: s.id, label: staffName(s) }));
  const termLabel = v.school.settings.termLabel;

  return (
    <>
      <PageHeader title="Classes, subjects & terms" subtitle="The academic structure of your school." actions={v.permissions.has("students.manage") && <LinkButton variant="secondary" href="/app/academics/promotion">End-of-year promotion</LinkButton>} />
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Sections">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`?tab=${k}`} className={cx("border-b-2 px-3 py-2 text-sm font-medium", tab === k ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "calendar" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title={`${termLabel}s`} className="lg:col-span-2" padded={false}>
            <Table>
              <thead>
                <tr>
                  <Th>Year</Th>
                  <Th>{termLabel}</Th>
                  <Th>Dates</Th>
                  <Th>Next begins</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.terms.map(({ term, year }) => (
                  <tr key={term.id}>
                    <Td>{year.name}</Td>
                    <Td>
                      {term.name} {term.isCurrent && <Badge tone="green">Current</Badge>}
                    </Td>
                    <Td>
                      {fmtDate(term.startsOn)} – {fmtDate(term.endsOn)}
                    </Td>
                    <Td>{fmtDate(term.nextTermBegins)}</Td>
                    <Td>{!term.isCurrent && <ActionButton action={setCurrentTermAction} fields={{ termId: term.id }}>Make current</ActionButton>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <div className="space-y-4">
            <Card title="Add academic year">
              <ActionForm action={createYearAction} className="space-y-3" resetOnSuccess>
                <Input label="Name" name="name" placeholder="2027/2028" required />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Starts" name="startsOn" type="date" required />
                  <Input label="Ends" name="endsOn" type="date" required />
                </div>
                <Checkbox name="isCurrent" label="Current year" />
                <SubmitButton size="sm">Add year</SubmitButton>
              </ActionForm>
            </Card>
            <Card title={`Add ${termLabel.toLowerCase()}`}>
              <ActionForm action={saveTermAction} className="space-y-3" resetOnSuccess>
                <Select label="Academic year" name="academicYearId" required options={d.years.map((y) => ({ value: y.id, label: y.name }))} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Name" name="name" placeholder={`${termLabel} 1`} required />
                  <Input label="Number" name="sequence" type="number" min={1} max={6} defaultValue={1} required />
                  <Input label="Starts" name="startsOn" type="date" required />
                  <Input label="Ends" name="endsOn" type="date" required />
                </div>
                <Input label="Next term begins" name="nextTermBegins" type="date" hint="Printed on report cards as the reopening date." />
                <Checkbox name="isCurrent" label={`Make this the current ${termLabel.toLowerCase()}`} />
                <SubmitButton size="sm">Add</SubmitButton>
              </ActionForm>
            </Card>
          </div>
        </div>
      )}

      {tab === "levels" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {d.levels.map((l) => (
              <Card key={l.id}>
                <ActionForm action={saveLevelAction} className="grid items-end gap-3 sm:grid-cols-[2fr_2fr_2fr_1fr_auto]">
                  <input type="hidden" name="id" value={l.id} />
                  <Input label="Level" name="name" defaultValue={l.name} required />
                  <Select label="Assessment scheme" name="assessmentSchemeId" defaultValue={l.assessmentSchemeId ?? ""} placeholder="— none —" options={d.schemes.map((s) => ({ value: s.id, label: s.name }))} />
                  <Select label="Report template" name="reportTemplateId" defaultValue={l.reportTemplateId ?? ""} placeholder="School default" options={d.templates.map((t) => ({ value: t.id, label: t.name }))} />
                  <Input label="Order" name="sort" type="number" defaultValue={l.sort} />
                  <SubmitButton size="sm" variant="secondary">
                    Save
                  </SubmitButton>
                </ActionForm>
              </Card>
            ))}
            {!d.levels.length && <p className="text-sm text-slate-500">No levels yet. Levels let you use different grading and report layouts for, e.g., Primary and JHS.</p>}
          </div>
          <Card title="Add level">
            <ActionForm action={saveLevelAction} className="space-y-3" resetOnSuccess>
              <Input label="Name" name="name" placeholder="Lower Primary" required />
              <Select label="Assessment scheme" name="assessmentSchemeId" placeholder="— none —" options={d.schemes.map((s) => ({ value: s.id, label: s.name }))} />
              <Select label="Report template" name="reportTemplateId" placeholder="School default" options={d.templates.map((t) => ({ value: t.id, label: t.name }))} />
              <Input label="Order" name="sort" type="number" defaultValue={d.levels.length + 1} />
              <SubmitButton size="sm">Add level</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "classes" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            <Table>
              <thead>
                <tr>
                  <Th>Class</Th>
                  <Th>Level</Th>
                  <Th>Class teacher</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.classes.map((c) => (
                  <tr key={c.cls.id}>
                    <Td className="font-medium">{classLabel(c.cls)}</Td>
                    <Td>{c.level.name}</Td>
                    <Td>{c.teacher ? staffName(c.teacher) : <span className="text-slate-400">Not set</span>}</Td>
                    <Td className="text-right">
                      <Link className="text-sm font-medium text-brand" href={`/app/academics/classes/${c.cls.id}`}>
                        Subjects & settings →
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card title="Add class">
            <ActionForm action={saveClassAction} className="space-y-3" resetOnSuccess>
              <Select label="Level" name="levelId" required options={d.levels.map((l) => ({ value: l.id, label: l.name }))} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Class name" name="name" placeholder="Basic 4" required />
                <Input label="Stream" name="stream" placeholder="A" />
              </div>
              <Select label="Class teacher" name="classTeacherId" placeholder="— none —" options={teachers} />
              <Input label="Order" name="sort" type="number" defaultValue={d.classes.length + 1} />
              <SubmitButton size="sm">Add class</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "subjects" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            <Table>
              <thead>
                <tr>
                  <Th>Subject</Th>
                  <Th>Code</Th>
                  <Th>Type</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.subjects.map((s) => (
                  <tr key={s.id}>
                    <Td className="font-medium">{s.name}</Td>
                    <Td className="font-mono text-xs">{s.code}</Td>
                    <Td>{s.isCore ? <Badge tone="brand">Core</Badge> : <Badge>Elective</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card title="Add subject">
            <ActionForm action={saveSubjectAction} className="space-y-3" resetOnSuccess>
              <Input label="Name" name="name" placeholder="Mathematics" required />
              <Input label="Code" name="code" placeholder="MATH" required hint="Used in aggregate and promotion rules." />
              <Input label="Order on report" name="sort" type="number" defaultValue={d.subjects.length + 1} />
              <Checkbox name="isCore" defaultChecked label="Core subject" />
              <SubmitButton size="sm">Add subject</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      )}
    </>
  );
}
