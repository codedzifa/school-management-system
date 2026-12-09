import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ReportCard } from "@/components/report-card";
import { Badge, PageHeader, buttonClass, fileUrl, fmtDate } from "@/components/ui";
import type { ReportCardData } from "@/lib/report/data";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { reportById } from "@/server/services/reports";
import { requireSchool } from "@/server/session";

export default async function ReportCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "reports.view", feature: "report_cards" });
  const r = await tenant(v, (tx) => reportById(tx, id));
  if (!r) notFound();
  const data = r.data as ReportCardData;
  return (
    <>
      <PageHeader
        back={{ href: `/app/reports?term=${r.termId}&class=${r.classId}`, label: "Results" }}
        title={data.student.name}
        subtitle={
          <>
            {data.className} · {data.term.year} {data.term.name} · generated {fmtDate(r.generatedAt)} <Badge tone={r.status === "published" ? "green" : "amber"}>{r.status}</Badge>
          </>
        }
        actions={
          <>
            <Link className={buttonClass("secondary")} href={`/app/students/${r.studentId}`}>
              Student profile
            </Link>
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
