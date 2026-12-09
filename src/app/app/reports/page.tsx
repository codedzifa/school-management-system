import Link from "next/link";
import { ActionButton, inputClassName } from "@/components/form";
import { Alert, Badge, Card, PageHeader, Stat, buttonClass, cx } from "@/components/ui";
import { ordinal } from "@/lib/grading";
import { tenant } from "@/server/actions-util";
import { classLabel, currentTerm, listClasses, listTerms } from "@/server/services/academics";
import { computeClassTerm, storedReports } from "@/server/services/reports";
import { requireSchool } from "@/server/session";
import { generateAction, publishAction } from "./actions";

export const metadata = { title: "Results & report cards" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ term?: string; class?: string }> }) {
  const v = await requireSchool({ permission: "reports.view", feature: "report_cards" });
  const sp = await searchParams;
  const d = await tenant(v, async (tx) => {
    const terms = await listTerms(tx);
    const classes = await listClasses(tx);
    const termId = sp.term ?? (await currentTerm(tx))?.term.id ?? terms.at(-1)?.term.id;
    const classId = sp.class ?? classes[0]?.cls.id;
    let ct = null;
    let error: string | null = null;
    let stored: Awaited<ReturnType<typeof storedReports>> = [];
    if (termId && classId) {
      try {
        ct = await computeClassTerm(tx, termId, classId);
        stored = await storedReports(tx, termId, classId);
      } catch (e) {
        error = (e as Error).message;
      }
    }
    return { terms, classes, termId, classId, ct, error, stored };
  });
  const storedBy = new Map(d.stored.map((r) => [r.studentId, r]));
  const published = d.stored.filter((r) => r.status === "published").length;
  const incomplete = d.ct ? d.ct.students.filter((s) => Object.values(d.ct!.results.students[s.id].subjects).some((x) => !x.complete)).length : 0;
  const fields = { term: d.termId ?? "", class: d.classId ?? "" };
  const qs = `term=${d.termId}&class=${d.classId}`;
  const rules = d.ct?.scheme.rules;

  return (
    <>
      <PageHeader title="Results & report cards" subtitle="Results are calculated live from the marks entered. Generate report cards to store a snapshot, then publish them to parents." />
      <form className="mb-4 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[1fr_1fr_auto]">
        <select name="term" defaultValue={d.termId} className={inputClassName} aria-label="Term">
          {d.terms.map((t) => (
            <option key={t.term.id} value={t.term.id}>
              {t.year.name} · {t.term.name}
            </option>
          ))}
        </select>
        <select name="class" defaultValue={d.classId} className={inputClassName} aria-label="Class">
          {d.classes.map((c) => (
            <option key={c.cls.id} value={c.cls.id}>
              {classLabel(c.cls)}
            </option>
          ))}
        </select>
        <button className={buttonClass("secondary")}>Show</button>
      </form>
      {d.error && <Alert tone="red">{d.error}</Alert>}
      {d.ct && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Students" value={d.ct.students.length} hint={`${d.ct.subjects.length} subjects · ${d.ct.scheme.name}`} />
            <Stat label="Class average" value={d.ct.results.classAverage === null ? "—" : `${d.ct.results.classAverage}%`} />
            <Stat label="Report cards" value={`${d.stored.length}/${d.ct.students.length}`} hint={`${published} published to parents`} />
            <Stat label="Incomplete marks" value={incomplete} hint={incomplete ? "students with missing component marks" : "all marks entered"} />
          </div>
          <Card
            title="Report cards"
            actions={
              <>
                {v.permissions.has("reports.generate") && (
                  <ActionButton action={generateAction} fields={fields} variant="primary">
                    {d.stored.length ? "Regenerate all" : "Generate all"}
                  </ActionButton>
                )}
                {v.permissions.has("reports.publish") && d.stored.length > 0 && (
                  <ActionButton action={publishAction} fields={{ ...fields, publish: published === d.stored.length ? "0" : "1" }}>
                    {published === d.stored.length ? "Unpublish" : "Publish to parents"}
                  </ActionButton>
                )}
                {d.stored.length > 0 && (
                  <>
                    <a className={buttonClass("secondary", "sm")} href={`/api/reports/class?${qs}`}>
                      Download class PDF
                    </a>
                    <Link className={buttonClass("secondary", "sm")} href={`/app/reports/print?${qs}`}>
                      Print all
                    </Link>
                  </>
                )}
                {(v.permissions.has("remarks.class_teacher") || v.permissions.has("remarks.head")) && (
                  <Link className={buttonClass("secondary", "sm")} href={`/app/reports/remarks?${qs}`}>
                    Remarks & conduct
                  </Link>
                )}
              </>
            }
          >
            <p className="text-xs text-slate-500">
              Regenerate after changing marks, remarks or the template. Each report card keeps the exact data it was generated with, so past terms stay unchanged even if your grading rules change later.
            </p>
          </Card>
          <Card title="Broadsheet" padded={false}>
            <div className="overflow-x-auto">
              <table className="grid-table min-w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="sticky left-0 bg-slate-50 text-left">Student</th>
                    {d.ct.subjects.map((s) => (
                      <th key={s.id} title={s.name}>
                        {s.code}
                      </th>
                    ))}
                    <th>Total</th>
                    <th>Avg</th>
                    {rules?.aggregate.enabled && <th>Agg</th>}
                    {rules?.ranking.enabled && <th>Pos</th>}
                    {rules?.promotion.enabled && <th>Promotion</th>}
                    <th>Report</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.ct.students]
                    .sort((a, b) => (d.ct!.results.students[a.id].position ?? 999) - (d.ct!.results.students[b.id].position ?? 999))
                    .map((s) => {
                      const r = d.ct!.results.students[s.id];
                      const rep = storedBy.get(s.id);
                      return (
                        <tr key={s.id}>
                          <td className="sticky left-0 whitespace-nowrap bg-white font-medium">
                            {s.lastName}, {s.firstName}
                          </td>
                          {d.ct!.subjects.map((sub) => {
                            const x = r.subjects[sub.id];
                            return (
                              <td key={sub.id} className={cx("text-center tabular-nums", x.passed === false && "bg-red-50 text-red-700", !x.complete && x.total !== null && "italic")} title={`${sub.name}: ${x.total ?? "—"} (${x.grade ?? "—"})${x.complete ? "" : " · incomplete"}`}>
                                {x.total ?? "—"}
                              </td>
                            );
                          })}
                          <td className="text-center font-semibold tabular-nums">{r.totalScore ?? "—"}</td>
                          <td className="text-center font-semibold tabular-nums">{r.average ?? "—"}</td>
                          {rules?.aggregate.enabled && <td className="text-center tabular-nums">{r.aggregate ?? "—"}</td>}
                          {rules?.ranking.enabled && <td className="text-center">{ordinal(r.position)}</td>}
                          {rules?.promotion.enabled && <td>{d.ct!.termRecords.get(s.id)?.promotionOverride ?? r.promotion?.label ?? "—"}</td>}
                          <td className="text-center">
                            {rep ? (
                              <Link href={`/app/reports/card/${rep.id}`} className="font-medium text-brand">
                                View {rep.status === "published" ? <Badge tone="green">Pub</Badge> : null}
                              </Link>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            <p className="px-4 py-2 text-xs text-slate-500">Red = below pass mark. Italic = some component marks missing.</p>
          </Card>
        </div>
      )}
    </>
  );
}
