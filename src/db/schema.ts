/**
 * Database schema.
 *
 * Two kinds of tables:
 *  - PLATFORM tables (plans, features, schools, subscriptions, sessions) are
 *    managed by the platform owner and are only reached through the owner
 *    connection.
 *  - TENANT tables carry a NOT NULL `school_id`. Row-level security policies
 *    (see drizzle/0001_rls.sql) restrict every tenant-connection query to the
 *    school set in `app.school_id` for the current transaction.
 *
 * Nothing about grading, report layout or pricing is hardcoded here: those
 * are rows/JSON configured per school or per plan.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const schoolId = () =>
  uuid("school_id")
    .notNull()
    .references(() => schools.id, { onDelete: "cascade" });

/* ------------------------------------------------------------------ */
/* PLATFORM                                                           */
/* ------------------------------------------------------------------ */

/** Feature catalogue. Codes are referenced by plans and checked in code. */
export const features = pgTable("features", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  module: text("module").notNull(),
  /** "available" features are implemented; "planned" ones are shown as coming soon. */
  availability: text("availability").notNull().default("available"),
});

/** Subscription packages. Prices are data, editable by the Super Admin. */
export const plans = pgTable("plans", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  tier: integer("tier").notNull(), // 1 = Basic, 2 = Standard, 3 = Premium; used for upgrade/downgrade direction
  currency: text("currency").notNull().default("GHS"),
  baseFeeMonthly: numeric("base_fee_monthly", { precision: 12, scale: 2 }).notNull().default("0"),
  perStudentMonthly: numeric("per_student_monthly", { precision: 12, scale: 2 }).notNull().default("0"),
  /** Multipliers/discounts for longer cycles, e.g. {"termly": {"months": 4, "discountPct": 0}, "annual": {"months": 12, "discountPct": 10}} */
  billingCycles: jsonb("billing_cycles").notNull().default(sql`'{}'::jsonb`),
  studentLimit: integer("student_limit"), // null = unlimited
  trialDays: integer("trial_days").notNull().default(30),
  graceDays: integer("grace_days").notNull().default(14),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const planFeatures = pgTable(
  "plan_features",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    featureCode: text("feature_code")
      .notNull()
      .references(() => features.code, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.planId, t.featureCode] })],
);

export const schools = pgTable("schools", {
  id: id(),
  name: text("name").notNull(),
  /** Short login code, also the future subdomain (e.g. "achimota" -> achimota.example.com). */
  code: text("code").notNull().unique(),
  status: text("status").notNull().default("pending"), // pending | active | suspended | rejected
  schoolType: text("school_type"), // e.g. Basic, JHS, SHS, International
  country: text("country").notNull().default("GH"),
  region: text("region"),
  city: text("city"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  motto: text("motto"),
  currency: text("currency").notNull().default("GHS"),
  timezone: text("timezone").notNull().default("Africa/Accra"),
  logoKey: text("logo_key"),
  primaryColor: text("primary_color").notNull().default("#1d4ed8"),
  secondaryColor: text("secondary_color").notNull().default("#f59e0b"),
  /** School-wide configurable settings: ID formats, attendance codes, custom fields... see src/lib/school-settings.ts */
  settings: jsonb("settings").notNull().default(sql`'{}'::jsonb`),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Per-school feature switches that override the plan (on or off). */
export const schoolFeatureOverrides = pgTable(
  "school_feature_overrides",
  {
    schoolId: schoolId(),
    featureCode: text("feature_code")
      .notNull()
      .references(() => features.code, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.featureCode] })],
);

/** Subscription history. The newest non-cancelled row is the current one; rows are never deleted. */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    schoolId: schoolId(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    status: text("status").notNull(), // trial | active | past_due | cancelled | expired
    billingCycle: text("billing_cycle").notNull().default("monthly"), // monthly | termly | annual
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 }).notNull().default("0"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("subscriptions_school_idx").on(t.schoolId)],
);

