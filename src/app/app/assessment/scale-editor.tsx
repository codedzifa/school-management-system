"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, inputClassName } from "@/components/form";
import { Alert, Button, Card } from "@/components/ui";
import { validateBands, type GradeBand } from "@/lib/grading";
import type { ActionState } from "@/server/actions-util";

export function ScaleEditor({ action, initial }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; initial: { name: string; bands: GradeBand[] } }) {
  const [name, setName] = useState(initial.name);
  const [bands, setBands] = useState<GradeBand[]>(initial.bands);
  const upd = (i: number, p: Partial<GradeBand>) => setBands((b) => b.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const problems = validateBands(bands);
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify({ name, bands })} />
      <Card>
        <label className="block max-w-md text-xs font-medium text-slate-700">
          Scale name
          <input className={inputClassName + " mt-1"} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
      </Card>
      <Card title="Grade bands">
        <div className="space-y-2">
          <div className="hidden grid-cols-[0.6fr_0.8fr_0.8fr_0.7fr_2fr_0.8fr_auto] gap-2 text-[11px] font-medium text-slate-500 sm:grid">
            <span>Grade</span>
            <span>From</span>
            <span>To</span>
            <span>Points</span>
            <span>Description / remark</span>
            <span>Pass?</span>
            <span />
          </div>
          {bands.map((b, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[0.6fr_0.8fr_0.8fr_0.7fr_2fr_0.8fr_auto]">
              <input aria-label="Grade" className={inputClassName} value={b.grade} onChange={(e) => upd(i, { grade: e.target.value })} />
              <input aria-label="From" type="number" step="0.01" className={inputClassName} value={b.minScore} onChange={(e) => upd(i, { minScore: Number(e.target.value) })} />
              <input aria-label="To" type="number" step="0.01" className={inputClassName} value={b.maxScore} onChange={(e) => upd(i, { maxScore: Number(e.target.value) })} />
              <input aria-label="Points" type="number" className={inputClassName} value={b.point ?? ""} onChange={(e) => upd(i, { point: e.target.value === "" ? null : Number(e.target.value) })} />
              <input aria-label="Description" className={inputClassName} value={b.description ?? ""} onChange={(e) => upd(i, { description: e.target.value })} />
              <select aria-label="Pass" className={inputClassName} value={b.isPass ? "1" : "0"} onChange={(e) => upd(i, { isPass: e.target.value === "1" })}>
                <option value="1">Pass</option>
                <option value="0">Fail</option>
              </select>
              <Button type="button" variant="ghost" size="sm" onClick={() => setBands((x) => x.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="secondary" onClick={() => setBands((x) => [...x, { grade: "", minScore: 0, maxScore: 0, point: null, description: "", isPass: true }])}>
            Add band
          </Button>
          <p className="text-xs text-slate-500">A score belongs to the band with the highest &quot;From&quot; value it reaches, so decimals between bands (e.g. 79.5) are handled.</p>
        </div>
      </Card>
      {problems.length > 0 && <Alert tone="amber">{problems.join(" ")}</Alert>}
      <SubmitButton disabled={problems.length > 0}>Save scale</SubmitButton>
    </ActionForm>
  );
}
