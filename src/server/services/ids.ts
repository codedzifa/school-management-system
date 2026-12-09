import { and, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { formatId, sequenceScope } from "@/lib/id-format";
import { normalizeSettings } from "@/lib/school-settings";

/**
 * Generate the next unique ID for a student or staff member, using the
 * school's configured format. The counter row is incremented atomically, and
 * we skip any value that already exists (e.g. IDs brought in by an import).
 */
export async function nextId(tx: Tx, schoolId: string, kind: "student" | "staff", school: { code: string; settings: unknown }, year = new Date().getFullYear()): Promise<string> {
  const settings = normalizeSettings(school.settings);
  const format = kind === "student" ? settings.studentIdFormat : settings.staffIdFormat;
  const scope = sequenceScope(format, year);
  for (let attempt = 0; attempt < 1000; attempt++) {
    const [row] = await tx
      .insert(schema.idSequences)
      .values({ schoolId, kind, scope, nextValue: 2 })
      .onConflictDoUpdate({
        target: [schema.idSequences.schoolId, schema.idSequences.kind, schema.idSequences.scope],
        set: { nextValue: sql`${schema.idSequences.nextValue} + 1` },
      })
      .returning({ next: schema.idSequences.nextValue });
    const candidate = formatId(format, { code: school.code, year, seq: row.next - 1 });
    const table = kind === "student" ? schema.students : schema.staff;
    const col = kind === "student" ? schema.students.studentNo : schema.staff.staffNo;
    const exists = await tx.select({ id: table.id }).from(table).where(and(eq(table.schoolId, schoolId), eq(col, candidate))).limit(1);
    if (exists.length === 0) return candidate;
  }
  throw new Error("Could not generate a unique ID");
}
