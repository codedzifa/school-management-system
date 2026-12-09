import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { ActionForm, SubmitButton, inputClassName } from "@/components/form";
import { Alert, Card, PageHeader } from "@/components/ui";
import { parseLayout } from "@/lib/report/template";
import { tenant } from "@/server/actions-util";
import { classLabel, staffForUser } from "@/server/services/academics";
import { computeClassTerm, templateForClass } from "@/server/services/reports";
import { fullName } from "@/server/services/students";
import { requireSchool } from "@/server/session";
import { saveRemarksAction } from "../actions";

export const metadata = { title: "Remarks & conduct" };

export default async function RemarksPage({ searchParams }: { searchParams: Promise<{ term?: string; class?: string }> }) {
  const v = await requireSchool({ anyOf: ["remarks.class_teacher", "remarks.head"], feature: "report_cards" });
  const sp = await searchParams;
  if (!sp.term || !sp.class) notFound();
  const d = await tenant(v, async (tx, actor) => {
    const ct = await computeClassTerm(tx, sp.term!, sp.class!);
    const tpl = await templateForClass(tx, ct.scheme);
    const me = await staffForUser(tx, actor.userId);
    const bank = await tx.select().from(schema.remarkBank).where(eq(schema.remarkBank.kind, "class_teacher"));
    return { ct, layout: parseLayout(tpl.layout), isClassTeacher: !!me && ct.cls.classTeacherId === me.id, bank };
  });
  const isHead = v.permissions.has("remarks.head");
  const canTeacher = isHead || v.permissions.has("reports.generate") || (v.permissions.has("remarks.class_teacher") && d.isClassTeacher);
  const ratingSections = d.layout.sections.filter((s) => s.type === "ratings");
  const rules = d.ct.scheme.rules;
  if (!canTeacher && !isHead) return <Alert tone="amber">Only the class teacher of {classLabel(d.ct.cls)} or the headteacher can write remarks.</Alert>;
  return (
    <>
      <PageHeader back={{ href: `/app/reports?term=${sp.term}&class=${sp.class}`, label: "Results" }} title={`Remarks & conduct · ${classLabel(d.ct.cls)}`} subtitle={`${d.ct.term.name}, ${d.ct.year.name}. Each card saves on its own. Regenerate report cards afterwards.`} />
      <div className="space-y-3">
        {d.ct.students.map((s) => {
          const rec = d.ct.termRecords.get(s.id);
          const ratings = (rec?.ratings ?? {}) as Record<string, string>;
          const r = d.ct.results.students[s.id];
          return (
            <Card key={s.id} title={`${fullName(s)} · average ${r.average ?? "—"}${rules.ranking.enabled && r.position ? ` · position ${r.position}` : ""}`}>
              <ActionForm action={saveRemarksAction.bind(null, sp.term!, s.id)} className="grid gap-3 lg:grid-cols-2">
                {canTeacher && (
                  <div className="space-y-2">
                    {ratingSections.map((sec) =>
                      sec.type === "ratings" ? (
                        <div key={sec.title} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {sec.traits.map((t) => (
                            <label key={t.key} className="text-xs font-medium text-slate-600">
                              {t.label}
                              <select name={`rating_${t.key}`} defaultValue={ratings[t.key] ?? ""} className={inputClassName + " mt-1 py-1"}>
                                <option value="">—</option>
                                {sec.scale.map((x) => (
                                  <option key={x}>{x}</option>
                                ))}
                              </select>
                            </label>
                          ))}
                        </div>
                      ) : null,
                    )}
                    <label className="block text-xs font-medium text-slate-600">
                      Class teacher&apos;s remark
                      <textarea name="classTeacherRemark" defaultValue={rec?.classTeacherRemark ?? ""} rows={2} className={inputClassName + " mt-1"} />
                    </label>
                  </div>
                )}
                {isHead && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-600">
                      {v.school.settings.headTitle}&apos;s remark
                      <textarea name="headRemark" defaultValue={rec?.headRemark ?? ""} rows={2} className={inputClassName + " mt-1"} />
                    </label>
                    {rules.promotion.enabled && (
                      <label className="block text-xs font-medium text-slate-600">
                        Promotion (computed: {r.promotion?.label ?? "—"})
                        <select name="promotionOverride" defaultValue={rec?.promotionOverride ?? ""} className={inputClassName + " mt-1"}>
                          <option value="">Use computed decision</option>
                          {Object.values(rules.promotion.labels).map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
                <div className="lg:col-span-2">
                  <SubmitButton size="sm" variant="secondary">
                    Save
                  </SubmitButton>
                </div>
              </ActionForm>
            </Card>
          );
        })}
      </div>
    </>
  );
}
