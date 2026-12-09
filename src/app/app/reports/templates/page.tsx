import Link from "next/link";
import { asc } from "drizzle-orm";
import { schema } from "@/db";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Report templates" };

export default async function Templates() {
  const v = await requireSchool({ permission: "reports.templates", feature: "report_cards" });
  const d = await tenant(v, async (tx) => ({ templates: await tx.select().from(schema.reportTemplates).orderBy(asc(schema.reportTemplates.name)), levels: await tx.select().from(schema.levels) }));
  return (
    <>
      <PageHeader title="Report card templates" subtitle="Recreate your school's report card: choose sections, columns, wording, conduct traits and colours. Assign templates to levels under Classes, subjects & terms." actions={<LinkButton href="/app/reports/templates/new">New template</LinkButton>} />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {d.templates.map((t) => {
          const l = parseLayout(t.layout);
          const used = d.levels.filter((x) => x.reportTemplateId === t.id);
          return (
            <Card key={t.id} title={t.name} actions={<Link className="text-sm font-medium text-brand" href={`/app/reports/templates/${t.id}`}>Edit</Link>}>
              <p className="text-sm text-slate-600">
                “{l.title}” · {l.page.size} {l.page.orientation} · {l.sections.length} sections
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {t.isDefault && <Badge tone="green">School default</Badge>}
                {used.map((x) => (
                  <Badge key={x.id} tone="brand">
                    {x.name}
                  </Badge>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
