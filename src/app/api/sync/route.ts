import { NextResponse } from "next/server";
import { tenant } from "@/server/actions-util";
import { applySyncBatch } from "@/server/services/sync";
import { getViewer, type SchoolViewer } from "@/server/session";

/** Receives queued offline edits (attendance, marks). See src/lib/offline/queue.ts. */
export async function POST(req: Request) {
  const v = await getViewer();
  if (!v || !v.school) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!v.features.has("offline_sync") && !v.features.has("attendance")) return NextResponse.json({ error: "Not available" }, { status: 403 });
  let body: { mutations?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!Array.isArray(body.mutations)) return NextResponse.json({ error: "mutations[] required" }, { status: 400 });
  const results = await tenant(v as SchoolViewer, (tx, actor) => applySyncBatch(tx, actor, v.school!.settings.attendanceCodes, body.mutations!));
  return NextResponse.json({ results });
}
