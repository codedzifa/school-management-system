import Link from "next/link";
import { Card, EmptyState, PageHeader, cx } from "@/components/ui";
import { inputClassName } from "@/components/form";
import { tenant } from "@/server/actions-util";
import { classLabel, currentTerm, listTerms } from "@/server/services/academics";
import { markableAssignments } from "@/server/services/assessment";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Marks entry" };

export default async function MarksPage({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const v = await requireSchool({ anyOf: ["marks.enter", "marks.manage"], feature: "assessment" });
  const sp = await searchParams;
  const d = await tenant(v, async (tx, actor) => ({ assignments: await markableAssignments(tx, actor), terms: await listTerms(tx), current: await currentTerm(tx) }));
  const termId = sp.term ?? d.current?.term.id ?? d.terms.at(-1)?.term.id;
  const byClass = new Map<string, { label: string; items: typeof d.assignments }>();
  for (const a of d.assignments) {
    const e = byClass.get(a.cls.id) ?? { label: classLabel(a.cls), items: [] };
    e.items.push(a);
    byClass.set(a.cls.id, e);
  }
  return (
    <>
      <PageHeader title="Marks entry" subtitle="Choose a class and subject. Marks can be entered offline and sync automatically." />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium text-slate-700">
          {v.school.settings.termLabel}
          <select name="term" defaultValue={termId} className={cx(inputClassName, "mt-1")}>
            {d.terms.map((t) => (
              <option key={t.term.id} value={t.term.id}>
                {t.year.name} · {t.term.name}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">Change</button>
      </form>
      {!d.assignments.length ? (
        <EmptyState title="No subjects assigned to you">An administrator assigns subject teachers under Classes, subjects &amp; terms.</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[...byClass.entries()].map(([cid, c]) => (
            <Card key={cid} title={c.label}>
              <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {c.items.map((a) => (
                  <li key={a.cs.id}>
                    <Link href={`/app/marks/sheet?term=${termId}&class=${a.cls.id}&subject=${a.subject.id}`} className="block rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 hover:text-brand">
                      {a.subject.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
