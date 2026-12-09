import type { Tx } from "@/db";
import { schema } from "@/db";

export interface Actor {
  schoolId: string;
  userId: string | null;
  userName?: string | null;
  ip?: string | null;
  /** roles & permissions of the actor; used by services for scoping */
  roles?: string[];
}

/** Record an audit entry in the same transaction as the change. */
export async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  entity: string,
  entityId: string | null,
  before?: unknown,
  after?: unknown,
) {
  await tx.insert(schema.auditLogs).values({
    schoolId: actor.schoolId,
    userId: actor.userId,
    userName: actor.userName ?? null,
    action,
    entity,
    entityId,
    before: before === undefined ? null : (before as object),
    after: after === undefined ? null : (after as object),
    ip: actor.ip ?? null,
  });
}
