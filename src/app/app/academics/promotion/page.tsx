import { ActionForm, SubmitButton, inputClassName } from "@/components/form";
import { Alert, Card, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, currentTerm, listClasses, listTerms } from "@/server/services/academics";
import { computeClassTerm } from "@/server/services/reports";
import { fullName } from "@/server/services/students";
import { requireSchool } from "@/server/session";
import { promoteAction } from "../actions";

export const metadata = { title: "End-of-year promotion" };

export default async function Promotion({ searchParams }: { searchParams: Promise<{ class?: string; term?: string }> }) {
  const v = await requireSchool({ permission: "students.manage" });
  const sp = await searchParams;
  const d = await tenant(v, async (tx) => {
    const classes = await listClasses(tx);
    const terms = await listTerms(tx);
    const cur = await currentTerm(tx);
    const termId = sp.term ?? cur?.term.id;
    let ct = null;
    let error: string | null = null;
    if (sp.class && termId) {
      try {
        ct = await computeClassTerm(tx, termId, sp.class);
      } catch (e) {
        error = (e as Error).message;
      }
    }
    return { classes, terms, termId, ct, error, cur };
  });
  const cls = d.classes.find((c) => c.cls.id === sp.class);
  const next = cls?.cls.nextClassId ? d.classes.find((c) => c.cls.id === cls.cls.nextClassId) : null;
  return (
    <>
      <PageHeader title="End-of-year promotion" subtitle="Move a class up using the promotion decisions from its results. Every move is kept in each student's academic history." back={{ href: "/app/academics", label: "Academics" }} />
      <form className="mb-4 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[1fr_1fr_auto]">
        <select name="class" defaultValue={sp.class ?? ""} className={inputClassName} aria-label="Class" required>
          <option value="">Choose class…</option>
          {d.classes.map((c) => (
            <option key={c.cls.id} value={c.cls.id}>
              {classLabel(c.cls)}
            </option>
          ))}
        </select>
        <select name="term" defaultValue={d.termId ?? ""} className={inputClassName} aria-label="Results from term">
          {d.terms.map((t) => (
            <option key={t.term.id} value={t.term.id}>
              Results from {t.year.name} {t.term.name}
            </option>
          ))}
        </select>
        <button className={buttonClass("secondary")}>Load</button>
      </form>
      {d.error && <Alert tone="red">{d.error}</Alert>}
      {d.ct && cls && (
        <Card title={`${classLabel(cls.cls)} → ${next ? classLabel(next.cls) : "graduation"}`}>
          <ActionForm action={promoteAction}>
            <input type="hidden" name="toClassId" value={next?.cls.id ?? ""} />
            <input type="hidden" name="yearId" value={d.cur?.year.id ?? ""} />
            <Table>
              <thead>
                <tr>
                  <Th>Student</Th>
                  <Th>Average</Th>
                  <Th>Computed decision</Th>
                  <Th>Action</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.ct.students.map((s) => {
                  const r = d.ct!.results.students[s.id];
                  const override = d.ct!.termRecords.get(s.id)?.promotionOverride;
                  const repeat = override ? !override.toLowerCase().startsWith("promot") : r.promotion?.decision === "repeat";
                  const def = !next ? "graduate" : repeat ? "repeat" : "promote";
                  return (
                    <tr key={s.id}>
                      <Td>
                        <input type="hidden" name="studentId" value={s.id} />
                        {fullName(s)}
                      </Td>
                      <Td className="tabular-nums">{r.average ?? "—"}</Td>
                      <Td>{override ?? r.promotion?.label ?? "—"}</Td>
                      <Td>
                        <select name={`action_${s.id}`} defaultValue={def} className="rounded-lg border border-slate-300 px-2 py-1 text-sm" aria-label={`Action for ${fullName(s)}`}>
                          <option value="">Leave as is</option>
                          {next && <option value="promote">Promote to {classLabel(next.cls)}</option>}
                          <option value="repeat">Repeat {classLabel(cls.cls)}</option>
                          <option value="graduate">Graduate</option>
                        </select>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="mt-4">
              <SubmitButton>Apply promotion</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
