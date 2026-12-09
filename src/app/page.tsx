import Link from "next/link";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/rbac";
import { getViewer } from "@/server/session";
import { buttonClass } from "@/components/ui";

const features = [
  ["Report cards your way", "Recreate your school's own report layout: columns, remarks, conduct, positions, aggregates. Print or download PDFs for a single learner or a whole class."],
  ["Your grading, not ours", "Class work 40/Exam 60, SBA 30/Exam 70, best-of tests, BECE-style 1–9 aggregates. Different rules for primary and JHS in the same school."],
  ["Works offline", "Take attendance and enter marks with no internet. Everything syncs when the connection comes back, with clear sync status."],
  ["Every learner on record", "Admissions, automatic IDs, guardians, medical notes, class history, promotions and transfers."],
  ["Parents in the loop", "Parents see their children's attendance, published reports, announcements and the school calendar."],
  ["Secure by design", "Each school's data is isolated in the database itself. Roles, audit logs and Ghana Data Protection Act–minded practices."],
];

export default async function Home() {
  const v = await getViewer();
  if (v) redirect(homeFor(v.roles));
  return (
    <main>
      <div className="bg-[#0f4c81] text-white">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <span className="text-lg font-bold tracking-tight">Skuul</span>
          <div className="flex gap-2">
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10">
              Sign in
            </Link>
            <Link href="/register" className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#0f4c81]">
              Register your school
            </Link>
          </div>
        </nav>
        <section className="mx-auto max-w-6xl px-5 pb-20 pt-12">
          <p className="text-sm font-semibold uppercase tracking-widest text-amber-300">School management for Ghana &amp; Africa</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight sm:text-5xl">One platform for paper-based, hybrid and fully digital schools.</h1>
          <p className="mt-5 max-w-2xl text-lg text-blue-100">
            Start with digital records and report cards. Add student accounts, assignments and online learning when you are ready, without changing platforms or losing data.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="rounded-lg bg-amber-400 px-5 py-3 font-semibold text-slate-900 hover:bg-amber-300">
              Start a free trial
            </Link>
            <Link href="/login" className="rounded-lg border border-white/30 px-5 py-3 font-semibold hover:bg-white/10">
              Try the demo school
            </Link>
          </div>
        </section>
      </div>
      <section className="mx-auto grid max-w-6xl gap-4 px-5 py-14 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(([t, d]) => (
          <div key={t} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">{t}</h2>
            <p className="mt-2 text-sm text-slate-600">{d}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">Packages</h2>
          <p className="mt-1 text-sm text-slate-600">
            <b>Basic</b> for schools moving from paper. <b>Standard</b> for schools with computer labs. <b>Premium</b> for fully digital schools. Pricing is a base fee plus a small amount per enrolled
            student.
          </p>
          <Link href="/register" className={buttonClass("primary") + " mt-4"} style={{ ["--brand" as string]: "#0f4c81" }}>
            Register your school
          </Link>
        </div>
      </section>
      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">© {new Date().getFullYear()} Skuul. Schools own their data.</footer>
    </main>
  );
}
