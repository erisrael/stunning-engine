// Daily Parent Call Tracker (Sales). The workbook it replaces: docs/files/MySeedAcademy_Daily_Parent_Call_Tracker-v5.xlsx.
//
// - Operations (salescalls.manage) imports a student, parent or mixed list exported from the CMS (the CMS is not
//   connected): every row is checked and shown before anything is saved; each import is a batch with its date.
// - Operations shares a batch between sales agents (evenly, by counts, or picked by hand), moves contacts between
//   agents at any time, and sends unpicked contacts back to be called again. Every change is kept (call_moves).
// - Agents (salescalls.log) see their own list and log one row per call with the workbook's fields. A call that is
//   not answered puts the contact on the Unpicked list until Operations sends it back; closed outcomes close it.
// - The dashboard (salescalls.dashboard) counts what the workbook's Weekly Summary counts, and more.
// - Admin (salescalls.setup) sets up the form: questions, choices, order, layouts, prices and the call script.

import { all, get, nowIso, parseJson, run, tx, uid } from "./db";
import { can, listUsers, type AppUser } from "./users";
import { audit, WorkflowError } from "./workflow";
import { notify } from "./notifications";
import {
  amountFor,
  BUILTIN_KEYS,
  cleanCallConfig,
  cleanGrade,
  cleanRegisteredAs,
  CLOSED_OUTCOMES,
  distributeByCounts,
  distributeEvenly,
  fieldShown,
  followUpFlag,
  LAYOUTS,
  LIST_KINDS,
  LOST,
  matchHeadings,
  phoneKey,
  phoneLocal,
  phoneValid,
  PICKED_UP,
  statusAfterCall,
  WON,
  type CallConfig,
  type CallLayout,
  type ContactStatus,
  type ImportKey,
  type ListKind,
  type RegisteredAs,
} from "@/lib/sales-calls";

// ---------------------------------------------------------------------------
// Who may do what
// ---------------------------------------------------------------------------

export const canLogCalls = (u: AppUser) => can(u, "salescalls.log");
export const canManageCalls = (u: AppUser) => can(u, "salescalls.manage");
export const canCallDashboard = (u: AppUser) => can(u, "salescalls.dashboard");
export const canSetupCalls = (u: AppUser) => can(u, "salescalls.setup");
export const seesCalls = (u: AppUser) => canLogCalls(u) || canManageCalls(u) || canCallDashboard(u) || canSetupCalls(u);

const forbid = (msg: string) => new WorkflowError("FORBIDDEN", msg);
function needManage(u: AppUser) {
  if (!canManageCalls(u)) throw forbid("Importing and assigning parent calls needs the Parent calls, Manage permission.");
}
function needDashboard(u: AppUser) {
  if (!canCallDashboard(u) && !canManageCalls(u)) throw forbid("The parent calls dashboard needs the Parent calls, Dashboard permission.");
}

// The company's date (Addis Ababa), YYYY-MM-DD.
export const callToday = (at: Date = new Date()) => at.toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// ---------------------------------------------------------------------------
// The call form (Admin)
// ---------------------------------------------------------------------------

export async function callConfig(): Promise<CallConfig> {
  const row = await get<{ value: string }>("SELECT value FROM settings WHERE key = 'cfg.salescalls'");
  return cleanCallConfig(parseJson(row?.value, {}));
}

export async function saveCallConfig(user: AppUser, input: unknown) {
  if (!canSetupCalls(user)) throw forbid("Setting up the call form needs the Parent calls, Set up permission.");
  const next = cleanCallConfig(input);
  await run(
    "INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('cfg.salescalls', ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
    JSON.stringify(next),
    nowIso(),
    user.id,
  );
  await audit({ actor: user }, { action: "salescalls.setup", summary: `${user.name} changed the parent call form (${next.fields.filter((f) => f.visible).length} questions; layouts ${next.layouts.join(", ")})` });
  return next;
}

// The layout an agent fills the form in: their own choice among the ones Admin allows, else Admin's default.
export async function myCallLayout(user: AppUser, cfg?: CallConfig): Promise<CallLayout> {
  const c = cfg ?? (await callConfig());
  const prefs = parseJson<{ callLayout?: string }>((await get<{ prefs: string }>("SELECT prefs FROM users WHERE id = ?", user.id))?.prefs, {});
  return c.layouts.includes(prefs.callLayout as CallLayout) ? (prefs.callLayout as CallLayout) : c.defaultLayout;
}
export async function setMyCallLayout(user: AppUser, layout: string) {
  if (!canLogCalls(user)) throw forbid("Only sales agents fill the call form.");
  const cfg = await callConfig();
  if (!(LAYOUTS as readonly string[]).includes(layout) || !cfg.layouts.includes(layout as CallLayout)) throw new WorkflowError("VALIDATION", "That layout is not available. Admin chooses the layouts.");
  const prefs = parseJson<Record<string, unknown>>((await get<{ prefs: string }>("SELECT prefs FROM users WHERE id = ?", user.id))?.prefs, {});
  await run("UPDATE users SET prefs = ? WHERE id = ?", JSON.stringify({ ...prefs, callLayout: layout }), user.id);
  return layout;
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export type CallAgent = { id: string; name: string; open: number; unpicked: number; closed: number; calledToday: number; dueFollowUps: number };

// Active people who may log calls (by role, led team or group), with their load now.
export async function callAgents(): Promise<CallAgent[]> {
  const people = (await listUsers()).filter((u) => u.active && u.perms.includes("salescalls.log") && !u.roles.includes("admin"));
  const today = callToday();
  const loads = await all<{ assigned_to: string; status: string; n: number }>("SELECT assigned_to, status, COUNT(*) AS n FROM call_contacts WHERE assigned_to IS NOT NULL GROUP BY assigned_to, status");
  const called = await all<{ agent_id: string; n: number }>("SELECT agent_id, COUNT(*) AS n FROM call_attempts WHERE call_date = ? GROUP BY agent_id", today);
  const due = await all<{ assigned_to: string; n: number }>("SELECT assigned_to, COUNT(*) AS n FROM call_contacts WHERE status = 'open' AND follow_up_date IS NOT NULL AND follow_up_date <= ? GROUP BY assigned_to", today);
  const n = (rows: { n: number }[]) => rows.reduce((s, r) => s + Number(r.n), 0);
  return people
    .map((p) => ({
      id: p.id,
      name: p.name,
      open: n(loads.filter((l) => l.assigned_to === p.id && l.status === "open")),
      unpicked: n(loads.filter((l) => l.assigned_to === p.id && l.status === "unpicked")),
      closed: n(loads.filter((l) => l.assigned_to === p.id && l.status === "closed")),
      calledToday: n(called.filter((c) => c.agent_id === p.id)),
      dueFollowUps: n(due.filter((d) => d.assigned_to === p.id)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function agentIdsValid(ids: string[]) {
  const agents = new Set((await callAgents()).map((a) => a.id));
  const bad = ids.filter((i) => !agents.has(i));
  if (bad.length) throw new WorkflowError("VALIDATION", "Contacts go only to active people who may log calls (Parent calls, Log calls).");
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export type ImportTable = { headings: string[]; rows: string[][] };
export const MAX_IMPORT_ROWS = 20000;

// A CSV or Excel file (base64) as a table. In Excel the heading row is the first row (of the first sheet with data)
// that names a phone column, so files with a title above the table, like the tracker, are read too.
export async function readImportFile(file: { name: string; base64: string }): Promise<ImportTable> {
  const buf = Buffer.from(file.base64, "base64");
  if (buf.length > 15_000_000) throw new WorkflowError("VALIDATION", "The file is limited to 15 MB.");
  let grid: string[][] = [];
  if (/\.(csv|txt)$/i.test(file.name)) {
    const Papa = (await import("papaparse")).default;
    const text = buf.toString("utf8").replace(/^﻿/, "");
    grid = (Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data ?? []).map((r) => r.map((c) => String(c ?? "")));
  } else if (/\.xlsx$/i.test(file.name)) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    for (const ws of wb.worksheets) {
      const g: string[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = Array.isArray(row.values) ? (row.values as unknown[]).slice(1) : [];
        g.push(vals.map(cellText));
      });
      if (g.some((r) => r.some(Boolean))) {
        grid = g;
        if (headingRow(g) >= 0) break;
      }
    }
  } else throw new WorkflowError("VALIDATION", "Upload an Excel (.xlsx) or CSV file.");
  const h = headingRow(grid);
  if (h < 0) throw new WorkflowError("VALIDATION", "No heading row with a phone column was found. Use the template (Download template).");
  const width = grid[h].length;
  const headings = grid[h].map((x, i) => str(x, 80) || `Column ${i + 1}`);
  const rows = grid
    .slice(h + 1)
    .map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "").trim()))
    .filter((r) => r.some(Boolean));
  if (rows.length > MAX_IMPORT_ROWS) throw new WorkflowError("VALIDATION", `A list is limited to ${MAX_IMPORT_ROWS.toLocaleString()} rows. Split the file.`);
  return { headings, rows };
}
function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if (typeof o.text === "string") return o.text;
    if ("result" in o) return cellText(o.result);
    return "";
  }
  return String(v);
}
function headingRow(grid: string[][]) {
  for (let i = 0; i < Math.min(grid.length, 15); i++) if (Object.values(matchHeadings(grid[i].map((x) => String(x)))).includes("phone")) return i;
  return -1;
}

