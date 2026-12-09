import { toCsv } from "@/lib/csv";
import { tenant } from "@/server/actions-util";
import { audit } from "@/server/audit";
import { exportAttendance, exportStaff, exportStudents, STUDENT_IMPORT_COLUMNS } from "@/server/services/data";
import { getViewer, type SchoolViewer } from "@/server/session";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** CSV exports. Every export of personal data is written to the audit log (Act 843 accountability). */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const v = await getViewer();
  if (!v?.school) return new Response("Unauthorized", { status: 401 });
  const sv = v as SchoolViewer;
  const csv = (name: string, body: string) =>
    new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${sv.school.code}-${name}.csv"`, "cache-control": "private, no-store" } });

  if (kind === "student-template") {
    if (!v.permissions.has("data.import")) return new Response("Forbidden", { status: 403 });
    return csv("student-import-template", toCsv(STUDENT_IMPORT_COLUMNS.map((c) => c.key), [["Ama", "Serwaa", "Mensah", "F", "14/03/2014", "Basic 6", "", "", "Kumasi", "Christian", "", "", "", "", "Kofi Mensah", "Father", "0244000000", ""]]));
  }
  if (!v.permissions.has("data.export") || !v.features.has("data_export")) return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const result = await tenant(sv, async (tx, actor) => {
    let data: { headers: string[]; rows: unknown[][] };
    if (kind === "students") data = await exportStudents(tx);
    else if (kind === "staff") data = await exportStaff(tx);
    else if (kind === "attendance") {
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      if (!isoDate.test(from) || !isoDate.test(to) || from > to) return null;
      data = await exportAttendance(tx, from, to);
    } else return null;
    await audit(tx, actor, `data.export.${kind}`, kind, null, undefined, { rows: data.rows.length, query: url.search || undefined });
    return data;
  });
  if (!result) return new Response("Unknown export or invalid dates", { status: 400 });
  return csv(kind, toCsv(result.headers, result.rows));
}
