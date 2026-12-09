import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ReportCard } from "@/components/report-card";
import { PageHeader, buttonClass, fileUrl } from "@/components/ui";
import type { ReportCardData } from "@/lib/report/data";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { assertParentOf } from "@/server/services/portal";
import { reportById } from "@/server/services/reports";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Report card" };

export default async function PortalReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "portal.parent", feature: "parent_portal" });
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const r = await tenant(v, async (tx) => {
    const rep = await reportById(tx, id);
    if (!rep || rep.status !== "published") return null;
    await assertParentOf(tx, v.userId, rep.studentId);
    return rep;
  }).catch(() => null);
  if (!r) notFound();
  const data = r.data as ReportCardData;
  return (
    <>
      <PageHeader
        back={{ href: `/portal/child/${r.studentId}`, label: data.student.name }}
        title={`${data.term.year} ${data.term.name} report`}
        actions={
          <>
            <a className={buttonClass("secondary")} href={`/api/reports/${r.id}/pdf`}>
              Download PDF
            </a>
            <PrintButton />
          </>
        }
      />
      <div className="overflow-x-auto pb-6">
        <ReportCard data={data} layout={parseLayout(r.layout)} logoUrl={fileUrl(data.school.logoKey)} photoUrl={fileUrl(data.student.photoKey)} />
      </div>
    </>
  );
}
