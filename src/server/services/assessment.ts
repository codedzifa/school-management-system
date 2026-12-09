import { and, asc, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { normalizeRules, validateBands, validateComponents, type ComponentDef, type GradeBand, type SchemeRules } from "@/lib/grading";
import { decideSync } from "@/lib/sync";
import { audit, type Actor } from "../audit";
import { staffForUser } from "./academics";
import type { EntryResult, ScopedActor } from "./attendance";
import { activeStudentsInClass } from "./students";

/* ---------------- Grading scales ---------------- */

export const bandInput = z.object({
  minScore: z.coerce.number().min(0).max(100),
  maxScore: z.coerce.number().min(0).max(100),
  grade: z.string().trim().min(1).max(5),
  point: z.coerce.number().nullable().optional(),
  description: z.string().trim().max(60).optional(),
  isPass: z.boolean(),
});

export async function saveGradingScale(tx: Tx, actor: Actor, name: string, bandsRaw: z.input<typeof bandInput>[], scaleId?: string) {
  const bands = bandsRaw.map((b) => bandInput.parse(b));
  const problems = validateBands(bands.map((b) => ({ ...b, point: b.point ?? null })));
  if (problems.length) throw new Error(problems.join(" "));
  let id = scaleId;
  if (id) {
    await tx.update(schema.gradingScales).set({ name }).where(eq(schema.gradingScales.id, id));
    await tx.delete(schema.gradeBands).where(eq(schema.gradeBands.scaleId, id));
  } else {
    const [row] = await tx.insert(schema.gradingScales).values({ schoolId: actor.schoolId, name }).returning();
    id = row.id;
  }
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore);
  await tx.insert(schema.gradeBands).values(
    sorted.map((b, i) => ({
      schoolId: actor.schoolId,
      scaleId: id!,
      minScore: String(b.minScore),
      maxScore: String(b.maxScore),
      grade: b.grade,
      point: b.point === null || b.point === undefined ? null : String(b.point),
      description: b.description ?? null,
      isPass: b.isPass,
      sort: i,
    })),
  );
  await audit(tx, actor, scaleId ? "grading_scale.update" : "grading_scale.create", "grading_scale", id!, undefined, { name, bands });
  return id!;
}

export async function scaleBands(tx: Tx, scaleId: string): Promise<GradeBand[]> {
  const rows = await tx.select().from(schema.gradeBands).where(eq(schema.gradeBands.scaleId, scaleId)).orderBy(asc(schema.gradeBands.sort));
  return rows.map((b) => ({ minScore: Number(b.minScore), maxScore: Number(b.maxScore), grade: b.grade, point: b.point === null ? null : Number(b.point), description: b.description, isPass: b.isPass }));
}

/* ---------------- Assessment schemes ---------------- */

export const componentInput = z.object({
  id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().min(2).max(60),
  shortName: z.string().trim().min(1).max(8),
  category: z.enum(["continuous", "exam", "project", "practical", "other"]),
  weight: z.coerce.number().positive().max(100),
  maxScore: z.coerce.number().positive().max(1000),
  itemCount: z.coerce.number().int().min(1).max(20),
  aggregation: z.enum(["average", "sum", "best"]),
  bestOf: z.coerce.number().int().min(1).max(20).nullable().optional(),
});

export const rulesInput = z.object({
  passMark: z.coerce.number().min(0).max(100),
  rounding: z.object({ mode: z.enum(["round", "floor", "ceil", "none"]), decimals: z.coerce.number().int().min(0).max(2) }),
  missingMarks: z.enum(["zero", "exclude"]),
  ranking: z.object({ enabled: z.boolean(), basis: z.enum(["average", "total", "aggregate"]), method: z.enum(["competition", "dense"]), subjectPositions: z.boolean() }),
  aggregate: z.object({ enabled: z.boolean(), count: z.coerce.number().int().min(1).max(20), requiredSubjectCodes: z.array(z.string().trim().toUpperCase()) }),
  promotion: z.object({
    enabled: z.boolean(),
    minAverage: z.coerce.number().min(0).max(100),
    maxFailedSubjects: z.coerce.number().int().min(0).nullable(),
    mustPassSubjectCodes: z.array(z.string().trim().toUpperCase()),
    probationMargin: z.coerce.number().min(0).max(100),
    labels: z.object({ promoted: z.string().max(40), repeat: z.string().max(40), probation: z.string().max(40) }),
  }),
});

