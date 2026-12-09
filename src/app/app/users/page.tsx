import { asc, isNull } from "drizzle-orm";
import { schema } from "@/db";
import { ActionButton, ActionForm, Checkbox, Input, Select, SubmitButton } from "@/components/form";
import { Badge, Card, PageHeader, fmtDate, statusTone } from "@/components/ui";
import { ROLES, SCHOOL_STAFF_ROLES, type Role } from "@/lib/rbac";
import { tenant } from "@/server/actions-util";
import { listUsers } from "@/server/services/users";
import { requireSchool } from "@/server/session";
import { createParentAccountAction, resetPasswordAction, updateUserAction } from "./actions";

export const metadata = { title: "User accounts" };

export default async function UsersPage() {
  const v = await requireSchool({ permission: "users.manage" });
  const d = await tenant(v, async (tx) => ({
    users: await listUsers(tx),
    guardians: await tx.select().from(schema.guardians).where(isNull(schema.guardians.userId)).orderBy(asc(schema.guardians.fullName)).limit(500),
  }));
  const assignable: Role[] = [...SCHOOL_STAFF_ROLES, "parent"];
  return (
    <>
      <PageHeader title="User accounts" subtitle="Who can sign in, and what they can do. Staff logins are created from a staff profile; parent logins from here." />
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-2">
          {d.users.map((u) => (
            <Card key={u.id}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span>
                    <b>{u.fullName}</b> <span className="text-sm text-slate-500">@{u.username}</span>{" "}
                    {u.status !== "active" && <Badge tone={statusTone(u.status)}>{u.status}</Badge>}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {u.roles.map((r) => (
                      <Badge key={r} tone="brand">
                        {ROLES[r as Role] ?? r}
                      </Badge>
                    ))}
                    <span className="text-xs text-slate-400">last sign-in {u.lastLoginAt ? fmtDate(u.lastLoginAt) : "never"}</span>
                  </span>
                </summary>
                <div className="mt-3 grid gap-4 border-t border-slate-100 pt-3 md:grid-cols-[1fr_auto]">
                  <ActionForm action={updateUserAction.bind(null, u.id)} className="space-y-2">
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {assignable.map((r) => (
                        <Checkbox key={r} name="roles" value={r} label={ROLES[r]} defaultChecked={u.roles.includes(r)} />
                      ))}
                    </div>
                    <Select label="Status" name="status" defaultValue={u.status} options={[{ value: "active", label: "Active" }, { value: "disabled", label: "Disabled (cannot sign in)" }]} className="max-w-xs" />
                    <SubmitButton size="sm" variant="secondary">
                      Save roles
                    </SubmitButton>
                  </ActionForm>
                  <div>
                    <ActionButton action={resetPasswordAction} fields={{ userId: u.id }} confirm={`Reset the password for ${u.fullName}?`}>
                      Reset password
                    </ActionButton>
                  </div>
                </div>
              </details>
            </Card>
          ))}
        </div>
        <Card title="Give a parent portal access">
          <ActionForm action={createParentAccountAction} className="space-y-3" resetOnSuccess>
            <Select label="Guardian" name="guardianId" required placeholder="Choose guardian…" options={d.guardians.map((g) => ({ value: g.id, label: `${g.fullName}${g.phone ? ` · ${g.phone}` : ""}` }))} />
            <Input label="Full name" name="fullName" required />
            <Input label="Username" name="username" required hint="e.g. their phone number or email" />
            <Input label="Email" name="email" type="email" />
            <Input label="Phone" name="phone" />
            <SubmitButton size="sm">Create parent login</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-xs text-slate-500">Parents see only the children linked to them as guardian, and only published report cards.</p>
        </Card>
      </div>
    </>
  );
}
