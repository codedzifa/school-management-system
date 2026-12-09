/**
 * CSV import and export for school data. Import is two-step: a preview that
 * validates every row without writing, then a commit that writes the valid
 * rows (each in its own savepoint) and reports what was skipped and why.
 */
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { csvRecords } from "@/lib/csv";
import type { Actor } from "../audit";
import { audit } from "../audit";
import { currentTerm } from "./academics";
import { createStudent, findDuplicates, guardianInput, studentInput, type StudentInput } from "./students";

export const STUDENT_IMPORT_COLUMNS = [
  { key: "first_name", label: "First name", required: true },
  { key: "other_names", label: "Other names" },
  { key: "last_name", label: "Last name (surname)", required: true },
  { key: "gender", label: "Gender (male/female or M/F)", required: true },
  { key: "date_of_birth", label: "Date of birth (YYYY-MM-DD or DD/MM/YYYY)" },
  { key: "class", label: "Class name exactly as set up, e.g. Basic 4" },
  { key: "student_no", label: "Existing student ID (leave blank to generate)" },
  { key: "admission_date", label: "Admission date" },
  { key: "hometown", label: "Hometown" },
  { key: "religion", label: "Religion" },
  { key: "address", label: "Residential address" },
  { key: "previous_school", label: "Previous school" },
  { key: "nhis_number", label: "NHIS number" },
  { key: "allergies", label: "Allergies" },
  { key: "guardian_name", label: "Guardian full name" },
  { key: "guardian_relationship", label: "Guardian relationship" },
  { key: "guardian_phone", label: "Guardian phone" },
  { key: "guardian_email", label: "Guardian email" },
] as const;

const ALIASES: Record<string, string> = {
  firstname: "first_name",
  surname: "last_name",
  lastname: "last_name",
  sex: "gender",
  dob: "date_of_birth",
  birth_date: "date_of_birth",
  class_name: "class",
  student_id: "student_no",
  admission_no: "student_no",
  parent_name: "guardian_name",
  parent_phone: "guardian_phone",
  parent_email: "guardian_email",
};

type GuardianIn = { fullName: string; relationship?: string; phone?: string; email?: string; isPrimary?: boolean };

export const MAX_IMPORT_ROWS = 2000;

/** Accept YYYY-MM-DD, DD/MM/YYYY and DD-MM-YYYY (Ghanaian convention is day first). */
export function normaliseDate(v: string): string | undefined | null {
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(iso + "T00:00:00Z");
  return Number.isNaN(dt.getTime()) || dt.getUTCDate() !== Number(d) ? null : iso;
}

function normaliseGender(v: string): string {
  const g = v.trim().toLowerCase();
  if (g === "m" || g === "male" || g === "boy") return "male";
  if (g === "f" || g === "female" || g === "girl") return "female";
  return g;
}

export interface ImportRow {
  line: number;
  name: string;
  className: string;
  errors: string[];
  duplicateOf: string[];
  input?: StudentInput;
  guardian?: GuardianIn;
}