/**
 * Create or update a scheme with its components. Components that already
 * have marks cannot be removed (their marks would be lost); everything else
 * (weights, max marks, items, rules) can change and results are recomputed.
 */
export async function saveScheme(
  tx: Tx,
  actor: Actor,
  data: { name: string; gradingScaleId: string | null; rules: z.input<typeof rulesInput>; components: z.input<typeof componentInput>[] },
  schemeId?: string,
) {
  const rules = rulesInput.parse(data.rules);
  const comps = data.components.map((c) => componentInput.parse(c));
  const problems = validateComponents(comps.map((c) => ({ ...c, bestOf: c.bestOf ?? null })));
  if (problems.length) throw new Error(problems.join(" "));
  if (rules.ranking.basis === "aggregate" && !rules.aggregate.enabled) throw new Error("Enable the aggregate to rank by aggregate.");
  let id = schemeId;
  let before: unknown;
  if (id) {
    [before] = await tx.select().from(schema.assessmentSchemes).where(eq(schema.assessmentSchemes.id, id));
    await tx
      .update(schema.assessmentSchemes)
      .set({ name: data.name, gradingScaleId: data.gradingScaleId, rules, updatedAt: new Date() })
      .where(eq(schema.assessmentSchemes.id, id));
  } else {
    const [row] = await tx.insert(schema.assessmentSchemes).values({ schoolId: actor.schoolId, name: data.name, gradingScaleId: data.gradingScaleId, rules }).returning();
    id = row.id;
  }
  const existing = await tx.select().from(schema.assessmentComponents).where(eq(schema.assessmentComponents.schemeId, id!));
  const keepIds = new Set(comps.map((c) => c.id).filter(Boolean));
  const removed = existing.filter((e) => !keepIds.has(e.id));
  if (removed.length) {
    const [{ n }] = await tx.select({ n: count() }).from(schema.marks).where(inArray(schema.marks.componentId, removed.map((r) => r.id)));
    if (n > 0) throw new Error(`Cannot remove ${removed.map((r) => r.name).join(", ")}: marks have already been entered for it.`);
    await tx.delete(schema.assessmentComponents).where(inArray(schema.assessmentComponents.id, removed.map((r) => r.id)));
  }
  for (const [i, c] of comps.entries()) {
    const values = {
      name: c.name,
      shortName: c.shortName,
      category: c.category,
      weight: String(c.weight),
      maxScore: String(c.maxScore),
      itemCount: c.itemCount,
      aggregation: c.aggregation,
      bestOf: c.aggregation === "best" ? (c.bestOf ?? null) : null,
      sort: i,
    };
    if (c.id && existing.some((e) => e.id === c.id)) {
      await tx.update(schema.assessmentComponents).set(values).where(eq(schema.assessmentComponents.id, c.id));
    } else {
      await tx.insert(schema.assessmentComponents).values({ ...values, schoolId: actor.schoolId, schemeId: id! });
    }
  }
  await audit(tx, actor, schemeId ? "assessment_scheme.update" : "assessment_scheme.create", "assessment_scheme", id!, before, { name: data.name, rules, components: comps });
  return id!;
}

export async function schemeComponents(tx: Tx, schemeId: string): Promise<(ComponentDef & { category: string })[]> {
  const rows = await tx.select().from(schema.assessmentComponents).where(eq(schema.assessmentComponents.schemeId, schemeId)).orderBy(asc(schema.assessmentComponents.sort));
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    shortName: c.shortName,
    category: c.category,
    weight: Number(c.weight),
    maxScore: Number(c.maxScore),
    itemCount: c.itemCount,
    aggregation: c.aggregation as ComponentDef["aggregation"],
    bestOf: c.bestOf,
  }));
}

