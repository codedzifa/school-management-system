import { asc, desc } from "drizzle-orm";
import { schema } from "@/db";
import { ActionButton, ActionForm, Input, Select, SubmitButton, Textarea } from "@/components/form";
import { Badge, Card, PageHeader, fmtDate } from "@/components/ui";
import { tenant } from "@/server/actions-util";
import { requireSchool } from "@/server/session";
import { announceAction, deleteAction, eventAction } from "./actions";

export const metadata = { title: "Announcements & calendar" };

export default async function Announcements() {
  const v = await requireSchool({ permission: "announcements.manage", feature: "announcements" });
  const d = await tenant(v, async (tx) => ({
    ann: await tx.select().from(schema.announcements).orderBy(desc(schema.announcements.publishedAt)).limit(50),
    events: await tx.select().from(schema.calendarEvents).orderBy(asc(schema.calendarEvents.startsOn)),
  }));
  return (
    <>
      <PageHeader title="Announcements & calendar" subtitle="Parents see these in the parent portal." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card title="Post an announcement">
            <ActionForm action={announceAction} className="space-y-3" resetOnSuccess>
              <Input label="Title" name="title" required />
              <Textarea label="Message" name="body" rows={4} required />
              <Select label="Audience" name="audience" options={[{ value: "all", label: "Everyone" }, { value: "parents", label: "Parents" }, { value: "staff", label: "Staff" }]} />
              <SubmitButton size="sm">Post</SubmitButton>
            </ActionForm>
          </Card>
          {d.ann.map((a) => (
            <Card key={a.id} title={a.title} actions={<ActionButton action={deleteAction} fields={{ kind: "announcement", id: a.id }} confirm="Delete this announcement?" variant="ghost">Delete</ActionButton>}>
              <p className="whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>
              <p className="mt-2 text-xs text-slate-500">
                {fmtDate(a.publishedAt)} · <Badge>{a.audience}</Badge>
              </p>
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <Card title="Add calendar event">
            <ActionForm action={eventAction} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
              <Input label="Title" name="title" required className="sm:col-span-2" />
              <Select label="Type" name="category" options={["academic", "exam", "holiday", "meeting", "sports", "other"].map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))} />
              <div />
              <Input label="Starts" name="startsOn" type="date" required />
              <Input label="Ends" name="endsOn" type="date" />
              <Textarea label="Details" name="description" rows={2} className="sm:col-span-2" />
              <SubmitButton size="sm">Add event</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="School calendar">
            <ul className="divide-y divide-slate-100">
              {d.events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <b>{e.title}</b> <Badge>{e.category}</Badge>
                    <div className="text-xs text-slate-500">
                      {fmtDate(e.startsOn)}
                      {e.endsOn && ` – ${fmtDate(e.endsOn)}`}
                    </div>
                  </span>
                  <ActionButton action={deleteAction} fields={{ kind: "event", id: e.id }} variant="ghost" confirm="Delete this event?">
                    Delete
                  </ActionButton>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
