/**
 * Feature flags. A school's enabled features = its plan's features, with
 * per-school overrides applied by the Super Admin. Code checks feature codes,
 * never plan names, so packages can be reshaped without code changes.
 */
export const FEATURES = {
  students: { name: "Student management", module: "core", phase: 1 },
  staff: { name: "Staff management", module: "core", phase: 1 },
  academics: { name: "Classes, subjects & terms", module: "core", phase: 1 },
  attendance: { name: "Student attendance", module: "attendance", phase: 1 },
  staff_attendance: { name: "Staff attendance", module: "attendance", phase: 1 },
  assessment: { name: "Assessment & marks entry", module: "academics", phase: 1 },
  report_cards: { name: "Report card engine", module: "academics", phase: 1 },
  parent_portal: { name: "Parent portal", module: "portal", phase: 1 },
  announcements: { name: "Announcements & calendar", module: "communication", phase: 1 },
  extracurricular: { name: "Extracurricular activities", module: "core", phase: 1 },
  offline_sync: { name: "Offline capture & sync", module: "core", phase: 1 },
  data_export: { name: "Data export", module: "core", phase: 1 },
  data_import: { name: "Data import (CSV)", module: "core", phase: 1 },
  student_portal: { name: "Student accounts & portal", module: "portal", phase: 2 },
  assignments: { name: "Assignments & submissions", module: "learning", phase: 2 },
  digital_classroom: { name: "Digital classroom & materials", module: "learning", phase: 2 },
  messaging: { name: "Parent-teacher messaging", module: "communication", phase: 2 },
  analytics_enhanced: { name: "Enhanced analytics", module: "analytics", phase: 2 },
  online_exams: { name: "Online examinations & question banks", module: "learning", phase: 3 },
  ai_assistant: { name: "AI study assistant", module: "learning", phase: 3 },
  analytics_advanced: { name: "Advanced analytics", module: "analytics", phase: 3 },
} as const;

export type FeatureCode = keyof typeof FEATURES;

/** Features that are built and usable in this release. */
export const IMPLEMENTED_PHASE = 1;

export function resolveFeatures(
  planFeatures: string[],
  overrides: { featureCode: string; enabled: boolean }[],
): Set<string> {
  const set = new Set(planFeatures);
  for (const o of overrides) {
    if (o.enabled) set.add(o.featureCode);
    else set.delete(o.featureCode);
  }
  return set;
}