export interface ResolvedScheme {
  schemeId: string;
  name: string;
  rules: SchemeRules;
  components: (ComponentDef & { category: string })[];
  bands: GradeBand[];
  levelName: string;
  templateId: string | null;
}

/** The assessment configuration that applies to a class (through its level). */
export async function schemeForClass(tx: Tx, classId: string): Promise<ResolvedScheme> {
  const [row] = await tx
    .select({ level: schema.levels, scheme: schema.assessmentSchemes })
    .from(schema.classes)
    .innerJoin(schema.levels, eq(schema.levels.id, schema.classes.levelId))
    .leftJoin(schema.assessmentSchemes, eq(schema.assessmentSchemes.id, schema.levels.assessmentSchemeId))
    .where(eq(schema.classes.id, classId));
  if (!row) throw new Error("Class not found");
  if (!row.scheme) throw new Error(`No assessment scheme is assigned to the level "${row.level.name}". Set one under Academics > Levels.`);
  const components = await schemeComponents(tx, row.scheme.id);
  const bands = row.scheme.gradingScaleId ? await scaleBands(tx, row.scheme.gradingScaleId) : [];
  return {
    schemeId: row.scheme.id,
    name: row.scheme.name,
    rules: normalizeRules(row.scheme.rules),
    components,
    bands,
    levelName: row.level.name,
    templateId: row.level.reportTemplateId,
  };
}

/* ---------------- Marks ---------------- */

/** Subject teachers enter marks only for subjects assigned to them, unless they hold marks.manage. */
export async function assertCanEnterMarks(tx: Tx, actor: ScopedActor, classId: string, subjectId: string) {
  if (actor.permissions.has("marks.manage")) return;
  if (!actor.permissions.has("marks.enter")) throw new Error("You do not have permission to enter marks.");
  const me = await staffForUser(tx, actor.userId);
  if (!me) throw new Error("Your account is not linked to a staff record.");
  const [cs] = await tx
    .select()
    .from(schema.classSubjects)
    .where(and(eq(schema.classSubjects.classId, classId), eq(schema.classSubjects.subjectId, subjectId), eq(schema.classSubjects.teacherId, me.id)));
  if (!cs) throw new Error("You can only enter marks for subjects assigned to you.");
}

/** Which class/subject pairs a user may enter marks for. */
export async function markableAssignments(tx: Tx, actor: ScopedActor) {
  const base = tx
    .select({ cs: schema.classSubjects, cls: schema.classes, subject: schema.subjects })
    .from(schema.classSubjects)
    .innerJoin(schema.classes, eq(schema.classes.id, schema.classSubjects.classId))
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.classSubjects.subjectId))
    .$dynamic();
  if (actor.permissions.has("marks.manage")) return base.orderBy(asc(schema.classes.sort), asc(schema.classes.name), asc(schema.subjects.sort));
  const me = await staffForUser(tx, actor.userId);
  if (!me) return [];
  return base.where(eq(schema.classSubjects.teacherId, me.id)).orderBy(asc(schema.classes.sort), asc(schema.subjects.sort));
}

export async function markSheet(tx: Tx, termId: string, classId: string, subjectId: string) {
  const scheme = await schemeForClass(tx, classId);
  const students = await activeStudentsInClass(tx, classId);
  const rows = await tx
    .select()
    .from(schema.marks)
    .where(and(eq(schema.marks.termId, termId), eq(schema.marks.classId, classId), eq(schema.marks.subjectId, subjectId)));
  return { scheme, students, marks: rows };
}