export type PreviewRow = {
  row: number; // line in the file (heading row is 1)
  registeredAs: RegisteredAs | null;
  studentName: string | null;
  parentName: string | null;
  phone: string;
  phoneAlt: string | null;
  grade: string | null;
  children: number | null;
  extra: Record<string, string>;
  errors: string[];
  warnings: string[];
  action: "create" | "merge" | "skip" | "error";
  mergedInto?: number;
};
export type ImportPreview = { rows: PreviewRow[]; mapping: Record<string, ImportKey | null>; counts: { total: number; create: number; merge: number; skip: number; error: number } };
export type ImportOptions = { listKind: ListKind; mapping?: Record<string, ImportKey | null>; includeOpen?: boolean };

// Checks every row: the fields the list needs, phone numbers, the same phone twice in the file (merged into the
// first row: one call reaches the family) and phones already on someone's list (skipped unless includeOpen).
export async function previewImport(user: AppUser, table: ImportTable, opts: ImportOptions): Promise<ImportPreview> {
  needManage(user);
  if (!(LIST_KINDS as readonly string[]).includes(opts.listKind)) throw new WorkflowError("VALIDATION", "Choose the kind of list: students, parents or mixed.");
  const auto = matchHeadings(table.headings);
  const mapping: Record<string, ImportKey | null> = { ...auto, ...(opts.mapping ?? {}) };
  const col = (k: ImportKey) => table.headings.findIndex((h) => mapping[h] === k);
  if (col("phone") < 0) throw new WorkflowError("VALIDATION", "Say which column holds the phone number.");
  if (opts.listKind === "mixed" && col("registered_as") < 0) throw new WorkflowError("VALIDATION", "A mixed list needs a Registered as column (Parent or Student).");
  const rows: PreviewRow[] = table.rows.map((r, i) => {
    const v = (k: ImportKey) => (col(k) >= 0 ? str(r[col(k)], 160) : "");
    const extra: Record<string, string> = {};
    table.headings.forEach((h, j) => {
      if (!mapping[h] && r[j]) extra[h.slice(0, 80)] = String(r[j]).slice(0, 500);
    });
    const errors: string[] = [];
    const warnings: string[] = [];
    const registeredAs = opts.listKind === "mixed" ? cleanRegisteredAs(v("registered_as")) : (opts.listKind as RegisteredAs);
    if (!registeredAs) errors.push(v("registered_as") ? `Registered as "${v("registered_as")}" is not Parent or Student` : "Registered as is empty (Parent or Student)");
    const studentName = v("student_name") || null;
    const parentName = v("parent_name") || null;
    if (registeredAs === "parent" && !parentName) errors.push("Parent Name is empty");
    if (registeredAs === "student" && !studentName) errors.push("Student Name is empty");
    const rawPhone = v("phone");
    if (!rawPhone) errors.push("Phone Number is empty");
    else if (!phoneValid(rawPhone)) errors.push(`Phone Number "${rawPhone}" is not an Ethiopian mobile number (09…, 07… or +251…)`);
    const rawAlt = v("phone_alt");
    let phoneAlt: string | null = null;
    if (rawAlt) {
      if (phoneValid(rawAlt)) phoneAlt = phoneLocal(rawAlt);
      else warnings.push(`Phone Number 2 "${rawAlt}" is not a valid number and is left out`);
    }
    const g = v("grade");
    const grade = g ? cleanGrade(g) : null;
    if (grade && !/^Grade (5|6|7|8|9|10|11|12)$/.test(grade)) warnings.push(`Grade "${g}" is not Grade 5 to Grade 12`);
    const c = v("children");
    let children: number | null = null;
    if (c) {
      const n = Number(c);
      if (Number.isInteger(n) && n >= 0 && n <= 20) children = n;
      else warnings.push(`Number of Children "${c}" is not a whole number and is left out`);
    }
    return { row: i + 2, registeredAs, studentName, parentName, phone: phoneLocal(rawPhone), phoneAlt, grade, children, extra, errors, warnings, action: errors.length ? "error" : "create" };
  });
  // The same phone twice in the file: one contact; the others are merged into it.
  const first = new Map<string, PreviewRow>();
  for (const r of rows) {
    if (r.action === "error") continue;
    const k = phoneKey(r.phone);
    const f = first.get(k);
    if (!f) {
      first.set(k, r);
      continue;
    }
    r.action = "merge";
    r.mergedInto = f.row;
    r.warnings.push(`Same phone as row ${f.row}: merged into it`);
    const names = new Set([f.studentName, r.studentName].filter(Boolean));
    f.studentName = [...names].join(", ") || null;
    f.parentName = f.parentName || r.parentName;
    if (r.grade && f.grade && r.grade !== f.grade && !f.grade.includes(r.grade)) f.grade = `${f.grade}, ${r.grade}`;
    f.grade = f.grade || r.grade;
    f.phoneAlt = f.phoneAlt || r.phoneAlt;
    f.children = Math.max(f.children ?? 0, r.children ?? 0, names.size) || f.children;
    if (f.registeredAs !== r.registeredAs) f.extra["Also registered as"] = r.registeredAs === "student" ? "Student" : "Parent";
  }
  // Phones already on the lists: open or unpicked ones are skipped (unless includeOpen); closed ones are noted.
  const keys = [...first.keys()];
  const existing = new Map<string, { status: string; outcome: string | null; import_date: string; name: string | null }>();
  for (let i = 0; i < keys.length; i += 500) {
    const part = keys.slice(i, i + 500);
    const found = await all<{ phone_key: string; status: string; outcome: string | null; import_date: string; name: string | null }>(
      `SELECT c.phone_key, c.status, c.outcome, b.import_date, u.name FROM call_contacts c JOIN call_batches b ON b.id = c.batch_id LEFT JOIN users u ON u.id = c.assigned_to
       WHERE c.phone_key IN (${part.map(() => "?").join(",")}) ORDER BY b.import_date`,
      ...part,
    );
    for (const f of found) {
      const cur = existing.get(f.phone_key);
      if (!cur || cur.status === "closed") existing.set(f.phone_key, f);
    }
  }
  for (const [k, r] of first) {
    const e = existing.get(k);
    if (!e) continue;
    if (e.status === "closed") r.warnings.push(`Called before (list of ${e.import_date}): ${e.outcome ?? "closed"}`);
    else if (opts.includeOpen) r.warnings.push(`Already on ${e.name ? `${e.name}'s` : "a"} list (${e.import_date}, ${e.status === "unpicked" ? "unpicked" : "to call"}); imported again as you chose`);
    else {
      r.action = "skip";
      r.warnings.push(`Already on ${e.name ? `${e.name}'s` : "a"} list (${e.import_date}, ${e.status === "unpicked" ? "unpicked" : "to call"}): skipped`);
    }
  }
  const counts = { total: rows.length, create: 0, merge: 0, skip: 0, error: 0 };
  for (const r of rows) counts[r.action]++;
  return { rows, mapping, counts };
}

// Saves the rows the preview would create (checked again here) as a new batch. Rows with errors are left out.
export async function commitImport(user: AppUser, table: ImportTable, opts: ImportOptions & { importDate?: string; fileName?: string | null; note?: string | null }) {
  needManage(user);
  const pv = await previewImport(user, table, opts);
  const create = pv.rows.filter((r) => r.action === "create");
  if (!create.length) throw new WorkflowError("VALIDATION", "No row can be imported. Fix the rows with errors and try again.");
  const importDate = isDate(opts.importDate) ? opts.importDate : callToday();
  const id = uid("cb_");
  const now = nowIso();
  await tx(async () => {
    await run(
      "INSERT INTO call_batches (id, import_date, list_kind, file_name, row_count, created_count, skipped_count, note, imported_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      importDate,
      opts.listKind,
      str(opts.fileName, 200) || null,
      pv.counts.total,
      create.length,
      pv.counts.total - create.length,
      str(opts.note, 300) || null,
      user.id,
      now,
    );
    for (let i = 0; i < create.length; i += 200) {
      const part = create.slice(i, i + 200);
      const vals: (string | number | null)[] = [];
      for (const r of part) vals.push(uid("cc_"), id, r.registeredAs!, r.studentName, r.parentName, r.phone, r.phoneAlt, phoneKey(r.phone), r.children, r.grade, JSON.stringify(r.extra), now, now);
      await run(
        `INSERT INTO call_contacts (id, batch_id, registered_as, student_name, parent_name, phone, phone_alt, phone_key, children, grade, extra, created_at, updated_at) VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
        ...vals,
      );
    }
  });
  await audit({ actor: user }, { action: "salescalls.import", summary: `${user.name} imported ${create.length} contacts (${opts.listKind} list of ${importDate}${opts.fileName ? `, ${opts.fileName}` : ""}); ${pv.counts.merge} merged, ${pv.counts.skip} skipped, ${pv.counts.error} with errors` });
  return { batchId: id, created: create.length, ...pv.counts };
}

// The import template: one per kind of list (a mixed list has the Registered as column with its choices).
export async function importTemplate(kind: ListKind): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Contacts");
  const cols = [...(kind === "mixed" ? ["Registered as"] : []), "Student Name", "Parent Name", "Phone Number", "Phone Number 2", "Student Grade / Level", "Number of Children"];
  ws.addRow(cols);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6F43" } };
  const ex = kind === "student" ? ["Student", "Abel Tadesse", "Alemayehu Tadesse", "0911223344", "", "Grade 8", "1"] : ["Parent", "Abel Tadesse", "Alemayehu Tadesse", "0911223344", "", "Grade 8", "2"];
  ws.addRow(kind === "mixed" ? ex : ex.slice(1));
  ws.columns.forEach((c) => (c.width = 22));
  const letter = (name: string) => String.fromCharCode(65 + cols.indexOf(name));
  for (let r = 2; r <= 2000; r++) {
    if (kind === "mixed") ws.getCell(`${letter("Registered as")}${r}`).dataValidation = { type: "list", allowBlank: false, formulae: ['"Parent,Student"'] };
    ws.getCell(`${letter("Student Grade / Level")}${r}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"Grade 5,Grade 6,Grade 7,Grade 8,Grade 9,Grade 10,Grade 11,Grade 12"'] };
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const notes = wb.addWorksheet("How to fill");
  for (const line of [
    kind === "mixed" ? "Mixed list: say on every row whether the CMS registered a Parent or a Student (Registered as)." : `${kind === "student" ? "Student" : "Parent"} list: every row is a ${kind} registered in the CMS.`,
    "Phone Number is required: an Ethiopian mobile number (09…, 07… or +251…).",
    `${kind === "student" ? "Student Name" : kind === "parent" ? "Parent Name" : "The registered person's name (Student Name or Parent Name)"} is required.`,
    "Rows with the same phone number become one contact (one call reaches the family).",
    "Other columns you add are kept with the contact and shown to the agent.",
    "Delete the example row before importing.",
  ])
    notes.addRow([line]);
  notes.getColumn(1).width = 110;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------

async function logMoves(rows: { contactId: string; batchId: string; kind: string; from: string | null; to: string | null }[], actor: AppUser, reason: string | null) {
  const at = nowIso();
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    const vals: (string | null)[] = [];
    for (const r of part) vals.push(uid("cm_"), r.contactId, r.batchId, r.kind, r.from, r.to, reason, actor.id, at);
    await run(`INSERT INTO call_moves (id, contact_id, batch_id, kind, from_user, to_user, reason, actor_id, at) VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`, ...vals);
  }
}

async function applyAssignment(actor: AppUser, map: Map<string, string>, kind: "assign" | "reassign" | "recall", reason: string | null) {
  if (!map.size) return 0;
  const ids = [...map.keys()];
  const before = new Map<string, { batch_id: string; assigned_to: string | null; status: string }>();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const r of await all<{ id: string; batch_id: string; assigned_to: string | null; status: string }>(`SELECT id, batch_id, assigned_to, status FROM call_contacts WHERE id IN (${part.map(() => "?").join(",")})`, ...part)) before.set(r.id, r);
  }
  const at = nowIso();
  const moves: { contactId: string; batchId: string; kind: string; from: string | null; to: string | null }[] = [];
  await tx(async () => {
    for (const [cid, agent] of map) {
      const b = before.get(cid);
      if (!b) continue;
      if (kind === "recall") await run("UPDATE call_contacts SET assigned_to = ?, assigned_at = ?, status = 'open', recalls = recalls + 1, updated_at = ? WHERE id = ? AND status = 'unpicked'", agent, at, at, cid);
      else await run("UPDATE call_contacts SET assigned_to = ?, assigned_at = ?, updated_at = ? WHERE id = ?", agent, at, at, cid);
      moves.push({ contactId: cid, batchId: b.batch_id, kind: kind === "assign" && b.assigned_to ? "reassign" : kind, from: b.assigned_to, to: agent });
    }
    await logMoves(moves, actor, reason);
  });
  // Each agent hears once how many contacts came to their list.
  const per = new Map<string, number>();
  for (const m of moves) if (m.to && m.to !== m.from) per.set(m.to, (per.get(m.to) ?? 0) + 1);
  for (const [agent, n] of per)
    await notify([agent], { type: "assignment", title: `${n} parent ${n === 1 ? "call" : "calls"} added to your list`, body: kind === "recall" ? "Unpicked contacts sent back to be called again." : "Open Parent calls to start.", link: "/sales/calls" }, at, actor.id);
  return moves.length;
}

export type AssignInput =
  | { mode: "auto"; agentIds: string[]; considerLoad?: boolean }
  | { mode: "manual"; counts: Record<string, number> }
  | { mode: "pick"; contactIds: string[]; agentId: string };

// Shares a batch's contacts that have no agent yet (or, with mode pick, the contacts chosen).
export async function assignBatch(user: AppUser, batchId: string, input: AssignInput, reason?: string | null) {
  needManage(user);
  const batch = await get<{ id: string }>("SELECT id FROM call_batches WHERE id = ?", batchId);
  if (!batch) throw new WorkflowError("NOT_FOUND", "List not found.");
  const free = (await all<{ id: string }>("SELECT id FROM call_contacts WHERE batch_id = ? AND assigned_to IS NULL AND status = 'open' ORDER BY created_at, id", batchId)).map((r) => r.id);
  let map: Map<string, string>;
  if (input.mode === "auto") {
    if (!input.agentIds?.length) throw new WorkflowError("VALIDATION", "Choose the agents to share the list between.");
    await agentIdsValid(input.agentIds);
    const load = Object.fromEntries((await callAgents()).map((a) => [a.id, a.open]));
    map = distributeEvenly(free, input.agentIds, load, !!input.considerLoad);
  } else if (input.mode === "manual") {
    const ids = Object.keys(input.counts ?? {}).filter((k) => Number(input.counts[k]) > 0);
    if (!ids.length) throw new WorkflowError("VALIDATION", "Give at least one agent a number of contacts.");
    await agentIdsValid(ids);
    const total = ids.reduce((s, k) => s + Math.floor(Number(input.counts[k])), 0);
    if (total > free.length) throw new WorkflowError("VALIDATION", `Only ${free.length} contacts are waiting for an agent; the numbers add up to ${total}.`);
    map = distributeByCounts(free, input.counts);
  } else {
    await agentIdsValid([input.agentId]);
    const chosen = new Set(input.contactIds ?? []);
    const ok = (await all<{ id: string }>("SELECT id FROM call_contacts WHERE batch_id = ? AND status = 'open'", batchId)).filter((r) => chosen.has(r.id));
    map = new Map(ok.map((r) => [r.id, input.agentId]));
  }
  await run("UPDATE call_batches SET assign_mode = ? WHERE id = ?", input.mode, batchId);
  const n = await applyAssignment(user, map, "assign", str(reason, 300) || null);
  await audit({ actor: user }, { action: "salescalls.assign", summary: `${user.name} assigned ${n} contacts (${input.mode})` });
  return { assigned: n, waiting: free.length - (input.mode === "pick" ? 0 : n) };
}

// Moves contacts that are still to be called to another agent, or spreads them evenly over several (an absent
// agent's list, for example). Closed contacts stay where they are; calls already made stay with who made them.
export async function reassignContacts(user: AppUser, input: { contactIds?: string[]; fromAgentId?: string; toAgentIds: string[]; onlyNotCalled?: boolean; reason?: string | null }) {
  needManage(user);
  if (!input.toAgentIds?.length) throw new WorkflowError("VALIDATION", "Choose who gets the contacts.");
  await agentIdsValid(input.toAgentIds);
  let ids: string[];
  if (input.contactIds?.length) {
    const part = input.contactIds.slice(0, 5000);
    ids = (await all<{ id: string }>(`SELECT id FROM call_contacts WHERE status = 'open' AND id IN (${part.map(() => "?").join(",")}) ORDER BY created_at, id`, ...part)).map((r) => r.id);
  } else if (input.fromAgentId) {
    ids = (await all<{ id: string }>(`SELECT id FROM call_contacts WHERE status = 'open' AND assigned_to = ? ${input.onlyNotCalled ? "AND attempts = 0" : ""} ORDER BY created_at, id`, input.fromAgentId)).map((r) => r.id);
  } else throw new WorkflowError("VALIDATION", "Choose the contacts, or the agent whose list to move.");
  const targets = input.toAgentIds.filter((a) => a !== input.fromAgentId);
  if (!targets.length) throw new WorkflowError("VALIDATION", "Choose someone other than the agent the contacts come from.");
  const load = Object.fromEntries((await callAgents()).map((a) => [a.id, a.open]));
  const map = targets.length === 1 ? new Map(ids.map((i) => [i, targets[0]])) : distributeEvenly(ids, targets, load, true);
  const n = await applyAssignment(user, map, "reassign", str(input.reason, 300) || null);
  await audit({ actor: user }, { action: "salescalls.reassign", summary: `${user.name} moved ${n} contacts${input.reason ? ` (${str(input.reason, 120)})` : ""}` });
  return { moved: n };
}

// The Unpicked list: contacts whose last call was not answered, waiting for Operations.
export async function unpickedList(user: AppUser, filters: { batchId?: string | null; agentId?: string | null; minAttempts?: number | null } = {}) {
  needManage(user);
  const where = ["c.status = 'unpicked'"];
  const params: (string | number)[] = [];
  if (filters.batchId) (where.push("c.batch_id = ?"), params.push(filters.batchId));
  if (filters.agentId) (where.push("c.assigned_to = ?"), params.push(filters.agentId));
  if (filters.minAttempts) (where.push("c.attempts >= ?"), params.push(Number(filters.minAttempts)));
  return contactRows(where.join(" AND "), params, "c.last_called_at DESC");
}

// Sends unpicked contacts back to be called again: to their agent, to one agent, or shared evenly.
export async function sendBack(user: AppUser, input: { contactIds: string[]; to: "same" | "auto" | string; agentIds?: string[]; reason?: string | null }) {
  needManage(user);
  const part = (input.contactIds ?? []).slice(0, 5000);
  if (!part.length) throw new WorkflowError("VALIDATION", "Choose the contacts to call again.");
  const rows = await all<{ id: string; assigned_to: string | null }>(`SELECT id, assigned_to FROM call_contacts WHERE status = 'unpicked' AND id IN (${part.map(() => "?").join(",")}) ORDER BY last_called_at, id`, ...part);
  let map: Map<string, string>;
  if (input.to === "same") {
    const agents = new Set((await callAgents()).map((a) => a.id));
    const lost = rows.filter((r) => !r.assigned_to || !agents.has(r.assigned_to));
    if (lost.length) throw new WorkflowError("VALIDATION", `${lost.length} of them have no active agent. Send those to someone else.`);
    map = new Map(rows.map((r) => [r.id, r.assigned_to!]));
  } else if (input.to === "auto") {
    if (!input.agentIds?.length) throw new WorkflowError("VALIDATION", "Choose the agents to share them between.");
    await agentIdsValid(input.agentIds);
    const load = Object.fromEntries((await callAgents()).map((a) => [a.id, a.open]));
    map = distributeEvenly(rows.map((r) => r.id), input.agentIds, load, true);
  } else {
    await agentIdsValid([input.to]);
    map = new Map(rows.map((r) => [r.id, input.to]));
  }
  const n = await applyAssignment(user, map, "recall", str(input.reason, 300) || null);
  await audit({ actor: user }, { action: "salescalls.recall", summary: `${user.name} sent ${n} unpicked contacts back to be called again` });
  return { sent: n };
}

export async function batches(user: AppUser, limit = 60) {
  if (!canManageCalls(user) && !canCallDashboard(user)) throw forbid("Only Operations and the dashboard see the imported lists.");
  return all<{ id: string; import_date: string; list_kind: string; file_name: string | null; row_count: number; created_count: number; skipped_count: number; assign_mode: string | null; imported_by_name: string | null; created_at: string; unassigned: number; open: number; unpicked: number; closed: number }>(
    `SELECT b.*, u.name AS imported_by_name,
       (SELECT COUNT(*) FROM call_contacts c WHERE c.batch_id = b.id AND c.assigned_to IS NULL AND c.status = 'open') AS unassigned,
       (SELECT COUNT(*) FROM call_contacts c WHERE c.batch_id = b.id AND c.status = 'open') AS open,
       (SELECT COUNT(*) FROM call_contacts c WHERE c.batch_id = b.id AND c.status = 'unpicked') AS unpicked,
       (SELECT COUNT(*) FROM call_contacts c WHERE c.batch_id = b.id AND c.status = 'closed') AS closed
     FROM call_batches b LEFT JOIN users u ON u.id = b.imported_by ORDER BY b.import_date DESC, b.created_at DESC LIMIT ${Math.max(1, Math.min(500, limit))}`,
  );
}

export async function batchContacts(user: AppUser, batchId: string) {
  needManage(user);
  return contactRows("c.batch_id = ?", [batchId], "c.created_at, c.id");
}

// Who moved what, newest first.
export async function moveLog(user: AppUser, opts: { contactId?: string | null; limit?: number } = {}) {
  needManage(user);
  return all<{ id: string; kind: string; at: string; reason: string | null; from_name: string | null; to_name: string | null; actor_name: string | null; contact_name: string | null; phone: string }>(
    `SELECT m.id, m.kind, m.at, m.reason, f.name AS from_name, t.name AS to_name, a.name AS actor_name, COALESCE(c.parent_name, c.student_name) AS contact_name, c.phone
     FROM call_moves m JOIN call_contacts c ON c.id = m.contact_id LEFT JOIN users f ON f.id = m.from_user LEFT JOIN users t ON t.id = m.to_user LEFT JOIN users a ON a.id = m.actor_id
     ${opts.contactId ? "WHERE m.contact_id = ?" : ""} ORDER BY m.at DESC LIMIT ${Math.max(1, Math.min(1000, opts.limit ?? 200))}`,
    ...(opts.contactId ? [opts.contactId] : []),
  );
}

// ---------------------------------------------------------------------------
// The agent's list and logging calls
// ---------------------------------------------------------------------------

export type ContactRow = {
  id: string;
  batchId: string;
  importDate: string;
  registeredAs: RegisteredAs;
  studentName: string | null;
  parentName: string | null;
  phone: string;
  phoneAlt: string | null;
  grade: string | null;
  children: number | null;
  extra: Record<string, string>;
  agentId: string | null;
  agentName: string | null;
  assignedAt: string | null;
  status: ContactStatus;
  lastResult: string | null;
  outcome: string | null;
  attempts: number;
  recalls: number;
  lastCalledAt: string | null;
  followUpDate: string | null;
  followUpFlag: string;
};

async function contactRows(where: string, params: (string | number)[], order: string, limit = 5000): Promise<ContactRow[]> {
  const today = callToday();
  const rows = await all<Record<string, unknown>>(
    `SELECT c.*, b.import_date, u.name AS agent_name FROM call_contacts c JOIN call_batches b ON b.id = c.batch_id LEFT JOIN users u ON u.id = c.assigned_to WHERE ${where} ORDER BY ${order} LIMIT ${limit}`,
    ...params,
  );
  return rows.map((r) => ({
    id: String(r.id),
    batchId: String(r.batch_id),
    importDate: String(r.import_date),
    registeredAs: (r.registered_as as RegisteredAs) ?? "parent",
    studentName: (r.student_name as string) ?? null,
    parentName: (r.parent_name as string) ?? null,
    phone: String(r.phone),
    phoneAlt: (r.phone_alt as string) ?? null,
    grade: (r.grade as string) ?? null,
    children: r.children == null ? null : Number(r.children),
    extra: parseJson<Record<string, string>>(r.extra as string, {}),
    agentId: (r.assigned_to as string) ?? null,
    agentName: (r.agent_name as string) ?? null,
    assignedAt: (r.assigned_at as string) ?? null,
    status: r.status as ContactStatus,
    lastResult: (r.last_result as string) ?? null,
    outcome: (r.outcome as string) ?? null,
    attempts: Number(r.attempts ?? 0),
    recalls: Number(r.recalls ?? 0),
    lastCalledAt: (r.last_called_at as string) ?? null,
    followUpDate: (r.follow_up_date as string) ?? null,
    followUpFlag: followUpFlag(r.follow_up_date as string, r.outcome as string, today),
  }));
}

export type ListScope = "today" | "open" | "followups" | "unpicked" | "closed" | "all";

// The agent's own contacts. Today: lists imported today, contacts given or sent back to them today, and follow-ups
// due today or overdue. With a date: the list imported that day.
export async function myCalls(user: AppUser, opts: { scope?: ListScope; date?: string | null; agentId?: string | null } = {}) {
  // Operations and the dashboard may open an agent's list (read only); agents only their own.
  const agent = opts.agentId && opts.agentId !== user.id ? opts.agentId : user.id;
  if (agent === user.id ? !canLogCalls(user) : !(canManageCalls(user) || canCallDashboard(user))) throw forbid("Only sales agents have a call list.");
  const today = callToday();
  const where = ["c.assigned_to = ?"];
  const params: (string | number)[] = [agent];
  const scope = opts.scope ?? "today";
  if (isDate(opts.date)) (where.push("b.import_date = ?"), params.push(opts.date));
  if (scope === "today") {
    where.push(`c.status = 'open' AND (b.import_date = ? OR c.assigned_at >= ? OR (c.follow_up_date IS NOT NULL AND c.follow_up_date <= ?))`);
    // assigned_at is UTC; the day starts at 21:00 UTC the evening before in Addis Ababa.
    params.push(today, new Date(Date.parse(`${today}T00:00:00+03:00`)).toISOString(), today);
  } else if (scope === "open") where.push("c.status = 'open'");
  else if (scope === "followups") where.push("c.status = 'open' AND c.follow_up_date IS NOT NULL");
  else if (scope === "unpicked") where.push("c.status = 'unpicked'");
  else if (scope === "closed") where.push("c.status = 'closed'");
  const order = scope === "followups" ? "c.follow_up_date, c.id" : "CASE WHEN c.follow_up_date IS NOT NULL AND c.follow_up_date <= '" + today + "' THEN 0 WHEN c.attempts = 0 THEN 1 ELSE 2 END, b.import_date DESC, c.created_at, c.id";
  return contactRows(where.join(" AND "), params, order);
}

export type AttemptRow = {
  id: string;
  attemptNo: number;
  calledAt: string;
  callDate: string;
  agentId: string | null;
  agentName: string | null;
  answers: Record<string, string | number | null>;
  amount: number | null;
  layout: string | null;
};

export async function contactDetail(user: AppUser, contactId: string) {
  const c = (await contactRows("c.id = ?", [contactId], "c.id", 1))[0];
  if (!c) throw new WorkflowError("NOT_FOUND", "Contact not found.");
  if (!(canManageCalls(user) || canCallDashboard(user) || (canLogCalls(user) && c.agentId === user.id))) throw forbid("This contact is on someone else's list.");
  const rows = await all<Record<string, unknown>>("SELECT a.*, u.name AS agent_name FROM call_attempts a LEFT JOIN users u ON u.id = a.agent_id WHERE a.contact_id = ? ORDER BY a.attempt_no", contactId);
  const attempts: AttemptRow[] = rows.map(attemptOf);
  return { contact: c, attempts, moves: canManageCalls(user) ? await moveLog(user, { contactId }) : [] };
}

function attemptOf(r: Record<string, unknown>): AttemptRow {
  const answers: Record<string, string | number | null> = { ...parseJson<Record<string, string | number | null>>(r.answers as string, {}) };
  for (const k of BUILTIN_KEYS) answers[k] = (r[k] as string | number | null) ?? null;
  return { id: String(r.id), attemptNo: Number(r.attempt_no), calledAt: String(r.called_at), callDate: String(r.call_date), agentId: (r.agent_id as string) ?? null, agentName: (r.agent_name as string) ?? null, answers, amount: r.amount == null ? null : Number(r.amount), layout: (r.layout as string) ?? null };
}

// Logs one call. The answers are checked against Admin's form: required questions (of those asked), the choices
// of each list, numbers and dates. The contact then moves: closed, unpicked (not answered) or stays open.
export async function logCall(user: AppUser, contactId: string, input: { answers: Record<string, unknown>; layout?: string | null; calledAt?: string | null }) {
  if (!canLogCalls(user)) throw forbid("Only sales agents log calls.");
  const c = await get<{ id: string; batch_id: string; assigned_to: string | null; status: string; attempts: number; grade: string | null; children: number | null }>("SELECT id, batch_id, assigned_to, status, attempts, grade, children FROM call_contacts WHERE id = ?", contactId);
  if (!c) throw new WorkflowError("NOT_FOUND", "Contact not found.");
  if (c.assigned_to !== user.id) throw forbid("This contact is on someone else's list.");
  if (c.status === "closed") throw new WorkflowError("INVALID_STATE", "This contact is closed.");
  if (c.status === "unpicked") throw new WorkflowError("INVALID_STATE", "This contact is on the Unpicked list. Operations sends it back before it is called again.");
  const cfg = await callConfig();
  const raw = input.answers ?? {};
  const answers: Record<string, string | number | null> = {};
  const errors: string[] = [];
  // Answers to questions that are not asked (hidden, or their condition is not met) are dropped.
  for (const f of cfg.fields) {
    const shown = fieldShown(f, { ...raw, ...answers });
    const v = raw[f.key];
    const empty = v === undefined || v === null || String(v).trim() === "";
    if (!shown || empty) {
      if (shown && f.required) errors.push(`${f.label} is required`);
      continue;
    }
    if (f.type === "select") {
      const s = String(v).trim();
      if (!(f.options ?? []).includes(s)) errors.push(`${f.label}: "${s}" is not one of the choices`);
      else answers[f.key] = s;
    } else if (f.type === "number") {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100000) errors.push(`${f.label} must be a number`);
      else answers[f.key] = Math.round(n);
    } else if (f.type === "date") {
      if (!isDate(String(v))) errors.push(`${f.label} must be a date`);
      else answers[f.key] = String(v);
    } else answers[f.key] = String(v).trim().slice(0, f.type === "longtext" ? 5000 : 300);
  }
  if (errors.length) throw new WorkflowError("VALIDATION", errors.join(". ") + ".", errors);
  const result = String(answers.call_result ?? "");
  const outcome = (answers.outcome as string) ?? null;
  const now = nowIso();
  const calledAt = input.calledAt && !Number.isNaN(Date.parse(input.calledAt)) && Date.parse(input.calledAt) <= Date.now() + 60_000 ? new Date(input.calledAt).toISOString() : now;
  const amount = outcome === WON || answers.plan_chosen ? amountFor(answers.plan_chosen as string, cfg.prices) : null;
  const status = statusAfterCall(result, outcome);
  const custom = Object.fromEntries(Object.entries(answers).filter(([k]) => !(BUILTIN_KEYS as readonly string[]).includes(k)));
  const id = uid("ca_");
  const layout = (LAYOUTS as readonly string[]).includes(String(input.layout)) ? String(input.layout) : null;
  await tx(async () => {
    const no = Number((await get<{ n: number }>("SELECT COALESCE(MAX(attempt_no), 0) AS n FROM call_attempts WHERE contact_id = ?", contactId))?.n ?? 0) + 1;
    await run(
      `INSERT INTO call_attempts (id, contact_id, batch_id, agent_id, attempt_no, called_at, call_date, call_result, children, grade, heard_from, reason_not_started, benefits_explained, plan_offered, demo_offered, finish_together, plan_chosen, amount, outcome, reason_lost, follow_up_date, notes, answers, layout, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      contactId,
      c.batch_id,
      user.id,
      no,
      calledAt,
      callToday(new Date(calledAt)),
      result,
      (answers.children as number) ?? null,
      (answers.grade as string) ?? null,
      (answers.heard_from as string) ?? null,
      (answers.reason_not_started as string) ?? null,
      (answers.benefits_explained as string) ?? null,
      (answers.plan_offered as string) ?? null,
      (answers.demo_offered as string) ?? null,
      (answers.finish_together as string) ?? null,
      (answers.plan_chosen as string) ?? null,
      amount,
      outcome,
      (answers.reason_lost as string) ?? null,
      (answers.follow_up_date as string) ?? null,
      (answers.notes as string) ?? null,
      JSON.stringify(custom),
      layout,
      now,
    );
    await run(
      `UPDATE call_contacts SET status = ?, last_result = ?, outcome = COALESCE(?, outcome), attempts = ?, last_called_at = ?, follow_up_date = ?, closed_at = ?,
         grade = COALESCE(?, grade), children = COALESCE(?, children), updated_at = ? WHERE id = ?`,
      status,
      result,
      outcome,
      no,
      calledAt,
      status === "closed" ? null : ((answers.follow_up_date as string) ?? null),
      status === "closed" ? now : null,
      (answers.grade as string) ?? null,
      (answers.children as number) ?? null,
      now,
      contactId,
    );
  });
  return { id, status, amount };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export type CallFilters = { from?: string | null; to?: string | null; batchId?: string | null; agentId?: string | null; grade?: string | null; registeredAs?: string | null };

type Att = { id: string; contact_id: string; agent_id: string | null; agent_name: string | null; attempt_no: number; call_date: string; called_at: string; grade: string | null; registered_as: string; amount: number | null; answers: Record<string, string | number | null> };

async function filteredAttempts(f: CallFilters): Promise<Att[]> {
  const where: string[] = ["1=1"];
  const params: string[] = [];
  if (isDate(f.from)) (where.push("a.call_date >= ?"), params.push(f.from));
  if (isDate(f.to)) (where.push("a.call_date <= ?"), params.push(f.to));
  if (f.batchId) (where.push("a.batch_id = ?"), params.push(f.batchId));
  if (f.agentId) (where.push("a.agent_id = ?"), params.push(f.agentId));
  if (f.grade) (where.push("COALESCE(a.grade, c.grade) = ?"), params.push(f.grade));
  if (f.registeredAs) (where.push("c.registered_as = ?"), params.push(f.registeredAs));
  const rows = await all<Record<string, unknown>>(
    `SELECT a.*, u.name AS agent_name, c.registered_as, c.grade AS contact_grade FROM call_attempts a JOIN call_contacts c ON c.id = a.contact_id LEFT JOIN users u ON u.id = a.agent_id WHERE ${where.join(" AND ")} ORDER BY a.called_at LIMIT 200000`,
    ...params,
  );
  return rows.map((r) => {
    const at = attemptOf(r);
    return { id: at.id, contact_id: String(r.contact_id), agent_id: at.agentId, agent_name: at.agentName, attempt_no: at.attemptNo, call_date: at.callDate, called_at: at.calledAt, grade: (r.grade as string) ?? (r.contact_grade as string) ?? null, registered_as: String(r.registered_as), amount: at.amount, answers: at.answers };
  });
}

async function filteredContacts(f: CallFilters) {
  const where: string[] = ["1=1"];
  const params: string[] = [];
  // Contacts count by the list they came in: the import date in the range, or the list chosen.
  if (isDate(f.from)) (where.push("b.import_date >= ?"), params.push(f.from));
  if (isDate(f.to)) (where.push("b.import_date <= ?"), params.push(f.to));
  if (f.batchId) (where.push("c.batch_id = ?"), params.push(f.batchId));
  if (f.agentId) (where.push("c.assigned_to = ?"), params.push(f.agentId));
  if (f.grade) (where.push("c.grade = ?"), params.push(f.grade));
  if (f.registeredAs) (where.push("c.registered_as = ?"), params.push(f.registeredAs));
  return all<{ id: string; assigned_to: string | null; status: string; outcome: string | null; attempts: number; follow_up_date: string | null; last_result: string | null }>(
    `SELECT c.id, c.assigned_to, c.status, c.outcome, c.attempts, c.follow_up_date, c.last_result FROM call_contacts c JOIN call_batches b ON b.id = c.batch_id WHERE ${where.join(" AND ")}`,
    ...params,
  );
}

const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const INTERESTED = [WON, "Payment Pending", "Follow-up Required", "Callback Scheduled"];

export type Breakdown = { key: string; label: string; rows: { value: string; count: number; share: number | null; won: number; winRate: number | null }[]; total: number };
export type AgentStats = {
  agentId: string;
  name: string;
  calls: number;
  contacts: number;
  pickedUp: number;
  pickupRate: number | null;
  won: number;
  winRate: number | null;
  revenue: number;
  avgAttempts: number | null;
  followUpsSet: number;
  followUpsDone: number;
  followUpCompletion: number | null;
  overdue: number;
  emptyNotes: number | null;
  avgNoteLength: number | null;
  demoOffered: number | null;
  benefitsExplained: number | null;
};
export type Insight = { agentId: string; name: string; severity: "high" | "medium"; area: string; text: string };

// Every figure of the dashboard for the filters: the KPIs, the Weekly Summary by agent, a breakdown of every list
// question, results by day, each agent against the team, where each agent is weaker, and the themes in the notes.
export async function callDashboard(user: AppUser, f: CallFilters = {}) {
  needDashboard(user);
  const cfg = await callConfig();
  const today = callToday();
  const atts = await filteredAttempts(f);
  const contacts = await filteredContacts(f);
  const picked = atts.filter((a) => a.answers.call_result === PICKED_UP);
  const won = atts.filter((a) => a.answers.outcome === WON);
  const reached = new Set(picked.map((a) => a.contact_id));
  const wonContacts = new Set(won.map((a) => a.contact_id));
  const interested = new Set(atts.filter((a) => INTERESTED.includes(String(a.answers.outcome))).map((a) => a.contact_id));
  const contactsCalled = new Set(atts.map((a) => a.contact_id));
  const kpis = {
    assigned: contacts.filter((c) => c.assigned_to).length,
    imported: contacts.length,
    notCalledYet: contacts.filter((c) => c.status === "open" && Number(c.attempts) === 0).length,
    calls: atts.length,
    contactsCalled: contactsCalled.size,
    pickedUp: picked.length,
    notPickedUp: atts.length - picked.length,
    pickupRate: rate(picked.length, atts.length),
    won: won.length,
    winRate: rate(won.length, picked.length),
    conversionRate: rate(wonContacts.size, reached.size),
    interestRate: rate(interested.size, reached.size),
    revenue: won.reduce((s, a) => s + Number(a.amount ?? 0), 0),
    lost: atts.filter((a) => a.answers.outcome === LOST).length,
    unpicked: contacts.filter((c) => c.status === "unpicked").length,
    pendingFollowUps: contacts.filter((c) => c.status === "open" && c.follow_up_date).length,
    overdueFollowUps: contacts.filter((c) => c.status === "open" && c.follow_up_date && c.follow_up_date < today).length,
    avgAttempts: contactsCalled.size ? Math.round((atts.length / contactsCalled.size) * 10) / 10 : null,
  };

  // Every list question (built in and Admin's own), with each choice's share and how often it ended in a win.
  // "Reason not picked up" is the Call Result of the calls not answered.
  const breakdowns: Breakdown[] = [];
  const count = (key: string, label: string, rows: Att[], values: string[]) => {
    const m = new Map<string, { count: number; won: number }>();
    for (const v of values) m.set(v, { count: 0, won: 0 });
    for (const a of rows) {
      const v = a.answers[key];
      if (v === null || v === undefined || v === "") continue;
      const e = m.get(String(v)) ?? { count: 0, won: 0 };
      e.count++;
      if (a.answers.outcome === WON) e.won++;
      m.set(String(v), e);
    }
    const total = [...m.values()].reduce((s, e) => s + e.count, 0);
    breakdowns.push({ key, label, total, rows: [...m].map(([value, e]) => ({ value, count: e.count, share: rate(e.count, total), won: e.won, winRate: rate(e.won, e.count) })) });
  };
  count("reason_not_picked", "Reason not picked up", atts.filter((a) => a.answers.call_result !== PICKED_UP).map((a) => ({ ...a, answers: { ...a.answers, reason_not_picked: a.answers.call_result } })), (cfg.fields.find((x) => x.key === "call_result")?.options ?? []).filter((o) => o !== PICKED_UP));
  for (const fd of cfg.fields) if (fd.type === "select") count(fd.key, fd.label, atts, fd.options ?? []);
  {
    const m = new Map<string, number>();
    for (const a of atts) m.set(a.registered_as, (m.get(a.registered_as) ?? 0) + 1);
    breakdowns.push({ key: "registered_as", label: "Registered as", total: atts.length, rows: [...m].map(([value, n]) => ({ value: value === "student" ? "Student" : "Parent", count: n, share: rate(n, atts.length), won: atts.filter((a) => a.registered_as === value && a.answers.outcome === WON).length, winRate: rate(atts.filter((a) => a.registered_as === value && a.answers.outcome === WON).length, n) })) });
  }

  // Results by day.
  const days = new Map<string, { date: string; calls: number; pickedUp: number; won: number; revenue: number }>();
  for (const a of atts) {
    const d = days.get(a.call_date) ?? { date: a.call_date, calls: 0, pickedUp: 0, won: 0, revenue: 0 };
    d.calls++;
    if (a.answers.call_result === PICKED_UP) d.pickedUp++;
    if (a.answers.outcome === WON) (d.won++, (d.revenue += Number(a.amount ?? 0)));
    days.set(a.call_date, d);
  }
  const trend = [...days.values()].sort((x, y) => x.date.localeCompare(y.date));

  // By agent.
  const agentIds = [...new Set([...atts.map((a) => a.agent_id), ...contacts.map((c) => c.assigned_to)].filter((x): x is string => !!x))];
  const names = new Map((await all<{ id: string; name: string }>(agentIds.length ? `SELECT id, name FROM users WHERE id IN (${agentIds.map(() => "?").join(",")})` : "SELECT id, name FROM users WHERE 1=0", ...agentIds)).map((u) => [u.id, u.name]));
  // A follow-up is done when the contact was called again on or after its date, or closed.
  const byContact = new Map<string, Att[]>();
  for (const a of atts) byContact.set(a.contact_id, [...(byContact.get(a.contact_id) ?? []), a]);
  const statsFor = (id: string | null, rows: Att[], cs: typeof contacts): AgentStats => {
    const pk = rows.filter((a) => a.answers.call_result === PICKED_UP);
    const wn = rows.filter((a) => a.answers.outcome === WON);
    const cset = new Set(rows.map((a) => a.contact_id));
    const fu = rows.filter((a) => a.answers.follow_up_date);
    const done = fu.filter((a) => {
      const later = (byContact.get(a.contact_id) ?? []).some((b) => b.attempt_no > a.attempt_no && b.call_date >= String(a.answers.follow_up_date).slice(0, 10));
      const closed = cs.find((c) => c.id === a.contact_id)?.status === "closed";
      return later || closed;
    });
    const notes = pk.map((a) => String(a.answers.notes ?? "").trim());
    return {
      agentId: id ?? "",
      name: id ? names.get(id) ?? "Former agent" : "Team",
      calls: rows.length,
      contacts: cset.size,
      pickedUp: pk.length,
      pickupRate: rate(pk.length, rows.length),
      won: wn.length,
      winRate: rate(wn.length, pk.length),
      revenue: wn.reduce((s, a) => s + Number(a.amount ?? 0), 0),
      avgAttempts: cset.size ? Math.round((rows.length / cset.size) * 10) / 10 : null,
      followUpsSet: fu.length,
      followUpsDone: done.length,
      followUpCompletion: rate(done.length, fu.length),
      overdue: cs.filter((c) => c.status === "open" && c.follow_up_date && c.follow_up_date < today).length,
      emptyNotes: rate(notes.filter((n) => !n).length, notes.length),
      avgNoteLength: notes.length ? Math.round(notes.reduce((s, n) => s + n.length, 0) / notes.length) : null,
      demoOffered: rate(pk.filter((a) => a.answers.demo_offered === "Yes").length, pk.filter((a) => a.answers.demo_offered).length),
      benefitsExplained: rate(pk.filter((a) => a.answers.benefits_explained === "Yes").length, pk.filter((a) => a.answers.benefits_explained).length),
    };
  };
  const agents = agentIds.map((id) => statsFor(id, atts.filter((a) => a.agent_id === id), contacts.filter((c) => c.assigned_to === id))).sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
  const team = statsFor(null, atts, contacts);
  // The team average per agent (counts), and the team's rates.
  const n = Math.max(1, agents.length);
  const teamAverage = { ...team, calls: Math.round(team.calls / n), contacts: Math.round(team.contacts / n), pickedUp: Math.round(team.pickedUp / n), won: Math.round((team.won / n) * 10) / 10, revenue: Math.round(team.revenue / n), overdue: Math.round((team.overdue / n) * 10) / 10, name: "Team average" };

  const insights = agentInsights(agents, team, atts, cfg.fields.find((x) => x.key === "reason_not_started")?.label ?? "Reason for Not Starting");
  const notes = noteThemes(atts);
  return { filters: f, kpis, breakdowns, trend, agents, team, teamAverage, insights, notes, aiHook: true };
}

// Where each agent does worse than the team (only with enough calls to judge).
function agentInsights(agents: AgentStats[], team: AgentStats, atts: Att[], reasonLabel: string): Insight[] {
  const out: Insight[] = [];
  const pct = (v: number | null) => (v === null ? "n/a" : `${v}%`);
  for (const a of agents) {
    const add = (severity: Insight["severity"], area: string, text: string) => out.push({ agentId: a.agentId, name: a.name, severity, area, text });
    if (a.calls >= 10 && a.pickupRate !== null && team.pickupRate !== null && a.pickupRate < team.pickupRate - 10)
      add(a.pickupRate < team.pickupRate - 20 ? "high" : "medium", "Pick-up", `Pick-up rate ${pct(a.pickupRate)} against the team's ${pct(team.pickupRate)}. Try other call times, and check the numbers on the Unpicked list.`);
    if (a.pickedUp >= 10 && a.winRate !== null && team.winRate !== null && a.winRate < team.winRate * 0.75)
      add(a.winRate < team.winRate * 0.5 ? "high" : "medium", "Closing", `Wins ${pct(a.winRate)} of answered calls against the team's ${pct(team.winRate)}.`);
    if (a.followUpsSet >= 5 && a.followUpCompletion !== null && team.followUpCompletion !== null && a.followUpCompletion < team.followUpCompletion - 15)
      add("medium", "Follow-ups", `Completes ${pct(a.followUpCompletion)} of follow-ups (team ${pct(team.followUpCompletion)}).`);
    if (a.overdue >= 5) add(a.overdue >= 15 ? "high" : "medium", "Follow-ups", `${a.overdue} follow-ups are overdue.`);
    if (a.pickedUp >= 10 && a.emptyNotes !== null && a.emptyNotes > 30) add("medium", "Notes", `${pct(a.emptyNotes)} of answered calls have no notes.`);
    else if (a.pickedUp >= 10 && a.avgNoteLength !== null && a.avgNoteLength < 20) add("medium", "Notes", `Notes are short (${a.avgNoteLength} characters on average); write what the parent said and the next step.`);
    if (a.pickedUp >= 10 && a.demoOffered !== null && team.demoOffered !== null && a.demoOffered < team.demoOffered - 20)
      add("medium", "Script", `Offers the free app preview (Step 5b) on ${pct(a.demoOffered)} of answered calls; the team does on ${pct(team.demoOffered)}.`);
    if (a.pickedUp >= 10 && a.benefitsExplained !== null && team.benefitsExplained !== null && a.benefitsExplained < team.benefitsExplained - 20)
      add("medium", "Script", `Explains the app's benefits (Step 4) on ${pct(a.benefitsExplained)} of answered calls; the team does on ${pct(team.benefitsExplained)}.`);
    if (a.contacts >= 10 && a.avgAttempts !== null && team.avgAttempts !== null && a.avgAttempts > team.avgAttempts * 1.5)
      add("medium", "Effort", `Needs ${a.avgAttempts} calls per contact (team ${team.avgAttempts}).`);
    // By reason for not starting: a reason where this agent wins clearly less often than the team.
    const mine = atts.filter((x) => x.agent_id === a.agentId && x.answers.reason_not_started);
    const reasons = [...new Set(mine.map((x) => String(x.answers.reason_not_started)))];
    for (const r of reasons) {
      const m = mine.filter((x) => x.answers.reason_not_started === r);
      const t = atts.filter((x) => x.answers.reason_not_started === r);
      if (m.length < 5 || t.length < 10) continue;
      const mr = rate(m.filter((x) => x.answers.outcome === WON).length, m.length)!;
      const tr = rate(t.filter((x) => x.answers.outcome === WON).length, t.length)!;
      if (mr < tr - 15) add("medium", reasonLabel, `When the reason is "${r}", wins ${mr}% against the team's ${tr}%.`);
    }
  }
  return out.sort((x, y) => (x.severity === y.severity ? x.name.localeCompare(y.name) : x.severity === "high" ? -1 : 1));
}

// Themes in the notes, by words in English and Amharic (works without the AI).
export const NOTE_THEMES: { key: string; label: string; words: RegExp }[] = [
  { key: "price", label: "Price / too expensive", words: /expens|price|cost|money|afford|discount|cheap|ዋጋ|ውድ|ብር|ገንዘብ|ቅናሽ/i },
  { key: "payment", label: "Payment process (telebirr, bank)", words: /telebirr|tele birr|cbe|bank|payment (fail|problem|issue)|could not pay|can'?t pay|transfer|ክፍያ|ባንክ|ቴሌብር/i },
  { key: "app", label: "App problems (install, login, navigation)", words: /\bapp\b|login|log in|password|install|download|update|navigation|error|crash|ፓስወርድ|አፕ|መተግበሪያ|ማውረድ/i },
  { key: "registration", label: "Student registration", words: /regist|sign ?up|account|ምዝገባ|መመዝገብ|አካውንት/i },
  { key: "internet", label: "Internet / data", words: /internet|data|network|wifi|wi-fi|connection|ኢንተርኔት|ኔትወርክ|ዳታ/i },
  { key: "time", label: "No time / busy", words: /busy|no time|later|tomorrow|work|travel|ስራ|ጊዜ|ነገ|በኋላ|ቢዚ/i },
  { key: "decide", label: "Will think / decide later", words: /think|decide|consult|discuss|husband|wife|ask (his|her|their)|ያስባሉ|አስባለሁ|እመካከራለሁ|እነጋገራለሁ/i },
  { key: "tutor", label: "Tutor / in-person preference", words: /tutor|in.?person|teacher at home|class|school (is|has)|ሞግዚት|አስጠኚ|ቲቶር/i },
  { key: "content", label: "Content (grade, subjects, language)", words: /grade|subject|curriculum|amharic|english|math|physics|chemistry|biology|ትምህርት|ክፍል/i },
  { key: "interested", label: "Interested / positive", words: /interest|will pay|agreed|happy|good|like|send (the )?link|ፈልገዋል|ደስ|እከፍላለሁ/i },
  { key: "callback", label: "Asked to call back", words: /call ?back|call again|call later|ደውሉ|መልሰው/i },
  { key: "not_interested", label: "Not interested", words: /not interested|no need|don'?t want|refus|stop calling|አይፈልጉም|አልፈልግም/i },
];

export function noteThemes(atts: { agent_id: string | null; agent_name?: string | null; answers: Record<string, unknown> }[]) {
  const notes = atts.map((a) => ({ agent: a.agent_id, text: String(a.answers.notes ?? "").trim() })).filter((n) => n.text);
  const themes = NOTE_THEMES.map((t) => {
    const hits = notes.filter((n) => t.words.test(n.text));
    return { key: t.key, label: t.label, count: hits.length, share: rate(hits.length, notes.length), examples: hits.slice(-3).map((h) => h.text.replace(/\+?\d[\d\s-]{7,}\d/g, "…").slice(0, 160)) };
  })
    .filter((t) => t.count)
    .sort((a, b) => b.count - a.count);
  const unmatched = notes.filter((n) => !NOTE_THEMES.some((t) => t.words.test(n.text))).length;
  return { total: notes.length, withNotes: rate(notes.length, atts.length), themes, unmatched };
}

// The AI hook: the notes (phone numbers removed, no names) and the app's own figures go to the AI Admin set up
// (Admin, Assistant, AI); without it, null and the page keeps the rule-based themes.
export async function notesWithAi(user: AppUser & { activeRole: string }, f: CallFilters, question?: string | null): Promise<string | null> {
  needDashboard(user);
  const atts = await filteredAttempts(f);
  const notes = atts
    .map((a) => ({ result: a.answers.call_result, outcome: a.answers.outcome, reason: a.answers.reason_not_started, lost: a.answers.reason_lost, note: String(a.answers.notes ?? "").replace(/\+?\d[\d\s-]{7,}\d/g, "…").trim().slice(0, 400) }))
    .filter((n) => n.note)
    .slice(-400);
  if (!notes.length) return null;
  const { askAnalysis } = await import("./assistant-ai");
  return askAnalysis(user as never, {
    task: "These are sales agents' notes from calls to parents of students who registered on the MySeed Academy learning app but have not started or paid. Notes may be in Amharic or English. Find the common themes and objections, how often each comes up, what seems to move parents to pay, and three concrete suggestions for the call script. Write in plain English with short headings and bullet points.",
    data: { themes: noteThemes(atts).themes.map(({ label, count }) => ({ label, count })), notes },
    question,
  });
}

// The calls as rows for Excel or CSV, in the workbook's Daily Parent Call Log columns (plus Admin's questions).
export async function callLogRows(user: AppUser, f: CallFilters = {}) {
  needDashboard(user);
  const cfg = await callConfig();
  const atts = await filteredAttempts(f);
  const cinfo = new Map<string, { parent_name: string | null; student_name: string | null; phone: string; registered_as: string; import_date: string; outcome: string | null }>();
  const ids = [...new Set(atts.map((a) => a.contact_id))];
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const r of await all<{ id: string; parent_name: string | null; student_name: string | null; phone: string; registered_as: string; import_date: string; outcome: string | null }>(
      `SELECT c.id, c.parent_name, c.student_name, c.phone, c.registered_as, b.import_date, c.outcome FROM call_contacts c JOIN call_batches b ON b.id = c.batch_id WHERE c.id IN (${part.map(() => "?").join(",")})`,
      ...part,
    ))
      cinfo.set(r.id, r);
  }
  const today = callToday();
  const custom = cfg.fields.filter((x) => !x.builtIn);
  return atts.map((a, i) => {
    const c = cinfo.get(a.contact_id);
    const v = (k: string) => a.answers[k] ?? "";
    const row: Record<string, string | number> = {
      "No.": i + 1,
      "Call Date": a.call_date,
      "Agent Name": a.agent_name ?? "",
      "Registered as": c?.registered_as === "student" ? "Student" : "Parent",
      "Parent Name": c?.parent_name ?? "",
      "Student Name": c?.student_name ?? "",
      "Phone Number": c?.phone ?? "",
      Attempt: a.attempt_no,
      "Call Result": v("call_result"),
      "Number of Children": v("children"),
      "Student Grade / Level": a.grade ?? "",
      "Where Did You Hear About Us?": v("heard_from"),
      "Step 3: Reason for Not Starting": v("reason_not_started"),
      "Step 4: App Benefits Explained?": v("benefits_explained"),
      "Step 5: Plan Offered": v("plan_offered"),
      "Step 5b: Free Demo / App Preview Offered?": v("demo_offered"),
      "Step 6: Let Me Finish It For You": v("finish_together"),
      "Plan Chosen": v("plan_chosen"),
      "Amount (ETB)": a.amount ?? "",
      "Call Outcome / Status": v("outcome"),
      "Reason Lost": v("reason_lost"),
      "Follow-up Date": v("follow_up_date"),
      "Follow-up Flag": followUpFlag(v("follow_up_date") as string, (c?.outcome ?? v("outcome")) as string, today),
      "Notes & Next Steps": v("notes"),
      "List date": c?.import_date ?? "",
    };
    for (const q of custom) row[q.label] = (a.answers[q.key] as string) ?? "";
    return row;
  });
}
