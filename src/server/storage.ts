import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * File storage behind a tiny interface so the local-disk driver can be
 * swapped for S3/GCS (cloud storage) without touching callers.
 * Keys always start with the owning school id, which the file route checks.
 */
const MAX_BYTES = 2 * 1024 * 1024;

const SIGNATURES: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "png", mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "webp", mime: "image/webp", test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
];

export const MIME_BY_EXT: Record<string, string> = Object.fromEntries(SIGNATURES.map((s) => [s.ext, s.mime]));

function root() {
  return path.resolve(process.env.STORAGE_DIR ?? "./storage");
}

/** Validate by content (not by the client's filename or MIME type) and store. */
export async function saveImage(schoolId: string, file: File): Promise<string> {
  if (file.size === 0) throw new Error("The file is empty.");
  if (file.size > MAX_BYTES) throw new Error("Images must be 2 MB or smaller.");
  const buf = Buffer.from(await file.arrayBuffer());
  const sig = SIGNATURES.find((s) => s.test(buf));
  if (!sig) throw new Error("Only PNG, JPEG or WebP images are allowed.");
  const key = `${schoolId}/${randomUUID()}.${sig.ext}`;
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buf, { mode: 0o600 });
  return key;
}

export function isSafeKey(key: string) {
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(key);
}

export async function readFileByKey(key: string): Promise<{ data: Buffer; mime: string } | null> {
  if (!isSafeKey(key)) return null;
  try {
    const data = await readFile(path.join(root(), key));
    return { data, mime: MIME_BY_EXT[key.split(".").pop()!] };
  } catch {
    return null;
  }
}
