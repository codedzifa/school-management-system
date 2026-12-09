/**
 * Seed the platform (features, packages, super admin) and a realistic demo
 * school: "Adom Hills Academy" (school code: adom).
 *
 *   npm run db:seed
 *
 * Safe to re-run: the demo school is deleted and recreated each time.
 * All prices below are placeholder values the Super Admin edits in the app.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { closeDb, platformDb, schema, withTenant } from "../src/db";
import { FEATURES } from "../src/lib/features";
import { hashPassword } from "../src/server/passwords";
import { approveSchool, registerSchool } from "../src/server/services/platform";
import { createYear, setClassSubjects, upsertClass, upsertLevel, upsertSubject, upsertTerm } from "../src/server/services/academics";
import { saveGradingScale, saveScheme, schemeForClass } from "../src/server/services/assessment";
import { saveAttendance, saveStaffAttendance } from "../src/server/services/attendance";
import { createStudent } from "../src/server/services/students";
import { createStaff } from "../src/server/services/staff";
import { generateReports, saveTermRecord, setPublished } from "../src/server/services/reports";
import { addMember, createActivity, createAnnouncement, createEvent } from "../src/server/services/community";
import { DEFAULT_RULES, normalizeRules } from "../src/lib/grading";
import { permissionsFor } from "../src/lib/rbac";
import { DEFAULT_SETTINGS } from "../src/lib/school-settings";
import { saveMarks } from "../src/server/services/assessment";

// deterministic pseudo-random numbers so the demo is the same every time
let seed = 20261209;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const between = (lo: number, hi: number) => Math.round(lo + rnd() * (hi - lo));

const PLANS = [
  {
    code: "basic",
    name: "Basic",
    tier: 1,
    description: "For schools moving from paper to digital records. Works offline.",
    baseFeeMonthly: "150",
    perStudentMonthly: "2",
    features: Object.entries(FEATURES).filter(([, f]) => f.phase === 1).map(([k]) => k),
  },
  {
    code: "standard",
    name: "Standard",
    tier: 2,
    description: "Adds student accounts, assignments, digital classroom and messaging.",
    baseFeeMonthly: "300",
    perStudentMonthly: "4",
    features: Object.entries(FEATURES).filter(([, f]) => f.phase <= 2).map(([k]) => k),
  },
  {
    code: "premium",
    name: "Premium",
    tier: 3,
    description: "Fully digital schools: online exams, AI study assistant, advanced analytics.",
    baseFeeMonthly: "600",
    perStudentMonthly: "6",
    features: Object.keys(FEATURES),
  },
];

/** SEED_DEMO=false: production bootstrap (features, packages, Super Admin) without demo schools. */
const SEED_DEMO = process.env.SEED_DEMO !== "false";

async function seedPlatform() {
  for (const [code, f] of Object.entries(FEATURES)) {
    await platformDb
      .insert(schema.features)
      .values({ code, name: f.name, module: f.module, availability: f.phase === 1 ? "available" : "planned" })
      .onConflictDoUpdate({ target: schema.features.code, set: { name: f.name, module: f.module, availability: f.phase === 1 ? "available" : "planned" } });
  }
  for (const p of PLANS) {
    const [existing] = await platformDb.select().from(schema.plans).where(eq(schema.plans.code, p.code));
    const planId =
      existing?.id ??
      (
        await platformDb
          .insert(schema.plans)
          .values({
            code: p.code,
            name: p.name,
            tier: p.tier,
            description: p.description,
            currency: "GHS",
            baseFeeMonthly: p.baseFeeMonthly,
            perStudentMonthly: p.perStudentMonthly,
            billingCycles: { termly: { months: 4, discountPct: 5 }, annual: { months: 12, discountPct: 10 } },
            trialDays: 30,
            graceDays: 14,
          })
          .returning()
      )[0].id;
    // Never overwrite a live platform's package contents; only set them on first creation (or in demo mode).
    if (!existing || SEED_DEMO) {
      await platformDb.delete(schema.planFeatures).where(eq(schema.planFeatures.planId, planId));
      await platformDb.insert(schema.planFeatures).values(p.features.map((featureCode) => ({ planId, featureCode })));
    }
  }
  const email = process.env.SUPERADMIN_EMAIL ?? "admin@platform.local";
  const password = process.env.SUPERADMIN_PASSWORD ?? "ChangeMe!2026";
  const [admin] = await platformDb.select().from(schema.users).where(eq(schema.users.username, email));
  if (!admin) {
    await platformDb.insert(schema.users).values({ schoolId: null, username: email, email, fullName: "Platform Administrator", passwordHash: await hashPassword(password), roles: ["super_admin"] });
  }
  return { email, password };
}

