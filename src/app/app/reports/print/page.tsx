import { PrintButton } from "@/components/print-button";
import { ReportCard } from "@/components/report-card";
import { EmptyState, PageHeader, fileUrl } from "@/components/ui";
import type { ReportCardData } from "@/lib/report/data";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { storedReports } from "@/server/services/reports";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Print reports" };

export default async function PrintAll({ searchParams }: { searchParams: Promise<{ term?: string; class?: string }> }) {
  const v = await requireSchool({ permission: "reports.view", feature: "report_cards" });
  const sp = await searchParams;
  const rows = sp.term && sp.class ? await tenant(v, (tx) => storedReports(tx, sp.term!, sp.class!)) : [];
  const items = rows.map((r) => ({ id: r.id, data: r.data as ReportCardData, layout: parseLayout(r.layout) })).sort((a, b) => a.data.student.name.localeCompare(b.data.student.name));
  return (
    <>
      <PageHeader back={{ href: `/app/reports?term=${sp.term}&class=${sp.class}`, label: "Results" }} title={`Print ${items.length} report cards`} subtitle="Each report prints on its own page. In the print dialog choose A4 and turn off headers/footers." actions={<PrintButton label="Print all" />} />
      {!items.length && <EmptyState title="No report cards generated yet" />}
      <div className="space-y-6 print:space-y-0">
        {items.map((r) => (
          <ReportCard key={r.id} data={r.data} layout={r.layout} logoUrl={fileUrl(r.data.school.logoKey)} photoUrl={fileUrl(r.data.student.photoKey)} />
        ))}
      </div>
    </>
  );
}
