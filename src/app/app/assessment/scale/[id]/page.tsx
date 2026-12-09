import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { scaleBands } from "@/server/services/assessment";
import { STARTER_BANDS } from "@/server/services/bootstrap";
import { requireSchool } from "@/server/session";
import { saveScaleAction } from "../../actions";
import { ScaleEditor } from "../../scale-editor";

export default async function ScalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireSchool({ permission: "assessment.configure", feature: "assessment" });
  const isNew = id === "new";
  const d = isNew
    ? null
    : await tenant(v, async (tx) => {
        const [s] = await tx.select().from(schema.gradingScales).where(eq(schema.gradingScales.id, id));
        return s ? { s, bands: await scaleBands(tx, id) } : null;
      });
  if (!isNew && !d) notFound();
  return (
    <>
      <PageHeader back={{ href: "/app/assessment", label: "Assessment setup" }} title={isNew ? "New grading scale" : d!.s.name} />
      <ScaleEditor action={saveScaleAction.bind(null, isNew ? null : id)} initial={d ? { name: d.s.name, bands: d.bands } : { name: "", bands: STARTER_BANDS.map((b) => ({ ...b })) }} />
    </>
  );
}
