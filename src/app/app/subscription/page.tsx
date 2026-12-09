import { Alert, Badge, Card, KeyValue, PageHeader, Table, Td, Th, fmtDate, fmtMoney, statusTone } from "@/components/ui";
import { FEATURES, IMPLEMENTED_PHASE, type FeatureCode } from "@/lib/features";
import { quoteSubscription } from "@/lib/pricing";
import { schoolSubscription } from "@/server/services/platform";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Subscription" };

export default async function SubscriptionPage() {
  const v = await requireSchool({ permission: "subscription.view" });
  const s = await schoolSubscription(v.school.id);
  const cur = s.current;
  const codes = Object.keys(FEATURES) as FeatureCode[];
  return (
    <>
      <PageHeader title="Subscription" subtitle="Your package, what it costs at your current enrolment, and what each package includes. Changes are made by the platform administrator." />
      {!cur ? (
        <Alert tone="amber">Your school has no active subscription. Contact the platform administrator.</Alert>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Current package">
            <KeyValue
              items={[
                ["Package", cur.plan.name],
                ["Status", <Badge key="s" tone={statusTone(cur.sub.status)}>{v.subscription?.reason ?? cur.sub.status}</Badge>],
                ["Billing", cur.sub.billingCycle],
                ["Started", fmtDate(cur.sub.startsAt)],
                ...(cur.sub.trialEndsAt ? [["Trial ends", fmtDate(cur.sub.trialEndsAt)] as [string, string]] : []),
                ...(cur.sub.currentPeriodEnd ? [["Paid until", fmtDate(cur.sub.currentPeriodEnd)] as [string, string]] : []),
                ["Active students", `${s.activeStudents}${cur.plan.studentLimit ? ` of ${cur.plan.studentLimit}` : ""}`],
              ]}
            />
          </Card>
          {s.quote && (
            <Card title={`Estimated ${s.quote.cycle} bill`} className="lg:col-span-2">
              <Table>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <Td>Base fee ({s.quote.months} month{s.quote.months > 1 ? "s" : ""})</Td>
                    <Td className="text-right">{fmtMoney(s.quote.base, s.quote.currency)}</Td>
                  </tr>
                  <tr>
                    <Td>
                      {s.quote.activeStudents} active students × {fmtMoney(Number(cur.plan.perStudentMonthly), s.quote.currency)} × {s.quote.months}
                    </Td>
                    <Td className="text-right">{fmtMoney(s.quote.perStudent, s.quote.currency)}</Td>
                  </tr>
                  {s.quote.cycleDiscount > 0 && (
                    <tr>
                      <Td>{s.quote.cycle} discount</Td>
                      <Td className="text-right">−{fmtMoney(s.quote.cycleDiscount, s.quote.currency)}</Td>
                    </tr>
                  )}
                  {s.quote.schoolDiscount > 0 && (
                    <tr>
                      <Td>School discount ({Number(cur.sub.discountPct)}%)</Td>
                      <Td className="text-right">−{fmtMoney(s.quote.schoolDiscount, s.quote.currency)}</Td>
                    </tr>
                  )}
                  <tr className="font-semibold">
                    <Td>Total</Td>
                    <Td className="text-right">{fmtMoney(s.quote.total, s.quote.currency)}</Td>
                  </tr>
                </tbody>
              </Table>
              {s.quote.overLimit && <div className="mt-3"><Alert tone="amber">Your enrolment is above this package&apos;s student limit. Please talk to the platform administrator about upgrading.</Alert></div>}
              <p className="mt-3 text-xs text-slate-500">Estimate only, based on today&apos;s active students. Online payment is not built yet; billing is handled by the platform administrator.</p>
            </Card>
          )}
        </div>
      )}

      <Card title="Compare packages" className="mt-4" padded={false}>
        <Table>
          <thead>
            <tr>
              <Th>Feature</Th>
              {s.plans.map((p) => (
                <Th key={p.id} className="text-center">
                  {p.name}
                  <div className="font-normal normal-case text-slate-500">
                    {fmtMoney(p.pricing.baseFeeMonthly, p.currency)}/mo + {fmtMoney(p.pricing.perStudentMonthly, p.currency)}/student
                  </div>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {codes.map((c) => (
              <tr key={c}>
                <Td>
                  {FEATURES[c].name}
                  {FEATURES[c].phase > IMPLEMENTED_PHASE && <span className="ml-2"><Badge tone="gray">coming</Badge></span>}
                </Td>
                {s.plans.map((p) => (
                  <Td key={p.id} className="text-center">
                    {p.features.includes(c) ? "✓" : "—"}
                  </Td>
                ))}
              </tr>
            ))}
            <tr>
              <Td className="text-slate-500">Price at your enrolment (monthly)</Td>
              {s.plans.map((p) => (
                <Td key={p.id} className="text-center text-slate-700">
                  {fmtMoney(quoteSubscription(p.pricing, s.activeStudents).total, p.currency)}
                </Td>
              ))}
            </tr>
          </tbody>
        </Table>
      </Card>

      {s.history.length > 1 && (
        <Card title="Package history" className="mt-4" padded={false}>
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
              {s.history.map((h) => (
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
      )}
    </>
  );
}
