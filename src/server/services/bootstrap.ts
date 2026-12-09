import { schema, type Tx } from "@/db";
import { DEFAULT_RULES } from "@/lib/grading";
import { defaultLayout } from "@/lib/report/template";

/**
 * Starter configuration for a newly approved school. Every value is an
 * editable default that the school changes in Settings; nothing is fixed.
 */
export const STARTER_BANDS = [
  { minScore: 80, maxScore: 100, grade: "A", point: 1, description: "Excellent", isPass: true },
  { minScore: 70, maxScore: 79.99, grade: "B", point: 2, description: "Very Good", isPass: true },
  { minScore: 60, maxScore: 69.99, grade: "C", point: 3, description: "Good", isPass: true },
  { minScore: 50, maxScore: 59.99, grade: "D", point: 4, description: "Credit", isPass: true },
  { minScore: 40, maxScore: 49.99, grade: "E", point: 5, description: "Pass", isPass: true },
  { minScore: 0, maxScore: 39.99, grade: "F", point: 9, description: "Fail", isPass: false },
];

export async function bootstrapSchool(tx: Tx, schoolId: string) {
  const [scale] = await tx.insert(schema.gradingScales).values({ schoolId, name: "Standard A-F" }).returning();
  await tx.insert(schema.gradeBands).values(
    STARTER_BANDS.map((b, i) => ({ ...b, schoolId, scaleId: scale.id, minScore: String(b.minScore), maxScore: String(b.maxScore), point: String(b.point), sort: i })),
  );
  const [scheme] = await tx
    .insert(schema.assessmentSchemes)
    .values({ schoolId, name: "Class Score 30% / Exam 70%", gradingScaleId: scale.id, rules: DEFAULT_RULES })
    .returning();
  await tx.insert(schema.assessmentComponents).values([
    { schoolId, schemeId: scheme.id, name: "Class Score", shortName: "CS", category: "continuous", weight: "30", maxScore: "100", itemCount: 1, aggregation: "average", sort: 0 },
    { schoolId, schemeId: scheme.id, name: "End of Term Exam", shortName: "EX", category: "exam", weight: "70", maxScore: "100", itemCount: 1, aggregation: "average", sort: 1 },
  ]);
  const [tpl] = await tx.insert(schema.reportTemplates).values({ schoolId, name: "Standard terminal report", layout: defaultLayout(), isDefault: true }).returning();
  return { scaleId: scale.id, schemeId: scheme.id, templateId: tpl.id };
}