export async function previewStudentImport(tx: Tx, csvText: string): Promise<{ rows: ImportRow[]; unknownColumns: string[]; missingColumns: string[] }> {
  const { headers, records } = csvRecords(csvText);
  if (!records.length) throw new Error("The file has no data rows. The first row must be the column headings.");
  if (records.length > MAX_IMPORT_ROWS) throw new Error(`At most ${MAX_IMPORT_ROWS} rows per import. Split the file and import in parts.`);
  const known = new Set<string>(STUDENT_IMPORT_COLUMNS.map((c) => c.key));
  const mapped = headers.map((h) => ALIASES[h] ?? h);
  const unknownColumns = headers.filter((_, i) => !known.has(mapped[i]));
  const missingColumns = STUDENT_IMPORT_COLUMNS.filter((c) => "required" in c && c.required && !mapped.includes(c.key)).map((c) => c.key);

  const classes = await tx.select({ id: schema.classes.id, name: schema.classes.name }).from(schema.classes);
  const classByName = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const seenInFile = new Map<string, number>();
  const seenIds = new Set<string>();

  const rows: ImportRow[] = [];
  for (let i = 0; i < records.length; i++) {
    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => (raw[mapped[idx]] = records[i][h] ?? ""));
    const line = i + 2;
    const errors: string[] = [];
    const dob = normaliseDate(raw.date_of_birth ?? "");
    if (dob === null) errors.push(`Date of birth "${raw.date_of_birth}" is not a valid date`);
    const adm = normaliseDate(raw.admission_date ?? "");
    if (adm === null) errors.push(`Admission date "${raw.admission_date}" is not a valid date`);
    let classId: string | undefined;
    if (raw.class) {
      classId = classByName.get(raw.class.trim().toLowerCase());
      if (!classId) errors.push(`Class "${raw.class}" does not exist`);
    }
    if (raw.student_no) {
      if (seenIds.has(raw.student_no)) errors.push(`Student ID ${raw.student_no} appears twice in the file`);
      seenIds.add(raw.student_no);
    }
    const input: StudentInput = {
      firstName: raw.first_name ?? "",
      otherNames: raw.other_names || undefined,
      lastName: raw.last_name ?? "",
      gender: normaliseGender(raw.gender ?? "") as "male",
      dateOfBirth: dob ?? undefined,
      admissionDate: adm ?? undefined,
      currentClassId: classId,
      studentNo: raw.student_no || undefined,
      hometown: raw.hometown || undefined,
      religion: raw.religion || undefined,
      address: raw.address || undefined,
      previousSchool: raw.previous_school || undefined,
      medical: { nhisNumber: raw.nhis_number || undefined, allergies: raw.allergies || undefined },
      customFields: {},
    };
    const parsed = studentInput.safeParse(input);
    if (!parsed.success) for (const iss of parsed.error.issues) errors.push(`${iss.path.join(".") || "row"}: ${iss.message}`);
    let guardian: ImportRow["guardian"];
    if (raw.guardian_name || raw.guardian_phone) {
      guardian = { fullName: raw.guardian_name ?? "", relationship: raw.guardian_relationship, phone: raw.guardian_phone, email: raw.guardian_email, isPrimary: true };
      const g = guardianInput.safeParse(guardian);
      if (!g.success) for (const iss of g.error.issues) errors.push(`guardian ${iss.path.join(".")}: ${iss.message}`);
    }
    if (raw.student_no && !errors.length) {
      const [taken] = await tx.select({ id: schema.students.id }).from(schema.students).where(eq(schema.students.studentNo, raw.student_no));
      if (taken) errors.push(`Student ID ${raw.student_no} is already in use`);
    }
    const duplicateOf: string[] = [];
    if (parsed.success) {
      const key = `${parsed.data.firstName}|${parsed.data.lastName}|${parsed.data.dateOfBirth ?? ""}`.toLowerCase();
      if (seenInFile.has(key)) duplicateOf.push(`line ${seenInFile.get(key)} of this file`);
      else seenInFile.set(key, line);
      const dups = await findDuplicates(tx, parsed.data);
      duplicateOf.push(...dups.map((d) => `${d.name} (${d.studentNo})`));
    }
    rows.push({ line, name: `${raw.first_name ?? ""} ${raw.last_name ?? ""}`.trim() || "(no name)", className: raw.class ?? "", errors, duplicateOf, input, guardian });
  }
  return { rows, unknownColumns, missingColumns };
}

