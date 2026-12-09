import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { DEFAULT_RULES } from "@/lib/grading";
import { tenant } from "@/server/actions-util";
import { schemeComponents } from "@/server/services/assessment";
import { requireSchool } from "@/server/session";
import { saveSchemeAction } from "../../actions";
import { SchemeEditor } from "../../scheme-editor";

export default async function SchemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "assessment.configure", feature: "assessment" });
  const isNew = id === "new";
  const d = await tenant(v, async (tx) => {
    const scales = await tx.select().from(schema.gradingScales);
    if (isNew) return { scales, scheme: null, comps: [] };
    const [scheme] = await tx.select().from(schema.assessmentSchemes).where(eq(schema.assessmentSchemes.id, id));
    return { scales, scheme, comps: scheme ? await schemeComponents(tx, id) : [] };
  });
  if (!isNew && !d.scheme) notFound();
  return (
    <>
      <PageHeader back={{ href: "/app/assessment", label: "Assessment setup" }} title={isNew ? "New assessment scheme" : d.scheme!.name} />
      <SchemeEditor
        action={saveSchemeAction.bind(null, isNew ? null : id)}
        scales={d.scales.map((s) => ({ id: s.id, name: s.name }))}
        initial={
          d.scheme
            ? { name: d.scheme.name, gradingScaleId: d.scheme.gradingScaleId, rules: d.scheme.rules, components: d.comps.map((c) => ({ ...c, bestOf: c.bestOf ?? null })) }
            : {
                name: "",
                gradingScaleId: d.scales[0]?.id ?? null,
                rules: DEFAULT_RULES,
                components: [
                  { name: "Class Score", shortName: "CS", category: "continuous", weight: 30, maxScore: 100, itemCount: 1, aggregation: "average", bestOf: null },
                  { name: "Examination", shortName: "EX", category: "exam", weight: 70, maxScore: 100, itemCount: 1, aggregation: "average", bestOf: null },
                ],
              }
        }
      />
    </>
  );
}
