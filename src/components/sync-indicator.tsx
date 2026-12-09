"use client";

import { useEffect, useState } from "react";
import { allMutations, retryErrors, startSyncLoop, subscribe } from "@/lib/offline/queue";
import { cx } from "./ui";

/** Header badge: online/offline and how many edits are waiting to sync. */
export function SyncIndicator() {
  const [online, setOnline] = useState(true);
  const [counts, setCounts] = useState({ pending: 0, error: 0, conflict: 0 });
  useEffect(() => {
    startSyncLoop();
    const refresh = async () => {
      const all = await allMutations();
      setCounts({
        pending: all.filter((m) => m.status === "pending" || m.status === "sending").length,
        error: all.filter((m) => m.status === "error").length,
        conflict: all.filter((m) => m.status === "conflict").length,
      });
    };
    const upd = () => setOnline(navigator.onLine);
    upd();
    void refresh();
    window.addEventListener("online", upd);
    window.addEventListener("offline", upd);
    const unsub = subscribe(() => void refresh());
    return () => {
      window.removeEventListener("online", upd);
      window.removeEventListener("offline", upd);
      unsub();
    };
  }, []);
  let text = "All changes synced";
  let tone = "bg-emerald-50 text-emerald-700";
  if (!online) {
    text = counts.pending ? `Offline · ${counts.pending} saved on this device` : "Offline";
    tone = "bg-slate-200 text-slate-700";
  } else if (counts.error) {
    text = `${counts.error} failed to sync`;
    tone = "bg-red-50 text-red-700";
  } else if (counts.conflict) {
    text = `${counts.conflict} conflict${counts.conflict > 1 ? "s" : ""}`;
    tone = "bg-amber-50 text-amber-800";
  } else if (counts.pending) {
    text = `Syncing ${counts.pending}…`;
    tone = "bg-blue-50 text-blue-700";
  }
  return (
    <button
      type="button"
      onClick={() => counts.error && void retryErrors()}
      title={counts.error ? "Click to retry" : undefined}
      className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", tone)}
      aria-live="polite"
      data-testid="sync-indicator"
    >
      <span className={cx("h-2 w-2 rounded-full", online ? "bg-current" : "bg-slate-500")} />
      {text}
    </button>
  );
}
