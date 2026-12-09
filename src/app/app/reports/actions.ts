"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { generateReports, saveTemplate, saveTermRecord, setPublished } from "@/server/services/reports";
import { assertSchool } from "@/server/session";

export async function generateAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "reports.generate", feature: "report_cards" });
    const n = await tenant(v, (tx, a) => generateReports(tx, a, v.school, str(fd, "term"), str(fd, "class")));
    refresh();
    return { ok: true, message: `${n} report cards generated.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function publishAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "reports.publish", feature: "report_cards" });
    const pub = str(fd, "publish") === "1";
    const n = await tenant(v, (tx, a) => setPublished(tx, a, str(fd, "term"), str(fd, "class"), pub));
    refresh();
    return { ok: true, message: pub ? `${n} reports published to parents.` : `${n} reports withdrawn from the parent portal.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveRemarksAction(termId: string, studentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ anyOf: ["remarks.class_teacher", "remarks.head"], feature: "report_cards" });
    const ratings: Record<string, string> = {};
    for (const [k, val] of fd.entries()) if (k.startsWith("rating_") && typeof val === "string") ratings[k.slice(7)] = val;
    const input: Record<string, unknown> = {};
    if (fd.has("classTeacherRemark")) {
      input.classTeacherRemark = str(fd, "classTeacherRemark");
      input.ratings = ratings;
    }
    if (fd.has("headRemark")) input.headRemark = str(fd, "headRemark");
    if (fd.has("promotionOverride")) input.promotionOverride = str(fd, "promotionOverride");
    await tenant(v, (tx, a) => saveTermRecord(tx, a, termId, studentId, input));
    return { ok: true, message: "Saved" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveTemplateAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  let newId: string;
  try {
    const v = await assertSchool({ permission: "reports.templates", feature: "report_cards" });
    newId = await tenant(v, (tx, a) => saveTemplate(tx, a, str(fd, "name"), JSON.parse(str(fd, "layout")), id ?? undefined));
  } catch (e) {
    return toActionError(e);
  }
  if (!id) redirect(`/app/reports/templates/${newId}?saved=1`);
  refresh();
  return { ok: true, message: "Template saved. Regenerate reports to apply it to existing report cards." };
}
