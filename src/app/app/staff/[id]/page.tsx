import { notFound } from "next/navigation";
import { ActionForm, Checkbox, Input, SubmitButton } from "@/components/form";
import { Alert, Avatar, Badge, Card, KeyValue, LinkButton, PageHeader, fileUrl, fmtDate, statusTone } from "@/components/ui";
import { ROLES, SCHOOL_STAFF_ROLES } from "@/lib/rbac";
import { tenant } from "@/server/actions-util";
import { classLabel } from "@/server/services/academics";
import { staffName, staffProfile } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { createStaffLoginAction } from "../actions";

export default async function StaffProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireSchool({ permission: "staff.view" });
  const p = await tenant(v, (tx) => staffProfile(tx, id));
  if (!p) notFound();
  const s = p.staff;
  const quals = s.qualifications as { title: string; institution?: string; year?: string }[];
  return (
    <>
      {sp.created && (
        <div className="mb-4">
          <Alert tone="green">
            Staff member registered with ID <b>{s.staffNo}</b>.
          </Alert>
        </div>
      )}
      <PageHeader
        back={{ href: "/app/staff", label: "Staff" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={staffName(s)} src={fileUrl(s.photoKey)} size={56} />
            <span>
              {staffName(s)}
              <span className="mt-1 block text-sm font-normal text-slate-500">
                <span className="font-mono">{s.staffNo}</span> · {s.position} · <Badge tone={statusTone(s.status)}>{s.status.replace("_", " ")}</Badge>
              </span>
            </span>
          </span>
        }
        actions={v.permissions.has("staff.manage") && <LinkButton variant="secondary" href={`/app/staff/${id}/edit`}>Edit</LinkButton>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <KeyValue
              items={[
                ["Department", s.department],
                ["Employment", s.employmentType],
                ["Date employed", fmtDate(s.dateEmployed)],
                ["Phone", s.phone],
                ["Email", s.email],
                ["Address", s.address],
                ["Emergency contact", [s.emergencyContactName, s.emergencyContactPhone].filter(Boolean).join(" · ")],
                ["Responsibilities", s.responsibilities],
              ]}
            />
          </Card>
          <Card title="Teaching assignments">
            {p.classTeacherOf.length > 0 && <p className="mb-2 text-sm">Class teacher of <b>{p.classTeacherOf.map(classLabel).join(", ")}</b></p>}
            <ul className="flex flex-wrap gap-2">
              {p.subjects.map((x) => (
                <li key={x.cs.id} className="rounded-md bg-slate-100 px-2 py-1 text-xs">
                  {x.subject.name} · {classLabel(x.cls)}
                </li>
              ))}
              {!p.subjects.length && <li className="text-sm text-slate-500">No subjects assigned. Assign subjects under Classes, subjects &amp; terms.</li>}
            </ul>
          </Card>
          <Card title="Qualifications">
            <ul className="space-y-1 text-sm">
              {quals.map((q, i) => (
                <li key={i}>
                  <b>{q.title}</b> {q.institution && `· ${q.institution}`} {q.year && `(${q.year})`}
                </li>
              ))}
              {!quals.length && <li className="text-slate-500">None recorded.</li>}
            </ul>
          </Card>
        </div>
        <Card title="Login account">
          {p.user ? (
            <div className="text-sm">
              <p>
                Username <b>{p.user.username}</b>
              </p>
              <p className="mt-1 flex flex-wrap gap-1">
                {p.user.roles.map((r) => (
                  <Badge key={r} tone="brand">
                    {ROLES[r as keyof typeof ROLES] ?? r}
                  </Badge>
                ))}
              </p>
              <p className="mt-2 text-xs text-slate-500">Manage roles under User accounts.</p>
            </div>
          ) : v.permissions.has("users.manage") ? (
            <ActionForm action={createStaffLoginAction.bind(null, id)} className="space-y-3">
              <p className="text-sm text-slate-500">This staff member has no login yet.</p>
              <Input label="Full name" name="fullName" defaultValue={staffName(s)} required />
              <Input label="Username" name="username" defaultValue={`${s.firstName}.${s.lastName}`.toLowerCase().replace(/[^a-z0-9.]/g, "")} required />
              <Input label="Email" name="email" type="email" defaultValue={s.email ?? ""} />
              <fieldset className="space-y-1">
                <legend className="mb-1 text-xs font-medium text-slate-700">Roles</legend>
                {SCHOOL_STAFF_ROLES.map((r) => (
                  <Checkbox key={r} name="roles" value={r} label={ROLES[r]} defaultChecked={s.isTeaching ? r === "subject_teacher" : r === "school_admin"} className="flex" />
                ))}
              </fieldset>
              <SubmitButton size="sm">Create login</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-sm text-slate-500">No login account.</p>
          )}
        </Card>
      </div>
    </>
  );
}
