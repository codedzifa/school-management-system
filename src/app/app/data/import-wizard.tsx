"use client";

import { useActionState, useState } from "react";
import { SubmitButton, Checkbox, inputClassName } from "@/components/form";
import { Alert, Badge, Table, Td, Th } from "@/components/ui";
import { commitImportAction, previewImportAction, type PreviewData } from "./actions";

export function ImportWizard() {
  const [preview, previewAction] = useActionState(previewImportAction, null);
  const [commit, commitAction] = useActionState(commitImportAction, null);
  const [filter, setFilter] = useState<"all" | "problems">("problems");
  const p = preview?.ok ? (preview.data as PreviewData) : null;
  const done = commit?.ok ? (commit.data as { created: number; skipped: { line: number; name: string; reason: string }[] }) : null;

  if (done) {
    return (
      <div className="space-y-3">
        <Alert tone="green">{commit!.message}</Alert>
        {done.skipped.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Line</Th>
                <Th>Name</Th>
                <Th>Why it was skipped</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {done.skipped.map((s) => (
                <tr key={s.line}>
                  <Td>{s.line}</Td>
                  <Td>{s.name}</Td>
                  <Td className="text-red-700">{s.reason}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <a href="/app/data" className="text-sm font-medium text-brand underline">Import another file</a>
      </div>
    );
  }

  const ok = p ? p.rows.filter((r) => !r.errors.length && !r.duplicateOf.length).length : 0;
  const bad = p ? p.rows.filter((r) => r.errors.length).length : 0;
  const dup = p ? p.rows.filter((r) => !r.errors.length && r.duplicateOf.length).length : 0;
  const shown = p ? p.rows.filter((r) => filter === "all" || r.errors.length || r.duplicateOf.length) : [];

  return (
    <div className="space-y-4">
      <form action={previewAction} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-64 flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-700">Student CSV file</span>
          <input type="file" name="file" accept=".csv,text/csv" required className={inputClassName} />
        </label>
        <SubmitButton variant="secondary" pendingText="Checking…">
          Check file
        </SubmitButton>
      </form>
      {preview?.error && <Alert tone="red">{preview.error}</Alert>}
      {p && (
        <>
          {p.missingColumns.length > 0 && <Alert tone="red">Missing required column(s): {p.missingColumns.join(", ")}. Download the template to see the expected headings.</Alert>}
          {p.unknownColumns.length > 0 && <Alert tone="amber">These columns are not recognised and will be ignored: {p.unknownColumns.join(", ")}.</Alert>}
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge tone="green">{ok} ready</Badge>
            <Badge tone="amber">{dup} possible duplicates</Badge>
            <Badge tone="red">{bad} with errors</Badge>
            <span className="text-slate-500">of {p.rows.length} rows</span>
            <button type="button" className="ml-auto text-xs underline" onClick={() => setFilter(filter === "all" ? "problems" : "all")}>
              {filter === "all" ? "Show only problems" : "Show all rows"}
            </button>
          </div>
          {shown.length > 0 && (
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
              <Table>
                <thead>
                  <tr>
                    <Th>Line</Th>
                    <Th>Name</Th>
                    <Th>Class</Th>
                    <Th>Check</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((r) => (
                    <tr key={r.line}>
                      <Td>{r.line}</Td>
                      <Td>{r.name}</Td>
                      <Td>{r.className || "—"}</Td>
                      <Td>
                        {r.errors.length ? (
                          <span className="text-red-700">{r.errors.join("; ")}</span>
                        ) : r.duplicateOf.length ? (
                          <span className="text-amber-700">Possible duplicate of {r.duplicateOf.join(", ")}</span>
                        ) : (
                          <span className="text-emerald-700">OK</span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {!p.missingColumns.length && ok + dup > 0 && (
            <form action={commitAction} className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3">
              <input type="hidden" name="csv" value={p.csv} />
              {dup > 0 && <Checkbox name="includeDuplicates" label={`Also import the ${dup} possible duplicate(s)`} />}
              <SubmitButton pendingText="Importing…">Import {ok} student{ok === 1 ? "" : "s"}{dup ? " (+ duplicates if ticked)" : ""}</SubmitButton>
              <span className="text-xs text-slate-500">Rows with errors are skipped. Fix them in the file and import again.</span>
            </form>
          )}
          {commit?.error && <Alert tone="red">{commit.error}</Alert>}
        </>
      )}
    </div>
  );
}
