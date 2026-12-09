"use server";

import { refresh } from "next/cache";
import { bool, str, tenant, toActionError, type ActionState } from "@/server/actions-util";
import { createYear, setClassSubjects, setCurrentTerm, upsertClass, upsertLevel, upsertSubject, upsertTerm } from "@/server/services/academics";
import { promoteClass } from "@/server/services/students";
import { assertSchool } from "@/server/session";

async function run(fn: Parameters<typeof tenant>[1], message: string, permission: "academics.manage" | "students.manage" = "academics.manage"): Promise<ActionState> {
  try {
    const v = await assertSchool({ permission });
    await tenant(v, fn);
    refresh();
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createYearAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => createYear(tx, a, { name: str(fd, "name"), startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn"), isCurrent: bool(fd, "isCurrent") }), "Academic year added.");
}

export async function saveTermAction(_p: ActionState, fd: FormData) {
  return run(
    (tx, a) =>
      upsertTerm(
        tx,
        a,
        { academicYearId: str(fd, "academicYearId"), name: str(fd, "name"), sequence: str(fd, "sequence"), startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn"), nextTermBegins: str(fd, "nextTermBegins"), isCurrent: bool(fd, "isCurrent") },
        str(fd, "id") || undefined,
      ),
    "Term saved.",
  );
}

export async function setCurrentTermAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => setCurrentTerm(tx, a, str(fd, "termId")), "Current term changed.");
}

export async function saveLevelAction(_p: ActionState, fd: FormData) {
  return run(
    (tx, a) => upsertLevel(tx, a, { name: str(fd, "name"), sort: str(fd, "sort") || 0, assessmentSchemeId: str(fd, "assessmentSchemeId"), reportTemplateId: str(fd, "reportTemplateId") }, str(fd, "id") || undefined),
    "Level saved.",
  );
}

export async function saveClassAction(_p: ActionState, fd: FormData) {
  return run(
    (tx, a) =>
      upsertClass(
        tx,
        a,
        { levelId: str(fd, "levelId"), name: str(fd, "name"), stream: str(fd, "stream"), sort: str(fd, "sort") || 0, classTeacherId: str(fd, "classTeacherId"), capacity: str(fd, "capacity") as never, nextClassId: str(fd, "nextClassId") },
        str(fd, "id") || undefined,
      ),
    "Class saved.",
  );
}

export async function saveSubjectAction(_p: ActionState, fd: FormData) {
  return run((tx, a) => upsertSubject(tx, a, { name: str(fd, "name"), code: str(fd, "code"), isCore: bool(fd, "isCore"), sort: str(fd, "sort") || 0 }, str(fd, "id") || undefined), "Subject saved.");
}

export async function setClassSubjectsAction(classId: string, _p: ActionState, fd: FormData) {
  const assignments = fd
    .getAll("subject")
    .map(String)
    .map((subjectId) => ({ subjectId, teacherId: str(fd, `teacher_${subjectId}`) || null }));
  return run((tx, a) => setClassSubjects(tx, a, classId, assignments), "Subjects and teachers updated.");
}

export async function promoteAction(_p: ActionState, fd: FormData) {
  const ids = fd.getAll("studentId").map(String);
  const decisions = ids.map((studentId) => ({ studentId, action: str(fd, `action_${studentId}`) as "promote" | "repeat" | "graduate", toClassId: str(fd, "toClassId") || null }));
  return run((tx, a) => promoteClass(tx, a, decisions.filter((d) => d.action), str(fd, "yearId") || null), `${decisions.length} students processed.`, "students.manage");
}
