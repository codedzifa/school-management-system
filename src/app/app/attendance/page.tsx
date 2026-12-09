import Link from "next/link";
import { Alert, Card, EmptyState, PageHeader, buttonClass, cx } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { classLabel, classesTaughtAsClassTeacher, listClasses, staffForUser } from "@/server/services/academics";
import { classRegister } from "@/server/services/attendance";
import { requireSchool } from "@/server/session";
import { Register } from "./register";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ class?: string; date?: string }> }) {
  const v = await requireSchool({ anyOf: ["attendance.take", "attendance.manage"], feature: "attendance" });
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const d = await tenant(v, async (tx, actor) => {
    let classes = (await listClasses(tx)).map((c) => c.cls);
    if (!actor.permissions.has("attendance.manage")) {
      const me = await staffForUser(tx, actor.userId);
      classes = me ? await classesTaughtAsClassTeacher(tx, me.id) : [];
    }
    const selected = classes.find((c) => c.id === sp.class) ?? (classes.length === 1 ? classes[0] : null);
    const rows = selected ? await classRegister(tx, selected.id, date) : [];
    return { classes, selected, rows };
  });

  return (
    <>
      <PageHeader
        title="Attendance register"
        subtitle="Tap a code for each learner. Works without internet."
        actions={
          d.selected && (
            <Link className={buttonClass("secondary")} href={`/app/attendance/monthly?class=${d.selected.id}&month=${date.slice(0, 7)}`}>
              Monthly register
            </Link>
          )
        }
      />
      {!d.classes.length ? (
        <EmptyState title="No classes to mark">You are not the class teacher of any class. Ask an administrator to assign you a class.</EmptyState>
      ) : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap gap-2">
              {d.classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/app/attendance?class=${c.id}&date=${date}`}
                  className={cx("rounded-lg border px-3 py-1.5 text-sm font-medium", d.selected?.id === c.id ? "border-brand bg-brand text-brand-ink" : "border-slate-200 hover:bg-slate-50")}
                >
                  {classLabel(c)}
                </Link>
              ))}
            </div>
          </Card>
          {d.selected ? (
            <Register key={d.selected.id} classId={d.selected.id} className={classLabel(d.selected)} initialDate={date} initialRows={d.rows} codes={v.school.settings.attendanceCodes} today={today} />
          ) : (
            <Alert>Choose a class to open its register.</Alert>
          )}
        </>
      )}
    </>
  );
}
