/**
 * Report card template model.
 *
 * A template is a declarative, ordered list of sections plus styling. The same
 * template drives the HTML preview/print renderer and the PDF renderer, so
 * what a school sees in the preview is what it prints. Schools recreate their
 * existing paper layout by choosing sections, column order, labels, rating
 * traits and colours (see the template editor).
 */
import { z } from "zod";

export const COLUMN_KEYS = [
  "subject",
  "components", // expands into one column per assessment component
  "category:continuous", // sum of components in a category, e.g. "Class Score (30%)"
  "category:exam",
  "category:project",
  "category:practical",
  "total",
  "grade",
  "point",
  "position",
  "remark",
  "class_average",
  "highest",
  "lowest",
  "teacher",
] as const;

export const columnSchema = z.object({
  key: z.enum(COLUMN_KEYS),
  label: z.string().max(40),
});

const trait = z.object({ key: z.string().regex(/^[a-z0-9_]+$/).max(40), label: z.string().max(60) });

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("header"), showLogo: z.boolean(), showMotto: z.boolean(), showContacts: z.boolean() }),
  z.object({
    type: z.literal("student_info"),
    showPhoto: z.boolean(),
    fields: z.array(z.string().max(60)).max(20),
  }),
  z.object({ type: z.literal("subjects_table"), columns: z.array(columnSchema).min(1).max(16) }),
  z.object({ type: z.literal("summary"), items: z.array(z.enum(["total", "average", "aggregate", "position", "class_average", "subjects_passed"])).max(6) }),
  z.object({ type: z.literal("attendance") }),
  z.object({ type: z.literal("ratings"), title: z.string().max(60), traits: z.array(trait).max(20), scale: z.array(z.string().max(30)).max(10) }),
  z.object({ type: z.literal("activities") }),
  z.object({ type: z.literal("remarks"), items: z.array(z.enum(["class_teacher", "head"])).max(2) }),
  z.object({ type: z.literal("promotion") }),
  z.object({ type: z.literal("next_term") }),
  z.object({ type: z.literal("grading_key") }),
  z.object({ type: z.literal("text"), text: z.string().max(1000) }),
  z.object({ type: z.literal("signatures"), items: z.array(z.string().max(40)).max(4) }),
]);

export const layoutSchema = z.object({
  title: z.string().max(80),
  page: z.object({ size: z.enum(["A4", "LETTER"]), orientation: z.enum(["portrait", "landscape"]) }),
  theme: z.object({
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
    fontSize: z.number().min(7).max(12),
    headerStyle: z.enum(["banner", "centered", "classic"]),
    bordered: z.boolean(),
  }),
  sections: z.array(sectionSchema).max(30),
});

export type ReportColumn = z.infer<typeof columnSchema>;
export type ReportSection = z.infer<typeof sectionSchema>;
export type ReportLayout = z.infer<typeof layoutSchema>;
export type SectionType = ReportSection["type"];

export const STUDENT_INFO_FIELDS: Record<string, string> = {
  name: "Name",
  student_no: "Student ID",
  class: "Class",
  term: "Term",
  year: "Academic Year",
  gender: "Gender",
  dob: "Date of Birth",
  age: "Age",
  class_size: "No. on Roll",
  position: "Position",
  house: "House",
};

export function defaultLayout(): ReportLayout {
  return {
    title: "Terminal Report",
    page: { size: "A4", orientation: "portrait" },
    theme: { primaryColor: null, fontSize: 9, headerStyle: "banner", bordered: true },
    sections: [
      { type: "header", showLogo: true, showMotto: true, showContacts: true },
      { type: "student_info", showPhoto: true, fields: ["name", "student_no", "class", "term", "year", "class_size", "position"] },
      {
        type: "subjects_table",
        columns: [
          { key: "subject", label: "Subject" },
          { key: "category:continuous", label: "Class Score" },
          { key: "category:exam", label: "Exam Score" },
          { key: "total", label: "Total (100%)" },
          { key: "grade", label: "Grade" },
          { key: "position", label: "Pos." },
          { key: "remark", label: "Remarks" },
        ],
      },
      { type: "summary", items: ["total", "average", "aggregate", "position", "class_average"] },
      { type: "attendance" },
      {
        type: "ratings",
        title: "Conduct & Attitude",
        traits: [
          { key: "conduct", label: "Conduct" },
          { key: "attitude", label: "Attitude" },
          { key: "interest", label: "Interest" },
          { key: "punctuality", label: "Punctuality" },
        ],
        scale: ["Excellent", "Very Good", "Good", "Fair", "Needs Improvement"],
      },
      { type: "activities" },
      { type: "remarks", items: ["class_teacher", "head"] },
      { type: "promotion" },
      { type: "next_term" },
      { type: "grading_key" },
      { type: "signatures", items: ["Class Teacher", "Headteacher", "Parent"] },
    ],
  };
}

export function parseLayout(raw: unknown): ReportLayout {
  const r = layoutSchema.safeParse(raw);
  return r.success ? r.data : defaultLayout();
}

/** Expand template columns into concrete columns for a scheme's components. */
export function expandColumns(
  columns: ReportColumn[],
  components: { id: string; shortName: string; name: string; weight: number; category: string }[],
): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  for (const c of columns) {
    if (c.key === "components") {
      for (const comp of components) out.push({ key: `component:${comp.id}`, label: `${comp.shortName} (${comp.weight}%)` });
    } else if (c.key.startsWith("category:")) {
      const cat = c.key.slice(9);
      const comps = components.filter((x) => x.category === cat);
      if (comps.length === 0) continue; // category not used by this scheme
      const w = comps.reduce((s, x) => s + x.weight, 0);
      out.push({ key: c.key, label: `${c.label} (${w}%)` });
    } else out.push({ key: c.key, label: c.label });
  }
  return out;
}
