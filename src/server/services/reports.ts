import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { computeClassResults, type ClassResults } from "@/lib/grading";
import type { ReportCardData } from "@/lib/report/data";
import { defaultLayout, layoutSchema, parseLayout, type ReportLayout } from "@/lib/report/template";
import { normalizeSettings } from "@/lib/school-settings";
import { audit, type Actor } from "../audit";
import { classLabel, staffForUser } from "./academics";
import { schemeForClass, type ResolvedScheme } from "./assessment";
import { attendanceForStudents, type ScopedActor } from "./attendance";
import { activeStudentsInClass, fullName } from "./students";
import { staffName } from "./staff";

export interface ClassTermResults {
  term: typeof schema.terms.$inferSelect;
  year: typeof schema.academicYears.$inferSelect;
  cls: typeof schema.classes.$inferSelect;
  scheme: ResolvedScheme;
  students: (typeof schema.students.$inferSelect)[];
  subjects: { id: string; code: string; name: string; teacher: string | null }[];
  results: ClassResults;
  termRecords: Map<string, typeof schema.studentTermRecords.$inferSelect>;
}

/** Load everything for a class/term and run the grading engine. */
export async function computeClassTerm(tx: Tx, termId: string, classId: string): Promise<ClassTermResults> {
  const [t] = await tx
    .select({ term: schema.terms, year: schema.academicYears })
    .from(schema.terms)
    .innerJoin(schema.academicYears, eq(schema.academicYears.id, schema.terms.academicYearId))
    .where(eq(schema.terms.id, termId));
  if (!t) throw new Error("Term not found");
  const [cls] = await tx.select().from(schema.classes).where(eq(schema.classes.id, classId));
  if (!cls) throw new Error("Class not found");
  const scheme = await schemeForClass(tx, classId);
  const students = await activeStudentsInClass(tx, classId);
  const subj = await tx
    .select({ subject: schema.subjects, teacher: schema.staff })
    .from(schema.classSubjects)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.classSubjects.subjectId))
    .leftJoin(schema.staff, eq(schema.staff.id, schema.classSubjects.teacherId))
    .where(eq(schema.classSubjects.classId, classId))
    .orderBy(asc(schema.subjects.sort), asc(schema.subjects.name));
  const subjects = subj.map((s) => ({ id: s.subject.id, code: s.subject.code, name: s.subject.name, teacher: s.teacher ? staffName(s.teacher) : null }));
  const markRows = await tx
    .select()
    .from(schema.marks)
    .where(and(eq(schema.marks.termId, termId), eq(schema.marks.classId, classId)));
  const results = computeClassResults({
    students,
    subjects,
    components: scheme.components,
    bands: scheme.bands,
    rules: scheme.rules,
    marks: markRows.map((m) => ({ studentId: m.studentId, subjectId: m.subjectId, componentId: m.componentId, itemNo: m.itemNo, score: m.score === null ? null : Number(m.score), isAbsent: m.isAbsent })),
  });
  const recs = students.length
    ? await tx
        .select()
        .from(schema.studentTermRecords)
        .where(and(eq(schema.studentTermRecords.termId, termId), inArray(schema.studentTermRecords.studentId, students.map((s) => s.id))))
    : [];
  return { term: t.term, year: t.year, cls, scheme, students, subjects, results, termRecords: new Map(recs.map((r) => [r.studentId, r])) };
}

/* ---------------- Remarks, ratings, promotion overrides ---------------- */

export const termRecordInput = z.object({
  ratings: z.record(z.string(), z.string().max(30)).optional(),
  subjectRemarks: z.record(z.string(), z.string().max(120)).optional(),
  classTeacherRemark: z.string().max(400).nullable().optional(),
  headRemark: z.string().max(400).nullable().optional(),
  promotionOverride: z.string().max(40).nullable().optional(),
});

