/**
 * Turns a report snapshot + template into plain strings/rows. Both the HTML
 * renderer (preview/print) and the PDF renderer consume this, so they always
 * agree on content.
 */
import { ordinal } from "../grading";
import type { ReportCardData } from "./data";
import { expandColumns, STUDENT_INFO_FIELDS, type ReportColumn, type ReportLayout } from "./template";

const fmt = (v: number | null | undefined) => (v === null || v === undefined ? "–" : Number.isInteger(v) ? String(v) : v.toFixed(1));

export function fmtLongDate(d: string | null) {
  if (!d) return "–";
  return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function subjectTable(data: ReportCardData, columns: ReportColumn[]) {
  const cols = expandColumns(columns, data.components);
  const rows = data.subjects.map((s) =>
    cols.map((c) => {
      if (c.key === "subject") return s.name;
      if (c.key.startsWith("component:")) return fmt(s.components[c.key.slice(10)]);
      if (c.key.startsWith("category:")) return fmt(s.categories[c.key.slice(9)]);
      switch (c.key) {
        case "total":
          return fmt(s.total);
        case "grade":
          return s.grade ?? "–";
        case "point":
          return s.point === null ? "–" : String(s.point);
        case "position":
          return s.position ? ordinal(s.position) : "–";
        case "remark":
          return s.remark ?? "";
        case "class_average":
          return fmt(s.classAverage);
        case "highest":
          return fmt(s.highest);
        case "lowest":
          return fmt(s.lowest);
        case "teacher":
          return s.teacher ?? "";
        default:
          return "";
      }
    }),
  );
  return { cols, rows };
}

export function infoFields(data: ReportCardData, fields: string[]): [string, string][] {
  const out: [string, string][] = [];
  for (const f of fields) {
    const label = STUDENT_INFO_FIELDS[f] ?? f;
    switch (f) {
      case "name":
        out.push([label, data.student.name]);
        break;
      case "student_no":
        out.push([label, data.student.studentNo]);
        break;
      case "class":
        out.push([label, data.className]);
        break;
      case "term":
        out.push([data.school.termLabel, data.term.name]);
        break;
      case "year":
        out.push([label, data.term.year]);
        break;
      case "gender":
        out.push([label, data.student.gender === "female" ? "Female" : "Male"]);
        break;
      case "dob":
        out.push([label, data.student.dateOfBirth ?? "–"]);
        break;
      case "age":
        out.push([label, data.student.age === null ? "–" : `${data.student.age} yrs`]);
        break;
      case "class_size":
        out.push([label, String(data.classSize)]);
        break;
      case "position":
        if (data.summary.showPosition) out.push([label, data.summary.position ? `${ordinal(data.summary.position)} out of ${data.classSize}` : "–"]);
        break;
      default:
        if (f.startsWith("custom:")) {
          const k = f.slice(7);
          out.push([k, data.student.custom[k] ?? ""]);
        }
    }
  }
  return out;
}

export function summaryItems(data: ReportCardData, items: string[]): [string, string][] {
  const s = data.summary;
  const out: [string, string][] = [];
  for (const i of items) {
    if (i === "total") out.push(["Total score", fmt(s.totalScore)]);
    if (i === "average") out.push(["Average", s.average === null ? "–" : `${fmt(s.average)}%`]);
    if (i === "aggregate" && s.aggregate !== null) out.push(["Aggregate", String(s.aggregate)]);
    if (i === "position" && s.showPosition) out.push(["Position", s.position ? `${ordinal(s.position)} / ${data.classSize}` : "–"]);
    if (i === "class_average") out.push(["Class average", s.classAverage === null ? "–" : `${fmt(s.classAverage)}%`]);
    if (i === "subjects_passed") out.push(["Subjects passed", `${s.subjectsPassed} / ${s.subjectsGraded}`]);
  }
  return out;
}

export function attendanceLine(data: ReportCardData) {
  const a = data.attendance;
  if (!a.total) return "No attendance recorded.";
  return `Present ${a.present} out of ${a.total} days (${a.rate}%)`;
}

export function themeColor(layout: ReportLayout, data: ReportCardData) {
  return layout.theme.primaryColor ?? data.school.primaryColor;
}

/** Sample data for the template editor preview. */
export function sampleReport(school: Pick<ReportCardData["school"], "name" | "motto" | "address" | "phone" | "email" | "logoKey" | "primaryColor" | "secondaryColor" | "headTitle" | "headName" | "termLabel">): ReportCardData {
  const comps = [
    { id: "c1", name: "Class Tests", shortName: "CT", weight: 20, category: "continuous" },
    { id: "c2", name: "Project", shortName: "PJ", weight: 10, category: "continuous" },
    { id: "c3", name: "Exam", shortName: "EX", weight: 70, category: "exam" },
  ];
  const subj = (name: string, code: string, ct: number, pj: number, ex: number, grade: string, remark: string, pos: number) => ({
    id: code,
    name,
    code,
    components: { c1: ct, c2: pj, c3: ex },
    categories: { continuous: ct + pj, exam: ex },
    total: ct + pj + ex,
    grade,
    point: null,
    remark,
    position: pos,
    classAverage: 61.4,
    highest: 92,
    lowest: 31,
    teacher: "Mr. K. Appiah",
  });
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    school: school,
    student: { id: "x", name: "Ama Serwaa Mensah", studentNo: "ADH/26/0001", gender: "female", dateOfBirth: "2013-04-12", age: 13, photoKey: null, custom: {} },
    className: "JHS 2",
    classTeacher: "Mr. Kwesi Appiah",
    term: { name: "Term 1", year: "2026/2027", startsOn: "2026-09-08", endsOn: "2026-12-18", nextTermBegins: "2027-01-12" },
    classSize: 32,
    components: comps,
    subjects: [
      subj("English Language", "ENG", 17, 9, 58, "A", "Excellent", 2),
      subj("Mathematics", "MATH", 15, 8, 52, "B", "Very good", 5),
      subj("Integrated Science", "SCI", 16, 7, 49, "B", "Very good", 4),
      subj("Social Studies", "SOC", 14, 8, 44, "C", "Good", 9),
    ],
    summary: { totalScore: 297, average: 74.3, aggregate: 9, position: 3, classAverage: 61.4, subjectsGraded: 4, subjectsPassed: 4, showPosition: true },
    attendance: { present: 61, total: 64, absent: 3, rate: 95.3, byCode: { P: 58, L: 3, A: 3 }, labels: { P: "Present", L: "Late", A: "Absent", E: "Excused" } },
    ratings: { conduct: "Very Good", attitude: "Excellent", interest: "Good", punctuality: "Very Good" },
    activities: [{ name: "Debate Club", role: "Member", achievements: "District finalist" }],
    remarks: { classTeacher: "A hardworking and respectful learner.", head: "Good performance. Keep it up." },
    promotion: { label: "Promoted", toClass: "JHS 3" },
    gradingKey: [
      { grade: "A", min: 80, max: 100, description: "Excellent" },
      { grade: "B", min: 70, max: 79.99, description: "Very good" },
      { grade: "C", min: 60, max: 69.99, description: "Good" },
      { grade: "D", min: 50, max: 59.99, description: "Credit" },
      { grade: "F", min: 0, max: 49.99, description: "Fail" },
    ],
  };
}