const FIRST_M = ["Kwame", "Kofi", "Kwabena", "Yaw", "Kojo", "Kwaku", "Kwasi", "Nana", "Elikem", "Selorm", "Fiifi", "Ebo", "Nii", "Mawuli", "Kobina", "Delali", "Senyo", "Ato", "Paa", "Edem"];
const FIRST_F = ["Ama", "Akosua", "Abena", "Adwoa", "Afua", "Yaa", "Efua", "Esi", "Akua", "Adjoa", "Naa", "Dzifa", "Enyonam", "Aseye", "Mansa", "Araba", "Ekua", "Sedinam", "Afia", "Dela"];
const LAST = ["Mensah", "Owusu", "Boateng", "Asante", "Osei", "Agyeman", "Appiah", "Addo", "Quaye", "Tetteh", "Darko", "Amoah", "Kumassah", "Agbeko", "Ofori", "Nkrumah", "Sarpong", "Danso", "Lamptey", "Annan", "Gyamfi", "Acheampong", "Adjei", "Fosu"];
const OTHER = ["Emmanuel", "Grace", "Samuel", "Mercy", "Daniel", "Patience", "Joseph", "Comfort", "Michael", "Gifty", null, null, null];

async function seedDemoSchool() {
  const [old] = await platformDb.select().from(schema.schools).where(eq(schema.schools.code, "adom"));
  if (old) await platformDb.delete(schema.schools).where(eq(schema.schools.id, old.id));

  const school = await registerSchool({
    schoolName: "Adom Hills Academy",
    code: "adom",
    schoolType: "Basic & JHS (Private)",
    region: "Greater Accra",
    city: "Accra",
    phone: "+233 30 000 0000",
    email: "info@adomhills.example",
    adminName: "Mrs. Abena Owusu",
    adminUsername: "owner",
    password: "Demo@2026",
    planCode: "standard",
  });
  const [superAdmin] = await platformDb.select().from(schema.users).where(eq(schema.users.roles, ["super_admin"]));
  await approveSchool(school.id, { userId: superAdmin?.id ?? school.id, userName: "seed" });
  await platformDb
    .update(schema.schools)
    .set({
      motto: "Knowledge, Discipline and Service",
      address: "12 Adom Hills Road, East Legon, Accra",
      logoKey: await seedLogo(school.id),
      primaryColor: "#0f4c81",
      secondaryColor: "#d4a017",
      settings: { ...DEFAULT_SETTINGS, studentIdFormat: "ADH/{YY}/{SEQ:4}", staffIdFormat: "ADH-T{SEQ:3}", headTitle: "Headmistress", headName: "Mrs. Abena Owusu" },
    })
    .where(eq(schema.schools.id, school.id));
  const [fresh] = await platformDb.select().from(schema.schools).where(eq(schema.schools.id, school.id));

  const [owner] = await platformDb.select().from(schema.users).where(eq(schema.users.schoolId, school.id));
  const actor = { schoolId: school.id, userId: owner.id, userName: "Demo seed", roles: ["proprietor"], permissions: permissionsFor(["proprietor"]) };

  const out = await withTenant(actor, async (tx) => {
    /* ---- academic calendar ---- */
    const y1 = await createYear(tx, actor, { name: "2025/2026", startsOn: "2025-09-09", endsOn: "2026-07-24" });
    await upsertTerm(tx, actor, { academicYearId: y1.id, name: "Term 3", sequence: 3, startsOn: "2026-04-27", endsOn: "2026-07-24", nextTermBegins: "2026-09-08" });
    const y2 = await createYear(tx, actor, { name: "2026/2027", startsOn: "2026-09-08", endsOn: "2027-07-23", isCurrent: true });
    const term1 = await upsertTerm(tx, actor, { academicYearId: y2.id, name: "Term 1", sequence: 1, startsOn: "2026-09-08", endsOn: "2026-12-18", nextTermBegins: "2027-01-12", isCurrent: true });
    await upsertTerm(tx, actor, { academicYearId: y2.id, name: "Term 2", sequence: 2, startsOn: "2027-01-12", endsOn: "2027-04-09", nextTermBegins: "2027-04-27" });

    /* ---- grading: primary uses A-F from bootstrap; JHS uses a 1-9 scale ---- */
    const [primaryScale] = await tx.select().from(schema.gradingScales);
    const jhsScaleId = await saveGradingScale(tx, actor, "JHS 1-9 (BECE style)", [
      { minScore: 90, maxScore: 100, grade: "1", point: 1, description: "Highest", isPass: true },
      { minScore: 80, maxScore: 89.99, grade: "2", point: 2, description: "Higher", isPass: true },
      { minScore: 70, maxScore: 79.99, grade: "3", point: 3, description: "High", isPass: true },
      { minScore: 60, maxScore: 69.99, grade: "4", point: 4, description: "High Average", isPass: true },
      { minScore: 55, maxScore: 59.99, grade: "5", point: 5, description: "Average", isPass: true },
      { minScore: 50, maxScore: 54.99, grade: "6", point: 6, description: "Low Average", isPass: true },
      { minScore: 40, maxScore: 49.99, grade: "7", point: 7, description: "Low", isPass: true },
      { minScore: 35, maxScore: 39.99, grade: "8", point: 8, description: "Lower", isPass: false },
      { minScore: 0, maxScore: 34.99, grade: "9", point: 9, description: "Lowest", isPass: false },
    ]);

    const primarySchemeId = await saveScheme(tx, actor, {
      name: "Primary: Class work 40% / Exam 60%",
      gradingScaleId: primaryScale.id,
      rules: { ...DEFAULT_RULES, promotion: { ...DEFAULT_RULES.promotion, minAverage: 45 } },
      components: [
        { name: "Class Exercises", shortName: "CE", category: "continuous", weight: 15, maxScore: 10, itemCount: 4, aggregation: "average" },
        { name: "Class Tests", shortName: "CT", category: "continuous", weight: 15, maxScore: 20, itemCount: 2, aggregation: "average" },
        { name: "Project / Homework", shortName: "PR", category: "continuous", weight: 10, maxScore: 10, itemCount: 1, aggregation: "average" },
        { name: "End of Term Exam", shortName: "EX", category: "exam", weight: 60, maxScore: 100, itemCount: 1, aggregation: "average" },
      ],
    });
    const jhsSchemeId = await saveScheme(tx, actor, {
      name: "JHS: SBA 30% / Exam 70%",
      gradingScaleId: jhsScaleId,
      rules: normalizeRules({
        passMark: 40,
        ranking: { enabled: true, basis: "aggregate", method: "competition", subjectPositions: true },
        aggregate: { enabled: true, count: 6, requiredSubjectCodes: ["ENG", "MATH", "SCI", "SOC"] },
        promotion: { enabled: true, minAverage: 40, maxFailedSubjects: 3, mustPassSubjectCodes: ["ENG", "MATH"], probationMargin: 5, labels: { promoted: "Promoted", repeat: "Repeated", probation: "Promoted on probation" } },
      }),
      components: [
        { name: "Class Tests", shortName: "CT", category: "continuous", weight: 15, maxScore: 20, itemCount: 3, aggregation: "best", bestOf: 2 },
        { name: "Group Work / Project", shortName: "PJ", category: "continuous", weight: 15, maxScore: 15, itemCount: 1, aggregation: "average" },
        { name: "End of Term Exam", shortName: "EX", category: "exam", weight: 70, maxScore: 100, itemCount: 1, aggregation: "average" },
      ],
    });
    // Remove the bootstrap scheme so the demo shows the two level-specific ones.
    await tx.delete(schema.assessmentSchemes).where(inArray(schema.assessmentSchemes.name, ["Class Score 30% / Exam 70%"]));

    const [tpl] = await tx.select().from(schema.reportTemplates);
    const upper = await upsertLevel(tx, actor, { name: "Upper Primary", sort: 1, assessmentSchemeId: primarySchemeId, reportTemplateId: tpl.id });
    const jhs = await upsertLevel(tx, actor, { name: "Junior High School", sort: 2, assessmentSchemeId: jhsSchemeId, reportTemplateId: tpl.id });

    /* ---- subjects ---- */
    const subj = async (name: string, code: string, sort: number, isCore = true) => upsertSubject(tx, actor, { name, code, sort, isCore });
    const S = {
      ENG: await subj("English Language", "ENG", 1),
      MATH: await subj("Mathematics", "MATH", 2),
      SCI: await subj("Integrated Science", "SCI", 3),
      SOC: await subj("Social Studies", "SOC", 4),
      RME: await subj("Religious & Moral Education", "RME", 5, false),
      CTECH: await subj("Career Technology", "CTECH", 6, false),
      CAD: await subj("Creative Arts & Design", "CAD", 7, false),
      GHL: await subj("Ghanaian Language (Twi)", "GHL", 8, false),
      FRE: await subj("French", "FRE", 9, false),
      ICT: await subj("Computing", "ICT", 10, false),
      OWOP: await subj("Our World Our People", "OWOP", 4, true),
      HIS: await subj("History", "HIS", 11, false),
    };

    /* ---- staff ---- */
    const teacherDefs: [string, string, string, string, boolean][] = [
      ["Mr.", "Kwesi", "Appiah", "Mathematics", true],
      ["Mrs.", "Esi", "Boateng", "Languages", true],
      ["Mr.", "Selorm", "Agbeko", "Science", true],
      ["Ms.", "Akua", "Danso", "Social Sciences", true],
      ["Mr.", "Fiifi", "Annan", "ICT", true],
      ["Mrs.", "Adwoa", "Sarpong", "Primary", true],
      ["Mr.", "Yaw", "Ofori", "Primary", true],
      ["Ms.", "Naa", "Quaye", "Primary", true],
      ["Mr.", "Nii", "Lamptey", "Creative Arts", true],
      ["Mrs.", "Gifty", "Amoah", "Administration", false],
      ["Mr.", "Kojo", "Addo", "Accounts", false],
    ];
    const staffRows = [];
    for (const [title, first, last, dept, teaching] of teacherDefs) {
      staffRows.push(
        await createStaff(tx, actor, fresh, {
          title,
          firstName: first,
          lastName: last,
          gender: title === "Mr." ? "male" : "female",
          department: dept,
          position: teaching ? "Teacher" : dept === "Accounts" ? "Bursar" : "Administrator",
          isTeaching: teaching,
          employmentType: "permanent",
          phone: `+233 24 ${between(100, 999)} ${between(1000, 9999)}`,
          email: `${first.toLowerCase()}.${last.toLowerCase()}@adomhills.example`,
          dateEmployed: `20${between(12, 24)}-09-01`,
          qualifications: [{ title: teaching ? "B.Ed." : "HND", institution: pick(["University of Cape Coast", "University of Education, Winneba", "University of Ghana", "Accra Technical University"]), year: String(between(2005, 2020)) }],
        }),
      );
    }
    const [appiah, boateng, agbeko, danso, annan, sarpong, ofori, quaye, lamptey] = staffRows;

    /* ---- classes ---- */
    const mkClass = (levelId: string, name: string, sort: number, teacher: { id: string }) => upsertClass(tx, actor, { levelId, name, sort, classTeacherId: teacher.id });
    const B4 = await mkClass(upper.id, "Basic 4", 4, sarpong);
    const B5 = await mkClass(upper.id, "Basic 5", 5, ofori);
    const B6 = await mkClass(upper.id, "Basic 6", 6, quaye);
    const J1 = await mkClass(jhs.id, "JHS 1", 7, danso);
    const J2 = await mkClass(jhs.id, "JHS 2", 8, appiah);
    const J3 = await mkClass(jhs.id, "JHS 3", 9, boateng);
    // promotion chain
    const chain = [B4, B5, B6, J1, J2, J3];
    for (let i = 0; i < chain.length - 1; i++) await tx.update(schema.classes).set({ nextClassId: chain[i + 1].id }).where(eq(schema.classes.id, chain[i].id));

    for (const c of [B4, B5, B6]) {
      const ct = staffRows.find((s) => s.id === c.classTeacherId)!;
      await setClassSubjects(tx, actor, c.id, [
        { subjectId: S.ENG.id, teacherId: ct.id },
        { subjectId: S.MATH.id, teacherId: ct.id },
        { subjectId: S.SCI.id, teacherId: agbeko.id },
        { subjectId: S.OWOP.id, teacherId: ct.id },
        { subjectId: S.RME.id, teacherId: ct.id },
        { subjectId: S.GHL.id, teacherId: boateng.id },
        { subjectId: S.CAD.id, teacherId: lamptey.id },
        { subjectId: S.ICT.id, teacherId: annan.id },
        { subjectId: S.HIS.id, teacherId: danso.id },
      ]);
    }
    for (const c of [J1, J2, J3]) {
      await setClassSubjects(tx, actor, c.id, [
        { subjectId: S.ENG.id, teacherId: boateng.id },
        { subjectId: S.MATH.id, teacherId: appiah.id },
        { subjectId: S.SCI.id, teacherId: agbeko.id },
        { subjectId: S.SOC.id, teacherId: danso.id },
        { subjectId: S.RME.id, teacherId: danso.id },
        { subjectId: S.CTECH.id, teacherId: lamptey.id },
        { subjectId: S.CAD.id, teacherId: lamptey.id },
        { subjectId: S.GHL.id, teacherId: boateng.id },
        { subjectId: S.FRE.id, teacherId: boateng.id },
        { subjectId: S.ICT.id, teacherId: annan.id },
      ]);
    }

    /* ---- students & guardians ---- */
    const ages: Record<string, number> = { [B4.id]: 9, [B5.id]: 10, [B6.id]: 11, [J1.id]: 12, [J2.id]: 13, [J3.id]: 14 };
    const students: { id: string; classId: string; ability: number }[] = [];
    const guardianIds: string[] = [];
    let i = 0;
    for (const c of chain) {
      for (let n = 0; n < 16; n++) {
        const female = rnd() < 0.5;
        const last = pick(LAST);
        const first = female ? pick(FIRST_F) : pick(FIRST_M);
        const birthYear = 2026 - ages[c.id];
        const parentFirst = female ? pick(FIRST_M) : pick(FIRST_F);
        const st = await createStudent(
          tx,
          actor,
          fresh,
          {
            firstName: first,
            otherNames: pick(OTHER) ?? undefined,
            lastName: last,
            gender: female ? "female" : "male",
            dateOfBirth: `${birthYear}-${String(between(1, 12)).padStart(2, "0")}-${String(between(1, 28)).padStart(2, "0")}`,
            hometown: pick(["Kumasi", "Ho", "Cape Coast", "Koforidua", "Tamale", "Accra", "Takoradi", "Sunyani", "Keta"]),
            religion: pick(["Christian", "Christian", "Christian", "Muslim"]),
            address: `${between(1, 99)} ${pick(["Lagos Avenue", "Boundary Road", "Spintex Road", "Ashaley Botwe", "Madina Estates"])}, Accra`,
            admissionDate: `20${between(19, 26)}-09-0${between(1, 8)}`,
            currentClassId: c.id,
            medical: rnd() < 0.15 ? { allergies: pick(["Peanuts", "Penicillin", "Dust"]), bloodGroup: pick(["O+", "A+", "B+"]) } : { bloodGroup: pick(["O+", "A+", "B+", "AB+"]) },
          },
          [
            {
              fullName: `${parentFirst} ${last}`,
              relationship: rnd() < 0.5 ? "Father" : "Mother",
              phone: `+233 ${pick(["24", "20", "54", "55", "27"])} ${between(100, 999)} ${between(1000, 9999)}`,
              email: `${parentFirst.toLowerCase()}.${last.toLowerCase()}${i}@mail.example`,
              occupation: pick(["Trader", "Nurse", "Engineer", "Teacher", "Civil Servant", "Accountant", "Farmer", "Driver", "Banker"]),
              isPrimary: true,
            },
          ],
          { allowDuplicate: true, currentYearId: y2.id },
        );
        const [link] = await tx.select().from(schema.studentGuardians).where(eq(schema.studentGuardians.studentId, st.id));
        guardianIds.push(link.guardianId);
        students.push({ id: st.id, classId: c.id, ability: 0.35 + rnd() * 0.6 });
        i++;
      }
    }

    /* ---- attendance: Term 1 school days up to 2026-12-04 ---- */
    const codes = DEFAULT_SETTINGS.attendanceCodes;
    const days: string[] = [];
    for (let d = new Date("2026-09-08"); d <= new Date("2026-12-04"); d.setUTCDate(d.getUTCDate() + 1)) {
      const wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) days.push(d.toISOString().slice(0, 10));
    }
    for (const day of days) {
      const entries = students.map((s) => {
        const r = rnd();
        const status = r < 0.86 + s.ability * 0.08 ? "P" : r < 0.95 ? "L" : r < 0.985 ? "A" : "E";
        return { studentId: s.id, classId: s.classId, date: day, status, baseVersion: null, clientUpdatedAt: new Date(`${day}T08:00:00Z`) };
      });
      await saveAttendance(tx, actor, codes, entries);
    }
    for (const day of days.slice(-10)) {
      await saveStaffAttendance(tx, actor, codes, staffRows.map((s) => ({ staffId: s.id, date: day, status: rnd() < 0.93 ? "P" : "L", checkIn: `07:${String(between(10, 55)).padStart(2, "0")}` })));
    }

    /* ---- marks for Term 1 ---- */
    for (const c of chain) {
      const scheme = await schemeForClass(tx, c.id);
      const subjects = await tx.select().from(schema.classSubjects).where(eq(schema.classSubjects.classId, c.id));
      const entries = [];
      for (const s of students.filter((x) => x.classId === c.id)) {
        for (const cs of subjects) {
          const subjectSkill = Math.min(0.98, Math.max(0.15, s.ability + (rnd() - 0.5) * 0.3));
          for (const comp of scheme.components) {
            for (let item = 1; item <= comp.itemCount; item++) {
              const score = Math.round(Math.min(comp.maxScore, Math.max(0, comp.maxScore * (subjectSkill + (rnd() - 0.5) * 0.2))));
              entries.push({ termId: term1.id, classId: c.id, subjectId: cs.subjectId, studentId: s.id, componentId: comp.id, itemNo: item, score, isAbsent: false, baseVersion: null, clientUpdatedAt: new Date("2026-12-07T10:00:00Z") });
            }
          }
        }
      }
      await saveMarks(tx, actor, entries);
    }

    /* ---- remarks & conduct ---- */
    const ctRemarks = ["A hardworking and respectful pupil.", "Shows great interest in class activities.", "Can do better with more concentration.", "Very neat and organised. Keep it up!", "Participates actively in class. Must improve handwriting.", "A quiet but diligent learner."];
    const headRemarks = ["Good performance. Keep it up.", "Encouraging results; aim higher next term.", "Excellent work. Well done!", "More effort is needed in Mathematics."];
    const scale = ["Excellent", "Very Good", "Good", "Fair"];
    for (const s of students) {
      await saveTermRecord(tx, actor, term1.id, s.id, {
        ratings: { conduct: pick(scale), attitude: pick(scale), interest: pick(scale), punctuality: pick(scale) },
        classTeacherRemark: pick(ctRemarks),
        headRemark: pick(headRemarks),
      });
    }

    /* ---- extracurricular ---- */
    const clubs = [
      await createActivity(tx, actor, { name: "Debate Club", category: "debate", supervisorId: boateng.id }),
      await createActivity(tx, actor, { name: "Science & Robotics Club", category: "science", supervisorId: agbeko.id }),
      await createActivity(tx, actor, { name: "Football Team", category: "sport", supervisorId: ofori.id }),
      await createActivity(tx, actor, { name: "School Choir", category: "music", supervisorId: lamptey.id }),
    ];
    for (const s of students) {
      if (rnd() < 0.55) await addMember(tx, actor, pick(clubs).id, s.id, rnd() < 0.1 ? "Captain" : "Member", rnd() < 0.1 ? "District inter-schools finalist" : undefined);
    }

    /* ---- reports: generate for every class, publish JHS 2 and Basic 5 ---- */
    for (const c of chain) await generateReports(tx, actor, fresh, term1.id, c.id);
    await setPublished(tx, actor, term1.id, J2.id, true);
    await setPublished(tx, actor, term1.id, B5.id, true);

    /* ---- announcements & calendar ---- */
    await createAnnouncement(tx, actor, { title: "End of Term 1 examinations", body: "End of term examinations run from Monday 7th to Friday 11th December. Pupils should be in school by 7:30 am each day.", audience: "all" });
    await createAnnouncement(tx, actor, { title: "Report cards now available", body: "Term 1 report cards for JHS 2 and Basic 5 are now available on the parent portal. Other classes will follow next week.", audience: "parents" });
    await createEvent(tx, actor, { title: "End of term examinations", category: "exam", startsOn: "2026-12-07", endsOn: "2026-12-11" });
    await createEvent(tx, actor, { title: "Speech & Prize-Giving Day", category: "academic", startsOn: "2026-12-17" });
    await createEvent(tx, actor, { title: "School vacates", category: "holiday", startsOn: "2026-12-18" });
    await createEvent(tx, actor, { title: "Term 2 reopens", category: "academic", startsOn: "2027-01-12" });
    await createEvent(tx, actor, { title: "PTA meeting", category: "meeting", startsOn: "2027-01-23" });

    return { J2, appiah, guardianIds, students };
  });

  /* ---- demo logins ---- */
  const pw = await hashPassword("Demo@2026");
  const mk = (username: string, fullName: string, roles: string[]) =>
    platformDb.insert(schema.users).values({ schoolId: school.id, username, fullName, roles, passwordHash: pw }).returning();
  await mk("head", "Mrs. Abena Owusu (Head)", ["headteacher"]);
  await mk("admin", "Mrs. Gifty Amoah", ["school_admin"]);
  const [teacher] = await mk("teacher", "Mr. Kwesi Appiah", ["class_teacher", "subject_teacher"]);
  await platformDb.update(schema.staff).set({ userId: teacher.id }).where(eq(schema.staff.id, out.appiah.id));
  // parent of the first JHS 2 student
  const j2Student = out.students.find((s) => s.classId === out.J2.id)!;
  const [link] = await platformDb.select().from(schema.studentGuardians).where(eq(schema.studentGuardians.studentId, j2Student.id));
  const [g] = await platformDb.select().from(schema.guardians).where(eq(schema.guardians.id, link.guardianId));
  const [parent] = await mk("parent", g.fullName, ["parent"]);
  await platformDb.update(schema.guardians).set({ userId: parent.id }).where(eq(schema.guardians.id, g.id));
  return { schoolId: school.id, students: out.students.length };
}

