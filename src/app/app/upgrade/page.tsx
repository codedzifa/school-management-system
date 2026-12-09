import { Alert, Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { FEATURES, IMPLEMENTED_PHASE, type FeatureCode } from "@/lib/features";
import { requireSchool } from "@/server/session";

export const metadata = { title: "Coming next" };

const DETAILS: Partial<Record<FeatureCode, string>> = {
  student_portal: "Learners get their own login to see timetables, published results, assignments and announcements.",
  assignments: "Teachers set assignments with due dates; learners submit online or teachers record offline submissions; marks can feed continuous assessment.",
  digital_classroom: "Class pages with lesson notes, files and links, organised by subject and week.",
  messaging: "Two-way messages between parents and class/subject teachers, with SMS fallback.",
  analytics_enhanced: "Trends across terms, subject and teacher performance, attendance risk lists.",
  online_exams: "Question banks, timed online tests, auto-marking for objective questions.",
  ai_assistant: "A study assistant for learners, limited to the school's own materials, with teacher controls.",
  analytics_advanced: "Cross-year cohort analysis, BECE prediction and custom dashboards.",
};

export default async function UpgradePage({ searchParams }: { searchParams: Promise<{ feature?: string }> }) {
  const v = await requireSchool({});
  const { feature } = await searchParams;
  const upcoming = (Object.keys(FEATURES) as FeatureCode[]).filter((c) => FEATURES[c].phase > IMPLEMENTED_PHASE);
  const focus = upcoming.includes(feature as FeatureCode) ? (feature as FeatureCode) : null;
  return (
    <>
      <PageHeader title="Coming next" subtitle="These modules are on the roadmap. They are not available yet in any package." />
      {feature && feature in FEATURES && !focus && (
        <div className="mb-4">
          <Alert tone="amber">
            <strong>{FEATURES[feature as FeatureCode].name}</strong> is not included in your school&apos;s current package
            {v.subscription && !v.subscription.usable ? ", or your subscription is not active" : ""}. Ask the platform administrator to upgrade or enable it. Your existing data is kept.
          </Alert>
        </div>
      )}
      {focus && (
        <div className="mb-4">
          <Alert tone="blue">
            <strong>{FEATURES[focus].name}</strong> is planned for phase {FEATURES[focus].phase} and is not built yet. {DETAILS[focus]}
          </Alert>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {upcoming.map((c) => (
          <Card key={c} title={FEATURES[c].name} actions={<Badge tone="gray">Phase {FEATURES[c].phase}</Badge>}>
            <p className="text-sm text-slate-600">{DETAILS[c] ?? "Planned."}</p>
          </Card>
        ))}
      </div>
      {v.permissions.has("subscription.view") && (
        <div className="mt-4">
          <LinkButton href="/app/subscription" variant="secondary">
            See your package
          </LinkButton>
        </div>
      )}
    </>
  );
}
