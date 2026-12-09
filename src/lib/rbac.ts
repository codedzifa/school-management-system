/**
 * Role-based access control.
 *
 * A user can hold several roles. Permissions are the union of their roles'
 * permissions. Row-level scoping (a class teacher only takes attendance for
 * their own class, a subject teacher only enters marks for subjects assigned
 * to them, a parent only sees their own children) is enforced in the
 * services on top of these permissions.
 */

export const ROLES = {
  super_admin: "Super Administrator",
  proprietor: "School Proprietor",
  headteacher: "Principal / Headteacher",
  deputy_head: "Vice Principal / Deputy Head",
  school_admin: "School Administrator",
  academic_coordinator: "Academic Coordinator",
  class_teacher: "Class Teacher",
  subject_teacher: "Subject Teacher",
  bursar: "Accountant / Bursar",
  librarian: "Librarian",
  student: "Student",
  parent: "Parent / Guardian",
} as const;

export type Role = keyof typeof ROLES;
export const SCHOOL_STAFF_ROLES: Role[] = [
  "proprietor",
  "headteacher",
  "deputy_head",
  "school_admin",
  "academic_coordinator",
  "class_teacher",
  "subject_teacher",
  "bursar",
  "librarian",
];

export const PERMISSIONS = {
  "school.settings": "Manage school profile, branding and settings",
  "users.manage": "Create user accounts and assign roles",
  "students.view": "View student records",
  "students.manage": "Admit, edit, promote and change student status",
  "staff.view": "View staff records",
  "staff.manage": "Register and edit staff",
  "academics.manage": "Manage years, terms, levels, classes and subjects",
  "attendance.take": "Take attendance for own classes",
  "attendance.manage": "Take and correct attendance for any class",
  "staff_attendance.manage": "Record staff attendance",
  "assessment.configure": "Configure assessment schemes, weights and grading",
  "marks.enter": "Enter marks for assigned subjects",
  "marks.manage": "Enter and correct marks for any subject",
  "reports.view": "View computed results and report cards",
  "reports.generate": "Generate report cards",
  "reports.publish": "Publish report cards to parents",
  "reports.templates": "Design report card templates",
  "remarks.class_teacher": "Write class teacher remarks and conduct ratings",
  "remarks.head": "Write headteacher remarks and decide promotion",
  "announcements.manage": "Post announcements and calendar events",
  "activities.manage": "Manage clubs and extracurricular activities",
  "audit.view": "View the audit log",
  "data.export": "Export school data",
  "data.import": "Import data from CSV/Excel",
  "subscription.view": "View the school's subscription",
  "portal.parent": "Use the parent portal",
} as const;

export type Permission = keyof typeof PERMISSIONS;

const ALL_SCHOOL: Permission[] = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => p !== "portal.parent");

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [],
  proprietor: ALL_SCHOOL,
  headteacher: ALL_SCHOOL,
  deputy_head: ALL_SCHOOL.filter((p) => !["users.manage", "subscription.view"].includes(p)),
  school_admin: [
    "school.settings",
    "users.manage",
    "students.view",
    "students.manage",
    "staff.view",
    "staff.manage",
    "academics.manage",
    "attendance.manage",
    "attendance.take",
    "staff_attendance.manage",
    "reports.view",
    "reports.generate",
    "announcements.manage",
    "activities.manage",
    "audit.view",
    "data.export",
    "data.import",
    "subscription.view",
  ],
  academic_coordinator: [
    "students.view",
    "staff.view",
    "academics.manage",
    "attendance.manage",
    "attendance.take",
    "assessment.configure",
    "marks.enter",
    "marks.manage",
    "reports.view",
    "reports.generate",
    "reports.templates",
    "remarks.class_teacher",
    "announcements.manage",
  ],
  class_teacher: ["students.view", "attendance.take", "marks.enter", "reports.view", "remarks.class_teacher"],
  subject_teacher: ["students.view", "marks.enter", "reports.view"],
  bursar: ["students.view", "staff.view", "subscription.view", "data.export"],
  librarian: ["students.view"],
  student: [],
  parent: ["portal.parent"],
};

export function permissionsFor(roles: readonly string[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r as Role] ?? []) set.add(p);
  return set;
}

export function can(roles: readonly string[], permission: Permission): boolean {
  return permissionsFor(roles).has(permission);
}

export function isValidRole(r: string): r is Role {
  return r in ROLES;
}

/** Where a user lands after login. */
export function homeFor(roles: readonly string[]): string {
  if (roles.includes("super_admin")) return "/platform";
  if (roles.some((r) => SCHOOL_STAFF_ROLES.includes(r as Role))) return "/app";
  if (roles.includes("parent")) return "/portal";
  return "/login?error=no-access";
}
