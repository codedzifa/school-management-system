import type { ReportCardData } from "@/lib/report/data";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { renderReportsPdf } from "@/server/pdf";
import { storedReports } from "@/server/services/reports";
import { getViewer, type SchoolViewer } from "@/server/session";

/** Bulk download: every generated report for a class and term in one PDF (one learner per page). */
export async function GET(req: Request) {
  const v = await getViewer();
  if (!v?.school || !v.permissions.has("reports.view")) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const term = url.searchParams.get("term") ?? "";
  const cls = url.searchParams.get("class") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(term) || !/^[0-9a-f-]{36}$/.test(cls)) return new Response("Bad request", { status: 400 });
  const rows = await tenant(v as SchoolViewer, (tx) => storedReports(tx, term, cls));
  if (!rows.length) return new Response("No reports have been generated for this class yet.", { status: 404 });
  const items = rows.map((r) => ({ data: r.data as ReportCardData, layout: parseLayout(r.layout) })).sort((a, b) => a.data.student.name.localeCompare(b.data.student.name));
  const pdf = await renderReportsPdf(items, `${items[0].data.className} reports`);
  const name = `${items[0].data.className} ${items[0].data.term.year} ${items[0].data.term.name} reports`.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, "_");
  return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"`, "cache-control": "private, no-store" } });
}
