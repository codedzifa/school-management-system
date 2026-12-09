import Link from "next/link";
import { Badge, Card, PageHeader, Table, Td, Th, fmtDate, statusTone } from "@/components/ui";
import { listSchools } from "@/server/services/platform";

export const metadata = { title: "Schools" };

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status, q } = await searchParams;
  const all = await listSchools();
  const rows = all.filter((s) => (!status || s.status === status) && (!q || `${s.name} ${s.code} ${s.city ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader title="Schools" subtitle={`${all.length} registered`} />
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search name, code or town" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <select name="status" defaultValue={status ?? ""} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" aria-label="Status">
          <option value="">All statuses</option>
          {["pending", "active", "suspended", "rejected"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="rounded-lg border border-slate-300 bg-white px-3 text-sm">Filter</button>
      </form>
      <Card padded={false}>
        <Table>
          <thead>
            <tr>
              <Th>School</Th>
              <Th>Status</Th>
              <Th>Package</Th>
              <Th className="text-right">Active students</Th>
              <Th className="text-right">Users</Th>
              <Th>Registered</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((s) => (
              <tr key={s.id}>
                <Td>
                  <Link href={`/platform/schools/${s.id}`} className="font-medium text-brand hover:underline">
                    {s.name}
                  </Link>
                  <div className="text-xs text-slate-500">
                    {s.code} · {[s.city, s.region].filter(Boolean).join(", ")}
                  </div>
                </Td>
                <Td>
                  <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                </Td>
                <Td>
                  {s.planName ?? "—"}
                  {s.subStatus && <div className="text-xs text-slate-500">{s.subStatus} · {s.billingCycle}</div>}
                </Td>
                <Td className="text-right">{s.activeStudents}</Td>
                <Td className="text-right">{s.users}</Td>
                <Td>{fmtDate(s.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
