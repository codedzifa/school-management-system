import { describe, expect, it } from "vitest";
import {
  applyRounding,
  componentFraction,
  computeAggregate,
  computeClassResults,
  computeSubjectTotal,
  DEFAULT_RULES,
  gradeFor,
  normalizeRules,
  ordinal,
  rank,
  validateBands,
  validateComponents,
  type ComponentDef,
  type GradeBand,
} from "@/lib/grading";

const schoolA: ComponentDef[] = [
  { id: "cw", name: "Classwork", shortName: "CW", weight: 40, maxScore: 100, itemCount: 1, aggregation: "average" },
  { id: "ex", name: "Examination", shortName: "EX", weight: 60, maxScore: 100, itemCount: 1, aggregation: "average" },
];
const schoolB: ComponentDef[] = [
  { id: "ca", name: "Continuous Assessment", shortName: "CA", weight: 30, maxScore: 20, itemCount: 4, aggregation: "average" },
  { id: "ex", name: "Examination", shortName: "EX", weight: 70, maxScore: 100, itemCount: 1, aggregation: "average" },
];
const bands: GradeBand[] = [
  { minScore: 80, maxScore: 100, grade: "A", point: 1, description: "Excellent", isPass: true },
  { minScore: 70, maxScore: 79.99, grade: "B", point: 2, description: "Very Good", isPass: true },
  { minScore: 60, maxScore: 69.99, grade: "C", point: 3, description: "Good", isPass: true },
  { minScore: 50, maxScore: 59.99, grade: "D", point: 4, description: "Credit", isPass: true },
  { minScore: 0, maxScore: 49.99, grade: "F", point: 9, description: "Fail", isPass: false },
];
const rules = DEFAULT_RULES;

describe("component aggregation", () => {
  it("averages items as fractions of the maximum", () => {
    expect(componentFraction(schoolB[0], [10, 20, 15, 15])).toBeCloseTo(0.75);
  });
  it("sum treats unrecorded items as zero", () => {
    const c: ComponentDef = { ...schoolB[0], aggregation: "sum" };
    expect(componentFraction(c, [20, 20])).toBeCloseTo(0.5);
  });
  it("best-of keeps the top N items", () => {
    const c: ComponentDef = { ...schoolB[0], aggregation: "best", bestOf: 2 };
    expect(componentFraction(c, [5, 20, 18, 2])).toBeCloseTo(0.95);
  });
  it("clamps scores above the maximum", () => {
    expect(componentFraction(schoolA[0], [150])).toBe(1);
  });
  it("returns null when nothing is recorded", () => {
    expect(componentFraction(schoolA[0], [null, undefined])).toBeNull();
  });
});

describe("subject totals use the school's own weights", () => {
  it("School A: classwork 40% + exam 60%", () => {
    const r = computeSubjectTotal(schoolA, { cw: [80], ex: [50] }, rules);
    expect(r.total).toBe(62); // 32 + 30
    expect(r.components.cw.weighted).toBe(32);
  });
  it("School B: CA 30% from 4 items + exam 70%", () => {
    const r = computeSubjectTotal(schoolB, { ca: [10, 20, 15, 15], ex: [80] }, rules);
    expect(r.total).toBe(79); // 22.5 + 56 = 78.5 -> rounds to 79
    expect(r.complete).toBe(true);
  });
  it("missing components count as zero by default", () => {
    const r = computeSubjectTotal(schoolA, { cw: [80] }, rules);
    expect(r.total).toBe(32);
    expect(r.complete).toBe(false);
  });
  it("missing components can be excluded and the total re-weighted", () => {
    const r = computeSubjectTotal(schoolA, { cw: [80] }, { ...rules, missingMarks: "exclude" });
    expect(r.total).toBe(80);
  });
  it("respects rounding rules", () => {
    expect(applyRounding(64.5, { mode: "round", decimals: 0 })).toBe(65);
    expect(applyRounding(64.56, { mode: "floor", decimals: 1 })).toBe(64.5);
    expect(applyRounding(64.51, { mode: "ceil", decimals: 0 })).toBe(65);
    expect(applyRounding(64.567, { mode: "none", decimals: 0 })).toBe(64.567);
  });
});

describe("grading", () => {
  it("maps scores to bands, including decimals between bands", () => {
    expect(gradeFor(85, bands)?.grade).toBe("A");
    expect(gradeFor(79.995, bands)?.grade).toBe("B");
    expect(gradeFor(80, bands)?.grade).toBe("A");
    expect(gradeFor(0, bands)?.grade).toBe("F");
    expect(gradeFor(null, bands)).toBeNull();
  });
  it("validates weights add to 100", () => {
    expect(validateComponents(schoolA)).toEqual([]);
    expect(validateComponents([{ ...schoolA[0], weight: 30 }, schoolA[1]])[0]).toMatch(/90/);
  });
  it("detects overlapping grade bands", () => {
    expect(validateBands(bands)).toEqual([]);
    expect(validateBands([{ ...bands[0], minScore: 75 }, bands[1]]).length).toBeGreaterThan(0);
  });
});