export const markEntry = z.object({
  termId: z.string().uuid(),
  classId: z.string().uuid(),
  subjectId: z.string().uuid(),
  studentId: z.string().uuid(),
  componentId: z.string().uuid(),
  itemNo: z.number().int().min(1).max(20),
  score: z.number().nullable(),
  isAbsent: z.boolean().default(false),
  baseVersion: z.number().int().nullable(),
  clientUpdatedAt: z.coerce.date(),
});

export type MarkEntry = z.input<typeof markEntry>;

export async function saveMarks(tx: Tx, actor: ScopedActor, entries: MarkEntry[]): Promise<EntryResult[]> {
  const parsed = entries.map((e) => markEntry.parse(e));
  const checked = new Map<string, Awaited<ReturnType<typeof schemeComponents>>>();
  const results: EntryResult[] = [];
  let changed = 0;
  for (const e of parsed) {
    const k = `${e.classId}:${e.subjectId}`;
    if (!checked.has(k)) {
      await assertCanEnterMarks(tx, actor, e.classId, e.subjectId);
      const scheme = await schemeForClass(tx, e.classId);
      checked.set(k, scheme.components);
    }
    const comp = checked.get(k)!.find((c) => c.id === e.componentId);
    if (!comp) throw new Error("That assessment component does not belong to this class's scheme.");
    if (e.itemNo > comp.itemCount) throw new Error(`${comp.name} only has ${comp.itemCount} item(s).`);
    if (e.score !== null && (e.score < 0 || e.score > comp.maxScore)) throw new Error(`${comp.name}: marks must be between 0 and ${comp.maxScore}.`);
    const [existing] = await tx
      .select()
      .from(schema.marks)
      .where(
        and(
          eq(schema.marks.termId, e.termId),
          eq(schema.marks.subjectId, e.subjectId),
          eq(schema.marks.studentId, e.studentId),
          eq(schema.marks.componentId, e.componentId),
          eq(schema.marks.itemNo, e.itemNo),
        ),
      )
      .for("update");
    const key = `${e.studentId}:${e.componentId}:${e.itemNo}`;
    const decision = decideSync(existing ?? null, { baseVersion: e.baseVersion, clientUpdatedAt: e.clientUpdatedAt });
    if (decision === "conflict") {
      results.push({ key, outcome: "conflict", version: existing!.version, serverValue: { score: existing!.score === null ? null : Number(existing!.score), isAbsent: existing!.isAbsent } });
      continue;
    }
    const score = e.score === null ? null : String(e.score);
    if (decision === "insert") {
      const [row] = await tx
        .insert(schema.marks)
        .values({ schoolId: actor.schoolId, termId: e.termId, classId: e.classId, subjectId: e.subjectId, studentId: e.studentId, componentId: e.componentId, itemNo: e.itemNo, score, isAbsent: e.isAbsent, enteredBy: actor.userId, clientUpdatedAt: e.clientUpdatedAt })
        .returning();
      changed++;
      results.push({ key, outcome: "saved", version: row.version });
    } else {
      const same = (existing!.score === null ? null : Number(existing!.score)) === e.score && existing!.isAbsent === e.isAbsent;
      if (same) {
        results.push({ key, outcome: "saved", version: existing!.version });
        continue;
      }
      const [row] = await tx
        .update(schema.marks)
        .set({ score, isAbsent: e.isAbsent, enteredBy: actor.userId, version: existing!.version + 1, clientUpdatedAt: e.clientUpdatedAt, updatedAt: new Date() })
        .where(eq(schema.marks.id, existing!.id))
        .returning();
      await audit(tx, actor, "marks.update", "mark", existing!.id, { score: existing!.score, isAbsent: existing!.isAbsent }, { score, isAbsent: e.isAbsent });
      changed++;
      results.push({ key, outcome: "saved", version: row.version });
    }
  }
  if (changed) {
    const f = parsed[0];
    await audit(tx, actor, "marks.save", "class_subject", `${f.classId}:${f.subjectId}`, undefined, { termId: f.termId, changed });
  }
  return results;
}
