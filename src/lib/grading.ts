/**
 * Assessment & grading engine.
 *
 * Pure functions, no database access, so the rules are fully unit-tested.
 * Every formula input (components, weights, max marks, grade bands, rounding,
 * ranking, aggregate and promotion rules) is school configuration. Nothing
 * here is specific to any one school.
 */

export type Aggregation = "average" | "sum" | "best";

export interface ComponentDef {
  id: string;
  name: string;
  shortName: string;
  /** Percentage this component contributes to the subject total. */
  weight: number;
  /** Maximum score per item. */
  maxScore: number;
  /** Number of items recorded (e.g. 4 class tests). */
  itemCount: number;
  aggregation: Aggregation;
  /** For "best": how many of the items count. */
  bestOf?: number | null;
}

export interface GradeBand {
  minScore: number;
  maxScore: number;
  grade: string;
  point?: number | null;
  description?: string | null;
  isPass: boolean;
}

export type RoundingMode = "round" | "floor" | "ceil" | "none";

export interface SchemeRules {
  passMark: number;
  rounding: { mode: RoundingMode; decimals: number };
  /** How to treat missing component marks when computing a subject total. */
  missingMarks: "zero" | "exclude";
  ranking: {
    enabled: boolean;
    basis: "average" | "total" | "aggregate";
    method: "competition" | "dense";
    subjectPositions: boolean;
  };
  aggregate: {
    enabled: boolean;
    /** Total number of subjects counted (e.g. 6 for BECE). */
    count: number;
    /** Subject codes that must always be counted (e.g. core subjects). */
    requiredSubjectCodes: string[];
  };
  promotion: {
    enabled: boolean;
    minAverage: number;
    maxFailedSubjects: number | null;
    mustPassSubjectCodes: string[];
    probationMargin: number;
    labels: { promoted: string; repeat: string; probation: string };
  };
}

export const DEFAULT_RULES: SchemeRules = {
  passMark: 50,
  rounding: { mode: "round", decimals: 0 },
  missingMarks: "zero",
  ranking: { enabled: true, basis: "average", method: "competition", subjectPositions: true },
  aggregate: { enabled: false, count: 6, requiredSubjectCodes: [] },
  promotion: {
    enabled: true,
    minAverage: 50,
    maxFailedSubjects: null,
    mustPassSubjectCodes: [],
    probationMargin: 0,
    labels: { promoted: "Promoted", repeat: "Repeated", probation: "Promoted on probation" },
  },
};

/** Merge stored (possibly partial, older) rules with defaults. */
export function normalizeRules(input: unknown): SchemeRules {
  const r = (input ?? {}) as Partial<SchemeRules>;
  return {
    ...DEFAULT_RULES,
    ...r,
    rounding: { ...DEFAULT_RULES.rounding, ...(r.rounding ?? {}) },
    ranking: { ...DEFAULT_RULES.ranking, ...(r.ranking ?? {}) },
    aggregate: { ...DEFAULT_RULES.aggregate, ...(r.aggregate ?? {}) },
    promotion: {
      ...DEFAULT_RULES.promotion,
      ...(r.promotion ?? {}),
      labels: { ...DEFAULT_RULES.promotion.labels, ...(r.promotion?.labels ?? {}) },
    },
  };
}

export function applyRounding(value: number, rounding: SchemeRules["rounding"]): number {
  if (rounding.mode === "none") return value;
  const f = 10 ** Math.max(0, Math.min(4, rounding.decimals));
  // Add a tiny epsilon so 64.5 rounds to 65 despite binary floating point.
  const scaled = value * f;
  const fixed = rounding.mode === "round" ? Math.round(scaled + 1e-9) : rounding.mode === "floor" ? Math.floor(scaled + 1e-9) : Math.ceil(scaled - 1e-9);
  return fixed / f;
}

/** Round for display/storage of intermediate values (2dp, no school rule). */
export function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/**
 * Validate a scheme's components. Returns human readable problems.
 */
