import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { Alert, PageHeader, fileUrl } from "@/components/ui";
import { sampleReport } from "@/lib/report/model";
import { defaultLayout, parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { requireSchool } from "@/server/session";
import { saveTemplateAction } from "../../actions";
import { TemplateEditor } from "../template-editor";

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireSchool({ permission: "reports.templates", feature: "report_cards" });
  const isNew = id === "new";
  const t = isNew ? null : await tenant(v, async (tx) => (await tx.select().from(schema.reportTemplates).where(eq(schema.reportTemplates.id, id)))[0]);
  if (!isNew && !t) notFound();
  const s = v.school;
  const sample = sampleReport({
    name: s.name,
    motto: s.motto,
    address: s.address,
    phone: s.phone,
    email: s.email,
    logoKey: s.logoKey,
    primaryColor: s.primaryColor,
    secondaryColor: s.secondaryColor,
    headTitle: s.settings.headTitle,
    headName: s.settings.headName,
    termLabel: s.settings.termLabel,
  });
  return (
    <>
      <PageHeader back={{ href: "/app/reports/templates", label: "Templates" }} title={isNew ? "New template" : t!.name} subtitle="The preview uses sample data; real reports use your marks and settings." />
      {sp.saved && (
        <div className="mb-3">
          <Alert tone="green">Template created.</Alert>
        </div>
      )}
      <TemplateEditor action={saveTemplateAction.bind(null, isNew ? null : id)} name={t?.name ?? "My report template"} initial={t ? parseLayout(t.layout) : defaultLayout()} sample={sample} logoUrl={fileUrl(s.logoKey)} />
    </>
  );
}