export async function saveTermRecord(tx: Tx, actor: ScopedActor, termId: string, studentId: string, raw: z.input<typeof termRecordInput>) {
  const input = termRecordInput.parse(raw);
  const touchesTeacher = input.ratings !== undefined || input.classTeacherRemark !== undefined || input.subjectRemarks !== undefined;
  const touchesHead = input.headRemark !== undefined || input.promotionOverride !== undefined;
  if (touchesHead && !actor.permissions.has("remarks.head")) throw new Error("Only the headteacher can write head remarks or change promotion decisions.");
  if (touchesTeacher && !actor.permissions.has("remarks.head") && !actor.permissions.has("reports.generate")) {
    if (!actor.permissions.has("remarks.class_teacher")) throw new Error("You do not have permission to write remarks.");
    const me = await staffForUser(tx, actor.userId);
    const [s] = await tx.select({ classId: schema.students.currentClassId }).from(schema.students).where(eq(schema.students.id, studentId));
    const [cls] = s?.classId ? await tx.select().from(schema.classes).where(eq(schema.classes.id, s.classId)) : [];
    if (!me || !cls || cls.classTeacherId !== me.id) throw new Error("Only the class teacher can write remarks for this student.");
  }
  const [existing] = await tx
    .select()
    .from(schema.studentTermRecords)
    .where(and(eq(schema.studentTermRecords.termId, termId), eq(schema.studentTermRecords.studentId, studentId)));
  const values = {
    ...(input.ratings !== undefined ? { ratings: { ...((existing?.ratings as object) ?? {}), ...input.ratings } } : {}),
    ...(input.subjectRemarks !== undefined ? { subjectRemarks: { ...((existing?.subjectRemarks as object) ?? {}), ...input.subjectRemarks } } : {}),
    ...(input.classTeacherRemark !== undefined ? { classTeacherRemark: input.classTeacherRemark || null } : {}),
    ...(input.headRemark !== undefined ? { headRemark: input.headRemark || null } : {}),
    ...(input.promotionOverride !== undefined ? { promotionOverride: input.promotionOverride || null } : {}),
    updatedAt: new Date(),
  };
  if (existing) {
    await tx.update(schema.studentTermRecords).set(values).where(eq(schema.studentTermRecords.id, existing.id));
  } else {
    await tx.insert(schema.studentTermRecords).values({ schoolId: actor.schoolId, termId, studentId, ...values });
  }
  await audit(tx, actor, "term_record.save", "student", studentId, existing ? { classTeacherRemark: existing.classTeacherRemark, headRemark: existing.headRemark, promotionOverride: existing.promotionOverride } : undefined, input);
}

/* ---------------- Templates ---------------- */

export async function saveTemplate(tx: Tx, actor: Actor, name: string, layoutRaw: unknown, id?: string) {
  const layout = layoutSchema.parse(layoutRaw);
  if (id) {
    await tx.update(schema.reportTemplates).set({ name, layout, updatedAt: new Date() }).where(eq(schema.reportTemplates.id, id));
  } else {
    const [row] = await tx.insert(schema.reportTemplates).values({ schoolId: actor.schoolId, name, layout }).returning();
    id = row.id;
  }
  await audit(tx, actor, "report_template.save", "report_template", id, undefined, { name });
  return id;
}

export async function templateForClass(tx: Tx, scheme: ResolvedScheme): Promise<{ id: string | null; layout: ReportLayout }> {
  if (scheme.templateId) {
    const [t] = await tx.select().from(schema.reportTemplates).where(eq(schema.reportTemplates.id, scheme.templateId));
    if (t) return { id: t.id, layout: parseLayout(t.layout) };
  }
  const [def] = await tx.select().from(schema.reportTemplates).orderBy(desc(schema.reportTemplates.isDefault), asc(schema.reportTemplates.createdAt)).limit(1);
  return def ? { id: def.id, layout: parseLayout(def.layout) } : { id: null, layout: defaultLayout() };
}

/* ---------------- Report generation ---------------- */

function ageOn(dob: string | null, on: string): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const ref = new Date(on);
  let age = ref.getFullYear() - d.getFullYear();
  if (ref.getMonth() < d.getMonth() || (ref.getMonth() === d.getMonth() && ref.getDate() < d.getDate())) age--;
  return age;
}

