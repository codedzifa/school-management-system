"use client";

import { useState } from "react";
import { ActionForm, Checkbox, SubmitButton, inputClassName } from "@/components/form";
import { ReportCard } from "@/components/report-card";
import { Button, Card } from "@/components/ui";
import type { ReportCardData } from "@/lib/report/data";
import { COLUMN_KEYS, STUDENT_INFO_FIELDS, type ReportColumn, type ReportLayout, type ReportSection, type SectionType } from "@/lib/report/template";
import type { ActionState } from "@/server/actions-util";

const SECTION_NAMES: Record<SectionType, string> = {
  header: "School header",
  student_info: "Student details",
  subjects_table: "Subjects & marks table",
  summary: "Summary (total, average, position)",
  attendance: "Attendance",
  ratings: "Ratings (conduct, skills…)",
  activities: "Clubs & activities",
  remarks: "Remarks",
  promotion: "Promotion status",
  next_term: "Next term reopening date",
  grading_key: "Grading key",
  text: "Custom text",
  signatures: "Signature lines",
};

const COLUMN_NAMES: Record<string, string> = {
  subject: "Subject name",
  components: "Every component (CT, EX…)",
  "category:continuous": "Class score (continuous)",
  "category:exam": "Exam score",
  "category:project": "Project score",
  "category:practical": "Practical score",
  total: "Total",
  grade: "Grade",
  point: "Grade point",
  position: "Subject position",
  remark: "Subject remark",
  class_average: "Class average",
  highest: "Highest in class",
  lowest: "Lowest in class",
  teacher: "Subject teacher",
};

function newSection(type: SectionType): ReportSection {
  switch (type) {
    case "header":
      return { type, showLogo: true, showMotto: true, showContacts: true };
    case "student_info":
      return { type, showPhoto: true, fields: ["name", "student_no", "class", "term"] };
    case "subjects_table":
      return { type, columns: [{ key: "subject", label: "Subject" }, { key: "total", label: "Total" }, { key: "grade", label: "Grade" }] };
    case "summary":
      return { type, items: ["total", "average", "position"] };
    case "ratings":
      return { type, title: "Skills & competencies", traits: [{ key: "creativity", label: "Creativity" }, { key: "teamwork", label: "Teamwork" }], scale: ["Excellent", "Good", "Fair", "Poor"] };
    case "remarks":
      return { type, items: ["class_teacher", "head"] };
    case "text":
      return { type, text: "Fees for next term must be paid before reopening." };
    case "signatures":
      return { type, items: ["Class Teacher", "Headteacher"] };
    default:
      return { type } as ReportSection;
  }
}

