import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Checkbox, Input, Select, SubmitButton, Textarea } from "@/components/form";
import { Alert, Avatar, Badge, Card, KeyValue, LinkButton, PageHeader, Table, Td, Th, fileUrl, fmtDate, statusTone } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, currentTerm } from "@/server/services/academics";
import { studentAttendance } from "@/server/services/attendance";
import { fullName, studentProfile, STUDENT_STATUSES } from "@/server/services/students";
import { requireSchool } from "@/server/session";
import { addGuardianAction, changeStatusAction } from "../actions";

export default async function StudentProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireSchool({ permission: "students.view" });
  const data = await tenant(v, async (tx) => {
    const p = await studentProfile(tx, id);
    if (!p) return null;
    const term = await currentTerm(tx);
    const att = term ? await studentAttendance(tx, id, term.term.startsOn, term.term.endsOn, v.school.settings.attendanceCodes) : null;
    return { p, term, att };
  });
  if (!data) notFound();
  const { p, term, att } = data;
  const s = p.student;
  const med = s.medical as Record<string, string | null>;
  const custom = s.customFields as Record<string, string>;
  const canManage = v.permissions.has("students.manage");
  return (
    <>
      {sp.created && (
        <div className="mb-4">
          <Alert tone="green">
            Student admitted with ID <b>{s.studentNo}</b>.
          </Alert>
        </div>
      )}
      <PageHeader
        back={{ href: "/app/students", label: "Students" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={fullName(s)} src={fileUrl(s.photoKey)} size={56} />
            <span>
              {fullName(s)}
              <span className="mt-1 flex flex-wrap items-center gap-2 text-sm font-normal text-slate-500">
                <span className="font-mono">{s.studentNo}</span> · {p.cls ? classLabel(p.cls) : "Unplaced"} · <Badge tone={statusTone(s.status)}>{s.status}</Badge>
              </span>
            </span>
          </span>
        }
        actions={canManage && <LinkButton href={`/app/students/${id}/edit`} variant="secondary">Edit</LinkButton>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Biodata">
            <KeyValue
              items={[
                ["Gender", <span key="g" className="capitalize">{s.gender}</span>],
                ["Date of birth", fmtDate(s.dateOfBirth)],
                ["Nationality", s.nationality],
                ["Hometown", s.hometown],
                ["Religion", s.religion],
                ["Address", s.address],
                ["Admitted", fmtDate(s.admissionDate)],
                ["Previous school", s.previousSchool],
                ...v.school.settings.studentCustomFields.map((f) => [f.label, custom[f.key]] as [string, string]),
              ]}
            />
          </Card>
          <Card title="Parents & guardians">
            <ul className="divide-y divide-slate-100">
              {p.guardians.map(({ g, link }) => (
                <li key={g.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <div>
                    <div className="font-medium">
                      {g.fullName} {link.isPrimary && <Badge tone="brand">Primary</Badge>} {g.userId && <Badge tone="green">Portal access</Badge>}
                    </div>
                    <div className="text-slate-500">
                      {[g.relationship, g.occupation].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div className="text-right text-slate-600">
                    <div>{g.phone}</div>
                    <div>{g.email}</div>
                  </div>
                </li>
              ))}
              {!p.guardians.length && <li className="py-2 text-sm text-slate-500">No guardian recorded.</li>}
            </ul>
            {canManage && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand">Add guardian or emergency contact</summary>
                <ActionForm action={addGuardianAction.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-3" resetOnSuccess>
                  <Input label="Full name" name="g_fullName" required />
                  <Input label="Relationship" name="g_relationship" />
                  <Input label="Phone" name="g_phone" />
                  <Input label="Email" name="g_email" type="email" />
                  <Input label="Occupation" name="g_occupation" />
                  <Input label="Address" name="g_address" />
                  <Checkbox name="g_primary" label="Primary contact" />
                  <div className="sm:col-span-3">
                    <SubmitButton size="sm">Add guardian</SubmitButton>
                  </div>
                </ActionForm>
              </details>
            )}
          </Card>
          <Card title="Academic history">
            <Table>
              <thead>
                <tr>
                  <Th>Class</Th>
                  <Th>Year</Th>
                  <Th>Reason</Th>
                  <Th>From</Th>
                  <Th>To</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.history.map((h) => (
                  <tr key={h.e.id}>
                    <Td>{classLabel(h.cls)}</Td>
                    <Td>{h.year?.name ?? "—"}</Td>
                    <Td className="capitalize">{h.e.reason.replace("_", " ")}</Td>
                    <Td>{fmtDate(h.e.startedOn)}</Td>
                    <Td>{h.e.endedOn ? fmtDate(h.e.endedOn) : <Badge tone="green">Current</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card title="Report cards">
            <ul className="divide-y divide-slate-100 text-sm">
              {p.reports.map((r) => (
                <li key={r.r.id} className="flex items-center justify-between py-2">
                  <span>
                    {r.year.name} · {r.term.name} <Badge tone={statusTone(r.r.status)}>{r.r.status}</Badge>
                  </span>
                  <span className="flex gap-3">
                    <Link className="font-medium text-brand" href={`/app/reports/card/${r.r.id}`}>
                      View
                    </Link>
                    <a className="font-medium text-brand" href={`/api/reports/${r.r.id}/pdf`}>
                      PDF
                    </a>
                  </span>
                </li>
              ))}
              {!p.reports.length && <li className="py-2 text-slate-500">No report cards yet.</li>}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title={term ? `Attendance, ${term.term.name}` : "Attendance"}>
            {att && att.total ? (
              <div className="text-sm">
                <div className="text-3xl font-semibold tabular-nums">{att.rate}%</div>
                <div className="text-slate-500">
                  Present {att.present} of {att.total} days
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {v.school.settings.attendanceCodes.map((c) => (
                    <li key={c.code} className="rounded-md bg-slate-50 px-2 py-1 text-xs">
                      {c.label}: <b>{att.byCode[c.code] ?? 0}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No attendance recorded this term.</p>
            )}
          </Card>
          <Card title="Medical">
            <KeyValue
              items={[
                ["Blood group", med.bloodGroup],
                ["NHIS no.", med.nhisNumber],
                ["Allergies", med.allergies],
                ["Conditions", med.conditions],
                ["Medications", med.medications],
                ["Doctor", [med.doctorName, med.doctorPhone].filter(Boolean).join(" · ")],
              ]}
            />
          </Card>
          <Card title="Clubs & activities">
            <ul className="space-y-1 text-sm">
              {p.activities.map((a) => (
                <li key={a.m.id}>
                  <b>{a.a.name}</b> · {a.m.role}
                  {a.m.achievements && <div className="text-xs text-slate-500">{a.m.achievements}</div>}
                </li>
              ))}
              {!p.activities.length && <li className="text-slate-500">None.</li>}
            </ul>
          </Card>
          <Card title="Status history">
            <ul className="space-y-2 text-sm">
              {p.statusHistory.map((h) => (
                <li key={h.id}>
                  <Badge tone={statusTone(h.toStatus)}>{h.toStatus}</Badge> <span className="text-slate-500">{fmtDate(h.effectiveOn)}</span>
                  {h.note && <div className="text-xs text-slate-500">{h.note}</div>}
                </li>
              ))}
            </ul>
            {canManage && (
              <ActionForm action={changeStatusAction.bind(null, id)} className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                <Select label="Change status" name="status" defaultValue={s.status} options={STUDENT_STATUSES.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))} />
                <Input label="Effective date" name="effectiveOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
                <Textarea label="Note" name="note" rows={2} placeholder="e.g. Transferred to Achimota School" />
                <SubmitButton size="sm" variant="secondary">
                  Update status
                </SubmitButton>
              </ActionForm>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
