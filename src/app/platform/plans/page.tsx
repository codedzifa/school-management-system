import { ActionForm, Checkbox, Input, SubmitButton, Textarea } from "@/components/form";
import { Card, PageHeader } from "@/components/ui";
import { FEATURES, IMPLEMENTED_PHASE, type FeatureCode } from "@/lib/features";
import { platformDb, schema } from "@/db";
import { asc } from "drizzle-orm";
import { updatePlanAction } from "../actions";

export const metadata = { title: "Packages & pricing" };

type Cycles = { termly?: { months: number; discountPct: number }; annual?: { months: number; discountPct: number } };

export default async function PlansPage() {
  const plans = await platformDb.select().from(schema.plans).orderBy(asc(schema.plans.tier));
  const pf = await platformDb.select().from(schema.planFeatures);
  return (
    <>
      <PageHeader title="Packages & pricing" subtitle="Prices, limits and included features for each package. Changes apply to all schools on that package; no code changes needed." />
      <div className="space-y-4">
        {plans.map((p) => {
          const c = (p.billingCycles ?? {}) as Cycles;
          const has = new Set(pf.filter((x) => x.planId === p.id).map((x) => x.featureCode));
          return (
            <Card key={p.id} title={`${p.name} (tier ${p.tier}, code ${p.code})`}>
              <ActionForm action={updatePlanAction.bind(null, p.id)} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <Input label="Name" name="name" defaultValue={p.name} required />
                  <Input label="Currency" name="currency" defaultValue={p.currency} maxLength={3} required />
                  <Input label="Base fee / month" name="baseFeeMonthly" type="number" step="0.01" min={0} defaultValue={Number(p.baseFeeMonthly)} required />
                  <Input label="Per active student / month" name="perStudentMonthly" type="number" step="0.01" min={0} defaultValue={Number(p.perStudentMonthly)} required />
                  <Input label="Student limit" name="studentLimit" type="number" min={1} defaultValue={p.studentLimit ?? ""} hint="Blank = unlimited" />
                  <Input label="Trial days" name="trialDays" type="number" min={0} defaultValue={p.trialDays} />
                  <Input label="Grace days after expiry" name="graceDays" type="number" min={0} defaultValue={p.graceDays} />
                  <Input label="Months per term" name="termlyMonths" type="number" min={1} max={6} defaultValue={c.termly?.months ?? 4} />
                  <Input label="Termly discount %" name="termlyDiscountPct" type="number" step="0.5" min={0} max={100} defaultValue={c.termly?.discountPct ?? 0} />
                  <Input label="Annual discount %" name="annualDiscountPct" type="number" step="0.5" min={0} max={100} defaultValue={c.annual?.discountPct ?? 0} />
                  <Textarea label="Description" name="description" defaultValue={p.description ?? ""} className="sm:col-span-2" rows={2} />
                </div>
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold uppercase text-slate-500">Included features</legend>
                  <div className="grid gap-1 sm:grid-cols-3">
                    {(Object.keys(FEATURES) as FeatureCode[]).map((f) => (
                      <Checkbox key={f} name="features" value={f} defaultChecked={has.has(f)} label={<>{FEATURES[f].name}{FEATURES[f].phase > IMPLEMENTED_PHASE && <span className="text-xs text-slate-400"> (not built)</span>}</>} />
                    ))}
                  </div>
                </fieldset>
                <div className="flex items-center gap-4">
                  <Checkbox name="isActive" defaultChecked={p.isActive} label="Offered to new schools" />
                  <SubmitButton>Save {p.name}</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          );
        })}
      </div>
    </>
  );
}
