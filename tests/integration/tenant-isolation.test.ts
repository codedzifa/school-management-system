import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, platformDb, schema, withTenant } from "@/db";
import { approveSchool, registerSchool } from "@/server/services/platform";
import { createStudent } from "@/server/services/students";
import { actorFor, schoolByCode } from "./helpers";

let A: Awaited<ReturnType<typeof schoolByCode>>;
let B: Awaited<ReturnType<typeof schoolByCode>>;
let studentB: string;

beforeAll(async () => {
  A = await schoolByCode("adom");
  const reg = await registerSchool({
    schoolName: "Isolation Test School",
    code: "isotest",
    email: "iso@test.example",
    adminName: "Iso Admin",
    adminUsername: "isoadmin",
    password: "Str0ng!Passw0rd",
  });
  await approveSchool(reg.id, { userId: reg.id, userName: "test" });
  B = await schoolByCode("isotest");
  const actor = await actorFor(B.id, "isoadmin");
  const s = await withTenant(B.id, (tx) => createStudent(tx, actor, B, { firstName: "Only", lastName: "InB", gender: "female" }));
  studentB = s.id;
});

afterAll(async () => {
  await platformDb.delete(schema.schools).where(eq(schema.schools.id, B.id));
  await closeDb();
});

describe("tenant isolation (PostgreSQL row-level security)", () => {
  it("each school only sees its own students", async () => {
    const inA = await withTenant(A.id, (tx) => tx.select({ id: schema.students.id, schoolId: schema.students.schoolId }).from(schema.students));
    const inB = await withTenant(B.id, (tx) => tx.select({ id: schema.students.id, schoolId: schema.students.schoolId }).from(schema.students));
    expect(inA.length).toBeGreaterThan(50);
    expect(inA.every((r) => r.schoolId === A.id)).toBe(true);
    expect(inB.map((r) => r.id)).toEqual([studentB]);
  });

  it("a school cannot read another school's row even by id", async () => {
    const rows = await withTenant(A.id, (tx) => tx.select().from(schema.students).where(eq(schema.students.id, studentB)));
    expect(rows).toHaveLength(0);
  });

  it("a school cannot update or delete another school's rows", async () => {
    const upd = await withTenant(A.id, (tx) => tx.update(schema.students).set({ firstName: "Hacked" }).where(eq(schema.students.id, studentB)).returning());
    const del = await withTenant(A.id, (tx) => tx.delete(schema.students).where(eq(schema.students.id, studentB)).returning());
    expect(upd).toHaveLength(0);
    expect(del).toHaveLength(0);
    const [still] = await withTenant(B.id, (tx) => tx.select().from(schema.students).where(eq(schema.students.id, studentB)));
    expect(still.firstName).toBe("Only");
  });

  it("a school cannot insert rows tagged with another school's id", async () => {
    await expect(
      withTenant(A.id, (tx) => tx.insert(schema.announcements).values({ schoolId: B.id, title: "x", body: "y" })),
    ).rejects.toThrow();
  });

  it("the app role sees nothing without a tenant and cannot touch platform tables", async () => {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL_APP });
    try {
      const r = await pool.query("select count(*)::int as n from students");
      expect(r.rows[0].n).toBe(0);
      await expect(pool.query("select * from schools")).rejects.toThrow(/permission denied/);
      await expect(pool.query("select * from sessions")).rejects.toThrow(/permission denied/);
      await expect(pool.query("update subscriptions set status = 'active'")).rejects.toThrow(/permission denied/);
    } finally {
      await pool.end();
    }
  });

  it("users of one school are invisible to another", async () => {
    const names = await withTenant(B.id, (tx) => tx.select({ u: schema.users.username }).from(schema.users));
    expect(names.map((n) => n.u)).toEqual(["isoadmin"]);
  });

  it("the tenant setting does not leak between pooled connections", async () => {
    await withTenant(A.id, (tx) => tx.execute(sql`select 1`));
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL_APP, max: 1 });
    try {
      const c = await pool.connect();
      await c.query("begin");
      await c.query("select set_config('app.school_id', $1, true)", [A.id]);
      await c.query("commit");
      const r = await c.query("select count(*)::int as n from students");
      expect(r.rows[0].n).toBe(0);
      c.release();
    } finally {
      await pool.end();
    }
  });
});
