/**
 * Per-school configuration stored in schools.settings (JSON).
 * Always read through `normalizeSettings` so older rows get new defaults.
 */
import { DEFAULT_STAFF_ID_FORMAT, DEFAULT_STUDENT_ID_FORMAT } from "./id-format";

export interface AttendanceCode {
  code: string;
  label: string;
  /** Counts as present for attendance statistics. */
  countsPresent: boolean;
  color: string;
}

export interface CustomFieldDef {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options?: string[];
  showOnReport?: boolean;
}

export interface SchoolSettings {
  studentIdFormat: string;
  staffIdFormat: string;
  attendanceCodes: AttendanceCode[];
  studentCustomFields: CustomFieldDef[];
  /** Label used for "Term" (some schools use Semester / Trimester). */
  termLabel: string;
  /** Headteacher title on reports, e.g. "Headmistress", "Principal". */
  headTitle: string;
  headName: string;
}

export const DEFAULT_ATTENDANCE_CODES: AttendanceCode[] = [
  { code: "P", label: "Present", countsPresent: true, color: "#16a34a" },
  { code: "A", label: "Absent", countsPresent: false, color: "#dc2626" },
  { code: "L", label: "Late", countsPresent: true, color: "#d97706" },
  { code: "E", label: "Excused", countsPresent: false, color: "#2563eb" },
];

export const DEFAULT_SETTINGS: SchoolSettings = {
  studentIdFormat: DEFAULT_STUDENT_ID_FORMAT,
  staffIdFormat: DEFAULT_STAFF_ID_FORMAT,
  attendanceCodes: DEFAULT_ATTENDANCE_CODES,
  studentCustomFields: [],
  termLabel: "Term",
  headTitle: "Headteacher",
  headName: "",
};

export function normalizeSettings(raw: unknown): SchoolSettings {
  const s = (raw ?? {}) as Partial<SchoolSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    attendanceCodes: s.attendanceCodes?.length ? s.attendanceCodes : DEFAULT_ATTENDANCE_CODES,
    studentCustomFields: s.studentCustomFields ?? [],
  };
}

export function attendanceSummary(
  statuses: string[],
  codes: AttendanceCode[],
): { total: number; present: number; absent: number; byCode: Record<string, number>; rate: number | null } {
  const byCode: Record<string, number> = {};
  let present = 0;
  for (const s of statuses) {
    byCode[s] = (byCode[s] ?? 0) + 1;
    if (codes.find((c) => c.code === s)?.countsPresent) present++;
  }
  const total = statuses.length;
  return { total, present, absent: total - present, byCode, rate: total ? Math.round((present / total) * 1000) / 10 : null };
}
