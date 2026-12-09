import { Alert, Card, LinkButton, PageHeader } from "@/components/ui";
import { inputClassName } from "@/components/form";
import { STUDENT_IMPORT_COLUMNS } from "@/server/services/data";
import { requireSchool } from "@/server/session";
import { ImportWizard } from "./import-wizard";

export const metadata = { title: "Import & export" };

export default async function DataPage() {
  const v = await requireSchool({ anyOf: ["data.export", "data.import"] });
  const canExport = v.permissions.has("data.export") && v.features.has("data_export");
  const canImport = v.permissions.has("data.import") && v.features.has("data_import");
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  return (
    <>
      <PageHeader title="Import & export" subtitle="Bring existing records in from a spreadsheet, or download your school's data. Exports contain personal data: store them securely." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Export (CSV, opens in Excel)">
          {canExport ? (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <LinkButton href="/api/export/students" variant="secondary" prefetch={false}>
                  All students & guardians
                </LinkButton>
                <LinkButton href="/api/export/staff" variant="secondary" prefetch={false}>
                  All staff
                </LinkButton>
              </div>
              <form action="/api/export/attendance" className="flex flex-wrap items-end gap-2">
                <label>
                  <span className="mb-1 block text-xs font-medium text-slate-700">From</span>
                  <input type="date" name="from" defaultValue={monthStart} required className={inputClassName} />
                </label>
                <label>
                  <span className="mb-1 block text-xs font-medium text-slate-700">To</span>
                  <input type="date" name="to" defaultValue={today} required className={inputClassName} />
                </label>
                <button className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium">Attendance records</button>
              </form>
              <p className="text-xs text-slate-500">Report cards can be downloaded as PDF from Results & report cards. Every export is recorded in the audit log.</p>
            </div>
          ) : (
            <Alert tone="amber">Data export is not enabled for your account or package.</Alert>
          )}
        </Card>
        <Card title="Import students from CSV">
          {canImport ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Fill in the template (one learner per row), save as CSV, then check it here. Nothing is saved until you confirm. IDs are generated for rows without one, and possible duplicates are flagged.{" "}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
                <a href="/api/export/student-template" className="font-medium text-brand underline">
                  Download template
                </a>
              </p>
              <ImportWizard />
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer">Column reference</summary>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {STUDENT_IMPORT_COLUMNS.map((c) => (
                    <li key={c.key}>
                      <code>{c.key}</code>
                      {"required" in c && c.required ? " *" : ""} — {c.label}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ) : (
            <Alert tone="amber">Data import is not enabled for your account or package.</Alert>
          )}
        </Card>
      </div>
      <p className="mt-4 text-xs text-slate-500">Import of staff, marks and attendance from spreadsheets is planned but not built yet.</p>
    </>
  );
}
