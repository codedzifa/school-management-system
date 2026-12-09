import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@/db";
import { PageHeader, buttonClass } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { tenant } from "@/server/actions-util";
import { classLabel } from "@/server/services/academics";
import { assertCanTakeAttendance, monthlyRegister } from "@/server/services/attendance";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Monthly register" };

export default async function MonthlyRegister({ searchParams }: { searchParams: Promise<{ class?: string; month?: string }> }) {
  const v = await requireSchool({ anyOf: ["attendance.take", "attendance.manage"], feature: "attendance" });
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : new Date().toISOString().slice(0, 7);
  const d = await tenant(v, async (tx, actor) => {
    if (!sp.class) return null;
    const [cls] = await tx.select().from(schema.classes).where(eq(schema.classes.id, sp.class));
    if (!cls) return null;
    await assertCanTakeAttendance(tx, actor, cls.id);
    return { cls, reg: await monthlyRegister(tx, cls.id, month, v.school.settings.attendanceCodes) };
  });
  if (!d) notFound();
  const [y, m] = month.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const codes = v.school.settings.attendanceCodes;
  return (
    <>
      <PageHeader
        back={{ href: `/app/attendance?class=${d.cls.id}`, label: "Register" }}
        title={`${classLabel(d.cls)} · ${title}`}
        subtitle={`${v.school.name} · ${d.reg.days.length} school days recorded`}
        actions={
          <>
            <a className={buttonClass("secondary")} href={`?class=${d.cls.id}&month=${prev}`}>
              ← Previous
            </a>
            <a className={buttonClass("secondary")} href={`?class=${d.cls.id}&month=${next}`}>
              Next →
            </a>
            <a className={buttonClass("secondary")} href={`/api/export/attendance?class=${d.cls.id}&month=${month}`}>
              CSV
            </a>
            <PrintButton />
          </>
        }
      />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm print:border-0 print:p-0">
        <table className="grid-table w-full text-xs">
          <thead>
            <tr className="bg-slate-50">
              <th className="text-left">#</th>
              <th className="text-left">Name</th>
              {d.reg.days.map((day) => (
                <th key={day} className="w-6 text-center font-normal">
                  {Number(day.slice(8))}
                </th>
              ))}
              {codes.map((c) => (
                <th key={c.code} className="text-center">
                  {c.code}
                </th>
              ))}
              <th className="text-center">%</th>
            </tr>
          </thead>
          <tbody>
            {d.reg.grid.map((g, i) => (
              <tr key={g.student.id}>
                <td>{i + 1}</td>
                <td className="whitespace-nowrap">
                  {g.student.lastName}, {g.student.firstName}
                </td>
                {d.reg.days.map((day) => {
                  const s = g.byDay[day];
                  return (
                    <td key={day} className="text-center font-semibold" style={{ color: codes.find((c) => c.code === s)?.color }}>
                      {s ?? ""}
                    </td>
                  );
                })}
                {codes.map((c) => (
                  <td key={c.code} className="text-center tabular-nums">
                    {g.summary.byCode[c.code] ?? 0}
                  </td>
                ))}
                <td className="text-center tabular-nums">{g.summary.rate ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">Key: {codes.map((c) => `${c.code} = ${c.label}`).join(", ")}. Percentage counts {codes.filter((c) => c.countsPresent).map((c) => c.label.toLowerCase()).join(" and ")} as present.</p>
      </div>
    </>
  );
}
