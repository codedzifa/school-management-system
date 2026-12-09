import Link from "next/link";
import { asc } from "drizzle-orm";
import { schema } from "@/db";
import { Alert, Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { normalizeRules } from "@/lib/grading";
import { tenant } from "@/server/actions-util";
import { scaleBands, schemeComponents } from "@/server/services/assessment";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Assessment setup" };

export default async function AssessmentPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const v = await requireSchool({ permission: "assessment.configure", feature: "assessment" });
  const sp = await searchParams;
  const d = await tenant(v, async (tx) => {
    const schemes = await tx.select().from(schema.assessmentSchemes).orderBy(asc(schema.assessmentSchemes.name));
    const scales = await tx.select().from(schema.gradingScales).orderBy(asc(schema.gradingScales.name));
    const levels = await tx.select().from(schema.levels);
    return {
      schemes: await Promise.all(schemes.map(async (s) => ({ s, comps: await schemeComponents(tx, s.id), levels: levels.filter((l) => l.assessmentSchemeId === s.id) }))),
      scales: await Promise.all(scales.map(async (s) => ({ s, bands: await scaleBands(tx, s.id) }))),
    };
  });
  return (
    <>
      <PageHeader title="Assessment setup" subtitle="Your school's assessment components, weightings, grading scales, ranking and promotion rules. Teachers enter marks; only authorised staff change these." />
      {sp.saved && (
        <div className="mb-4">
          <Alert tone="green">Saved. Results use the new rules the next time they are computed; reports already generated keep the rules they were generated with until you regenerate them.</Alert>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Assessment schemes</h2>
            <LinkButton size="sm" href="/app/assessment/scheme/new">
              New scheme
            </LinkButton>
          </div>
          {d.schemes.map(({ s, comps, levels }) => {
            const r = normalizeRules(s.rules);
            return (
              <Card key={s.id} title={s.name} actions={<Link className="text-sm font-medium text-brand" href={`/app/assessment/scheme/${s.id}`}>Edit</Link>}>
                <div className="mb-2 flex flex-wrap gap-1">{levels.length ? levels.map((l) => <Badge key={l.id} tone="brand">{l.name}</Badge>) : <Badge tone="amber">Not used by any level</Badge>}</div>
                <ul className="space-y-1 text-sm">
                  {comps.map((c) => (
                    <li key={c.id} className="flex justify-between">
                      <span>
                        {c.name} <span className="text-xs text-slate-500">({c.itemCount > 1 ? `${c.itemCount} items, ${c.aggregation === "best" ? `best ${c.bestOf}` : c.aggregation}, ` : ""}out of {c.maxScore})</span>
                      </span>
                      <b className="tabular-nums">{c.weight}%</b>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">
                  Pass mark {r.passMark} · Rounding {r.rounding.mode} ({r.rounding.decimals} dp) · Positions {r.ranking.enabled ? `by ${r.ranking.basis}` : "off"}
                  {r.aggregate.enabled && ` · Aggregate best ${r.aggregate.count}`} · Promotion {r.promotion.enabled ? `≥ ${r.promotion.minAverage} average` : "off"}
                </p>
              </Card>
            );
          })}
        </section>
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Grading scales</h2>
            <LinkButton size="sm" href="/app/assessment/scale/new">
              New scale
            </LinkButton>
          </div>
          {d.scales.map(({ s, bands }) => (
            <Card key={s.id} title={s.name} actions={<Link className="text-sm font-medium text-brand" href={`/app/assessment/scale/${s.id}`}>Edit</Link>}>
              <table className="w-full text-sm">
                <tbody>
                  {bands.map((b) => (
                    <tr key={b.grade} className="border-b border-slate-50 last:border-0">
                      <td className="w-12 py-1 font-semibold">{b.grade}</td>
                      <td className="tabular-nums text-slate-600">
                        {b.minScore} – {b.maxScore}
                      </td>
                      <td>{b.description}</td>
                      <td className="text-right text-xs text-slate-500">{b.point !== null && `${b.point} pt`}</td>
                      <td className="text-right">{!b.isPass && <Badge tone="red">Fail</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </section>
      </div>
    </>
  );
}
