import { notFound } from "next/navigation";
import { ActionButton, ActionForm, Input, Select, SubmitButton } from "@/components/form";
import { Badge, Card, KeyValue, PageHeader, Table, Td, Th, fmtDate, fmtMoney, statusTone } from "@/components/ui";
import { FEATURES, IMPLEMENTED_PHASE, type FeatureCode } from "@/lib/features";
import { schoolDetail } from "@/server/services/platform";
import { assignPlanAction, featureOverrideAction, schoolStatusAction } from "../../actions";

export const metadata = { title: "School" };

export default async function SchoolDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await schoolDetail(id);
  if (!d) notFound();
  const { school: s, current } = d;
  const planFeatures = new Set(current ? d.plans.find((p) => p.id === current.plan.id)?.features ?? [] : []);
  const override = new Map(d.overrides.map((o) => [o.featureCode, o.enabled ? "on" : "off"]));
  const requested = (s.settings as { requestedPlan?: string }).requestedPlan;
  return (
    <>
      <PageHeader
        title={s.name}
        subtitle={<><Badge tone={statusTone(s.status)}>{s.status}</Badge> <span className="ml-2">code {s.code}</span></>}
        back={{ href: "/platform/schools", label: "Schools" }}
        actions={
          <div className="flex gap-2">
            {s.status === "pending" && (
              <>
                <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "approve" }} variant="primary" confirm="Approve this school and start its trial?">
                  Approve
                </ActionButton>
                <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "rejected" }} variant="danger" confirm="Reject this registration?">
                  Reject
                </ActionButton>
              </>
            )}
            {s.status === "active" && (
              <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "suspended" }} variant="danger" confirm="Suspend this school? All its users are signed out; data is kept.">
                Suspend
              </ActionButton>
            )}
            {(s.status === "suspended" || s.status === "rejected") && (
              <ActionButton action={schoolStatusAction} fields={{ schoolId: s.id, status: "active" }} variant="primary">
                Reactivate
              </ActionButton>
            )}
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Registration">
          <KeyValue
            items={[
              ["Location", [s.city, s.region].filter(Boolean).join(", ") || "—"],
              ["Phone", s.phone ?? "—"],
              ["Email", s.email ?? "—"],
              ["Registered", fmtDate(s.createdAt)],
              ["Approved", s.approvedAt ? fmtDate(s.approvedAt) : "—"],
              ...(requested ? [["Requested package", requested] as [string, string]] : []),
              ["Active students", String(d.activeStudents)],
            ]}
          />
          <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-slate-500">Administrators</h3>
          <ul className="text-sm">
            {d.admins.map((u) => (
              <li key={u.id}>
                {u.fullName} <span className="text-xs text-slate-500">({u.username}{u.lastLoginAt ? `, last login ${fmtDate(u.lastLoginAt)}` : ", never logged in"})</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Package" className="lg:col-span-2">
          {current ? (
            <p className="mb-3 text-sm">
              Currently <strong>{current.plan.name}</strong> ({current.sub.status}, {current.sub.billingCycle}
              {Number(current.sub.discountPct) ? `, ${Number(current.sub.discountPct)}% discount` : ""}).
              {d.quote && <> Estimated bill: <strong>{fmtMoney(d.quote.total, d.quote.currency)}</strong> per {d.quote.months} month(s) for {d.quote.activeStudents} students.</>}
              {d.quote?.overLimit && <span className="text-amber-700"> Over the package&apos;s student limit.</span>}
            </p>
          ) : (
            <p className="mb-3 text-sm text-slate-500">No subscription yet{s.status === "pending" ? " (one starts when the school is approved)" : ""}.</p>
          )}
          {s.status !== "pending" && (
            <ActionForm action={assignPlanAction.bind(null, s.id)} className="grid gap-3 sm:grid-cols-3">
              <Select label="Package" name="planId" defaultValue={current?.plan.id} options={d.plans.map((p) => ({ value: p.id, label: p.name }))} />
              <Select label="Status" name="status" defaultValue={current?.sub.status ?? "active"} options={["trial", "active", "past_due"].map((x) => ({ value: x, label: x }))} />
              <Select label="Billing cycle" name="billingCycle" defaultValue={current?.sub.billingCycle ?? "termly"} options={["monthly", "termly", "annual"].map((x) => ({ value: x, label: x }))} />
              <Input label="School discount %" name="discountPct" type="number" min={0} max={100} step="0.5" defaultValue={current ? Number(current.sub.discountPct) : 0} />
              <Input label="Paid until" name="periodEnd" type="date" />
              <Input label="Note" name="note" maxLength={300} placeholder="e.g. paid by MoMo ref …" />
              <div className="sm:col-span-3">
                <SubmitButton>Save package</SubmitButton>
                <span className="ml-3 text-xs text-slate-500">Changing package starts a new subscription row and keeps the old one as history. No school data is deleted.</span>
              </div>
            </ActionForm>
          )}
        </Card>
      </div>

      <Card title="Feature access" className="mt-4">
        <p className="mb-3 text-sm text-slate-600">By default a school gets its package&apos;s features. Override individual features here, e.g. to pilot a module or switch one off.</p>
        <ActionForm action={featureOverrideAction.bind(null, s.id)}>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {(Object.keys(FEATURES) as FeatureCode[]).map((c) => {
              const cur = override.get(c) ?? "plan";
              return (
                <label key={c} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1 text-sm">
                  <span>
                    {FEATURES[c].name}
                    {FEATURES[c].phase > IMPLEMENTED_PHASE && <span className="ml-1 text-xs text-slate-400">(not built)</span>}
                  </span>
                  <input type="hidden" name={`was_${c}`} value={cur} />
                  <select name={`f_${c}`} defaultValue={cur} className="rounded border border-slate-300 px-2 py-1 text-xs" disabled={FEATURES[c].phase > IMPLEMENTED_PHASE}>
                    <option value="plan">Package default ({planFeatures.has(c) ? "on" : "off"})</option>
                    <option value="on">Always on</option>
                    <option value="off">Always off</option>
                  </select>
                </label>
              );
            })}
          </div>
          <div className="mt-3">
            <SubmitButton>Save feature access</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Subscription history" padded={false}>
          <Table>
            <thead>
              <tr>
                <Th>Package</Th>
                <Th>Status</Th>
                <Th>From</Th>
                <Th>To</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.history.map((h) => (
                <tr key={h.sub.id}>
                  <Td>{h.plan.name}</Td>
                  <Td>{h.sub.status}</Td>
                  <Td>{fmtDate(h.sub.startsAt)}</Td>
                  <Td>{h.sub.endedAt ? fmtDate(h.sub.endedAt) : "current"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card title="Platform actions on this school" padded={false}>
          <ul className="divide-y divide-slate-100 text-sm">
            {d.audit.map((a) => (
              <li key={a.id} className="px-4 py-2">
                <span className="font-mono text-xs">{a.action}</span> by {a.userName ?? "system"}
                <span className="float-right text-xs text-slate-500">{new Date(a.createdAt).toLocaleString("en-GB")}</span>
              </li>
            ))}
            {d.audit.length === 0 && <li className="px-4 py-3 text-slate-500">None.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
