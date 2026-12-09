import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import type { AttendanceCode } from "@/lib/school-settings";
import { saveAttendance, attendanceEntry, type ScopedActor } from "./attendance";
import { markEntry, saveMarks } from "./assessment";

export const mutationSchema = z.object({
  id: z.string().min(8).max(80), // client-generated, unique per change
  kind: z.enum(["attendance", "mark"]),
  payload: z.unknown(),
});

export type SyncOutcome = { id: string; outcome: "saved" | "conflict" | "error"; version?: number; serverValue?: unknown; error?: string };

/**
 * Apply a batch of offline mutations. Each mutation:
 *  - is applied at most once (its id is recorded; replays return the first result),
 *  - runs in its own savepoint, so one bad record does not block the rest,
 *  - goes through the same permission checks and conflict rules as online saves.
 */
export async function applySyncBatch(tx: Tx, actor: ScopedActor, codes: AttendanceCode[], raw: unknown[]): Promise<SyncOutcome[]> {
  const out: SyncOutcome[] = [];
  for (const r of raw.slice(0, 500)) {
    const parsed = mutationSchema.safeParse(r);
    if (!parsed.success) {
      out.push({ id: String((r as { id?: string })?.id ?? "?"), outcome: "error", error: "Invalid mutation" });
      continue;
    }
    const m = parsed.data;
    const [done] = await tx.select().from(schema.syncMutations).where(eq(schema.syncMutations.clientMutationId, `${actor.schoolId}:${m.id}`));
    if (done) {
      out.push(done.result as SyncOutcome);
      continue;
    }
    let result: SyncOutcome;
    try {
      result = await tx.transaction(async (sp) => {
        const [res] =
          m.kind === "attendance"
            ? await saveAttendance(sp, actor, codes, [attendanceEntry.parse(m.payload)])
            : await saveMarks(sp, actor, [markEntry.parse(m.payload)]);
        return { id: m.id, outcome: res.outcome, version: res.version, serverValue: res.serverValue } as SyncOutcome;
      });
    } catch (e) {
      result = { id: m.id, outcome: "error", error: e instanceof z.ZodError ? "Invalid data" : (e as Error).message };
    }
    if (result.outcome !== "error") {
      await tx.insert(schema.syncMutations).values({ clientMutationId: `${actor.schoolId}:${m.id}`, schoolId: actor.schoolId, userId: actor.userId, kind: m.kind, result });
    }
    out.push(result);
  }
  return out;
}
