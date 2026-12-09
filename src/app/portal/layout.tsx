import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { fileUrl } from "@/components/ui";
import { requireViewer } from "@/server/session";
import { logoutAction } from "../login/actions";

export default async function PortalLayout({ children }: { children: ReactNode }) {
  const v = await requireViewer();
  if (!v.school || !v.permissions.has("portal.parent")) redirect("/login?error=forbidden");
  if (v.mustChangePassword) redirect("/account/password?first=1");
  const hasStaff = v.roles.some((r) => r !== "parent");
  return (
    <Shell
      brand={{ name: v.school.name, subtitle: "Parent portal", logoUrl: fileUrl(v.school.logoKey), color: v.school.primaryColor, color2: v.school.secondaryColor }}
      nav={[{ href: "/portal", label: "My children" }, ...(hasStaff ? [{ href: "/app", label: "Staff area" }] : [])]}
      user={{ name: v.userName, role: "Parent / Guardian" }}
      logoutAction={logoutAction}
    >
      {!v.features.has("parent_portal") ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The parent portal is not available for this school at the moment. Please contact the school.</div>
      ) : (
        children
      )}
    </Shell>
  );
}
