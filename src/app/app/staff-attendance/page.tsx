import { ActionForm, SubmitButton } from "@/components/form";
import { Card, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { staffRegister } from "@/server/services/attendance";
import { staffName } from "@/server/services/staff";
import { requireSchool } from "@/server/session";
import { saveStaffAttendanceAction } from "./actions";

export const metadata = { title: "Staff attendance" };

export default async function StaffAttendance({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const v = await requireSchool({ permission: "staff_attendance.manage", feature: "staff_attendance" });
  const today = new Date().toISOString().slice(0, 10);
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const rows = await tenant(v, (tx) => staffRegister(tx, date));
  const codes = v.school.settings.attendanceCodes;
  return (
    <>
      <PageHeader title="Staff attendance" subtitle="Daily staff register with arrival and departure times." />
      <form className="mb-4 flex items-end gap-2">
        <label className="text-xs font-medium text-slate-700">
          Date
          <input type="date" name="date" defaultValue={date} max={today} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <button className={buttonClass("secondary")}>Open</button>
      </form>
      <Card padded={false}>
        <ActionForm action={saveStaffAttendanceAction}>
          <input type="hidden" name="date" value={date} />
          <Table>
            <thead>
              <tr>
                <Th>Staff</Th>
                <Th>Status</Th>
                <Th>Arrived</Th>
                <Th>Left</Th>
                <Th>Remark</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ staff: s, record: r }) => (
                <tr key={s.id}>
                  <Td>
                    <input type="hidden" name="staffId" value={s.id} />
                    <span className="font-medium">{staffName(s)}</span>
                    <div className="text-xs text-slate-500">{s.position}</div>
                  </Td>
                  <Td>
                    <select name={`status_${s.id}`} defaultValue={r?.status ?? ""} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" aria-label={`Status for ${staffName(s)}`}>
                      <option value="">—</option>
                      {codes.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Td>
                  <Td>
                    <input type="time" name={`in_${s.id}`} defaultValue={r?.checkIn ?? ""} className="rounded-lg border border-slate-300 px-2 py-1 text-sm" aria-label="Arrived" />
                  </Td>
                  <Td>
                    <input type="time" name={`out_${s.id}`} defaultValue={r?.checkOut ?? ""} className="rounded-lg border border-slate-300 px-2 py-1 text-sm" aria-label="Left" />
                  </Td>
                  <Td>
                    <input name={`remark_${s.id}`} defaultValue={r?.remark ?? ""} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-sm" aria-label="Remark" />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="p-4">
            <SubmitButton>Save register</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}
