"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { computeSubjectTotal, gradeFor, type ComponentDef, type GradeBand, type SchemeRules } from "@/lib/grading";
import { allMutations, cachePut, enqueue, onResult, startSyncLoop } from "@/lib/offline/queue";
import { cx } from "@/components/ui";

type CellState = "synced" | "pending" | "error" | "conflict" | "invalid";
interface Cell {
  value: string;
  version: number | null;
  state: CellState;
  note?: string;
}

const key = (studentId: string, componentId: string, item: number) => `${studentId}:${componentId}:${item}`;

/**
 * Spreadsheet-style mark entry. Each cell saves to the device on change and
 * syncs in the background. "A" marks the learner absent (scores 0).
 * Enter moves down the column, like paper mark books.
 */
export function MarkSheet({
  termId,
  classId,
  subjectId,
  components,
  rules,
  bands,
  students,
  marks,
}: {
  termId: string;
  classId: string;
  subjectId: string;
  components: (ComponentDef & { category: string })[];
  rules: Pick<SchemeRules, "rounding" | "missingMarks">;
  bands: GradeBand[];
  students: { id: string; name: string; studentNo: string }[];
  marks: { studentId: string; componentId: string; itemNo: number; score: number | null; isAbsent: boolean; version: number }[];
}) {
  const sheetKey = `sheet:${termId}:${classId}:${subjectId}`;
  const [cells, setCells] = useState<Record<string, Cell>>(() => {
    const c: Record<string, Cell> = {};
    for (const m of marks) c[key(m.studentId, m.componentId, m.itemNo)] = { value: m.isAbsent ? "A" : m.score === null ? "" : String(m.score), version: m.version, state: "synced" };
    return c;
  });
  const cellsRef = useRef(cells);
  useEffect(() => {
    cellsRef.current = cells;
  }, [cells]);
  const columns = useMemo(() => components.flatMap((c) => Array.from({ length: c.itemCount }, (_, i) => ({ comp: c, item: i + 1 }))), [components]);

  useEffect(() => {
    startSyncLoop();
    void (async () => {
      // re-apply edits that are still queued on this device
      const q = await allMutations();
      const updates: Record<string, Cell> = {};
      for (const m of q) {
        const p = m.payload as { termId: string; subjectId: string; studentId: string; componentId: string; itemNo: number; score: number | null; isAbsent: boolean };
        if (m.kind !== "mark" || p.termId !== termId || p.subjectId !== subjectId) continue;
        updates[key(p.studentId, p.componentId, p.itemNo)] = {
          value: p.isAbsent ? "A" : p.score === null ? "" : String(p.score),
          version: cellsRef.current[key(p.studentId, p.componentId, p.itemNo)]?.version ?? null,
          state: m.status === "error" ? "error" : m.status === "conflict" ? "conflict" : "pending",
          note: m.error,
        };
      }
      if (Object.keys(updates).length) setCells((c) => ({ ...c, ...updates }));
    })();
    const off = onResult((m, r) => {
      if (m.kind !== "mark") return;
      const p = m.payload as { termId: string; subjectId: string; studentId: string; componentId: string; itemNo: number };
      if (p.termId !== termId || p.subjectId !== subjectId) return;
      const k = key(p.studentId, p.componentId, p.itemNo);
      setCells((c) => {
        const cur = c[k];
        if (!cur) return c;
        if (r.outcome === "saved") return { ...c, [k]: { ...cur, version: r.version ?? cur.version, state: "synced", note: undefined } };
        if (r.outcome === "conflict") {
          const sv = r.serverValue as { score: number | null; isAbsent: boolean };
          return { ...c, [k]: { value: sv.isAbsent ? "A" : sv.score === null ? "" : String(sv.score), version: r.version ?? cur.version, state: "conflict", note: "Another user saved a newer mark; theirs was kept." } };
        }
        return { ...c, [k]: { ...cur, state: "error", note: r.error } };
      });
    });
    return off;
  }, [termId, subjectId]);

  useEffect(() => {
    void cachePut(sheetKey, cells);
  }, [cells, sheetKey]);

  async function commit(studentId: string, comp: ComponentDef, item: number, raw: string) {
    const k = key(studentId, comp.id, item);
    const prev = cellsRef.current[k];
    const v = raw.trim().toUpperCase();
    if ((prev?.value ?? "") === v && prev?.state !== "invalid") return;
    const isAbsent = v === "A";
    const score = v === "" || isAbsent ? null : Number(v);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > comp.maxScore)) {
      setCells((c) => ({ ...c, [k]: { value: v, version: prev?.version ?? null, state: "invalid", note: `0–${comp.maxScore}` } }));
      return;
    }
    setCells((c) => ({ ...c, [k]: { value: v, version: prev?.version ?? null, state: "pending" } }));
    await enqueue("mark", `mark:${termId}:${subjectId}:${k}`, {
      termId,
      classId,
      subjectId,
      studentId,
      componentId: comp.id,
      itemNo: item,
      score,
      isAbsent,
      baseVersion: prev?.version ?? null,
      clientUpdatedAt: new Date().toISOString(),
    });
  }

  function totals(studentId: string) {
    const scores: Record<string, (number | null)[]> = {};
    for (const { comp, item } of columns) {
      const c = cells[key(studentId, comp.id, item)];
      if (!c || c.value === "" || c.state === "invalid") continue;
      (scores[comp.id] ??= [])[item - 1] = c.value === "A" ? 0 : Number(c.value);
    }
    const r = computeSubjectTotal(components, scores, rules);
    return { total: r.total, grade: gradeFor(r.total, bands) };
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) {
    const move = (r: number, c: number) => {
      const el = document.querySelector<HTMLInputElement>(`[data-cell="${r}-${c}"]`);
      if (el) {
        e.preventDefault();
        el.focus();
        el.select();
      }
    };
    if (e.key === "Enter" || e.key === "ArrowDown") move(row + 1, col);
    else if (e.key === "ArrowUp") move(row - 1, col);
  }

  const counts = Object.values(cells).reduce((a, c) => ({ ...a, [c.state]: (a[c.state] ?? 0) + 1 }), {} as Record<string, number>);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 text-xs text-slate-600">
        <span>
          <span className="mr-1 inline-block h-3 w-3 rounded-sm border-2 border-emerald-400 align-middle" /> synced
        </span>
        <span>
          <span className="mr-1 inline-block h-3 w-3 rounded-sm border-2 border-amber-400 align-middle" /> saved on device, waiting to sync ({counts.pending ?? 0})
        </span>
        <span>
          <span className="mr-1 inline-block h-3 w-3 rounded-sm border-2 border-red-500 align-middle" /> error / invalid ({(counts.error ?? 0) + (counts.invalid ?? 0)})
        </span>
        <span>Type A for absent. Enter moves down.</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="grid-table min-w-full text-sm">
          <thead className="bg-slate-50 text-xs">
            <tr>
              <th rowSpan={2} className="sticky left-0 z-10 bg-slate-50 text-left">
                Student
              </th>
              {components.map((c) => (
                <th key={c.id} colSpan={c.itemCount} className="text-center">
                  {c.name}
                  <div className="font-normal text-slate-500">
                    {c.weight}% · out of {c.maxScore}
                    {c.itemCount > 1 && ` · ${c.aggregation === "best" ? `best ${c.bestOf}` : c.aggregation}`}
                  </div>
                </th>
              ))}
              <th rowSpan={2} className="text-center">
                Total
              </th>
              <th rowSpan={2} className="text-center">
                Grade
              </th>
            </tr>
            <tr>
              {columns.map(({ comp, item }) => (
                <th key={`${comp.id}-${item}`} className="text-center font-normal">
                  {comp.itemCount > 1 ? `${comp.shortName}${item}` : comp.shortName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((s, row) => {
              const t = totals(s.id);
              return (
                <tr key={s.id}>
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-white">
                    <div className="font-medium">{s.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{s.studentNo}</div>
                  </td>
                  {columns.map(({ comp, item }, col) => {
                    const k = key(s.id, comp.id, item);
                    const c = cells[k];
                    return (
                      <td key={k} className="p-0.5">
                        <input
                          data-cell={`${row}-${col}`}
                          defaultValue={c?.value ?? ""}
                          key={`${k}-${c?.state === "conflict" ? c.value : "x"}`}
                          inputMode="decimal"
                          aria-label={`${s.name} ${comp.name} ${item}`}
                          title={c?.note}
                          onBlur={(e) => void commit(s.id, comp, item, e.target.value)}
                          onKeyDown={(e) => onKeyDown(e, row, col)}
                          className={cx(
                            "w-14 rounded border-2 px-1 py-1 text-center tabular-nums outline-none focus:ring-2 focus:ring-brand/30",
                            !c && "border-slate-200",
                            c?.state === "synced" && "border-emerald-300",
                            c?.state === "pending" && "border-amber-400 bg-amber-50",
                            (c?.state === "error" || c?.state === "invalid") && "border-red-500 bg-red-50",
                            c?.state === "conflict" && "border-orange-500 bg-orange-50",
                          )}
                        />
                      </td>
                    );
                  })}
                  <td className="text-center font-semibold tabular-nums">{t.total ?? "—"}</td>
                  <td className="text-center font-semibold">{t.grade?.grade ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
