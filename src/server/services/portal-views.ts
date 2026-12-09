import "server-only";
import type { SchoolViewer } from "../session";
import { tenant } from "../actions-util";
import { currentTerm } from "./academics";
import { studentAttendance } from "./attendance";
import { announcementsFor, assertParentOf, guardianChildren, publishedReportsFor, upcomingEvents } from "./portal";

export async function portalHome(v: SchoolViewer) {
  const today = new Date().toISOString().slice(0, 10);
  return tenant(v, async (tx) => {
    const { guardian, children } = await guardianChildren(tx, v.userId);
    const term = await currentTerm(tx);
    const kids = [];
    for (const c of children) {
      const att = term ? await studentAttendance(tx, c.student.id, term.term.startsOn, term.term.endsOn < today ? term.term.endsOn : today, v.school.settings.attendanceCodes) : null;
      const reports = await publishedReportsFor(tx, c.student.id);
      kids.push({ ...c, attendance: att, latestReport: reports[0] ?? null });
    }
    return { guardian, children: kids, term, announcements: await announcementsFor(tx, "parents", 10), events: await upcomingEvents(tx, today, 10) };
  });
}

export async function portalChild(v: SchoolViewer, studentId: string) {
  const today = new Date().toISOString().slice(0, 10);
  return tenant(v, async (tx) => {
    const child = await assertParentOf(tx, v.userId, studentId);
    const term = await currentTerm(tx);
    const att = term ? await studentAttendance(tx, studentId, term.term.startsOn, term.term.endsOn < today ? term.term.endsOn : today, v.school.settings.attendanceCodes) : null;
    const reports = await publishedReportsFor(tx, studentId);
    return { child, term, attendance: att, reports };
  });
}
