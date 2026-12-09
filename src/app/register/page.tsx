import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { platformDb, schema } from "@/db";
import { ActionForm, Checkbox, Input, Select, SubmitButton } from "@/components/form";
import { registerAction } from "./actions";

export const metadata: Metadata = { title: "Register your school" };

const REGIONS = ["Greater Accra", "Ashanti", "Central", "Eastern", "Western", "Western North", "Volta", "Oti", "Northern", "Savannah", "North East", "Upper East", "Upper West", "Bono", "Bono East", "Ahafo"];

export default async function RegisterPage() {
  const plans = await platformDb.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(asc(schema.plans.tier));
  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-10" style={{ ["--brand" as string]: "#0f4c81" }}>
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-xl font-bold text-[#0f4c81]">
          Skuul
        </Link>
        <h1 className="mt-4 text-2xl font-semibold">Register your school</h1>
        <p className="mt-1 text-sm text-slate-600">Every new school starts with a free trial. An administrator reviews and activates new schools, usually within one working day.</p>
          <ActionForm action={registerAction} className="mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-semibold text-slate-800">School</legend>
              <Input label="School name" name="schoolName" required className="sm:col-span-2" />
              <Input label="School code" name="code" required hint="Short code used to sign in, e.g. 'adom'. Lowercase letters, digits and hyphens." autoCapitalize="none" />
              <Select label="School type" name="schoolType" options={["Creche & Nursery", "Basic (Primary)", "Basic & JHS", "Senior High School", "International School"].map((v) => ({ value: v, label: v }))} placeholder="Select…" />
              <Select label="Region" name="region" options={REGIONS.map((r) => ({ value: r, label: r }))} placeholder="Select…" />
              <Input label="Town / City" name="city" />
              <Input label="School phone" name="phone" type="tel" />
              <Input label="School email" name="email" type="email" required />
            </fieldset>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-semibold text-slate-800">Administrator account</legend>
              <Input label="Full name" name="adminName" required />
              <Input label="Username" name="adminUsername" required autoCapitalize="none" />
              <Input label="Password" name="password" type="password" required hint="At least 8 characters with letters and numbers." />
              <Input label="Confirm password" name="confirm" type="password" required />
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-slate-800">Package</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {plans.map((p, i) => (
                  <label key={p.id} className="flex cursor-pointer flex-col rounded-xl border border-slate-200 p-3 has-[:checked]:border-[#0f4c81] has-[:checked]:ring-2 has-[:checked]:ring-[#0f4c81]/20">
                    <span className="flex items-center gap-2 font-semibold">
                      <input type="radio" name="plan" value={p.code} defaultChecked={i === 0} className="accent-[#0f4c81]" />
                      {p.name}
                    </span>
                    <span className="mt-1 text-xs text-slate-500">{p.description}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">You can upgrade or downgrade at any time without losing data.</p>
            </fieldset>
            <Checkbox
              name="consent"
              label={
                <span>
                  I confirm the school is the data controller for its learners&apos; and staff records, and agrees to process personal data in line with the Data Protection Act, 2012 (Act 843).
                </span>
              }
            />
            <SubmitButton pendingText="Registering…">Register school</SubmitButton>
          </ActionForm>
      </div>
    </main>
  );
}