export function validateComponents(components: Pick<ComponentDef, "name" | "weight" | "maxScore" | "itemCount" | "aggregation" | "bestOf">[]): string[] {
  const problems: string[] = [];
  if (components.length === 0) problems.push("Add at least one assessment component.");
  const sum = components.reduce((s, c) => s + Number(c.weight), 0);
  if (Math.abs(sum - 100) > 0.001) problems.push(`Component weights add up to ${round2(sum)}%, they must add up to 100%.`);
  for (const c of components) {
    if (!(c.maxScore > 0)) problems.push(`${c.name}: maximum mark must be greater than 0.`);
    if (!(c.weight > 0)) problems.push(`${c.name}: weight must be greater than 0.`);
    if (!(c.itemCount >= 1)) problems.push(`${c.name}: there must be at least one item.`);
    if (c.aggregation === "best" && !(c.bestOf && c.bestOf >= 1 && c.bestOf <= c.itemCount)) {
      problems.push(`${c.name}: "best of" must be between 1 and ${c.itemCount}.`);
    }
  }
  return problems;
}

export function validateBands(bands: GradeBand[]): string[] {
  const problems: string[] = [];
  if (bands.length === 0) problems.push("Add at least one grade band.");
  const sorted = [...bands].sort((a, b) => a.minScore - b.minScore);
  for (const b of sorted) {
    if (b.minScore > b.maxScore) problems.push(`Grade ${b.grade}: minimum is above maximum.`);
  }
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minScore <= sorted[i - 1].maxScore && sorted[i].minScore !== sorted[i - 1].minScore) {
      // overlap check: next band must start above previous band's max
      problems.push(`Grades ${sorted[i - 1].grade} and ${sorted[i].grade} overlap.`);
    }
    if (sorted[i].minScore === sorted[i - 1].minScore) problems.push(`Grades ${sorted[i - 1].grade} and ${sorted[i].grade} start at the same score.`);
  }
  return problems;
}

/**
 * The fraction (0..1) a student achieved in one component, from its item scores.
 * `null` items are not recorded. Absent items are passed as 0.
 * Returns null when nothing is recorded for the component.
 */
export function componentFraction(c: ComponentDef, items: (number | null | undefined)[]): number | null {
  const recorded = items.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (recorded.length === 0) return null;
  const clamp = (v: number) => Math.max(0, Math.min(c.maxScore, v));
  switch (c.aggregation) {
    case "sum": {
      // Sum over all configured items; unrecorded items count as 0.
      const total = recorded.reduce((s, v) => s + clamp(v), 0);
      return total / (c.maxScore * c.itemCount);
    }
    case "best": {
      const n = Math.min(c.bestOf ?? c.itemCount, c.itemCount);
      const best = recorded.map(clamp).sort((a, b) => b - a).slice(0, n);
      // If fewer than n items recorded, missing ones count as 0.
      return best.reduce((s, v) => s + v, 0) / (c.maxScore * n);
    }
    case "average":
    default:
      return recorded.reduce((s, v) => s + clamp(v), 0) / (c.maxScore * recorded.length);
  }
}

export interface SubjectComputation {
  components: Record<string, { fraction: number | null; weighted: number | null; raw: number | null }>;
  /** Subject total on a 0-100 scale, after the school's rounding rule. */
  total: number | null;
  complete: boolean;
}

/**
 * Compute one subject total from component item scores.
 * `scores[componentId]` is an array indexed by itemNo-1.
 */
export function computeSubjectTotal(
  components: ComponentDef[],
  scores: Record<string, (number | null | undefined)[]>,
  rules: Pick<SchemeRules, "rounding" | "missingMarks">,
): SubjectComputation {
  const out: SubjectComputation["components"] = {};
  let weightedSum = 0;
  let presentWeight = 0;
  let anyRecorded = false;
  let complete = true;
  const totalWeight = components.reduce((s, c) => s + c.weight, 0) || 100;

  for (const c of components) {
    const items = scores[c.id] ?? [];
    const fraction = componentFraction(c, items);
    if (fraction === null) {
      complete = false;
      out[c.id] = { fraction: null, weighted: null, raw: null };
      continue;
    }
    anyRecorded = true;
    const weighted = fraction * c.weight;
    // "raw" = the score shown on the report for this component, scaled to its weight (e.g. 24/30).
    out[c.id] = { fraction, weighted: round2(weighted), raw: round2(weighted) };
    weightedSum += weighted;
    presentWeight += c.weight;
    const recordedCount = items.filter((v) => typeof v === "number").length;
    if (recordedCount < (c.aggregation === "best" ? Math.min(c.bestOf ?? c.itemCount, c.itemCount) : c.itemCount)) complete = false;
  }

  if (!anyRecorded) return { components: out, total: null, complete: false };
  const raw = rules.missingMarks === "exclude" ? (weightedSum / presentWeight) * 100 : (weightedSum / totalWeight) * 100;
  return { components: out, total: applyRounding(raw, rules.rounding), complete };
}

