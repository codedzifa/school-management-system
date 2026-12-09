import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, Card, KeyValue, PageHeader, Stat, Table, Td, Th, buttonClass, fileUrl, fmtDate } from "@/components/ui";
import { portalChild } from "@/server/services/portal-views";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Child" };

export default async function ChildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "portal.parent" });
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await portalChild(v, id).catch(() => null);
  if (!d) notFound();
  const s = d.child.student;
  const codes = v.school.settings.attendanceCodes;
  const presentCode = codes.find((c) => c.countsPresent)?.code;
  const notPresent = d.attendance?.rows.filter((r) => r.status !== presentCode) ?? [];
  const label = (code: string) => codes.find((c) => c.code === code)?.label ?? code;
  return (
    <>
      <PageHeader back={{ href: "/portal", label: "My children" }} title={`${s.firstName} ${s.otherNames ?? ""} ${s.lastName}`.replace(/\s+/g, " ")} subtitle={`${d.child.cls?.name ?? "No class"} · ${s.studentNo}`} actions={<Avatar name={`${s.firstName} ${s.lastName}`} src={fileUrl(s.photoKey)} size={56} />} />
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Attendance this term" value={d.attendance?.rate != null ? `${Math.round(d.attendance.rate)}%` : "—"} tone="brand" />
        <Stat label="Days present" value={d.attendance?.present ?? 0} hint={`of ${d.attendance?.total ?? 0} recorded`} />
        <Stat label="Days absent" value={d.attendance?.absent ?? 0} />
        <Stat label="Report cards" value={d.reports.length} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Report cards" padded={false}>
          {d.reports.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No report cards have been published yet. They appear here when the school releases them.</p>
          ) : (
            <Table>
              <tbody className="divide-y divide-slate-100">
                {d.reports.map((r) => (
                  <tr key={r.r.id}>
                    <Td>
                      <div className="font-medium">
                        {r.year.name} · {r.term.name}
                      </div>
                      <div className="text-xs text-slate-500">Published {r.r.publishedAt ? fmtDate(r.r.publishedAt) : ""}</div>
                    </Td>
                    <Td className="space-x-2 text-right">
                      <Link href={`/portal/report/${r.r.id}`} className={buttonClass("secondary", "sm")}>
                        View
                      </Link>
                      <a href={`/api/reports/${r.r.id}/pdf`} className={buttonClass("secondary", "sm")}>
                        PDF
                      </a>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card title="Absences and late arrivals this term" padded={false}>
          {notPresent.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">{d.attendance?.total ? "Present every recorded day." : "No attendance recorded yet."}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Marked as</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notPresent.slice(-20).reverse().map((r) => (
                  <tr key={r.date}>
                    <Td>{fmtDate(r.date, { weekday: "short", day: "numeric", month: "short" })}</Td>
                    <Td>{label(r.status)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
      <Card title="Details on record" className="mt-4">
        <KeyValue
          items={[
            ["Date of birth", s.dateOfBirth ? fmtDate(s.dateOfBirth) : "—"],
            ["Admitted", s.admissionDate ? fmtDate(s.admissionDate) : "—"],
            ["Status", s.status],
          ]}
        />
        <p className="mt-3 text-xs text-slate-500">If any detail is wrong, please contact the school office to correct it.</p>
      </Card>
    </>
  );
}