export function TemplateEditor({ action, name: initialName, initial, sample, logoUrl }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; name: string; initial: ReportLayout; sample: ReportCardData; logoUrl: string | null }) {
  const [name, setName] = useState(initialName);
  const [layout, setLayout] = useState<ReportLayout>(initial);
  const [open, setOpen] = useState<number | null>(null);
  const setSections = (f: (s: ReportSection[]) => ReportSection[]) => setLayout((l) => ({ ...l, sections: f(l.sections) }));
  const updSection = (i: number, s: ReportSection) => setSections((ss) => ss.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: number) =>
    setSections((ss) => {
      const n = [...ss];
      const j = i + d;
      if (j < 0 || j >= n.length) return ss;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  return (
    <div className="grid gap-4 xl:grid-cols-[26rem_1fr]">
      <div className="space-y-4">
        <ActionForm action={action} className="space-y-4">
          <input type="hidden" name="layout" value={JSON.stringify(layout)} />
          <Card title="Template">
            <div className="grid gap-3">
              <label className="text-xs font-medium text-slate-700">
                Template name
                <input name="name" className={inputClassName + " mt-1"} value={name} onChange={(e) => setName(e.target.value)} required />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Report title
                <input className={inputClassName + " mt-1"} value={layout.title} onChange={(e) => setLayout({ ...layout, title: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-medium text-slate-700">
                  Paper
                  <select className={inputClassName + " mt-1"} value={layout.page.size} onChange={(e) => setLayout({ ...layout, page: { ...layout.page, size: e.target.value as "A4" } })}>
                    <option value="A4">A4</option>
                    <option value="LETTER">Letter</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Orientation
                  <select className={inputClassName + " mt-1"} value={layout.page.orientation} onChange={(e) => setLayout({ ...layout, page: { ...layout.page, orientation: e.target.value as "portrait" } })}>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Header style
                  <select className={inputClassName + " mt-1"} value={layout.theme.headerStyle} onChange={(e) => setLayout({ ...layout, theme: { ...layout.theme, headerStyle: e.target.value as "banner" } })}>
                    <option value="banner">Coloured banner</option>
                    <option value="centered">Centred logo</option>
                    <option value="classic">Classic</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Font size (pt)
                  <input type="number" min={7} max={12} step={0.5} className={inputClassName + " mt-1"} value={layout.theme.fontSize} onChange={(e) => setLayout({ ...layout, theme: { ...layout.theme, fontSize: Number(e.target.value) } })} />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Colour
                  <input type="color" className="mt-1 block h-9 w-full rounded-lg border border-slate-300" value={layout.theme.primaryColor ?? sample.school.primaryColor} onChange={(e) => setLayout({ ...layout, theme: { ...layout.theme, primaryColor: e.target.value } })} />
                </label>
                <div className="flex flex-col justify-end gap-1 pb-1">
                  <Checkbox label="Use school colour" checked={layout.theme.primaryColor === null} onChange={(e) => setLayout({ ...layout, theme: { ...layout.theme, primaryColor: e.target.checked ? null : sample.school.primaryColor } })} />
                  <Checkbox label="Borders" checked={layout.theme.bordered} onChange={(e) => setLayout({ ...layout, theme: { ...layout.theme, bordered: e.target.checked } })} />
                </div>
              </div>
            </div>
          </Card>
          <SubmitButton>Save template</SubmitButton>
        </ActionForm>

        <Card title="Sections (top to bottom)">
          <ul className="space-y-1">
            {layout.sections.map((s, i) => (
              <li key={i} className="rounded-lg border border-slate-200">
                <div className="flex items-center gap-1 px-2 py-1.5 text-sm">
                  <button type="button" className="flex-1 text-left font-medium" onClick={() => setOpen(open === i ? null : i)}>
                    {SECTION_NAMES[s.type]}
                  </button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => move(i, -1)} aria-label="Move up">
                    ↑
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => move(i, 1)} aria-label="Move down">
                    ↓
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSections((ss) => ss.filter((_, j) => j !== i))} aria-label="Remove">
                    ✕
                  </Button>
                </div>
                {open === i && (
                  <div className="border-t border-slate-100 p-2">
                    <SectionSettings s={s} onChange={(x) => updSection(i, x)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <label className="mt-3 block text-xs font-medium text-slate-700">
            Add section
            <select
              className={inputClassName + " mt-1"}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  setSections((ss) => [...ss, newSection(e.target.value as SectionType)]);
                  setOpen(layout.sections.length);
                }
              }}
            >
              <option value="">Choose…</option>
              {Object.entries(SECTION_NAMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </Card>
      </div>
      <div className="overflow-x-auto rounded-xl bg-slate-200 p-4">
        <ReportCard data={sample} layout={layout} logoUrl={logoUrl} />
      </div>
    </div>
  );
}

function SectionSettings({ s, onChange }: { s: ReportSection; onChange: (s: ReportSection) => void }) {
  switch (s.type) {
    case "header":
      return (
        <div className="flex flex-wrap gap-3">
          <Checkbox label="Logo" checked={s.showLogo} onChange={(e) => onChange({ ...s, showLogo: e.target.checked })} />
          <Checkbox label="Motto" checked={s.showMotto} onChange={(e) => onChange({ ...s, showMotto: e.target.checked })} />
          <Checkbox label="Contacts" checked={s.showContacts} onChange={(e) => onChange({ ...s, showContacts: e.target.checked })} />
        </div>
      );
    case "student_info":
      return (
        <div className="space-y-2">
          <Checkbox label="Passport photo" checked={s.showPhoto} onChange={(e) => onChange({ ...s, showPhoto: e.target.checked })} />
          <div className="grid grid-cols-2 gap-1">
            {Object.entries(STUDENT_INFO_FIELDS).map(([k, label]) => (
              <Checkbox key={k} label={label} checked={s.fields.includes(k)} onChange={(e) => onChange({ ...s, fields: e.target.checked ? [...s.fields, k] : s.fields.filter((f) => f !== k) })} />
            ))}
          </div>
        </div>
      );
    case "subjects_table":
      return <ColumnsEditor columns={s.columns} onChange={(columns) => onChange({ ...s, columns })} />;
    case "summary":
      return (
        <div className="grid grid-cols-2 gap-1">
          {(["total", "average", "aggregate", "position", "class_average", "subjects_passed"] as const).map((k) => (
            <Checkbox key={k} label={k.replace("_", " ")} checked={s.items.includes(k)} onChange={(e) => onChange({ ...s, items: e.target.checked ? [...s.items, k] : s.items.filter((x) => x !== k) })} />
          ))}
        </div>
      );
    case "ratings":
      return (
        <div className="space-y-2">
          <input aria-label="Section title" className={inputClassName} value={s.title} onChange={(e) => onChange({ ...s, title: e.target.value })} />
          <label className="block text-xs text-slate-600">
            Traits (one per line)
            <textarea
              className={inputClassName}
              rows={4}
              value={s.traits.map((t) => t.label).join("\n")}
              onChange={(e) =>
                onChange({
                  ...s,
                  traits: e.target.value
                    .split("\n")
                    .filter((l) => l.trim())
                    .map((label) => ({ label: label.trim(), key: label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "trait" })),
                })
              }
            />
          </label>
          <label className="block text-xs text-slate-600">
            Rating scale (comma separated)
            <input className={inputClassName} value={s.scale.join(", ")} onChange={(e) => onChange({ ...s, scale: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
          </label>
        </div>
      );
    case "remarks":
      return (
        <div className="flex gap-3">
          {(["class_teacher", "head"] as const).map((k) => (
            <Checkbox key={k} label={k === "head" ? "Headteacher" : "Class teacher"} checked={s.items.includes(k)} onChange={(e) => onChange({ ...s, items: e.target.checked ? [...s.items, k] : s.items.filter((x) => x !== k) })} />
          ))}
        </div>
      );
    case "text":
      return <textarea aria-label="Text" className={inputClassName} rows={3} value={s.text} onChange={(e) => onChange({ ...s, text: e.target.value })} />;
    case "signatures":
      return <input aria-label="Signature labels" className={inputClassName} value={s.items.join(", ")} onChange={(e) => onChange({ ...s, items: e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 4) })} />;
    default:
      return <p className="text-xs text-slate-500">No settings.</p>;
  }
}

function ColumnsEditor({ columns, onChange }: { columns: ReportColumn[]; onChange: (c: ReportColumn[]) => void }) {
  const upd = (i: number, c: ReportColumn) => onChange(columns.map((x, j) => (j === i ? c : x)));
  return (
    <div className="space-y-1">
      {columns.map((c, i) => (
        <div key={i} className="flex gap-1">
          <select aria-label="Column" className={inputClassName + " py-1"} value={c.key} onChange={(e) => upd(i, { key: e.target.value as ReportColumn["key"], label: COLUMN_NAMES[e.target.value] ?? c.label })}>
            {COLUMN_KEYS.map((k) => (
              <option key={k} value={k}>
                {COLUMN_NAMES[k]}
              </option>
            ))}
          </select>
          <input aria-label="Column heading" className={inputClassName + " py-1"} value={c.label} onChange={(e) => upd(i, { ...c, label: e.target.value })} />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (i === 0) return;
              const n = [...columns];
              [n[i - 1], n[i]] = [n[i], n[i - 1]];
              onChange(n);
            }}
            aria-label="Move left"
          >
            ↑
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(columns.filter((_, j) => j !== i))} aria-label="Remove column">
            ✕
          </Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" onClick={() => onChange([...columns, { key: "remark", label: "Remarks" }])}>
        Add column
      </Button>
    </div>
  );
}
