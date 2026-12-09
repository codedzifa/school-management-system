import Link from "next/link";
import { Avatar, Badge, Card, LinkButton, PageHeader, Table, Td, Th, buttonClass, fileUrl, statusTone } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { listStaff, staffName } from "@/server/services/staff";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Staff" };

export default async function StaffPage() {
  const v = await requireSchool({ permission: "staff.view", feature: "staff" });
  const staff = await tenant(v, (tx) => listStaff(tx));
  return (
    <>
      <PageHeader
        title="Staff"
        subtitle={`${staff.filter((s) => s.status === "active" && s.isTeaching).length} teaching · ${staff.filter((s) => s.status === "active" && !s.isTeaching).length} non-teaching`}
        actions={
          <>
            {v.permissions.has("data.export") && (
              <>
{/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
              <a className={buttonClass("secondary")} href="/api/export/staff">
                Export CSV
              </a>
</>
            )}
            {v.permissions.has("staff.manage") && <LinkButton href="/app/staff/new">Register staff</LinkButton>}
          </>
        }
      />
      <Card padded={false}>
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Staff ID</Th>
              <Th>Department</Th>
              <Th>Position</Th>
              <Th>Phone</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/app/staff/${s.id}`} className="flex items-center gap-3 font-medium hover:text-brand">
                    <Avatar name={staffName(s)} src={fileUrl(s.photoKey)} size={32} />
                    {staffName(s)}
                  </Link>
                </Td>
                <Td className="font-mono text-xs">{s.staffNo}</Td>
                <Td>{s.department}</Td>
                <Td>
                  {s.position} {!s.isTeaching && <Badge>Non-teaching</Badge>}
                </Td>
                <Td>{s.phone}</Td>
                <Td>
                  <Badge tone={statusTone(s.status)}>{s.status.replace("_", " ")}</Badge>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
