/**
 * Offline sync conflict resolution (shared by the server sync endpoint and tests).
 *
 * Each synced record (attendance, marks) carries a server `version`. A client
 * edits a record offline starting from `baseVersion` (null if it had none)
 * and records `clientUpdatedAt`, the time the user made the edit.
 *
 * - No server record             -> insert.
 * - Server version == baseVersion -> nobody else changed it: apply.
 * - Server changed since then     -> last edit wins: apply if the client's edit
 *   is newer than the server's last change, otherwise keep the server value
 *   and report a conflict to the client so the user sees it.
 */
export type SyncDecision = "insert" | "apply" | "conflict";

export function decideSync(
  existing: { version: number; updatedAt: Date; clientUpdatedAt?: Date | null } | null,
  incoming: { baseVersion: number | null; clientUpdatedAt: Date },
): SyncDecision {
  if (!existing) return "insert";
  if (incoming.baseVersion !== null && incoming.baseVersion === existing.version) return "apply";
  const serverEditTime = existing.clientUpdatedAt ?? existing.updatedAt;
  return incoming.clientUpdatedAt.getTime() > serverEditTime.getTime() ? "apply" : "conflict";
}

export type SyncStatus = "local" | "pending" | "synced" | "error" | "conflict";
