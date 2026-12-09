"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SyncIndicator } from "./sync-indicator";
import { cx } from "./ui";

export interface NavItem {
  href: string;
  label: string;
  group?: string;
  locked?: boolean;
}

export function Shell({
  brand,
  nav,
  user,
  children,
  logoutAction,
  showSync = false,
}: {
  brand: { name: string; subtitle?: string; logoUrl?: string | null; color: string; color2?: string };
  nav: NavItem[];
  user: { name: string; role: string };
  children: ReactNode;
  logoutAction: () => Promise<void>;
  showSync?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const groups = [...new Set(nav.map((n) => n.group ?? ""))];
  const isActive = (href: string) => (href === "/app" || href === "/platform" || href === "/portal" ? path === href : path === href || path.startsWith(href + "/"));
  const best = nav.filter((n) => isActive(n.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const sidebar = (
    <nav className="flex h-full flex-col gap-4 overflow-y-auto px-3 py-4" aria-label="Main">
      {groups.map((g) => (
        <div key={g}>
          {g && <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/50">{g}</div>}
          <ul className="space-y-0.5">
            {nav
              .filter((n) => (n.group ?? "") === g)
              .map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    onClick={() => setOpen(false)}
                    aria-current={best === n.href ? "page" : undefined}
                    className={cx(
                      "flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm",
                      best === n.href ? "bg-white/15 font-semibold text-white" : "text-white/80 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    {n.label}
                    {n.locked && <span className="rounded bg-white/15 px-1.5 text-[10px] uppercase tracking-wide">Upgrade</span>}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div style={{ ["--brand" as string]: brand.color, ["--brand-2" as string]: brand.color2 ?? brand.color }} className="min-h-dvh">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-brand lg:flex">
        <BrandBlock brand={brand} />
        {sidebar}
      </aside>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-brand">
            <BrandBlock brand={brand} />
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M3 5h14v2H3zM3 9h14v2H3zM3 13h14v2H3z" />
            </svg>
          </button>
          <div className="truncate text-sm font-medium text-slate-700 lg:hidden">{brand.name}</div>
          <div className="ml-auto flex items-center gap-3">
            {showSync && <SyncIndicator />}
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium leading-tight">{user.name}</div>
              <div className="text-xs text-slate-500">{user.role}</div>
            </div>
            <Link href="/account/password" className="rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100">
              Password
            </Link>
            <form
              action={logoutAction}
              onSubmit={(e) => {
                const form = e.currentTarget;
                if (form.dataset.cleared) return;
                e.preventDefault();
                void (async () => {
                  try {
                    const { clearLocalData } = await import("@/lib/offline/queue");
                    if (!(await clearLocalData(false))) {
                      if (!window.confirm("Some attendance or marks saved on this device have not reached the server yet. Signing out now will discard them. Sign out anyway?")) return;
                      await clearLocalData(true);
                    }
                  } catch {
                    /* IndexedDB unavailable: nothing stored locally */
                  }
                  form.dataset.cleared = "1";
                  form.requestSubmit();
                })();
              }}
            >
              <button className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">Sign out</button>
            </form>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

function BrandBlock({ brand }: { brand: { name: string; subtitle?: string; logoUrl?: string | null } }) {
  return (
    <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
      {brand.logoUrl ? (
        <img src={brand.logoUrl} alt="" className="h-10 w-10 rounded-lg bg-white object-contain p-0.5" />
      ) : (
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 text-sm font-bold text-white">
          {brand.name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")}
        </span>
      )}
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-white">{brand.name}</div>
        {brand.subtitle && <div className="truncate text-xs text-white/60">{brand.subtitle}</div>}
      </div>
    </div>
  );
}
