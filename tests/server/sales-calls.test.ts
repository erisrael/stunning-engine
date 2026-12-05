// Daily Parent Call Tracker: import checks (student, parent and mixed lists), sharing a list between agents
// (evenly, by counts, by hand), moving and sending back contacts with their log, logging calls against Admin's
// form, the Unpicked list, the dashboard, and who may do what.
import { all, get, closeDb } from "../../src/server/db";
import { loadUser } from "../../src/server/users";
import { upsertAccount } from "../../src/server/workspace-data";
import * as sc from "../../src/server/sales-calls";
import { DEFAULT_CALL_CONFIG, distributeEvenly, distributeByCounts, followUpFlag, cleanCallConfig } from "../../src/lib/sales-calls";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && extra !== undefined ? ` ${JSON.stringify(extra).slice(0, 500)}` : ""}`);
};
const throws = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const tally = (m: Map<string, string>) => [...m.values()].reduce<Record<string, number>>((o, v) => ((o[v] = (o[v] ?? 0) + 1), o), {});

async function main() {
  const admin = (await loadUser((await get<{ id: string }>("SELECT id FROM users WHERE email = 'admin@demo.local'"))!.id))!;
  const mk = async (key: string, roles: string[]) => (await loadUser((await upsertAccount({ name: key, email: `${key}@calls.local`, title: "Staff", roles: roles as never, password: "Parent-Calls-2026!", mustChangePassword: false })).id))!;
  const ops = await mk("Ops Selam", ["operations"]);
  const a1 = await mk("Agent Helina", ["sales"]);
  const a2 = await mk("Agent Melaku", ["sales"]);
  const a3 = await mk("Agent Aklesia", ["sales"]);
  const coo = await mk("COO Dawit", ["coo"]);
  const dev = await mk("Dev Abel", ["developer"]);

  // ---------------------------------------------------------------- permissions (defaults and the v21 upgrade)
  check("sales agents may log calls", a1.perms.includes("salescalls.log") && !a1.perms.includes("salescalls.manage"));
  check("Operations may import and assign, not log", ops.perms.includes("salescalls.manage") && !ops.perms.includes("salescalls.log"));
  check(
    "the COO has the dashboard, import and assign, and the form setup, not logging",
    ["dashboard", "manage", "setup"].every((k) => coo.perms.includes(`salescalls.${k}` as never)) && !coo.perms.includes("salescalls.log"),
  );
  {
    const { getPermissionMatrix } = await import("../../src/server/settings");
    const m = await getPermissionMatrix();
    const missing = [...m.operations!, ...m.owner!].filter((c) => !m.coo!.includes(c));
    check("the COO has every right of Operations and Owner (v22)", missing.length === 0, missing);
  }
  check("Admin has all four", ["log", "manage", "dashboard", "setup"].every((k) => admin.perms.includes(`salescalls.${k}` as never)));
  const table0 = { headings: ["Parent Name", "Phone Number"], rows: [["Abebe", "0911000001"]] };
  check("an agent cannot import", !!(await throws(() => sc.previewImport(a1, table0, { listKind: "parent" }))));
  check("the COO may preview an import", !(await throws(() => sc.previewImport(coo, table0, { listKind: "parent" }))));
  check("someone else cannot import", !!(await throws(() => sc.previewImport(dev, table0, { listKind: "parent" }))));
  check("an agent cannot open the dashboard", !!(await throws(() => sc.callDashboard(a1, {}))));
  check("someone else has no call list", !!(await throws(() => sc.myCalls(dev, {}))));
  check("only Admin (Set up) changes the form", !!(await throws(() => sc.saveCallConfig(ops, {}))) && !!(await throws(() => sc.saveCallConfig(a1, {}))));

  // ---------------------------------------------------------------- import checks
  const mixed = {
    headings: ["Registered as", "Student Name", "Parent Name", "Phone Number", "Phone Number 2", "Student Grade / Level", "Number of Children", "School"],
    rows: [
      ["Parent", "Abel", "Alemayehu Tadesse", "0911223344", "", "Grade 8", "2", "Bole Primary"], // 2: ok
      ["Student", "Sara Kebede", "", "+251 922 334 455", "", "9", "", ""], // 3: ok, grade "9" -> Grade 9
      ["Parent", "", "Hirut", "12345", "", "", "", ""], // 4: bad phone
      ["", "Liya", "Mulu", "0933445566", "", "", "", ""], // 5: Registered as empty
      ["Student", "Abel's sister Ruth", "", "0911-22-33-44", "", "Grade 6", "", ""], // 6: same phone as row 2 -> merged
      ["Parent", "Yonas", "", "0944556677", "", "", "", ""], // 7: parent without a parent name
      ["Teacher", "X", "Y", "0955667788", "", "", "", ""], // 8: Registered as not Parent/Student
      ["Parent", "", "Tigist", "0966778899", "abc", "Grade 15", "many", ""], // 9: ok with warnings
    ],
  };
  const pv = await sc.previewImport(ops, mixed, { listKind: "mixed" });
  const at = (row: number) => pv.rows.find((r) => r.row === row)!;
  check("valid parent row is created", at(2).action === "create" && at(2).registeredAs === "parent", at(2));
  check("student row: phone in +251 form is accepted and written 09…", at(3).action === "create" && at(3).phone === "0922334455" && at(3).grade === "Grade 9", at(3));
  check("a bad phone is an error", at(4).action === "error" && at(4).errors.some((e) => /Ethiopian mobile/.test(e)));
  check("a mixed list needs Registered as on every row", at(5).action === "error" && at(5).errors.some((e) => /Registered as/.test(e)));
  check("Registered as must be Parent or Student", at(8).action === "error");
  check("a parent needs a parent name", at(7).action === "error" && at(7).errors.some((e) => /Parent Name/.test(e)));
  check("the same phone twice is merged into the first row", at(6).action === "merge" && at(6).mergedInto === 2 && /Ruth/.test(at(2).studentName ?? "") && /Grade 6/.test(at(2).grade ?? ""), at(2));
  check("warnings do not stop a row (bad second phone, grade, children)", at(9).action === "create" && at(9).warnings.length === 3 && at(9).phoneAlt === null && at(9).children === null, at(9));
  check("columns that are not ours are kept", at(2).extra.School === "Bole Primary");
  check("counts add up", pv.counts.total === 8 && pv.counts.create === 3 && pv.counts.merge === 1 && pv.counts.error === 4, pv.counts);
  check("a mixed list without Registered as is refused", !!(await throws(() => sc.previewImport(ops, { headings: ["Parent Name", "Phone Number"], rows: [] }, { listKind: "mixed" }))));
  check("a list without a phone column is refused", !!(await throws(() => sc.previewImport(ops, { headings: ["Parent Name"], rows: [] }, { listKind: "parent" }))));
  check("a student list needs student names", (await sc.previewImport(ops, { headings: ["Parent Name", "Phone Number"], rows: [["Mom", "0911000009"]] }, { listKind: "student" })).rows[0].action === "error");

  const c1 = await sc.commitImport(ops, mixed, { listKind: "mixed", fileName: "cms-export.xlsx" });
  check("import saves only the good rows, as a batch with today's date", c1.created === 3 && !!(await get("SELECT 1 AS x FROM call_batches WHERE id = ? AND import_date = ? AND created_count = 3", c1.batchId, sc.callToday())), c1);
  const again = await sc.previewImport(ops, mixed, { listKind: "mixed" });
  check("a phone already on a list is skipped next time", again.rows.find((r) => r.row === 2)!.action === "skip" && again.counts.create === 0, again.counts);
  check("…unless Operations includes them", (await sc.previewImport(ops, mixed, { listKind: "mixed", includeOpen: true })).counts.create === 3);

  // Files: the template comes back with its headings; a CSV is read; a title above the heading row is skipped.
  const tpl = await sc.importTemplate("mixed");
  const back = await sc.readImportFile({ name: "t.xlsx", base64: tpl.toString("base64") });
  check("the mixed template has Registered as and the tracker's columns", back.headings[0] === "Registered as" && back.headings.includes("Phone Number") && back.rows.length === 1, back.headings);
  const csv = "My Seed export\n\nParent Name,Phone Number,Grade\nKebede,0977000001,Grade 7\n";
  const t2 = await sc.readImportFile({ name: "x.csv", base64: Buffer.from(csv).toString("base64") });
  check("a CSV with a title line is read from its heading row", t2.headings.join("|") === "Parent Name|Phone Number|Grade" && t2.rows.length === 1, t2);

  // ---------------------------------------------------------------- sharing between agents
  check("even split, remainder one each in order", JSON.stringify(tally(distributeEvenly(["1", "2", "3", "4", "5", "6", "7"], ["x", "y", "z"]))) === JSON.stringify({ x: 3, y: 2, z: 2 }));
  check("even split gives the remainder to the lightest load", tally(distributeEvenly(["1", "2", "3", "4", "5", "6", "7"], ["x", "y", "z"], { x: 9, y: 0, z: 4 }, true)).y === 3);
  check("round-robin spreads each agent across the list", [...distributeEvenly(["1", "2", "3", "4"], ["x", "y"]).values()].join("") === "xyxy");
  check("by counts, beyond the total stays free", distributeByCounts(["1", "2", "3"], { x: 2, y: 5 }).size === 3 && tally(distributeByCounts(["1", "2", "3"], { x: 2, y: 5 })).y === 1);

  const ten = { headings: ["Parent Name", "Phone Number"], rows: Array.from({ length: 10 }, (_, i) => [`Parent ${i}`, `09110000${String(i).padStart(2, "0")}`]) };
  const b2 = await sc.commitImport(ops, ten, { listKind: "parent" });
  check("only agents receive contacts", !!(await throws(() => sc.assignBatch(ops, b2.batchId, { mode: "auto", agentIds: [dev.id] }))));
  check("manual numbers cannot exceed the list", !!(await throws(() => sc.assignBatch(ops, b2.batchId, { mode: "manual", counts: { [a1.id]: 8, [a2.id]: 8 } }))));
  const m1 = await sc.assignBatch(ops, b2.batchId, { mode: "manual", counts: { [a1.id]: 2 } });
  check("manual: 2 to Helina, 8 still waiting", m1.assigned === 2 && m1.waiting === 8, m1);
  const m2 = await sc.assignBatch(ops, b2.batchId, { mode: "auto", agentIds: [a1.id, a2.id, a3.id] });
  const load = await all<{ assigned_to: string; n: number }>("SELECT assigned_to, COUNT(*) AS n FROM call_contacts WHERE batch_id = ? GROUP BY assigned_to", b2.batchId);
  const per = Object.fromEntries(load.map((l) => [l.assigned_to, Number(l.n)]));
  check("auto shares the remaining 8 evenly (3, 3, 2 + Helina's 2)", m2.assigned === 8 && per[a1.id] + per[a2.id] + per[a3.id] === 10 && Math.max(per[a2.id], per[a3.id]) - Math.min(per[a2.id], per[a3.id]) <= 1, per);
  check("each assignment is logged", Number((await get<{ n: number }>("SELECT COUNT(*) AS n FROM call_moves WHERE batch_id = ? AND kind = 'assign'", b2.batchId))!.n) === 10);
  const agents = await sc.callAgents();
  check("agents' loads are shown", agents.find((a) => a.id === a1.id)?.open === per[a1.id] && !agents.some((a) => a.id === ops.id));

  // Helina is absent: her uncalled contacts go to the other two.
  const mv = await sc.reassignContacts(ops, { fromAgentId: a1.id, toAgentIds: [a2.id, a3.id], onlyNotCalled: true, reason: "Helina absent" });
  check("rebalancing moves an absent agent's contacts", mv.moved === per[a1.id] && Number((await get<{ n: number }>("SELECT COUNT(*) AS n FROM call_contacts WHERE assigned_to = ? AND batch_id = ?", a1.id, b2.batchId))!.n) === 0);
  const log = await sc.moveLog(ops, {});
  check("the move log says who moved what, from whom, to whom and why", log.some((l) => l.kind === "reassign" && l.from_name === a1.name && l.reason === "Helina absent" && l.actor_name === ops.name));
  check("agents cannot move contacts", !!(await throws(() => sc.reassignContacts(a2, { fromAgentId: a3.id, toAgentIds: [a2.id] }))));

  // ---------------------------------------------------------------- calls
  const mine = await sc.myCalls(a2, { scope: "today" });
  check("Today's list holds the contacts imported today", mine.length > 0 && mine.every((c) => c.agentId === a2.id), mine.length);
  const target = mine[0];
  check("another agent cannot log on it", !!(await throws(() => sc.logCall(a3, target.id, { answers: { call_result: "No Answer", outcome: "No Contact" } }))));
  check("Operations cannot log calls", !!(await throws(() => sc.logCall(ops, target.id, { answers: { call_result: "No Answer", outcome: "No Contact" } }))));
  check("required questions are required", /Call Outcome/.test((await throws(() => sc.logCall(a2, target.id, { answers: { call_result: "No Answer" } }))) ?? ""));
  check("answers must be among the choices", /not one of the choices/.test((await throws(() => sc.logCall(a2, target.id, { answers: { call_result: "Maybe", outcome: "No Contact" } }))) ?? ""));
  const r1 = await sc.logCall(a2, target.id, { answers: { call_result: "No Answer", outcome: "No Contact", heard_from: "TikTok" }, layout: "wizard" });
  check("not picked up: the contact goes to the Unpicked list", r1.status === "unpicked");
  const a1row = await get<{ heard_from: string | null; layout: string }>("SELECT heard_from, layout FROM call_attempts WHERE id = ?", r1.id);
  check("questions not asked (they follow Answered) are not saved", a1row?.heard_from === null && a1row?.layout === "wizard", a1row);
  check("an unpicked contact cannot be called until Operations sends it back", /Unpicked/.test((await throws(() => sc.logCall(a2, target.id, { answers: { call_result: "Answered", outcome: "Follow-up Required" } }))) ?? ""));
  const up = await sc.unpickedList(ops, {});
  check("Operations sees it on the Unpicked list with its count", up.some((c) => c.id === target.id && c.attempts === 1));
  check("agents cannot open the Unpicked list for everyone", !!(await throws(() => sc.unpickedList(a2, {}))));
  await sc.sendBack(ops, { contactIds: [target.id], to: "same", reason: "Try evening" });
  const back1 = await get<{ status: string; recalls: number; attempts: number }>("SELECT status, recalls, attempts FROM call_contacts WHERE id = ?", target.id);
  check("sent back: open again, counted", back1?.status === "open" && back1.recalls === 1 && back1.attempts === 1, back1);
  check("…and logged as a send-back", (await sc.moveLog(ops, { contactId: target.id })).some((m) => m.kind === "recall" && m.reason === "Try evening"));
  const r2 = await sc.logCall(a2, target.id, {
    answers: { call_result: "Answered", children: "2", grade: "Grade 8", heard_from: "TikTok", reason_not_started: "Payment / Price Query", benefits_explained: "Yes", plan_offered: "1 Year", demo_offered: "Yes", finish_together: "Completed Together", plan_chosen: "1 Year", outcome: "Closed - Won", reason_lost: "Too Expensive", notes: "Price was the question; paid with telebirr while on the call." },
  });
  check("won: closed, amount from the plan (1 Year = 3,360 ETB)", r2.status === "closed" && r2.amount === 3360, r2);
  const a2row = await get<{ attempt_no: number; reason_lost: string | null; children: number }>("SELECT attempt_no, reason_lost, children FROM call_attempts WHERE id = ?", r2.id);
  check("second attempt numbered, Reason Lost only for Closed - Lost", a2row?.attempt_no === 2 && a2row.reason_lost === null && Number(a2row.children) === 2, a2row);
  check("a closed contact stays closed", /closed/.test((await throws(() => sc.logCall(a2, target.id, { answers: { call_result: "Answered", outcome: "Closed - Won" } }))) ?? ""));
  const det = await sc.contactDetail(a2, target.id);
  check("the contact shows every attempt with its time", det.attempts.length === 2 && det.contact.status === "closed" && det.attempts.every((x) => !!x.calledAt));
  check("another agent cannot open it", !!(await throws(() => sc.contactDetail(a3, target.id))));

  // A follow-up stays with the agent.
  const other = (await sc.myCalls(a3, { scope: "open" }))[0];
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const r3 = await sc.logCall(a3, other.id, { answers: { call_result: "Answered", outcome: "Follow-up Required", follow_up_date: tomorrow, notes: "Will think, too expensive for now" } });
  check("an open outcome stays on the agent's list with its follow-up", r3.status === "open" && (await sc.myCalls(a3, { scope: "followups" })).some((c) => c.id === other.id && c.followUpFlag === "Upcoming"));
  check("follow-up flag: closed outcomes are Done", followUpFlag("2026-01-01", "Closed - Lost", "2026-12-04") === "Done" && followUpFlag("2026-01-01", null, "2026-12-04") === "OVERDUE");

  // ---------------------------------------------------------------- dashboard
  const d = await sc.callDashboard(coo, { batchId: b2.batchId });
  check("KPIs: calls, picked up, won, revenue", d.kpis.calls === 3 && d.kpis.pickedUp === 2 && d.kpis.won === 1 && d.kpis.revenue === 3360 && d.kpis.pickupRate === 66.7, d.kpis);
  check("KPIs: assigned, pending follow-ups, interest", d.kpis.assigned === 10 && d.kpis.pendingFollowUps === 1 && d.kpis.interestRate === 100, d.kpis);
  const bd = (k: string) => d.breakdowns.find((b) => b.key === k)!;
  check("reason not picked up is broken down", bd("reason_not_picked").rows.find((r) => r.value === "No Answer")?.count === 1);
  check("every list question is broken down (lead source with win rate)", bd("heard_from").rows.find((r) => r.value === "TikTok")?.winRate === 100 && !!bd("reason_lost") && !!bd("finish_together") && !!bd("registered_as"));
  check("per agent, with the team", d.agents.find((a) => a.agentId === a2.id)?.won === 1 && d.team.calls === 3 && d.teamAverage.name === "Team average");
  check("notes themes are found without the AI", d.notes.themes.some((t) => t.key === "price" && t.count === 2) && d.notes.themes.some((t) => t.key === "payment"), d.notes.themes);
  check("filters by agent", (await sc.callDashboard(coo, { agentId: a3.id })).kpis.calls === 1);
  const rows = await sc.callLogRows(coo, { batchId: b2.batchId });
  check("export rows use the workbook's columns", rows.length === 3 && "Step 5b: Free Demo / App Preview Offered?" in rows[0] && rows.some((r) => r["Amount (ETB)"] === 3360 && r["Agent Name"] === a2.name));

  // ---------------------------------------------------------------- the form (Admin)
  const cfg = await sc.saveCallConfig(admin, {
    ...DEFAULT_CALL_CONFIG,
    layouts: ["form", "wizard"],
    defaultLayout: "wizard",
    fields: [...DEFAULT_CALL_CONFIG.fields.map((f) => (f.key === "children" ? { ...f, visible: false } : f.key === "outcome" ? { ...f, visible: false, required: false } : f)), { key: "device", label: "Phone type", type: "select", options: ["Android", "iPhone"], required: false, visible: true }],
  });
  check("Admin's questions are kept; the outcome cannot be hidden", cfg.fields.some((f) => f.key === "device" && !f.builtIn) && cfg.fields.find((f) => f.key === "outcome")!.visible && !cfg.fields.find((f) => f.key === "children")!.visible);
  check("agents start with Admin's default layout", (await sc.myCallLayout(a3)) === "wizard");
  check("agents may choose another allowed layout", (await sc.setMyCallLayout(a3, "form")) === "form" && (await sc.myCallLayout(a3)) === "form");
  check("…but not one Admin turned off", !!(await throws(() => sc.setMyCallLayout(a3, "sheet"))));
  const r4 = await sc.logCall(a3, other.id, { answers: { call_result: "Answered", outcome: "Closed - Lost", reason_lost: "Not Interested", device: "Android", children: 3 } });
  const a4 = await get<{ answers: string; children: number | null }>("SELECT answers, children FROM call_attempts WHERE id = ?", r4.id);
  check("Admin's own question is saved; hidden ones are not", JSON.parse(a4!.answers).device === "Android" && a4!.children === null, a4);
  check("Admin's question shows in the dashboard", (await sc.callDashboard(admin, {})).breakdowns.some((b) => b.key === "device" && b.rows.find((r) => r.value === "Android")?.count === 1));
  check("a malformed form falls back to the workbook", cleanCallConfig({ fields: "x", layouts: ["nope"] }).fields.length === DEFAULT_CALL_CONFIG.fields.length && cleanCallConfig({}).layouts.length === 3);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    console.log("FAIL crashed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
