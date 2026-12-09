"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cacheGet, cachePut, allMutations, enqueue, onResult, startSyncLoop } from "@/lib/offline/queue";
import type { AttendanceCode } from "@/lib/school-settings";
import { Badge, buttonClass, cx } from "@/components/ui";

type SyncState = "synced" | "local" | "pending" | "error" | "conflict" | "none";
interface Row {
  studentId: string;
  studentNo: string;
  name: string;
  gender: string;
  status: string | null;
  remark: string | null;
  version: number | null;
  sync: SyncState;
  note?: string;
}

const SYNC_LABEL: Record<SyncState, { text: string; tone: "green" | "amber" | "blue" | "red" | "gray" }> = {
  synced: { text: "Synced", tone: "green" },
  local: { text: "Saved on device", tone: "blue" },
  pending: { text: "Waiting to sync", tone: "amber" },
  error: { text: "Sync error", tone: "red" },
  conflict: { text: "Changed by someone else", tone: "amber" },
  none: { text: "", tone: "gray" },
};

/**
 * Offline-capable class register. Marks are saved to the device first and
 * synced in the background; each row shows where its data is.
 */
export function Register({ classId, className, initialDate, initialRows, codes, today }: { classId: string; className: string; initialDate: string; initialRows: Omit<Row, "sync">[]; codes: AttendanceCode[]; today: string }) {
  const [date, setDate] = useState(initialDate);
  const [rows, setRows] = useState<Row[]>(() => initialRows.map((r) => ({ ...r, sync: r.status ? "synced" : "none" })));
  const [source, setSource] = useState<"server" | "device">("server");
  const [loading, setLoading] = useState(false);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const persist = useCallback(
    (d: string, rs: Row[]) => {
      void cachePut(`reg:${classId}:${d}`, rs);
      void cachePut(`roster:${classId}`, rs.map((r) => ({ studentId: r.studentId, studentNo: r.studentNo, name: r.name, gender: r.gender })));
    },
    [classId],
  );

  /** Overlay unsynced local edits from the queue (survives reloads and offline restarts). */
  const overlayQueued = useCallback(async (d: string, rs: Row[]) => {
    const q = await allMutations();
    return rs.map((r) => {
      const m = q.find((x) => x.recordKey === `att:${r.studentId}:${d}`);
      if (!m) return r;
      const p = m.payload as { status: string; remark: string | null };
      return { ...r, status: p.status, remark: p.remark, sync: (m.status === "error" ? "error" : m.status === "conflict" ? "conflict" : "pending") as SyncState, note: m.error };
    });
  }, []);

  const load = useCallback(
    async (d: string, initial?: Row[]) => {
      setLoading(true);
      let rs: Row[] | null = initial ?? null;
      if (!rs) {
        try {
          const res = await fetch(`/api/offline/register?classId=${classId}&date=${d}`);
          if (!res.ok) throw new Error(String(res.status));
          const j = await res.json();
          rs = (j.rows as Omit<Row, "sync">[]).map((r) => ({ ...r, sync: r.status ? "synced" : "none" }));
          setSource("server");
        } catch {
          // Offline: use this date's saved register, or the class roster with blank marks.
          const saved = await cacheGet<Row[]>(`reg:${classId}:${d}`);
          const roster = await cacheGet<Omit<Row, "sync" | "status" | "remark" | "version">[]>(`roster:${classId}`);
          rs = saved?.value ?? roster?.value.map((r) => ({ ...r, status: null, remark: null, version: null, sync: "none" as SyncState })) ?? [];
          setSource("device");
        }
      }
      rs = await overlayQueued(d, rs);
      setRows(rs);
      persist(d, rs);
      setLoading(false);
    },
    [classId, overlayQueued, persist],
  );

  useEffect(() => {
    startSyncLoop();
    void load(initialDate, rowsRef.current);
    return onResult((m, r) => {
      if (m.kind !== "attendance") return;
      const p = m.payload as { studentId: string; date: string; status: string; remark: string | null };
      setRows((prev) => {
        if (p.date !== dateRef.current) return prev;
        const next = prev.map((row) => {
          if (row.studentId !== p.studentId) return row;
          if (r.outcome === "saved") return { ...row, version: r.version ?? row.version, sync: "synced" as SyncState, note: undefined };
          if (r.outcome === "conflict") {
            const sv = r.serverValue as { status: string; remark: string | null };
            return { ...row, status: sv.status, remark: sv.remark, version: r.version ?? row.version, sync: "conflict" as SyncState, note: `Kept the newer entry "${sv.status}" made by another user.` };
          }
          return { ...row, sync: "error" as SyncState, note: r.error };
        });
        persist(p.date, next);
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeDate(d: string) {
    if (!d || d > today) return;
    setDate(d);
    const url = new URL(window.location.href);
    url.searchParams.set("date", d);
    window.history.replaceState(null, "", url);
    await load(d);
  }

  async function mark(studentId: string, status: string) {
    const row = rowsRef.current.find((r) => r.studentId === studentId)!;
    const next = rowsRef.current.map((r) => (r.studentId === studentId ? { ...r, status, sync: "local" as SyncState, note: undefined } : r));
    setRows(next);
    persist(date, next);
    await enqueue("attendance", `att:${studentId}:${date}`, { studentId, classId, date, status, remark: row.remark, baseVersion: row.version, clientUpdatedAt: new Date().toISOString() });
    setRows((prev) => prev.map((r) => (r.studentId === studentId && r.sync === "local" ? { ...r, sync: "pending" } : r)));
  }

  async function markAllUnmarked(code: string) {
    for (const r of rowsRef.current) if (!r.status) await mark(r.studentId, code);
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) if (r.status) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);
  const unmarked = rows.filter((r) => !r.status).length;
  const defaultPresent = codes.find((c) => c.countsPresent)?.code ?? codes[0].code;

  return (
    <div className="space-y-4" data-testid="register">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-700">
            Date
            <input type="date" value={date} max={today} onChange={(e) => void changeDate(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <div className="flex flex-wrap gap-2 pb-1 text-sm">
            {codes.map((c) => (
              <span key={c.code} className="rounded-md bg-slate-50 px-2 py-1">
                <b style={{ color: c.color }}>{c.label}</b> {counts[c.code] ?? 0}
              </span>
            ))}
            <span className="rounded-md bg-slate-50 px-2 py-1 text-slate-500">Not marked {unmarked}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {source === "device" && <Badge tone="blue">Offline copy</Badge>}
          {loading && <span className="text-xs text-slate-500">Loading…</span>}
          <button type="button" className={buttonClass("secondary", "sm")} disabled={!unmarked} onClick={() => void markAllUnmarked(defaultPresent)}>
            Mark all unmarked {codes.find((c) => c.code === defaultPresent)?.label.toLowerCase()}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-2 text-sm font-semibold">
          {className} · {new Date(date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </div>
        <ul className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <li key={r.studentId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-testid={`row-${r.studentNo}`}>
              <div className="min-w-0">
                <div className="text-sm font-medium">
                  <span className="mr-2 inline-block w-6 text-right tabular-nums text-slate-400">{i + 1}.</span>
                  {r.name}
                </div>
                <div className="ml-8 flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono">{r.studentNo}</span>
                  {r.sync !== "none" && <Badge tone={SYNC_LABEL[r.sync].tone}>{SYNC_LABEL[r.sync].text}</Badge>}
                  {r.note && <span className="text-amber-700">{r.note}</span>}
                </div>
              </div>
              <div className="flex gap-1" role="radiogroup" aria-label={`Attendance for ${r.name}`}>
                {codes.map((c) => {
                  const active = r.status === c.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={c.label}
                      onClick={() => void mark(r.studentId, c.code)}
                      className={cx("h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold transition", active ? "text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}
                      style={active ? { backgroundColor: c.color, borderColor: c.color } : undefined}
                    >
                      {c.code}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
          {!rows.length && <li className="px-4 py-6 text-center text-sm text-slate-500">No students in this class{source === "device" ? " saved on this device yet. Open the register once while online." : "."}</li>}
        </ul>
      </div>
      <p className="text-xs text-slate-500">
        Each mark is saved on this device immediately and synced when there is a connection. You can keep taking attendance offline; open this register once while online so the class list is stored on the device.
      </p>
    </div>
  );
}
