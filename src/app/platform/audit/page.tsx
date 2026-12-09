import { Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { recentPlatformAudit } from "@/server/services/platform";

export const metadata = { title: "Platform audit log" };

export default async function PlatformAuditPage() {
  const rows = await recentPlatformAudit(300);
  return (
    <>
      <PageHeader title="Platform audit log" subtitle="Approvals, suspensions, package and feature changes made by platform administrators." />
      <Card padded={false}>
        <Table>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Who</Th>
              <Th>Action</Th>
              <Th>Detail</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-xs">{new Date(r.createdAt).toLocaleString("en-GB")}</Td>
                <Td>{r.userName ?? "system"}</Td>
                <Td className="font-mono text-xs">{r.action}</Td>
                <Td className="max-w-md truncate font-mono text-xs text-slate-500">{r.detail ? JSON.stringify(r.detail).slice(0, 200) : ""}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
