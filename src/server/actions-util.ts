import "server-only";
import { ZodError } from "zod";
import { withTenant, type Tx } from "@/db";
import type { Actor } from "./audit";
import { clientIp, ForbiddenError, type SchoolViewer } from "./session";
import type { ScopedActor } from "./services/attendance";

export type ActionState = { ok: boolean; message?: string; error?: string; fieldErrors?: Record<string, string>; data?: unknown } | null;

export function actorFrom(v: SchoolViewer, ip?: string | null): ScopedActor {
  return { schoolId: v.school.id, userId: v.userId, userName: v.userName, roles: v.roles, permissions: v.permissions, ip: ip ?? null };
}

/** Run a tenant-scoped unit of work for the viewer. */
export async function tenant<T>(v: SchoolViewer, fn: (tx: Tx, actor: ScopedActor) => Promise<T>): Promise<T> {
  const actor = actorFrom(v, await clientIp());
  return withTenant({ schoolId: actor.schoolId, userId: actor.userId }, (tx) => fn(tx, actor));
}

/** Convert thrown errors into a form-friendly state. */
export function toActionError(e: unknown): ActionState {
  if (e instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of e.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors };
  }
  if (e instanceof ForbiddenError) return { ok: false, error: e.message };
  if (e instanceof Error) {
    // Unique violations from Postgres
    const code = (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") return { ok: false, error: "That record already exists (duplicate value)." };
    if (code === "23503") return { ok: false, error: "This record is still in use elsewhere and cannot be changed that way." };
    if (/^(Failed query|relation|column)/.test(e.message)) {
      console.error(e);
      return { ok: false, error: "Something went wrong saving that. Please try again." };
    }
    return { ok: false, error: e.message };
  }
  console.error(e);
  return { ok: false, error: "Something went wrong." };
}

export function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

export function bool(fd: FormData, k: string): boolean {
  const v = fd.get(k);
  return v === "on" || v === "true" || v === "1";
}

export type { Actor };
