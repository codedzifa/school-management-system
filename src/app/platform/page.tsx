import Link from "next/link";
import { ActionButton } from "@/components/form";
import { Card, EmptyState, PageHeader, Stat, Table, Td, Th, fmtDate } from "@/components/ui";
import { listSchools, platformStats, recentPlatformAudit } from "@/server/services/platform";
import { schoolStatusAction } from "./actions";

export const metadata = { title: "Platform overview" };

export default async function PlatformHome() {
  const [stats, schools, audit] = await Promise.all([platformStats(), listSchools(), recentPlatformAudit(10)]);
  const pending = schools.filter((s) => s.status === "pending");
  const n = (k: string) => stats.schoolsByStatus[k] ?? 0;
  return (
    <>
      <PageHeader title="Platform overview" subtitle="All schools on the platform. School records are only visible to each school; this view shows counts and account status." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Active schools" value={n("active")} hint={`${n("suspended")} suspended`} tone="brand" />
        <Stat label="Awaiting approval" value={n("pending")} />
        <Stat label="Active students" value={stats.activeStudents.toLocaleString()} />
        <Stat label="Report cards generated" value={stats.reportCards.toLocaleString()} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Registrations awaiting approval" padded={false}>
          {pending.length === 0 ? (
            <EmptyState title="No pending registrations" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>School</Th>
                  <Th>Registered</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pending.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <Link href={`/platform/schools/${s.id}`} className="font-medium text-brand hover:underline">
                        {s.name}
                      </Link>
                      <div className="text-xs text-slate-500">{[s.city, s.region].filter(Boolean).join(", ")}</div>
                    </Td>
                    <Td>{fmtDate(s.createdAt)}</Td>
                    <Td className="space-x-1 text-right">
                      <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "approve" }} variant="primary" confirm={`Approve ${s.name} and start its trial?`}>
                        Approve
                      </ActionButton>
                      <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "rejected" }} variant="danger" confirm={`Reject ${s.name}?`}>
                        Reject
                      </ActionButton>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card title="Recent platform activity" padded={false}>
          <ul className="divide-y divide-slate-100 text-sm">
            {audit.map((a) => (
              <li key={a.id} className="px-4 py-2">
                <span className="font-mono text-xs">{a.action}</span> by {a.userName ?? "system"}
                <span className="float-right text-xs text-slate-500">{new Date(a.createdAt).toLocaleString("en-GB")}</span>
              </li>
            ))}
            {audit.length === 0 && <li className="px-4 py-3 text-slate-500">Nothing yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