export async function commitStudentImport(tx: Tx, actor: Actor, school: { code: string; settings: unknown }, csvText: string, opts: { includeDuplicates: boolean }) {
  const { rows, missingColumns } = await previewStudentImport(tx, csvText);
  if (missingColumns.length) throw new Error(`Missing required column(s): ${missingColumns.join(", ")}`);
  const term = await currentTerm(tx);
  const result = { created: 0, skipped: [] as { line: number; name: string; reason: string }[] };
  for (const r of rows) {
    if (r.errors.length) {
      result.skipped.push({ line: r.line, name: r.name, reason: r.errors.join("; ") });
      continue;
    }
    if (r.duplicateOf.length && !opts.includeDuplicates) {
      result.skipped.push({ line: r.line, name: r.name, reason: `Possible duplicate of ${r.duplicateOf.join(", ")}` });
      continue;
    }
    try {
      await tx.transaction(async (sp) => {
        await createStudent(sp, actor, school, r.input!, r.guardian ? [r.guardian] : [], { allowDuplicate: true, currentYearId: term?.year.id ?? null });
      });
      result.created++;
    } catch (e) {
      result.skipped.push({ line: r.line, name: r.name, reason: e instanceof Error ? e.message : "Could not save" });
    }
  }
  await audit(tx, actor, "data.import", "student", null, undefined, { created: result.created, skipped: result.skipped.length });
  return result;
}

/* ----------------------------- exports ----------------------------- */

export async function exportStudents(tx: Tx) {
  const classes = await tx.select({ id: schema.classes.id, name: schema.classes.name }).from(schema.classes);
  const cn = new Map(classes.map((c) => [c.id, c.name]));
  const students = await tx.select().from(schema.students).orderBy(asc(schema.students.lastName), asc(schema.students.firstName));
  const links = await tx
    .select({ studentId: schema.studentGuardians.studentId, g: schema.guardians })
    .from(schema.studentGuardians)
    .innerJoin(schema.guardians, eq(schema.guardians.id, schema.studentGuardians.guardianId));
  const gByStudent = new Map<string, (typeof links)[number]["g"]>();
  for (const l of links) if (!gByStudent.has(l.studentId)) gByStudent.set(l.studentId, l.g);
  const headers = ["student_no", "first_name", "other_names", "last_name", "gender", "date_of_birth", "class", "status", "admission_date", "hometown", "religion", "address", "previous_school", "nhis_number", "guardian_name", "guardian_relationship", "guardian_phone", "guardian_email"];
  const rows = students.map((s) => {
    const g = gByStudent.get(s.id);
    const med = (s.medical ?? {}) as Record<string, string>;
    return [s.studentNo, s.firstName, s.otherNames, s.lastName, s.gender, s.dateOfBirth, s.currentClassId ? cn.get(s.currentClassId) : "", s.status, s.admissionDate, s.hometown, s.religion, s.address, s.previousSchool, med.nhisNumber, g?.fullName, g?.relationship, g?.phone, g?.email];
  });
  return { headers, rows };
}

export async function exportStaff(tx: Tx) {
  const staff = await tx.select().from(schema.staff).orderBy(asc(schema.staff.lastName));
  const headers = ["staff_no", "title", "first_name", "last_name", "gender", "position", "phone", "email", "employment_type", "date_employed", "department", "status"];
  const rows = staff.map((s) => [s.staffNo, s.title, s.firstName, s.lastName, s.gender, s.position, s.phone, s.email, s.employmentType, s.dateEmployed, s.department, s.status]);
  return { headers, rows };
}

export async function exportAttendance(tx: Tx, from: string, to: string) {
  const classes = await tx.select({ id: schema.classes.id, name: schema.classes.name }).from(schema.classes);
  const cn = new Map(classes.map((c) => [c.id, c.name]));
  const rows = await tx
    .select({ date: schema.attendanceRecords.date, code: schema.attendanceRecords.status, note: schema.attendanceRecords.remark, classId: schema.attendanceRecords.classId, studentNo: schema.students.studentNo, first: schema.students.firstName, last: schema.students.lastName })
    .from(schema.attendanceRecords)
    .innerJoin(schema.students, eq(schema.students.id, schema.attendanceRecords.studentId))
    .where(and(gte(schema.attendanceRecords.date, from), lte(schema.attendanceRecords.date, to)))
    .orderBy(asc(schema.attendanceRecords.date), asc(schema.students.lastName));
  return {
    headers: ["date", "class", "student_no", "student_name", "code", "remark"],
    rows: rows.map((r) => [r.date, cn.get(r.classId) ?? "", r.studentNo, `${r.first} ${r.last}`, r.code, r.note]),
  };
}