export interface SchoolForReport {
  name: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  logoKey: string | null;
  primaryColor: string;
  secondaryColor: string;
  settings: unknown;
}

/** Build report snapshots for a class (or selected students) without saving. */
export async function buildReportData(tx: Tx, school: SchoolForReport, termId: string, classId: string, onlyStudentIds?: string[]) {
  const ct = await computeClassTerm(tx, termId, classId);
  const settings = normalizeSettings(school.settings);
  const tpl = await templateForClass(tx, ct.scheme);
  const teacher = ct.cls.classTeacherId ? (await tx.select().from(schema.staff).where(eq(schema.staff.id, ct.cls.classTeacherId)))[0] : null;
  const students = onlyStudentIds ? ct.students.filter((s) => onlyStudentIds.includes(s.id)) : ct.students;
  const attendance = await attendanceForStudents(tx, students.map((s) => s.id), ct.term.startsOn, ct.term.endsOn, settings.attendanceCodes);
  const memberships = students.length
    ? await tx
        .select({ m: schema.activityMemberships, a: schema.activities })
        .from(schema.activityMemberships)
        .innerJoin(schema.activities, eq(schema.activities.id, schema.activityMemberships.activityId))
        .where(inArray(schema.activityMemberships.studentId, students.map((s) => s.id)))
    : [];
  const nextClass = ct.cls.nextClassId ? (await tx.select().from(schema.classes).where(eq(schema.classes.id, ct.cls.nextClassId)))[0] : null;
  const catOf = (id: string) => ct.scheme.components.find((c) => c.id === id)?.category ?? "other";
  const out: { studentId: string; data: ReportCardData }[] = [];

  for (const s of students) {
    const r = ct.results.students[s.id];
    const rec = ct.termRecords.get(s.id);
    const subjectRemarks = (rec?.subjectRemarks ?? {}) as Record<string, string>;
    const promotionLabel = rec?.promotionOverride ?? r.promotion?.label ?? null;
    const isPromoted = rec?.promotionOverride ? rec.promotionOverride.toLowerCase().startsWith("promot") : r.promotion?.decision !== "repeat";
    const custom: Record<string, string> = {};
    for (const f of settings.studentCustomFields) if (f.showOnReport) custom[f.label] = String((s.customFields as Record<string, unknown>)[f.key] ?? "");
    out.push({
      studentId: s.id,
      data: {
        version: 1,
        generatedAt: new Date().toISOString(),
        school: {
          name: school.name,
          motto: school.motto,
          address: school.address,
          phone: school.phone,
          email: school.email,
          logoKey: school.logoKey,
          primaryColor: school.primaryColor,
          secondaryColor: school.secondaryColor,
          headTitle: settings.headTitle,
          headName: settings.headName,
          termLabel: settings.termLabel,
        },
        student: {
          id: s.id,
          name: fullName(s),
          studentNo: s.studentNo,
          gender: s.gender,
          dateOfBirth: s.dateOfBirth,
          age: ageOn(s.dateOfBirth, ct.term.endsOn),
          photoKey: s.photoKey,
          custom,
        },
        className: classLabel(ct.cls),
        classTeacher: teacher ? staffName(teacher) : null,
        term: { name: ct.term.name, year: ct.year.name, startsOn: ct.term.startsOn, endsOn: ct.term.endsOn, nextTermBegins: ct.term.nextTermBegins },
        classSize: ct.students.length,
        components: ct.scheme.components.map((c) => ({ id: c.id, name: c.name, shortName: c.shortName, weight: c.weight, category: c.category })),
        subjects: ct.subjects.map((sub) => {
          const sr = r.subjects[sub.id];
          const categories: Record<string, number | null> = {};
          for (const [cid, v] of Object.entries(sr.components)) {
            const cat = catOf(cid);
            if (v.weighted === null) categories[cat] ??= null;
            else categories[cat] = Math.round(((categories[cat] ?? 0) + v.weighted) * 100) / 100;
          }
          return {
            id: sub.id,
            name: sub.name,
            code: sub.code,
            components: Object.fromEntries(Object.entries(sr.components).map(([k, v]) => [k, v.weighted])),
            categories,
            total: sr.total,
            grade: sr.grade,
            point: sr.point,
            remark: subjectRemarks[sub.id] ?? sr.description,
            position: sr.position,
            classAverage: ct.results.subjectStats[sub.id].average,
            highest: ct.results.subjectStats[sub.id].highest,
            lowest: ct.results.subjectStats[sub.id].lowest,
            teacher: sub.teacher,
          };
        }),
        summary: {
          totalScore: r.totalScore,
          average: r.average,
          aggregate: r.aggregate,
          position: r.position,
          classAverage: ct.results.classAverage,
          subjectsGraded: r.subjectsGraded,
          subjectsPassed: r.subjectsGraded - r.failedSubjects,
          showPosition: ct.scheme.rules.ranking.enabled,
        },
        attendance: {
          ...(attendance[s.id] ?? { present: 0, total: 0, absent: 0, rate: null, byCode: {} }),
          labels: Object.fromEntries(settings.attendanceCodes.map((c) => [c.code, c.label])),
        },
        ratings: (rec?.ratings ?? {}) as Record<string, string>,
        activities: memberships.filter((m) => m.m.studentId === s.id).map((m) => ({ name: m.a.name, role: m.m.role, achievements: m.m.achievements })),
        remarks: { classTeacher: rec?.classTeacherRemark ?? null, head: rec?.headRemark ?? null },
        promotion: promotionLabel ? { label: promotionLabel, toClass: isPromoted && nextClass ? classLabel(nextClass) : null } : null,
        gradingKey: ct.scheme.bands.map((b) => ({ grade: b.grade, min: b.minScore, max: b.maxScore, description: b.description ?? null })),
      },
    });
  }
  return { reports: out, layout: tpl.layout, templateId: tpl.id, ct };
}