describe("ranking", () => {
  const entries = [
    { id: "a", value: 90 },
    { id: "b", value: 80 },
    { id: "c", value: 80 },
    { id: "d", value: 70 },
    { id: "e", value: null },
  ];
  it("competition ranking 1,2,2,4", () => {
    expect(rank(entries)).toEqual({ a: 1, b: 2, c: 2, d: 4, e: null });
  });
  it("dense ranking 1,2,2,3", () => {
    expect(rank(entries, "desc", "dense")).toEqual({ a: 1, b: 2, c: 2, d: 3, e: null });
  });
  it("ascending for aggregates (lower is better)", () => {
    expect(rank([{ id: "x", value: 6 }, { id: "y", value: 12 }], "asc")).toEqual({ x: 1, y: 2 });
  });
  it("formats ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st"]);
  });
});

describe("BECE-style aggregate", () => {
  const cfg = { enabled: true, count: 6, requiredSubjectCodes: ["ENG", "MATH", "SCI", "SOC"] };
  it("adds core subjects plus best two others", () => {
    const pts = [
      { code: "ENG", point: 1 },
      { code: "MATH", point: 2 },
      { code: "SCI", point: 1 },
      { code: "SOC", point: 3 },
      { code: "RME", point: 2 },
      { code: "ICT", point: 1 },
      { code: "FRE", point: 6 },
    ];
    expect(computeAggregate(pts, cfg)).toBe(10);
  });
  it("is null when a core subject has no grade", () => {
    expect(computeAggregate([{ code: "ENG", point: null }], cfg)).toBeNull();
  });
});

describe("class results", () => {
  const subjects = [
    { id: "eng", code: "ENG", name: "English" },
    { id: "mth", code: "MATH", name: "Mathematics" },
  ];
  const mk = (studentId: string, subjectId: string, cw: number, ex: number) => [
    { studentId, subjectId, componentId: "cw", itemNo: 1, score: cw, isAbsent: false },
    { studentId, subjectId, componentId: "ex", itemNo: 1, score: ex, isAbsent: false },
  ];
  const input = {
    students: [{ id: "s1" }, { id: "s2" }, { id: "s3" }],
    subjects,
    components: schoolA,
    bands,
    rules: normalizeRules({ promotion: { enabled: true, minAverage: 50, maxFailedSubjects: 0 } }),
    marks: [...mk("s1", "eng", 90, 80), ...mk("s1", "mth", 70, 60), ...mk("s2", "eng", 50, 40), ...mk("s2", "mth", 60, 70), ...mk("s3", "eng", 90, 80), ...mk("s3", "mth", 70, 60)],
  };
  const res = computeClassResults(input);
  it("computes totals, averages and grades", () => {
    expect(res.students.s1.subjects.eng.total).toBe(84);
    expect(res.students.s1.subjects.eng.grade).toBe("A");
    expect(res.students.s1.average).toBe(74);
  });
  it("ranks overall with ties", () => {
    expect(res.students.s1.position).toBe(1);
    expect(res.students.s3.position).toBe(1);
    expect(res.students.s2.position).toBe(3);
  });
  it("computes subject positions and stats", () => {
    expect(res.students.s2.subjects.mth.position).toBe(1); // 24 + 42 = 66 vs 28 + 36 = 64
    expect(res.subjectStats.eng.highest).toBe(84);
    expect(res.subjectStats.eng.lowest).toBe(44);
  });
  it("applies promotion criteria", () => {
    expect(res.students.s1.promotion?.decision).toBe("promoted");
    // s2: average 55 but failed English (44) and max failed = 0
    expect(res.students.s2.promotion?.decision).toBe("repeat");
  });
  it("counts absent as zero", () => {
    const r = computeClassResults({
      ...input,
      students: [{ id: "s9" }],
      marks: [
        { studentId: "s9", subjectId: "eng", componentId: "cw", itemNo: 1, score: 100, isAbsent: false },
        { studentId: "s9", subjectId: "eng", componentId: "ex", itemNo: 1, score: null, isAbsent: true },
      ],
    });
    expect(r.students.s9.subjects.eng.total).toBe(40);
  });
  it("can disable positions", () => {
    const r = computeClassResults({ ...input, rules: normalizeRules({ ranking: { enabled: false } }) });
    expect(r.students.s1.position).toBeNull();
  });
});
