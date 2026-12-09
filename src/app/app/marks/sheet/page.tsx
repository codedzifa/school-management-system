import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { Alert, PageHeader } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel } from "@/server/services/academics";
import { assertCanEnterMarks, markSheet } from "@/server/services/assessment";
import { requireSchool } from "@/server/session";
import { MarkSheet } from "./mark-sheet";

export const metadata = { title: "Mark sheet" };

export default async function SheetPage({ searchParams }: { searchParams: Promise<{ term?: string; class?: string; subject?: string }> }) {
  const v = await requireSchool({ anyOf: ["marks.enter", "marks.manage"], feature: "assessment" });
  const sp = await searchParams;
  if (!sp.term || !sp.class || !sp.subject) notFound();
  const d = await tenant(v, async (tx, actor) => {
    const [cls] = await tx.select().from(schema.classes).where(eq(schema.classes.id, sp.class!));
    const [subject] = await tx.select().from(schema.subjects).where(eq(schema.subjects.id, sp.subject!));
    const [term] = await tx.select().from(schema.terms).where(eq(schema.terms.id, sp.term!));
    if (!cls || !subject || !term) return null;
    const [offered] = await tx.select().from(schema.classSubjects).where(and(eq(schema.classSubjects.classId, cls.id), eq(schema.classSubjects.subjectId, subject.id)));
    if (!offered) return { error: `${classLabel(cls)} does not offer ${subject.name}.` };
    try {
      await assertCanEnterMarks(tx, actor, cls.id, subject.id);
      return { cls, subject, term, sheet: await markSheet(tx, term.id, cls.id, subject.id) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
  if (!d) notFound();
  if ("error" in d) return <Alert tone="red">{d.error}</Alert>;
  const { scheme, students, marks } = d.sheet;
  return (
    <>
      <PageHeader back={{ href: `/app/marks?term=${d.term.id}`, label: "Marks entry" }} title={`${d.subject.name} · ${classLabel(d.cls)}`} subtitle={`${d.term.name} · ${scheme.name}. Enter raw marks; totals and grades are calculated with your school's rules.`} />
      <MarkSheet
        termId={d.term.id}
        classId={d.cls.id}
        subjectId={d.subject.id}
        components={scheme.components}
        rules={{ rounding: scheme.rules.rounding, missingMarks: scheme.rules.missingMarks }}
        bands={scheme.bands}
        students={students.map((s) => ({ id: s.id, name: `${s.lastName}, ${s.firstName}`, studentNo: s.studentNo }))}
        marks={marks.map((m) => ({ studentId: m.studentId, componentId: m.componentId, itemNo: m.itemNo, score: m.score === null ? null : Number(m.score), isAbsent: m.isAbsent, version: m.version }))}
      />
    </>
  );
}
