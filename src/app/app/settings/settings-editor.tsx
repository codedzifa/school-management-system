"use client";

import { useState } from "react";
import { ActionForm, Checkbox, SubmitButton, inputClassName } from "@/components/form";
import { Button, Card } from "@/components/ui";
import { formatId, validateIdFormat } from "@/lib/id-format";
import type { SchoolSettings } from "@/lib/school-settings";
import type { ActionState } from "@/server/actions-util";

export function SettingsEditor({ action, initial, code }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; initial: SchoolSettings; code: string }) {
  const [s, setS] = useState<SchoolSettings>(initial);
  const set = <K extends keyof SchoolSettings>(k: K, v: SchoolSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const year = new Date().getFullYear();
  const preview = (f: string) => (validateIdFormat(f) ? <span className="text-red-600">{validateIdFormat(f)}</span> : <span>e.g. <b className="font-mono">{formatId(f, { code, year, seq: 7 })}</b></span>);
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify(s)} />
      <Card title="Identity numbers">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-700">
            Student ID format
            <input className={inputClassName + " mt-1 font-mono"} value={s.studentIdFormat} onChange={(e) => set("studentIdFormat", e.target.value)} />
            <span className="mt-1 block font-normal text-slate-500">{preview(s.studentIdFormat)}</span>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Staff ID format
            <input className={inputClassName + " mt-1 font-mono"} value={s.staffIdFormat} onChange={(e) => set("staffIdFormat", e.target.value)} />
            <span className="mt-1 block font-normal text-slate-500">{preview(s.staffIdFormat)}</span>
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-500">Tokens: {"{CODE}"} school code, {"{YYYY}"} / {"{YY}"} admission year, {"{SEQ:4}"} running number (resets each year if the year is in the format). Existing IDs never change.</p>
      </Card>
      <Card title="Wording">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-xs font-medium text-slate-700">
            Term is called
            <input className={inputClassName + " mt-1"} value={s.termLabel} onChange={(e) => set("termLabel", e.target.value)} placeholder="Term / Semester" />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Head&apos;s title
            <input className={inputClassName + " mt-1"} value={s.headTitle} onChange={(e) => set("headTitle", e.target.value)} />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Head&apos;s name (on reports)
            <input className={inputClassName + " mt-1"} value={s.headName} onChange={(e) => set("headName", e.target.value)} />
          </label>
        </div>
      </Card>
      <Card title="Attendance codes">
        <div className="space-y-2">
          {s.attendanceCodes.map((c, i) => (
            <div key={i} className="grid items-center gap-2 sm:grid-cols-[5rem_1fr_auto_4rem_auto]">
              <input aria-label="Code" className={inputClassName + " font-mono"} value={c.code} maxLength={3} onChange={(e) => set("attendanceCodes", s.attendanceCodes.map((x, j) => (j === i ? { ...x, code: e.target.value.toUpperCase() } : x)))} />
              <input aria-label="Label" className={inputClassName} value={c.label} onChange={(e) => set("attendanceCodes", s.attendanceCodes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <Checkbox label="Counts as present" checked={c.countsPresent} onChange={(e) => set("attendanceCodes", s.attendanceCodes.map((x, j) => (j === i ? { ...x, countsPresent: e.target.checked } : x)))} />
              <input aria-label="Colour" type="color" className="h-9 w-full rounded border border-slate-300" value={c.color} onChange={(e) => set("attendanceCodes", s.attendanceCodes.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} />
              <Button type="button" size="sm" variant="ghost" onClick={() => set("attendanceCodes", s.attendanceCodes.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="secondary" onClick={() => set("attendanceCodes", [...s.attendanceCodes, { code: "", label: "", countsPresent: false, color: "#64748b" }])}>
            Add code
          </Button>
          <p className="text-xs text-slate-500">e.g. add &quot;S = Sick&quot; or &quot;O = Official duty&quot;. Removing a code does not delete past records.</p>
        </div>
      </Card>
      <Card title="Extra student fields">
        <div className="space-y-2">
          {s.studentCustomFields.map((f, i) => (
            <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_8rem_1fr_auto_auto]">
              <input aria-label="Field label" className={inputClassName} value={f.label} placeholder="e.g. House" onChange={(e) => set("studentCustomFields", s.studentCustomFields.map((x, j) => (j === i ? { ...x, label: e.target.value, key: x.key || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 30) } : x)))} />
              <select aria-label="Type" className={inputClassName} value={f.type} onChange={(e) => set("studentCustomFields", s.studentCustomFields.map((x, j) => (j === i ? { ...x, type: e.target.value as "text" } : x)))}>
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="select">Choice</option>
              </select>
              <input aria-label="Options" className={inputClassName} disabled={f.type !== "select"} value={(f.options ?? []).join(", ")} placeholder="Options, comma separated" onChange={(e) => set("studentCustomFields", s.studentCustomFields.map((x, j) => (j === i ? { ...x, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) } : x)))} />
              <Checkbox label="On report" checked={!!f.showOnReport} onChange={(e) => set("studentCustomFields", s.studentCustomFields.map((x, j) => (j === i ? { ...x, showOnReport: e.target.checked } : x)))} />
              <Button type="button" size="sm" variant="ghost" onClick={() => set("studentCustomFields", s.studentCustomFields.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="secondary" onClick={() => set("studentCustomFields", [...s.studentCustomFields, { key: "", label: "", type: "text" }])}>
            Add field
          </Button>
        </div>
      </Card>
      <SubmitButton>Save settings</SubmitButton>
    </ActionForm>
  );
}