async function seedSecondSchool() {
  // A second, empty school proves isolation in the UI: its users see none of Adom's data.
  const [old] = await platformDb.select().from(schema.schools).where(eq(schema.schools.code, "riverside"));
  if (old) await platformDb.delete(schema.schools).where(eq(schema.schools.id, old.id));
  await registerSchool({
    schoolName: "Riverside Preparatory School",
    code: "riverside",
    email: "admin@riverside.example",
    adminName: "Mr. Daniel Tetteh",
    adminUsername: "owner",
    password: "Demo@2026",
    planCode: "basic",
  });
}

/** Copy the demo crest into storage the same way an upload would be stored. */
async function seedLogo(schoolId: string) {
  const key = `${schoolId}/${randomUUID()}.png`;
  const dest = path.join(path.resolve(process.env.STORAGE_DIR ?? "./storage"), key);
  await mkdir(path.dirname(dest), { recursive: true });
  await copyFile(path.join(import.meta.dirname, "assets", "adom-crest.png"), dest);
  return key;
}

async function main() {
  const admin = await seedPlatform();
  if (!SEED_DEMO) {
    console.log(`Platform bootstrap complete (features, packages, Super Admin ${admin.email}). No demo data created.`);
    await closeDb();
    return;
  }
  const demo = await seedDemoSchool();
  await seedSecondSchool();
  console.log(`
Seed complete.
  Super admin:   (no school code)  ${admin.email} / ${admin.password}
  Demo school:   code "adom"  ->  owner | head | admin | teacher | parent   password: Demo@2026
  Pending school (awaiting approval): code "riverside"  owner / Demo@2026
  Demo students: ${demo.students}
`);
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
