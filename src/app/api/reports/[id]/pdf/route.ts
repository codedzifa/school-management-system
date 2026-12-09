import type { ReportCardData } from "@/lib/report/data";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { renderReportsPdf } from "@/server/pdf";
import { assertParentOf } from "@/server/services/portal";
import { reportById } from "@/server/services/reports";
import { getViewer, type SchoolViewer } from "@/server/session";

/** One student's report card as PDF. Staff with reports.view, or that student's parent once published. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const v = await getViewer();
  if (!v?.school) return new Response("Unauthorized", { status: 401 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const r = await tenant(v as SchoolViewer, async (tx) => {
    const rep = await reportById(tx, id);
    if (!rep) return null;
    if (v.permissions.has("reports.view")) return rep;
    if (v.permissions.has("portal.parent") && v.features.has("parent_portal") && rep.status === "published") {
      try {
        await assertParentOf(tx, v.userId, rep.studentId);
        return rep;
      } catch {
        return null;
      }
    }
    return null;
  });
  if (!r) return new Response("Not found", { status: 404 });
  const data = r.data as ReportCardData;
  const pdf = await renderReportsPdf([{ data, layout: parseLayout(r.layout) }], `${data.student.name} report`);
  const name = `${data.student.name} ${data.term.year} ${data.term.name}`.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, "_");
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}.pdf"`, "cache-control": "private, no-store" } });
}
