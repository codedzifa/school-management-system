import { Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { inputClassName } from "@/components/form";
import { tenant } from "@/server/actions-util";
import { auditLog } from "@/server/services/community";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Audit log" };

const ENTITIES = ["student", "attendance", "mark", "class_subject", "user", "school", "assessment_scheme", "grading_scale", "report_template", "class", "term", "staff"];

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string }> }) {
  const v = await requireSchool({ permission: "audit.view" });
  const { entity } = await searchParams;
  const rows = await tenant(v, (tx) => auditLog(tx, 300, entity || undefined));
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every change to student records, attendance, marks, grading settings and accounts, with who made it and when." />
      <form className="mb-3 flex gap-2">
        <select name="entity" defaultValue={entity ?? ""} className={inputClassName + " max-w-xs"} aria-label="Filter">
          <option value="">All records</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {e.replace("_", " ")}
            </option>
          ))}
        </select>
        <button className="rounded-lg border border-slate-300 bg-white px-3 text-sm">Filter</button>
      </form>
      <Card padded={false}>
        <Table>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Who</Th>
              <Th>Action</Th>
              <Th>Change</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-xs">{new Date(r.createdAt).toLocaleString("en-GB")}</Td>
                <Td className="whitespace-nowrap">{r.userName ?? "—"}</Td>
                <Td className="font-mono text-xs">{r.action}</Td>
                <Td className="max-w-xl">
                  {(r.before !== null || r.after !== null) && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-slate-500">details</summary>
                      {r.before !== null && <pre className="mt-1 overflow-x-auto rounded bg-red-50 p-2">{JSON.stringify(r.before, null, 1).slice(0, 1500)}</pre>}
                      {r.after !== null && <pre className="mt-1 overflow-x-auto rounded bg-emerald-50 p-2">{JSON.stringify(r.after, null, 1).slice(0, 1500)}</pre>}
                    </details>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