/* ------------------------------------------------------------------ */
/* USERS, SESSIONS, AUDIT                                             */
/* ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: id(),
    /** null only for platform super admins */
    schoolId: uuid("school_id").references(() => schools.id, { onDelete: "cascade" }),
    email: text("email"),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    /** One or more role codes, see src/lib/rbac.ts */
    roles: text("roles").array().notNull().default(sql`'{}'::text[]`),
    status: text("status").notNull().default("active"), // active | disabled
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_school_username_uq").on(sql`coalesce(${t.schoolId}::text, 'platform')`, sql`lower(${t.username})`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    schoolId: uuid("school_id").references(() => schools.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    schoolId: schoolId(),
    userId: uuid("user_id"),
    userName: text("user_name"),
    action: text("action").notNull(), // e.g. student.create, marks.update
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_school_time_idx").on(t.schoolId, t.createdAt)],
);

/** Platform-level audit (Super Admin actions). */
export const platformAuditLogs = pgTable("platform_audit_logs", {
  id: id(),
  userId: uuid("user_id"),
  userName: text("user_name"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  detail: jsonb("detail"),
  createdAt: createdAt(),
});

/** Atomic counters for ID generation (student numbers, staff numbers). */
export const idSequences = pgTable(
  "id_sequences",
  {
    schoolId: schoolId(),
    kind: text("kind").notNull(), // student | staff
    scope: text("scope").notNull(), // e.g. the year "2026" or "all"
    nextValue: integer("next_value").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.kind, t.scope] })],
);

/* ------------------------------------------------------------------ */
/* ACADEMIC STRUCTURE                                                 */
/* ------------------------------------------------------------------ */

export const academicYears = pgTable(
  "academic_years",
  {
    id: id(),
    schoolId: schoolId(),
    name: text("name").notNull(), // "2026/2027"
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("academic_years_name_uq").on(t.schoolId, t.name)],
);

export const terms = pgTable(
  "terms",
  {
    id: id(),
    schoolId: schoolId(),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Term 1" / "First Semester"
    sequence: integer("sequence").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    nextTermBegins: date("next_term_begins"),
    isCurrent: boolean("is_current").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("terms_year_seq_uq").on(t.academicYearId, t.sequence)],
);

