"use client";
/**
 * Offline-first write queue (browser side).
 *
 * Every attendance/mark edit is written to IndexedDB first ("saved on this
 * device"), then sent to /api/sync in batches. The server applies each
 * mutation at most once (idempotent ids) and answers per mutation:
 * saved | conflict | error. Network failures keep items queued and retry with
 * exponential backoff; the `online` event triggers an immediate retry.
 */
import { openDB, type IDBPDatabase } from "idb";

export type MutationKind = "attendance" | "mark";
export type QueueStatus = "pending" | "sending" | "error" | "conflict";

export interface QueuedMutation {
  id: string;
  /** Logical record key, so a newer edit of the same cell replaces an older unsent one. */
  recordKey: string;
  kind: MutationKind;
  payload: Record<string, unknown>;
  status: QueueStatus;
  error?: string;
  serverValue?: unknown;
  attempts: number;
  createdAt: number;
}

export interface SyncResult {
  id: string;
  outcome: "saved" | "conflict" | "error";
  version?: number;
  serverValue?: unknown;
  error?: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();
const resultListeners = new Set<(m: QueuedMutation, r: SyncResult) => void>();
let dbp: Promise<IDBPDatabase> | null = null;
let flushing = false;
let backoff = 2000;
let timer: ReturnType<typeof setTimeout> | null = null;

function db() {
  dbp ??= openDB("skuul-offline", 1, {
    upgrade(d) {
      const m = d.createObjectStore("mutations", { keyPath: "id" });
      m.createIndex("recordKey", "recordKey");
      d.createObjectStore("cache");
    },
  });
  return dbp;
}

function emit() {
  for (const l of listeners) l();
}

export function subscribe(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function onResult(l: (m: QueuedMutation, r: SyncResult) => void) {
  resultListeners.add(l);
  return () => {
    resultListeners.delete(l);
  };
}

export async function allMutations(): Promise<QueuedMutation[]> {
  return (await db()).getAll("mutations");
}

/** Save an edit locally and schedule sync. Replaces any unsent edit of the same record. */
export async function enqueue(kind: MutationKind, recordKey: string, payload: Record<string, unknown>) {
  const d = await db();
  const tx = d.transaction("mutations", "readwrite");
  const older = await tx.store.index("recordKey").getAll(recordKey);
  for (const o of older) if (o.status !== "sending") await tx.store.delete(o.id);
  const m: QueuedMutation = { id: crypto.randomUUID(), recordKey, kind, payload, status: "pending", attempts: 0, createdAt: Date.now() };
  await tx.store.put(m);
  await tx.done;
  emit();
  scheduleFlush(300);
  return m;
}

export async function discard(id: string) {
  await (await db()).delete("mutations", id);
  emit();
}

export async function retryErrors() {
  const d = await db();
  for (const m of await d.getAll("mutations")) {
    if (m.status === "error") await d.put("mutations", { ...m, status: "pending" });
  }
  emit();
  scheduleFlush(0);
}

export function scheduleFlush(ms = backoff) {
  if (typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), ms);
}

export async function flush(): Promise<void> {
  if (flushing) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  flushing = true;
  try {
    const d = await db();
    const batch = (await d.getAll("mutations")).filter((m) => m.status === "pending").slice(0, 200);
    if (!batch.length) return;
    for (const m of batch) await d.put("mutations", { ...m, status: "sending" });
    emit();
    let results: SyncResult[];
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mutations: batch.map((m) => ({ id: m.id, kind: m.kind, payload: m.payload })) }),
      });
      if (res.status === 401) throw Object.assign(new Error("signed-out"), { fatal: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      results = (await res.json()).results;
    } catch (e) {
      // network or server failure: put everything back and retry later
      for (const m of batch) await d.put("mutations", { ...m, status: "pending", attempts: m.attempts + 1, error: (e as { fatal?: boolean }).fatal ? "Please sign in again to sync." : undefined });
      backoff = Math.min(backoff * 2, 60_000);
      emit();
      scheduleFlush(backoff);
      return;
    }
    backoff = 2000;
    for (const m of batch) {
      const r: SyncResult = results.find((x) => x.id === m.id) ?? { id: m.id, outcome: "error", error: "No response" };
      if (r.outcome === "saved") await d.delete("mutations", m.id);
      else await d.put("mutations", { ...m, status: r.outcome === "conflict" ? "conflict" : "error", error: r.error, serverValue: r.serverValue, attempts: m.attempts + 1 });
      for (const l of resultListeners) l(m, r);
    }
    emit();
    if ((await d.getAll("mutations")).some((m) => m.status === "pending")) scheduleFlush(100);
  } finally {
    flushing = false;
  }
}

/* -------- local cache for rosters / sheets (offline reads) -------- */

export async function cachePut(key: string, value: unknown) {
  await (await db()).put("cache", { value, at: Date.now() }, key);
}

export async function cacheGet<T>(key: string): Promise<{ value: T; at: number } | undefined> {
  return (await db()).get("cache", key);
}

/** Wipe local data (sign-out on shared computers). Returns false if unsynced edits exist. */
export async function clearLocalData(force = false): Promise<boolean> {
  const d = await db();
  const pending = (await d.getAll("mutations")).length;
  if (pending && !force) return false;
  await d.clear("mutations");
  await d.clear("cache");
  if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
  return true;
}

let started = false;
export function startSyncLoop() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => {
    backoff = 2000;
    scheduleFlush(0);
  });
  setInterval(() => scheduleFlush(0), 30_000);
  scheduleFlush(500);
}
