import Link from "next/link";
import { Avatar, Card, EmptyState, PageHeader, fileUrl, fmtDate } from "@/components/ui";
import { portalHome } from "@/server/services/portal-views";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Parent portal" };

export default async function PortalHome() {
  const v = await requireSchool({ permission: "portal.parent" });
  const d = await portalHome(v);
  return (
    <>
      <PageHeader title={`Welcome${d.guardian ? `, ${d.guardian.fullName.split(" ")[0]}` : ""}`} subtitle={d.term ? `${d.term.year.name} · ${d.term.term.name}` : undefined} />
      {d.children.length === 0 ? (
        <EmptyState title="No children linked to your account">Ask the school office to link your account to your child&apos;s record.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {d.children.map((c) => (
            <Link key={c.student.id} href={`/portal/child/${c.student.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand">
              <div className="flex items-center gap-3">
                <Avatar name={`${c.student.firstName} ${c.student.lastName}`} src={fileUrl(c.student.photoKey)} size={48} />
                <div>
                  <div className="font-semibold">
                    {c.student.firstName} {c.student.lastName}
                  </div>
                  <div className="text-sm text-slate-500">
                    {c.cls?.name ?? "No class"} · {c.student.studentNo}
                  </div>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">Attendance this term</dt>
                  <dd className="font-semibold">{c.attendance?.rate != null ? `${Math.round(c.attendance.rate)}%` : "—"}</dd>
                  {c.attendance && c.attendance.total > 0 && <dd className="text-xs text-slate-500">{c.attendance.absent} absent of {c.attendance.total} days</dd>}
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">Latest report</dt>
                  <dd className="font-semibold">{c.latestReport ? `${c.latestReport.year.name} ${c.latestReport.term.name}` : "None published yet"}</dd>
                </div>
              </dl>
            </Link>
          ))}
        </div>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Announcements">
          {d.announcements.length === 0 ? (
            <p className="text-sm text-slate-500">No announcements.</p>
          ) : (
            <ul className="space-y-3">
              {d.announcements.map((a) => (
                <li key={a.id}>
                  <div className="font-medium">{a.title}</div>
                  <div className="text-xs text-slate-500">{fmtDate(a.publishedAt)}</div>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Coming up">
          {d.events.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing on the calendar.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.events.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 py-2">
                  <span>{e.title}</span>
                  <span className="whitespace-nowrap text-slate-500">
                    {fmtDate(e.startsOn)}
                    {e.endsOn && e.endsOn !== e.startsOn ? ` – ${fmtDate(e.endsOn)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
