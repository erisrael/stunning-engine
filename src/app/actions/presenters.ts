"use server";

import { requireViewer } from "@/server/auth";
import { wrap } from "@/server/action-result";
import * as pr from "@/server/presenters";

// Presenters, releases and fees (Phase 16.1).
export async function savePresenterAction(input: Parameters<typeof pr.savePresenter>[1]) {
  return wrap(async () => pr.savePresenter(await requireViewer(), input));
}
export async function addReleaseAction(presenterId: string, input: Parameters<typeof pr.addRelease>[2]) {
  return wrap(async () => pr.addRelease(await requireViewer(), presenterId, input));
}
export async function savePresenterConfigAction(input: Partial<pr.PresenterConfig>) {
  return wrap(async () => pr.savePresenterConfig(await requireViewer(), input));
}
export async function sendStatementAction(presenterId: string, month: string) {
  return wrap(async () => pr.sendStatement(await requireViewer(), presenterId, month));
}
export async function billStatementAction(presenterId: string, month: string) {
  return wrap(async () => pr.billStatement(await requireViewer(), presenterId, month));
}

// Teachers: the grades and courses they teach, and which recordings are theirs (read only for production).
export async function setTeachingAction(presenterId: string, pairs: { gradeId: string; subjectId: string }[]) {
  const tr = await import("@/server/teacher-recordings");
  return wrap(async () => tr.setTeaching(await requireViewer(), presenterId, pairs));
}
export async function mapRecordingsAction(itemIds: string[], presenterId: string | null | "auto") {
  const tr = await import("@/server/teacher-recordings");
  return wrap(async () => tr.mapRecordings(await requireViewer(), itemIds, presenterId));
}
export async function confirmNameMatchesAction() {
  const tr = await import("@/server/teacher-recordings");
  return wrap(async () => tr.confirmNameMatches(await requireViewer()));
}
