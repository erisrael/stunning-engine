"use server";

import { requireViewer } from "@/server/auth";
import { wrap } from "@/server/action-result";
import * as sc from "@/server/sales-calls";

// Daily Parent Call Tracker. Every function checks the person's rights itself (sales-calls.ts).
export async function previewCallImportAction(file: { name: string; base64: string }, opts: sc.ImportOptions) {
  return wrap(async () => {
    const user = await requireViewer();
    const table = await sc.readImportFile(file);
    return { table, preview: await sc.previewImport(user, table, opts) };
  }, { revalidate: false });
}
export async function commitCallImportAction(table: sc.ImportTable, opts: Parameters<typeof sc.commitImport>[2]) {
  return wrap(async () => sc.commitImport(await requireViewer(), table, opts));
}
export async function assignBatchAction(batchId: string, input: sc.AssignInput, reason?: string | null) {
  return wrap(async () => sc.assignBatch(await requireViewer(), batchId, input, reason));
}
export async function reassignContactsAction(input: Parameters<typeof sc.reassignContacts>[1]) {
  return wrap(async () => sc.reassignContacts(await requireViewer(), input));
}
export async function sendBackAction(input: Parameters<typeof sc.sendBack>[1]) {
  return wrap(async () => sc.sendBack(await requireViewer(), input));
}
export async function batchContactsAction(batchId: string) {
  return wrap(async () => sc.batchContacts(await requireViewer(), batchId), { revalidate: false });
}
export async function unpickedListAction(filters: Parameters<typeof sc.unpickedList>[1]) {
  return wrap(async () => sc.unpickedList(await requireViewer(), filters), { revalidate: false });
}
export async function moveLogAction(contactId?: string | null) {
  return wrap(async () => sc.moveLog(await requireViewer(), { contactId }), { revalidate: false });
}
export async function myCallsAction(opts: Parameters<typeof sc.myCalls>[1]) {
  return wrap(async () => sc.myCalls(await requireViewer(), opts), { revalidate: false });
}
export async function contactDetailAction(contactId: string) {
  return wrap(async () => sc.contactDetail(await requireViewer(), contactId), { revalidate: false });
}
export async function logCallAction(contactId: string, input: Parameters<typeof sc.logCall>[2]) {
  return wrap(async () => sc.logCall(await requireViewer(), contactId, input));
}
export async function setMyCallLayoutAction(layout: string) {
  return wrap(async () => sc.setMyCallLayout(await requireViewer(), layout));
}
export async function saveCallConfigAction(input: unknown) {
  return wrap(async () => sc.saveCallConfig(await requireViewer(), input));
}
export async function callDashboardAction(filters: sc.CallFilters) {
  return wrap(async () => sc.callDashboard(await requireViewer(), filters), { revalidate: false });
}
export async function callNotesAiAction(filters: sc.CallFilters, question?: string | null) {
  return wrap(async () => sc.notesWithAi(await requireViewer(), filters, question), { revalidate: false });
}
export async function callLogRowsAction(filters: sc.CallFilters) {
  return wrap(async () => sc.callLogRows(await requireViewer(), filters), { revalidate: false });
}
