import { NextResponse } from "next/server";
import { tenant } from "@/server/actions-util";
import { assertCanTakeAttendance, classRegister } from "@/server/services/attendance";
import { getViewer, type SchoolViewer } from "@/server/session";

/** JSON register for one class and date. Cached by the service worker for offline use. */
export async function GET(req: Request) {
  const v = await getViewer();
  if (!v?.school) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const classId = url.searchParams.get("classId") ?? "";
  const date = url.searchParams.get("date") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(classId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    const rows = await tenant(v as SchoolViewer, async (tx, actor) => {
      await assertCanTakeAttendance(tx, actor, classId);
      return classRegister(tx, classId, date);
    });
    return NextResponse.json({ rows, date, classId }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 403 });
  }
}
