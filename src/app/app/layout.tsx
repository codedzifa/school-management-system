import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Shell, type NavItem } from "@/components/shell";
import { fileUrl } from "@/components/ui";
import { FEATURES, IMPLEMENTED_PHASE, type FeatureCode } from "@/lib/features";
import { ROLES, SCHOOL_STAFF_ROLES, type Permission, type Role } from "@/lib/rbac";
import { requireViewer } from "@/server/session";
import { logoutAction } from "../login/actions";

type Item = NavItem & { perm?: Permission[]; feature?: FeatureCode };

const ITEMS: Item[] = [
  { href: "/app", label: "Dashboard" },
  { href: "/app/students", label: "Students", group: "People", perm: ["students.view"], feature: "students" },
  { href: "/app/staff", label: "Staff", group: "People", perm: ["staff.view"], feature: "staff" },
  { href: "/app/activities", label: "Clubs & activities", group: "People", perm: ["activities.manage"], feature: "extracurricular" },
  { href: "/app/attendance", label: "Attendance", group: "Daily", perm: ["attendance.take", "attendance.manage"], feature: "attendance" },
  { href: "/app/staff-attendance", label: "Staff attendance", group: "Daily", perm: ["staff_attendance.manage"], feature: "staff_attendance" },
  { href: "/app/announcements", label: "Announcements & calendar", group: "Daily", perm: ["announcements.manage"], feature: "announcements" },
  { href: "/app/marks", label: "Marks entry", group: "Academics", perm: ["marks.enter", "marks.manage"], feature: "assessment" },
  { href: "/app/reports", label: "Results & report cards", group: "Academics", perm: ["reports.view"], feature: "report_cards" },
  { href: "/app/assessment", label: "Assessment setup", group: "Academics", perm: ["assessment.configure"], feature: "assessment" },
  { href: "/app/reports/templates", label: "Report templates", group: "Academics", perm: ["reports.templates"], feature: "report_cards" },
  { href: "/app/academics", label: "Classes, subjects & terms", group: "Academics", perm: ["academics.manage"], feature: "academics" },
  { href: "/app/settings", label: "School settings", group: "Administration", perm: ["school.settings"] },
  { href: "/app/users", label: "User accounts", group: "Administration", perm: ["users.manage"] },
  { href: "/app/data", label: "Import & export", group: "Administration", perm: ["data.export", "data.import"] },
  { href: "/app/audit", label: "Audit log", group: "Administration", perm: ["audit.view"] },
  { href: "/app/subscription", label: "Subscription", group: "Administration", perm: ["subscription.view"] },
];

export default async function SchoolLayout({ children }: { children: ReactNode }) {
  const v = await requireViewer();
  if (!v.school) redirect(v.roles.includes("super_admin") ? "/platform" : "/login");
  if (!v.roles.some((r) => SCHOOL_STAFF_ROLES.includes(r as Role))) redirect("/portal");
  if (v.mustChangePassword) redirect("/account/password?first=1");

  const nav: NavItem[] = ITEMS.filter((i) => (!i.perm || i.perm.some((p) => v.permissions.has(p))) && (!i.feature || v.features.has(i.feature) || !v.subscription?.usable)).map(({ href, label, group }) => ({ href, label, group }));
  // Later-phase modules are listed so schools can see the upgrade path, clearly marked.
  const upcoming = (Object.entries(FEATURES) as [FeatureCode, (typeof FEATURES)[FeatureCode]][]).filter(([, f]) => f.phase > IMPLEMENTED_PHASE && f.module !== "analytics");
  for (const [code, f] of upcoming) nav.push({ href: `/app/upgrade?feature=${code}`, label: f.name, group: "Coming next", locked: true });

  const role = v.roles.map((r) => ROLES[r as Role]).filter(Boolean)[0] ?? "";
  return (
    <Shell
      brand={{ name: v.school.name, subtitle: v.plan ? `${v.plan.name} package` : undefined, logoUrl: fileUrl(v.school.logoKey), color: v.school.primaryColor, color2: v.school.secondaryColor }}
      nav={nav}
      user={{ name: v.userName, role }}
      logoutAction={logoutAction}
      showSync={v.features.has("offline_sync")}
    >
      {v.subscription && !v.subscription.usable && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {v.subscription.reason}. Your data is safe, but most features are paused until the subscription is renewed. Please contact the platform administrator.
        </div>
      )}
      {v.subscription?.usable && v.subscription.reason !== "Active" && v.subscription.reason !== "Trial" && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{v.subscription.reason}.</div>
      )}
      {children}
    </Shell>
  );
}