export const gradingScales = pgTable("grading_scales", {
  id: id(),
  schoolId: schoolId(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const gradeBands = pgTable(
  "grade_bands",
  {
    id: id(),
    schoolId: schoolId(),
    scaleId: uuid("scale_id")
      .notNull()
      .references(() => gradingScales.id, { onDelete: "cascade" }),
    minScore: numeric("min_score", { precision: 6, scale: 2 }).notNull(),
    maxScore: numeric("max_score", { precision: 6, scale: 2 }).notNull(),
    grade: text("grade").notNull(),
    /** Grade point used for aggregates (e.g. BECE 1..9). */
    point: numeric("point", { precision: 6, scale: 2 }),
    description: text("description"), // "Excellent" - used as default subject remark
    isPass: boolean("is_pass").notNull().default(true),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("grade_bands_scale_idx").on(t.scaleId)],
);

/**
 * An assessment scheme: the components (Class Score 30% / Exam 70% ...) and
 * the calculation rules for one or more levels. See src/lib/grading.ts.
 */
export const assessmentSchemes = pgTable("assessment_schemes", {
  id: id(),
  schoolId: schoolId(),
  name: text("name").notNull(),
  gradingScaleId: uuid("grading_scale_id").references(() => gradingScales.id, { onDelete: "set null" }),
  /** { rounding: {mode, decimals}, ranking: {...}, aggregate: {...}, promotion: {...}, passMark } */
  rules: jsonb("rules").notNull().default(sql`'{}'::jsonb`),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const assessmentComponents = pgTable(
  "assessment_components",
  {
    id: id(),
    schoolId: schoolId(),
    schemeId: uuid("scheme_id")
      .notNull()
      .references(() => assessmentSchemes.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Class Exercises"
    shortName: text("short_name").notNull(), // "CW"
    category: text("category").notNull().default("continuous"), // continuous | exam | project | practical | other
    weight: numeric("weight", { precision: 6, scale: 2 }).notNull(), // percentage contribution to the subject total
    maxScore: numeric("max_score", { precision: 6, scale: 2 }).notNull(), // per item
    itemCount: integer("item_count").notNull().default(1), // e.g. 4 class tests
    aggregation: text("aggregation").notNull().default("average"), // average | sum | best
    bestOf: integer("best_of"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("components_scheme_idx").on(t.schemeId)],
);

export const reportTemplates = pgTable("report_templates", {
  id: id(),
  schoolId: schoolId(),
  name: text("name").notNull(),
  /** Declarative layout, see src/lib/report/template.ts */
  layout: jsonb("layout").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Educational levels within the school, each with its own scheme and template. */
export const levels = pgTable("levels", {
  id: id(),
  schoolId: schoolId(),
  name: text("name").notNull(), // "Lower Primary", "JHS"
  sort: integer("sort").notNull().default(0),
  assessmentSchemeId: uuid("assessment_scheme_id").references(() => assessmentSchemes.id, { onDelete: "set null" }),
  reportTemplateId: uuid("report_template_id").references(() => reportTemplates.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const staff = pgTable(
  "staff",
  {
    id: id(),
    schoolId: schoolId(),
    staffNo: text("staff_no").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title"),
    firstName: text("first_name").notNull(),
    otherNames: text("other_names"),
    lastName: text("last_name").notNull(),
    gender: text("gender"),
    dateOfBirth: date("date_of_birth"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    photoKey: text("photo_key"),
    isTeaching: boolean("is_teaching").notNull().default(true),
    department: text("department"),
    position: text("position"),
    employmentType: text("employment_type"), // permanent | contract | part-time | volunteer
    dateEmployed: date("date_employed"),
    qualifications: jsonb("qualifications").notNull().default(sql`'[]'::jsonb`), // [{title, institution, year}]
    responsibilities: text("responsibilities"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    status: text("status").notNull().default("active"), // active | on_leave | left
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("staff_no_uq").on(t.schoolId, t.staffNo)],
);

export const classes = pgTable(
  "classes",
  {
    id: id(),
    schoolId: schoolId(),
    levelId: uuid("level_id")
      .notNull()
      .references(() => levels.id, { onDelete: "restrict" }),
    name: text("name").notNull(), // "Basic 4"
    stream: text("stream"), // "A"
    sort: integer("sort").notNull().default(0),
    classTeacherId: uuid("class_teacher_id").references(() => staff.id, { onDelete: "set null" }),
    capacity: integer("capacity"),
    /** class this one normally promotes into */
    nextClassId: uuid("next_class_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("classes_name_uq").on(t.schoolId, t.name, sql`coalesce(${t.stream}, '')`)],
);

export const subjects = pgTable(
  "subjects",
  {
    id: id(),
    schoolId: schoolId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    isCore: boolean("is_core").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("subjects_code_uq").on(t.schoolId, t.code)],
);

/** Which subjects a class offers, and who teaches them. */
export const classSubjects = pgTable(
  "class_subjects",
  {
    id: id(),
    schoolId: schoolId(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").references(() => staff.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("class_subjects_uq").on(t.classId, t.subjectId)],
);

/* ------------------------------------------------------------------ */
/* STUDENTS & GUARDIANS                                               */
/* ------------------------------------------------------------------ */

export const students = pgTable(
  "students",
  {
    id: id(),
    schoolId: schoolId(),
    studentNo: text("student_no").notNull(),
    firstName: text("first_name").notNull(),
    otherNames: text("other_names"),
    lastName: text("last_name").notNull(),
    gender: text("gender").notNull(), // male | female
    dateOfBirth: date("date_of_birth"),
    photoKey: text("photo_key"),
    nationality: text("nationality").default("Ghanaian"),
    hometown: text("hometown"),
    religion: text("religion"),
    address: text("address"),
    previousSchool: text("previous_school"),
    /** {bloodGroup, allergies, conditions, medications, doctorName, doctorPhone, nhisNumber} */
    medical: jsonb("medical").notNull().default(sql`'{}'::jsonb`),
    customFields: jsonb("custom_fields").notNull().default(sql`'{}'::jsonb`),
    status: text("status").notNull().default("active"), // active | graduated | withdrawn | transferred | suspended
    admissionDate: date("admission_date"),
    currentClassId: uuid("current_class_id").references(() => classes.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("students_no_uq").on(t.schoolId, t.studentNo),
    index("students_class_idx").on(t.schoolId, t.currentClassId),
    index("students_name_idx").on(t.schoolId, t.lastName, t.firstName),
  ],
);

export const guardians = pgTable("guardians", {
  id: id(),
  schoolId: schoolId(),
  fullName: text("full_name").notNull(),
  relationship: text("relationship"),
  phone: text("phone"),
  altPhone: text("alt_phone"),
  email: text("email"),
  occupation: text("occupation"),
  address: text("address"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const studentGuardians = pgTable(
  "student_guardians",
  {
    schoolId: schoolId(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    guardianId: uuid("guardian_id")
      .notNull()
      .references(() => guardians.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    isEmergencyContact: boolean("is_emergency_contact").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.guardianId] })],
);

/** Academic history: one row per class placement (admission, promotion, repetition, transfer). */
export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    schoolId: schoolId(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "restrict" }),
    academicYearId: uuid("academic_year_id").references(() => academicYears.id, { onDelete: "set null" }),
    reason: text("reason").notNull().default("admission"), // admission | promotion | repeat | transfer_in | class_change
    startedOn: date("started_on").notNull(),
    endedOn: date("ended_on"),
    createdAt: createdAt(),
  },
  (t) => [index("enrollments_student_idx").on(t.studentId)],
);

export const studentStatusHistory = pgTable("student_status_history", {
  id: id(),
  schoolId: schoolId(),
  studentId: uuid("student_id")
    .notNull()
    .references(() => students.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  effectiveOn: date("effective_on").notNull(),
  note: text("note"),
  changedBy: uuid("changed_by"),
  createdAt: createdAt(),
});

/* ------------------------------------------------------------------ */
/* ATTENDANCE                                                         */
/* ------------------------------------------------------------------ */

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: id(),
    schoolId: schoolId(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    termId: uuid("term_id").references(() => terms.id, { onDelete: "set null" }),
    date: date("date").notNull(),
    status: text("status").notNull(), // code from school settings (P, A, L, E ...)
    remark: text("remark"),
    recordedBy: uuid("recorded_by"),
    /** Offline sync: incremented on every server-side change; clients send the version they edited. */
    version: integer("version").notNull().default(1),
    clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("attendance_student_date_uq").on(t.studentId, t.date),
    index("attendance_class_date_idx").on(t.schoolId, t.classId, t.date),
  ],
);

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    id: id(),
    schoolId: schoolId(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    status: text("status").notNull(),
    checkIn: text("check_in"),
    checkOut: text("check_out"),
    remark: text("remark"),
    recordedBy: uuid("recorded_by"),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("staff_attendance_uq").on(t.staffId, t.date)],
);

/* ------------------------------------------------------------------ */
/* ASSESSMENT & REPORTS                                               */
/* ------------------------------------------------------------------ */

export const marks = pgTable(
  "marks",
  {
    id: id(),
    schoolId: schoolId(),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    componentId: uuid("component_id")
      .notNull()
      .references(() => assessmentComponents.id, { onDelete: "cascade" }),
    itemNo: integer("item_no").notNull().default(1),
    score: numeric("score", { precision: 6, scale: 2 }),
    isAbsent: boolean("is_absent").notNull().default(false),
    enteredBy: uuid("entered_by"),
    version: integer("version").notNull().default(1),
    clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("marks_uq").on(t.termId, t.subjectId, t.studentId, t.componentId, t.itemNo),
    index("marks_class_term_idx").on(t.schoolId, t.classId, t.termId),
  ],
);

/** Per-student per-term record: remarks, conduct ratings, promotion decision. */
export const studentTermRecords = pgTable(
  "student_term_records",
  {
    id: id(),
    schoolId: schoolId(),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    /** { [traitKey]: ratingValue } for conduct, attitude, skills, competencies defined in the template */
    ratings: jsonb("ratings").notNull().default(sql`'{}'::jsonb`),
    /** Subject teacher remarks overriding the grade description: { [subjectId]: text } */
    subjectRemarks: jsonb("subject_remarks").notNull().default(sql`'{}'::jsonb`),
    classTeacherRemark: text("class_teacher_remark"),
    headRemark: text("head_remark"),
    promotionOverride: text("promotion_override"), // null = use computed decision
    customFields: jsonb("custom_fields").notNull().default(sql`'{}'::jsonb`),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("student_term_uq").on(t.termId, t.studentId)],
);

/** Remark bank teachers can pick from. */
export const remarkBank = pgTable("remark_bank", {
  id: id(),
  schoolId: schoolId(),
  kind: text("kind").notNull(), // class_teacher | head | subject
  text: text("text").notNull(),
  minAverage: numeric("min_average", { precision: 6, scale: 2 }),
  maxAverage: numeric("max_average", { precision: 6, scale: 2 }),
});

/** Generated report cards: an immutable snapshot of the computed data + template used. */
export const reportCards = pgTable(
  "report_cards",
  {
    id: id(),
    schoolId: schoolId(),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    templateId: uuid("template_id").references(() => reportTemplates.id, { onDelete: "set null" }),
    data: jsonb("data").notNull(),
    layout: jsonb("layout").notNull(),
    status: text("status").notNull().default("draft"), // draft | published
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    generatedBy: uuid("generated_by"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("report_cards_uq").on(t.termId, t.studentId)],
);

/* ------------------------------------------------------------------ */
/* EXTRACURRICULAR, COMMUNICATION                                     */
/* ------------------------------------------------------------------ */

export const activities = pgTable("activities", {
  id: id(),
  schoolId: schoolId(),
  name: text("name").notNull(),
  category: text("category").notNull().default("club"), // club | sport | society | music | leadership | other
  supervisorId: uuid("supervisor_id").references(() => staff.id, { onDelete: "set null" }),
  description: text("description"),
  createdAt: createdAt(),
});

export const activityMemberships = pgTable(
  "activity_memberships",
  {
    id: id(),
    schoolId: schoolId(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    role: text("role"), // member, captain, president...
    achievements: text("achievements"),
    joinedOn: date("joined_on"),
    leftOn: date("left_on"),
  },
  (t) => [uniqueIndex("activity_member_uq").on(t.activityId, t.studentId)],
);

export const announcements = pgTable("announcements", {
  id: id(),
  schoolId: schoolId(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  audience: text("audience").notNull().default("all"), // all | parents | staff
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by"),
});

export const calendarEvents = pgTable("calendar_events", {
  id: id(),
  schoolId: schoolId(),
  title: text("title").notNull(),
  category: text("category").notNull().default("academic"), // academic | exam | holiday | meeting | sports | other
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on"),
  description: text("description"),
  createdAt: createdAt(),
});

/** Idempotency log for offline sync: a client mutation id is applied at most once. */
export const syncMutations = pgTable("sync_mutations", {
  clientMutationId: text("client_mutation_id").primaryKey(),
  schoolId: schoolId(),
  userId: uuid("user_id"),
  kind: text("kind").notNull(),
  result: jsonb("result").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Tenant tables with row-level security (kept in sync with drizzle/0001_rls.sql by a test). */
export const TENANT_TABLES = [
  "school_feature_overrides",
  "subscriptions",
  "users",
  "audit_logs",
  "id_sequences",
  "academic_years",
  "terms",
  "grading_scales",
  "grade_bands",
  "assessment_schemes",
  "assessment_components",
  "report_templates",
  "levels",
  "staff",
  "classes",
  "subjects",
  "class_subjects",
  "students",
  "guardians",
  "student_guardians",
  "enrollments",
  "student_status_history",
  "attendance_records",
  "staff_attendance",
  "marks",
  "student_term_records",
  "remark_bank",
  "report_cards",
  "activities",
  "activity_memberships",
  "announcements",
  "calendar_events",
  "sync_mutations",
] as const;