/** Find the band for a score: the band with the highest minimum not above the score. */
export function gradeFor(score: number | null, bands: GradeBand[]): GradeBand | null {
  if (score === null) return null;
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore);
  return sorted.find((b) => score >= b.minScore - 1e-9) ?? null;
}

/**
 * Rank entries. Higher is better unless direction = "asc" (e.g. aggregates).
 * competition: 1,2,2,4   dense: 1,2,2,3
 */
export function rank(
  entries: { id: string; value: number | null }[],
  direction: "desc" | "asc" = "desc",
  method: "competition" | "dense" = "competition",
): Record<string, number | null> {
  const result: Record<string, number | null> = {};
  const valued = entries.filter((e) => e.value !== null) as { id: string; value: number }[];
  valued.sort((a, b) => (direction === "desc" ? b.value - a.value : a.value - b.value));
  let position = 0;
  let dense = 0;
  let prev: number | undefined;
  valued.forEach((e, i) => {
    if (prev === undefined || Math.abs(e.value - prev) > 1e-9) {
      position = i + 1;
      dense += 1;
      prev = e.value;
    }
    result[e.id] = method === "dense" ? dense : position;
  });
  for (const e of entries) if (e.value === null) result[e.id] = null;
  return result;
}

/** 1 -> "1st", 22 -> "22nd" */
export function ordinal(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Aggregate of grade points: required subjects plus the best of the rest,
 * up to `count` subjects. Lower is better (BECE style). Null if a required
 * subject has no grade point or too few subjects are graded.
 */
export function computeAggregate(
  subjectPoints: { code: string; point: number | null }[],
  cfg: SchemeRules["aggregate"],
): number | null {
  if (!cfg.enabled) return null;
  const required = cfg.requiredSubjectCodes.map((c) => c.toUpperCase());
  const req = subjectPoints.filter((s) => required.includes(s.code.toUpperCase()));
  if (req.length < required.length || req.some((s) => s.point === null)) return null;
  const others = subjectPoints
    .filter((s) => !required.includes(s.code.toUpperCase()) && s.point !== null)
    .map((s) => s.point as number)
    .sort((a, b) => a - b);
  const needed = Math.max(0, cfg.count - req.length);
  if (others.length < needed) return null;
  return req.reduce((s, r) => s + (r.point as number), 0) + others.slice(0, needed).reduce((s, v) => s + v, 0);
}

export interface ClassInput {
  students: { id: string }[];
  subjects: { id: string; code: string; name: string }[];
  components: ComponentDef[];
  bands: GradeBand[];
  rules: SchemeRules;
  marks: { studentId: string; subjectId: string; componentId: string; itemNo: number; score: number | null; isAbsent: boolean }[];
}

export interface StudentSubjectResult {
  subjectId: string;
  components: SubjectComputation["components"];
  total: number | null;
  complete: boolean;
  grade: string | null;
  point: number | null;
  description: string | null;
  passed: boolean | null;
  position: number | null;
}

export interface StudentResult {
  studentId: string;
  subjects: Record<string, StudentSubjectResult>;
  totalScore: number | null;
  average: number | null;
  aggregate: number | null;
  position: number | null;
  subjectsGraded: number;
  failedSubjects: number;
  promotion: { decision: "promoted" | "repeat" | "probation"; label: string } | null;
}

export interface SubjectStats {
  average: number | null;
  highest: number | null;
  lowest: number | null;
}

export interface ClassResults {
  students: Record<string, StudentResult>;
  subjectStats: Record<string, SubjectStats>;
  classSize: number;
  classAverage: number | null;
}

export function decidePromotion(
  r: { average: number | null; failedSubjects: number; subjects: Record<string, StudentSubjectResult> },
  subjectsById: Record<string, { code: string }>,
  cfg: SchemeRules["promotion"],
): StudentResult["promotion"] {
  if (!cfg.enabled || r.average === null) return null;
  const mustPass = cfg.mustPassSubjectCodes.map((c) => c.toUpperCase());
  const failedRequired = Object.values(r.subjects).some(
    (s) => mustPass.includes(subjectsById[s.subjectId]?.code.toUpperCase()) && s.passed === false,
  );
  const tooManyFails = cfg.maxFailedSubjects !== null && r.failedSubjects > cfg.maxFailedSubjects;
  if (r.average >= cfg.minAverage && !failedRequired && !tooManyFails) {
    return { decision: "promoted", label: cfg.labels.promoted };
  }
  if (cfg.probationMargin > 0 && r.average >= cfg.minAverage - cfg.probationMargin && !failedRequired) {
    return { decision: "probation", label: cfg.labels.probation };
  }
  return { decision: "repeat", label: cfg.labels.repeat };
}

/** Compute results for a whole class for one term. */
export function computeClassResults(input: ClassInput): ClassResults {
  const { students, subjects, components, bands, rules } = input;
  const subjectsById = Object.fromEntries(subjects.map((s) => [s.id, s]));

  // index marks: student -> subject -> component -> items[]
  const idx = new Map<string, Map<string, Record<string, (number | null)[]>>>();
  for (const m of input.marks) {
    let bySubject = idx.get(m.studentId);
    if (!bySubject) idx.set(m.studentId, (bySubject = new Map()));
    let byComp = bySubject.get(m.subjectId);
    if (!byComp) bySubject.set(m.subjectId, (byComp = {}));
    const arr = (byComp[m.componentId] ??= []);
    arr[m.itemNo - 1] = m.isAbsent ? 0 : m.score;
  }

  const results: Record<string, StudentResult> = {};
  for (const st of students) {
    const subjResults: Record<string, StudentSubjectResult> = {};
    for (const sub of subjects) {
      const comp = computeSubjectTotal(components, idx.get(st.id)?.get(sub.id) ?? {}, rules);
      const band = gradeFor(comp.total, bands);
      subjResults[sub.id] = {
        subjectId: sub.id,
        components: comp.components,
        total: comp.total,
        complete: comp.complete,
        grade: band?.grade ?? null,
        point: band?.point ?? null,
        description: band?.description ?? null,
        passed: comp.total === null ? null : comp.total >= rules.passMark,
        position: null,
      };
    }
    const totals = Object.values(subjResults)
      .map((s) => s.total)
      .filter((t): t is number => t !== null);
    const totalScore = totals.length ? round2(totals.reduce((a, b) => a + b, 0)) : null;
    const average = totals.length ? round2(totals.reduce((a, b) => a + b, 0) / totals.length) : null;
    const failedSubjects = Object.values(subjResults).filter((s) => s.passed === false).length;
    const aggregate = computeAggregate(
      subjects.map((s) => ({ code: s.code, point: subjResults[s.id].point })),
      rules.aggregate,
    );
    const partial = { average, failedSubjects, subjects: subjResults };
    results[st.id] = {
      studentId: st.id,
      subjects: subjResults,
      totalScore,
      average,
      aggregate,
      position: null,
      subjectsGraded: totals.length,
      failedSubjects,
      promotion: decidePromotion(partial, subjectsById, rules.promotion),
    };
  }

  // positions
  if (rules.ranking.enabled) {
    const basis = rules.ranking.basis;
    const entries = students.map((s) => ({
      id: s.id,
      value: basis === "total" ? results[s.id].totalScore : basis === "aggregate" ? results[s.id].aggregate : results[s.id].average,
    }));
    const pos = rank(entries, basis === "aggregate" ? "asc" : "desc", rules.ranking.method);
    for (const s of students) results[s.id].position = pos[s.id];
    if (rules.ranking.subjectPositions) {
      for (const sub of subjects) {
        const p = rank(
          students.map((s) => ({ id: s.id, value: results[s.id].subjects[sub.id].total })),
          "desc",
          rules.ranking.method,
        );
        for (const s of students) results[s.id].subjects[sub.id].position = p[s.id];
      }
    }
  }

  // subject statistics
  const subjectStats: Record<string, SubjectStats> = {};
  for (const sub of subjects) {
    const vals = students.map((s) => results[s.id].subjects[sub.id].total).filter((v): v is number => v !== null);
    subjectStats[sub.id] = vals.length
      ? { average: round2(vals.reduce((a, b) => a + b, 0) / vals.length), highest: Math.max(...vals), lowest: Math.min(...vals) }
      : { average: null, highest: null, lowest: null };
  }
  const avgs = students.map((s) => results[s.id].average).filter((v): v is number => v !== null);
  return {
    students: results,
    subjectStats,
    classSize: students.length,
    classAverage: avgs.length ? round2(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null,
  };
}
