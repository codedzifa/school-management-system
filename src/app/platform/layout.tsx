import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requirePlatformAdmin } from "@/server/session";
import { redirect } from "next/navigation";
import { logoutAction } from "../login/actions";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const v = await requirePlatformAdmin();
  if (v.mustChangePassword) redirect("/account/password?first=1");
  return (
    <Shell
      brand={{ name: "Skuul Platform", subtitle: "Super Admin", color: "#1e293b", color2: "#0ea5e9" }}
      nav={[
        { href: "/platform", label: "Overview" },
        { href: "/platform/schools", label: "Schools" },
        { href: "/platform/plans", label: "Packages & pricing" },
        { href: "/platform/audit", label: "Platform audit log" },
      ]}
      user={{ name: v.userName, role: "Super Admin" }}
      logoutAction={logoutAction}
    >
      {children}
    </Shell>
  );
}
