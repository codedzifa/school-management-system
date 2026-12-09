"use client";

import { useState } from "react";
import { ActionForm, Checkbox, SubmitButton, inputClassName } from "@/components/form";
import { Alert, Button, Card } from "@/components/ui";
import { normalizeRules, validateComponents, type SchemeRules } from "@/lib/grading";
import type { ActionState } from "@/server/actions-util";

interface Comp {
  id?: string;
  name: string;
  shortName: string;
  category: string;
  weight: number;
  maxScore: number;
  itemCount: number;
  aggregation: "average" | "sum" | "best";
  bestOf: number | null;
}

export function SchemeEditor({
  action,
  initial,
  scales,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  initial: { name: string; gradingScaleId: string | null; rules: unknown; components: Comp[] };
  scales: { id: string; name: string }[];
}) {
  const [name, setName] = useState(initial.name);
  const [scaleId, setScaleId] = useState(initial.gradingScaleId ?? scales[0]?.id ?? "");
  const [rules, setRules] = useState<SchemeRules>(normalizeRules(initial.rules));
  const [comps, setComps] = useState<Comp[]>(initial.components);
  const problems = validateComponents(comps);
  const total = comps.reduce((s, c) => s + Number(c.weight || 0), 0);
  const upd = (i: number, patch: Partial<Comp>) => setComps((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const setR = <K extends keyof SchemeRules>(k: K, v: SchemeRules[K]) => setRules((r) => ({ ...r, [k]: v }));
  const payload = JSON.stringify({ name, gradingScaleId: scaleId || null, rules, components: comps });
  const num = (v: string) => (v === "" ? 0 : Number(v));

  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="payload" value={payload} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-700">
            Scheme name
            <input className={inputClassName + " mt-1"} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Grading scale
            <select className={inputClassName + " mt-1"} value={scaleId} onChange={(e) => setScaleId(e.target.value)}>
              {scales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <Card title="Assessment components" actions={<span className={total === 100 ? "text-sm text-emerald-700" : "text-sm font-semibold text-red-600"}>Total weight: {total}%</span>}>
        <div className="space-y-2">
          {comps.map((c, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-slate-100 p-2 sm:grid-cols-[2fr_0.7fr_1.2fr_0.8fr_0.8fr_0.7fr_1.1fr_0.7fr_auto]">
              <input aria-label="Component name" className={inputClassName} value={c.name} placeholder="e.g. Class tests" onChange={(e) => upd(i, { name: e.target.value })} />
              <input aria-label="Short name" className={inputClassName} value={c.shortName} placeholder="CT" onChange={(e) => upd(i, { shortName: e.target.value })} />
              <select aria-label="Category" className={inputClassName} value={c.category} onChange={(e) => upd(i, { category: e.target.value })}>
                <option value="continuous">Continuous / class score</option>
                <option value="exam">Examination</option>
                <option value="project">Project</option>
                <option value="practical">Practical</option>
                <option value="other">Other</option>
              </select>
              <label className="text-[11px] text-slate-500">
                Weight %
                <input aria-label="Weight" type="number" className={inputClassName} value={c.weight} onChange={(e) => upd(i, { weight: num(e.target.value) })} />
              </label>
              <label className="text-[11px] text-slate-500">
                Out of
                <input aria-label="Maximum mark" type="number" className={inputClassName} value={c.maxScore} onChange={(e) => upd(i, { maxScore: num(e.target.value) })} />
              </label>
              <label className="text-[11px] text-slate-500">
                Items
                <input aria-label="Items" type="number" min={1} className={inputClassName} value={c.itemCount} onChange={(e) => upd(i, { itemCount: Math.max(1, num(e.target.value)) })} />
              </label>
              <label className="text-[11px] text-slate-500">
                Combine items
                <select aria-label="Aggregation" className={inputClassName} value={c.aggregation} onChange={(e) => upd(i, { aggregation: e.target.value as Comp["aggregation"], bestOf: e.target.value === "best" ? (c.bestOf ?? Math.max(1, c.itemCount - 1)) : null })} disabled={c.itemCount === 1}>
                  <option value="average">Average</option>
                  <option value="sum">Sum</option>
                  <option value="best">Best of</option>
                </select>
              </label>
              <label className="text-[11px] text-slate-500">
                Best
                <input aria-label="Best of" type="number" className={inputClassName} value={c.bestOf ?? ""} disabled={c.aggregation !== "best"} onChange={(e) => upd(i, { bestOf: num(e.target.value) })} />
              </label>
              <Button type="button" variant="ghost" size="sm" onClick={() => setComps((cs) => cs.filter((_, j) => j !== i))} aria-label="Remove component">
                Remove
              </Button>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm" onClick={() => setComps((cs) => [...cs, { name: "", shortName: "", category: "continuous", weight: 0, maxScore: 100, itemCount: 1, aggregation: "average", bestOf: null }])}>
            Add component
          </Button>
          <p className="text-xs text-slate-500">Each component&apos;s score is converted to its weight, e.g. 15/20 in a 30% component contributes 22.5. Components with marks already entered cannot be removed.</p>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Calculation">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-700">
              Pass mark (subject total)
              <input type="number" className={inputClassName + " mt-1"} value={rules.passMark} onChange={(e) => setR("passMark", num(e.target.value))} />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Missing marks
              <select className={inputClassName + " mt-1"} value={rules.missingMarks} onChange={(e) => setR("missingMarks", e.target.value as SchemeRules["missingMarks"])}>
                <option value="zero">Count as zero</option>
                <option value="exclude">Ignore and re-weight</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Rounding
              <select className={inputClassName + " mt-1"} value={rules.rounding.mode} onChange={(e) => setR("rounding", { ...rules.rounding, mode: e.target.value as SchemeRules["rounding"]["mode"] })}>
                <option value="round">Round half up</option>
                <option value="floor">Round down</option>
                <option value="ceil">Round up</option>
                <option value="none">No rounding</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Decimal places
              <input type="number" min={0} max={2} className={inputClassName + " mt-1"} value={rules.rounding.decimals} onChange={(e) => setR("rounding", { ...rules.rounding, decimals: num(e.target.value) })} />
            </label>
          </div>
        </Card>
        <Card title="Positions">
          <div className="space-y-3">
            <Checkbox label="Show class positions" checked={rules.ranking.enabled} onChange={(e) => setR("ranking", { ...rules.ranking, enabled: e.target.checked })} />
            <Checkbox label="Show subject positions" checked={rules.ranking.subjectPositions} onChange={(e) => setR("ranking", { ...rules.ranking, subjectPositions: e.target.checked })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700">
                Rank by
                <select className={inputClassName + " mt-1"} value={rules.ranking.basis} onChange={(e) => setR("ranking", { ...rules.ranking, basis: e.target.value as SchemeRules["ranking"]["basis"] })}>
                  <option value="average">Average score</option>
                  <option value="total">Total score</option>
                  <option value="aggregate">Aggregate (lower is better)</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-700">
                Ties
                <select className={inputClassName + " mt-1"} value={rules.ranking.method} onChange={(e) => setR("ranking", { ...rules.ranking, method: e.target.value as SchemeRules["ranking"]["method"] })}>
                  <option value="competition">1, 2, 2, 4</option>
                  <option value="dense">1, 2, 2, 3</option>
                </select>
              </label>
            </div>
          </div>
        </Card>
        <Card title="Aggregate (e.g. BECE best six)">
          <div className="space-y-3">
            <Checkbox label="Calculate an aggregate of grade points" checked={rules.aggregate.enabled} onChange={(e) => setR("aggregate", { ...rules.aggregate, enabled: e.target.checked })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700">
                Number of subjects
                <input type="number" className={inputClassName + " mt-1"} value={rules.aggregate.count} onChange={(e) => setR("aggregate", { ...rules.aggregate, count: num(e.target.value) })} />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Always include (subject codes)
                <input className={inputClassName + " mt-1"} value={rules.aggregate.requiredSubjectCodes.join(", ")} placeholder="ENG, MATH, SCI, SOC" onChange={(e) => setR("aggregate", { ...rules.aggregate, requiredSubjectCodes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
              </label>
            </div>
          </div>
        </Card>
        <Card title="Promotion">
          <div className="space-y-3">
            <Checkbox label="Show a promotion decision" checked={rules.promotion.enabled} onChange={(e) => setR("promotion", { ...rules.promotion, enabled: e.target.checked })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700">
                Minimum average
                <input type="number" className={inputClassName + " mt-1"} value={rules.promotion.minAverage} onChange={(e) => setR("promotion", { ...rules.promotion, minAverage: num(e.target.value) })} />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Max failed subjects (blank = any)
                <input type="number" className={inputClassName + " mt-1"} value={rules.promotion.maxFailedSubjects ?? ""} onChange={(e) => setR("promotion", { ...rules.promotion, maxFailedSubjects: e.target.value === "" ? null : num(e.target.value) })} />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Must pass (subject codes)
                <input className={inputClassName + " mt-1"} value={rules.promotion.mustPassSubjectCodes.join(", ")} onChange={(e) => setR("promotion", { ...rules.promotion, mustPassSubjectCodes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Probation margin (points below minimum)
                <input type="number" className={inputClassName + " mt-1"} value={rules.promotion.probationMargin} onChange={(e) => setR("promotion", { ...rules.promotion, probationMargin: num(e.target.value) })} />
              </label>
              {(["promoted", "repeat", "probation"] as const).map((k) => (
                <label key={k} className="text-xs font-medium text-slate-700">
                  Wording: {k}
                  <input className={inputClassName + " mt-1"} value={rules.promotion.labels[k]} onChange={(e) => setR("promotion", { ...rules.promotion, labels: { ...rules.promotion.labels, [k]: e.target.value } })} />
                </label>
              ))}
            </div>
          </div>
        </Card>
      </div>
      {problems.length > 0 && <Alert tone="amber">{problems.join(" ")}</Alert>}
      <SubmitButton disabled={problems.length > 0}>Save scheme</SubmitButton>
    </ActionForm>
  );
}