/**
 * Generate (or regenerate) and store report cards. A stored report keeps the
 * exact data and layout used, so historical reports stay reproducible even if
 * grading rules or templates change later.
 */
export async function generateReports(tx: Tx, actor: Actor, school: SchoolForReport, termId: string, classId: string, studentIds?: string[]) {
  const { reports, layout, templateId } = await buildReportData(tx, school, termId, classId, studentIds);
  for (const r of reports) {
    await tx
      .insert(schema.reportCards)
      .values({ schoolId: actor.schoolId, termId, studentId: r.studentId, classId, templateId, data: r.data, layout, generatedBy: actor.userId })
      .onConflictDoUpdate({
        target: [schema.reportCards.termId, schema.reportCards.studentId],
        set: { data: r.data, layout, classId, templateId, generatedAt: new Date(), generatedBy: actor.userId },
      });
  }
  await audit(tx, actor, "reports.generate", "class", classId, undefined, { termId, count: reports.length });
  return reports.length;
}

export async function setPublished(tx: Tx, actor: Actor, termId: string, classId: string, published: boolean) {
  const rows = await tx
    .update(schema.reportCards)
    .set({ status: published ? "published" : "draft", publishedAt: published ? new Date() : null })
    .where(and(eq(schema.reportCards.termId, termId), eq(schema.reportCards.classId, classId)))
    .returning({ id: schema.reportCards.id });
  await audit(tx, actor, published ? "reports.publish" : "reports.unpublish", "class", classId, undefined, { termId, count: rows.length });
  return rows.length;
}

export async function storedReports(tx: Tx, termId: string, classId: string) {
  return tx
    .select()
    .from(schema.reportCards)
    .where(and(eq(schema.reportCards.termId, termId), eq(schema.reportCards.classId, classId)));
}

export async function reportById(tx: Tx, id: string) {
  const [r] = await tx.select().from(schema.reportCards).where(eq(schema.reportCards.id, id));
  return r ?? null;
}
