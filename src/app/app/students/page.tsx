import Link from "next/link";
import { Avatar, Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th, buttonClass, fileUrl, statusTone } from "@/components/ui";
import { inputClassName } from "@/components/form";
import { tenant } from "@/server/actions-util";
import { classLabel, listClasses } from "@/server/services/academics";
import { searchStudents, STUDENT_STATUSES } from "@/server/services/students";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Students" };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const v = await requireSchool({ permission: "students.view", feature: "students" });
  const sp = await searchParams;
  const filters = { q: sp.q, classId: sp.class, status: sp.status ?? "active", admissionYear: sp.year, page: Number(sp.page ?? 1) };
  if (filters.status === "all") filters.status = "";
  const { res, classes } = await tenant(v, async (tx) => ({ res: await searchStudents(tx, filters), classes: await listClasses(tx) }));
  const pages = Math.ceil(res.total / res.pageSize);
  const qs = (p: number) => new URLSearchParams(Object.entries({ ...sp, page: String(p) }).filter(([, x]) => x) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Students"
        subtitle={`${res.total} student${res.total === 1 ? "" : "s"} found`}
        actions={
          <>
            {v.permissions.has("data.export") && (
              <>
{/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
              <a className={buttonClass("secondary")} href="/api/export/students">
                Export CSV
              </a>
</>
            )}
            {v.permissions.has("students.manage") && <LinkButton href="/app/students/new">Admit student</LinkButton>}
          </>
        }
      />
      <form className="mb-4 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[2fr_1fr_1fr_1fr_auto]" role="search">
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Search name or student ID" className={inputClassName} aria-label="Search" />
        <select name="class" defaultValue={sp.class ?? ""} className={inputClassName} aria-label="Class">
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c.cls.id} value={c.cls.id}>
              {classLabel(c.cls)}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={sp.status ?? "active"} className={inputClassName} aria-label="Status">
          <option value="all">Any status</option>
          {STUDENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <input name="year" defaultValue={sp.year ?? ""} placeholder="Admission year" inputMode="numeric" className={inputClassName} aria-label="Admission year" />
        <button className={buttonClass("secondary")}>Filter</button>
      </form>
      {res.rows.length === 0 ? (
        <EmptyState title="No students match" action={v.permissions.has("students.manage") ? <LinkButton href="/app/students/new">Admit a student</LinkButton> : undefined}>
          Try a different search or filter.
        </EmptyState>
      ) : (
        <Card padded={false}>
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>ID</Th>
                <Th>Class</Th>
                <Th>Gender</Th>
                <Th>Admitted</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {res.rows.map(({ student: s, cls }) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td>
                    <Link href={`/app/students/${s.id}`} className="flex items-center gap-3 font-medium text-slate-900 hover:text-brand">
                      <Avatar name={`${s.firstName} ${s.lastName}`} src={fileUrl(s.photoKey)} size={32} />
                      <span>
                        {s.lastName}, {s.firstName} {s.otherNames}
                      </span>
                    </Link>
                  </Td>
                  <Td className="font-mono text-xs">{s.studentNo}</Td>
                  <Td>{cls ? classLabel(cls) : <span className="text-slate-400">Unplaced</span>}</Td>
                  <Td className="capitalize">{s.gender}</Td>
                  <Td>{s.admissionDate}</Td>
                  <Td>
                    <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
              <span className="text-slate-500">
                Page {res.page} of {pages}
              </span>
              <div className="flex gap-2">
                {res.page > 1 && (
                  <Link className={buttonClass("secondary", "sm")} href={`?${qs(res.page - 1)}`}>
                    Previous
                  </Link>
                )}
                {res.page < pages && (
                  <Link className={buttonClass("secondary", "sm")} href={`?${qs(res.page + 1)}`}>
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
