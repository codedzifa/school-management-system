"use server";

import { bool, str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { commitStudentImport, previewStudentImport } from "@/server/services/data";
import { assertSchool } from "@/server/session";

const MAX_BYTES = 3 * 1024 * 1024;

async function readCsv(fd: FormData): Promise<string> {
  const text = str(fd, "csv");
  if (text) return text;
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) throw new Error("Choose a CSV file to upload.");
  if (f.size > MAX_BYTES) throw new Error("The file is larger than 3 MB. Split it into smaller files.");
  if (!/\.(csv|txt)$/i.test(f.name)) throw new Error("Upload a .csv file. In Excel use File → Save As → CSV UTF-8.");
  const t = await f.text();
  if (t.includes("\u0000")) throw new Error("That does not look like a CSV text file.");
  return t;
}

export type PreviewData = {
  csv: string;
  missingColumns: string[];
  unknownColumns: string[];
  rows: { line: number; name: string; className: string; errors: string[]; duplicateOf: string[] }[];
};

export async function previewImportAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "data.import", feature: "data_import" });
    const csv = await readCsv(fd);
    const res = await tenant(v, (tx) => previewStudentImport(tx, csv));
    const data: PreviewData = { csv, missingColumns: res.missingColumns, unknownColumns: res.unknownColumns, rows: res.rows.map(({ line, name, className, errors, duplicateOf }) => ({ line, name, className, errors, duplicateOf })) };
    return { ok: true, data };
  } catch (e) {
    return toActionError(e);
  }
}

export async function commitImportAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission: "data.import", feature: "data_import" });
    const csv = await readCsv(fd);
    const res = await tenant(v, (tx, a) => commitStudentImport(tx, a, v.school, csv, { includeDuplicates: bool(fd, "includeDuplicates") }));
    return { ok: true, message: `Imported ${res.created} student${res.created === 1 ? "" : "s"}. ${res.skipped.length ? `${res.skipped.length} row(s) skipped.` : ""}`, data: res };
  } catch (e) {
    return toActionError(e);
  }
}
