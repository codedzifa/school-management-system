import Link from "next/link";
import { BarList, Columns } from "@/components/charts";
import { Alert, Card, LinkButton, Stat, fmtDate } from "@/components/ui";
import { classLabel, currentTerm } from "@/server/services/academics";
import { dailyAttendanceTrend } from "@/server/services/attendance";
import { schoolDashboard, subjectPerformance } from "@/server/services/dashboard";
import { tenant } from "@/server/actions-util";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const v = await requireSchool();
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const from = daysAgo(45);
  const presentCodes = v.school.settings.attendanceCodes.filter((c) => c.countsPresent).map((c) => c.code);
  const { d, trend, term, perf } = await tenant(v, async (tx) => {
    const term = await currentTerm(tx);
    return {
      d: await schoolDashboard(tx, today, presentCodes),
      trend: await dailyAttendanceTrend(tx, from, today, presentCodes),
      term,
      perf: term ? await subjectPerformance(tx, term.term.id) : [],
    };
  });
  const active = d.students.active ?? 0;
  const lastDay = trend.at(-1);

  return (
    <div className="space-y-6">
      {sp.error === "forbidden" && <Alert tone="amber">You do not have permission to open that page.</Alert>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Akwaaba, {v.userName.split(" ").slice(0, 2).join(" ")}</h1>
          <p className="text-sm text-slate-500">
            {term ? `${term.year.name} · ${term.term.name} (${fmtDate(term.term.startsOn)} – ${fmtDate(term.term.endsOn)})` : "No current term set. Set one under Classes, subjects & terms."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {v.permissions.has("students.manage") && <LinkButton href="/app/students/new">Admit student</LinkButton>}
          {(v.permissions.has("attendance.take") || v.permissions.has("attendance.manage")) && (
            <LinkButton href="/app/attendance" variant="secondary">
              Take attendance
            </LinkButton>
          )}
          {v.permissions.has("marks.enter") && (
            <LinkButton href="/app/marks" variant="secondary">
              Enter marks
            </LinkButton>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="brand" label="Active students" value={active} hint={`${d.byGender.female ?? 0} girls · ${d.byGender.male ?? 0} boys`} />
        <Stat label="Teaching staff" value={d.teaching} hint={`${d.nonTeaching} non-teaching`} />
        <Stat
          label="Attendance today"
          value={d.today.rate === null ? "—" : `${d.today.rate}%`}
          hint={d.today.total ? `${d.today.present}/${d.today.total} present · ${d.today.classesMarked} of ${d.perClass.length} classes marked` : lastDay ? `Last recorded ${fmtDate(lastDay.date)}` : "Not taken yet"}
        />
        <Stat label="Admissions this year" value={d.admissionsThisYear} hint={`${d.withdrawalsThisYear} withdrawn or transferred`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Daily attendance rate, last 45 days" className="lg:col-span-2">
          <Columns
            data={trend.map((t) => ({ label: fmtDate(t.date, { day: "numeric", month: "short" }), value: t.total ? Math.round((t.present / t.total) * 1000) / 10 : null, tooltip: `${fmtDate(t.date)}: ${t.present}/${t.total} present` }))}
            caption="Present and late count as present. Hover a day for counts."
          />
        </Card>
        <Card title="Students per class">
          <BarList data={d.perClass.map((c) => ({ label: classLabel(c), value: c.n }))} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={term ? `Average score by subject, ${term.term.name}` : "Average score by subject"} className="lg:col-span-2" actions={<Link className="text-xs font-medium text-brand" href="/app/reports">Results →</Link>}>
          <BarList data={perf.map((p) => ({ label: p.name, value: p.average, hint: `${p.students} students` }))} max={100} emptyText="Averages appear here once report cards have been generated for the current term." />
        </Card>
        <Card title="Recent activity">
          <ul className="space-y-2 text-sm">
            {d.recent.map((r) => (
              <li key={r.id} className="flex justify-between gap-2">
                <span className="truncate text-slate-700">
                  <span className="font-medium">{r.userName ?? "System"}</span> · {r.action.replace(/[._]/g, " ")}
                </span>
                <span className="shrink-0 text-xs text-slate-400">{fmtDate(r.createdAt, { day: "numeric", month: "short" })}</span>
              </li>
            ))}
            {!d.recent.length && <li className="text-slate-500">Nothing yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function daysAgo(n: number) {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
}
