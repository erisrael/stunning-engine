// Chapa "paid elsewhere" and payment origin, rights given by group, and company templates.
//  - Noor app payments all carry the app's own email: strangers sharing it are not one person, and one of them paying
//    does not mark the others "paid elsewhere". Website donations are counted apart from Noor payments, and a
//    donation never counts as paying for Noor. A real person (same phone) who paid still counts.
//  - Access by group: a department's leads, a team, one person get rights (Correspondence, Tools hub) without a role.
//  - Company templates: Admin keeps them; everyone with the tool sees them, or only the chosen groups.
import { get, run, uid, closeDb, nowIso } from "../../src/server/db";
import { loadUser, permsFor } from "../../src/server/users";
import * as H from "../../src/server/chapa-hub";
import { groupKeysFor, saveAccessGrants, grantedCaps } from "../../src/server/access-groups";
import * as CT from "../../src/server/company-templates";
import { originOf, withNoorAppEmail } from "../../src/lib/chapa";
import { saveToolsAccess, toolsConfig, toolsFor } from "../../src/server/tools";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && extra !== undefined ? ` ${JSON.stringify(extra).slice(0, 600)}` : ""}`);
};
const by = async (email: string) => (await loadUser((await get<{ id: string }>("SELECT id FROM users WHERE email = ?", email))!.id))!;

async function main() {
  const admin = await by("admin@demo.local");

  // ---- Chapa -------------------------------------------------------------------------------------------------
  check("an email matching the Noor app's is from the Noor app", originOf("NoorStudent@Gmail.com", ["noorstudent@gmail.com"]) === "noor" && originOf("abebe@gmail.com", ["noorstudent@gmail.com"]) === "donation" && originOf(null, ["noorstudent@gmail.com"]) === "donation");
  check("noorstudent@gmail.com is always a Noor payment, even if Admin left it out", withNoorAppEmail(["other@x.com"]).includes("noorstudent@gmail.com") && originOf("noorstudent@gmail.com", withNoorAppEmail([])) === "noor");
  check("a * in the rule matches anything", originOf("x1@noor.app", ["*@noor.app"]) === "noor");
  const acct = uid();
  const t0 = new Date(Date.now() - 2 * 3600e3).toISOString();
  await run("INSERT INTO chapa_accounts (id, name, secret_key_enc, currency, mode, active, created_at, updated_at) VALUES (?, 'Subs', 'x', 'ETB', 'live', 1, ?, ?)", acct, t0, t0);
  const tx = (phone: string | null, email: string | null, status: string, name: string) =>
    run("INSERT INTO chapa_transactions (account_id, tx_ref, amount, currency, method, status, first_name, phone, email, created_at, updated_at) VALUES (?, ?, 500, 'ETB', 'telebirr', ?, ?, ?, ?, ?, ?)", acct, uid(), status, name, phone, email, t0, t0);
  // Five Noor payers, all with the app's email; only Aster paid.
  await tx("0911000001", "noorstudent@gmail.com", "success", "Aster");
  await tx("0911000002", "noorstudent@gmail.com", "failed", "Bekele");
  await tx("0911000003", "noorstudent@gmail.com", "failed", "Chaltu");
  await tx("0911000004", "noorstudent@gmail.com", "pending", "Dawit");
  // Elias failed on Noor, but donated on the website under the same phone.
  await tx("0911000005", "noorstudent@gmail.com", "failed", "Elias");
  await tx("0911000005", "elias@example.com", "success", "Elias");
  // Feven failed and later paid on Noor with the same phone: she has paid.
  await tx("0911000006", "noorstudent@gmail.com", "failed", "Feven");
  await tx("+251911000006", "noorstudent@gmail.com", "success", "Feven");
  // A donor with no phone.
  await tx(null, "donor@example.com", "success", "Genet");

  const list = await H.chapaCustomers(admin, { biz: acct });
  const one = (name: string, origin?: string) => list.filter((c) => c.name.startsWith(name) && (!origin || c.origin === origin));
  check("each Noor payer is a separate customer (the shared email does not join them)", ["Aster", "Bekele", "Chaltu", "Dawit"].every((n) => one(n, "noor").length === 1), list.map((c) => [c.name, c.origin, c.key]));
  check("nobody is marked paid elsewhere because a stranger with the same email paid", !one("Bekele")[0]?.dup?.paidElsewhere && !one("Chaltu")[0]?.dup?.paidElsewhere && !one("Dawit")[0]?.dup?.paidElsewhere, one("Bekele")[0]?.dup);
  check("Bekele, Chaltu and Dawit are on the call list", ["Bekele", "Chaltu", "Dawit"].every((n) => H.toCall(one(n)[0]!)));
  check("a website donation does not count as paying for Noor", one("Elias", "noor")[0]?.paidCount === 0 && !one("Elias", "noor")[0]?.dup?.paidElsewhere && H.toCall(one("Elias", "noor")[0]!), one("Elias"));
  check("the donation is listed apart, as a website donation", one("Elias", "donation")[0]?.paidCount === 1);
  check("the same phone paying on Noor is the same customer, paid", one("Feven").length === 1 && one("Feven")[0]!.paidCount === 1 && one("Feven")[0]!.tries === 2 && !H.toCall(one("Feven")[0]!), one("Feven"));
  check("a donor without a phone is a customer of the website", one("Genet", "donation").length === 1);
  const noorOnly = await H.chapaCustomers(admin, { biz: acct, origin: ["noor"] });
  check("the Noor filter shows only Noor payers", noorOnly.length > 0 && noorOnly.every((c) => c.origin === "noor"));
  const sum = H.chapaCustomerSummary(list);
  check("the summary splits Noor payers and website donors", sum.byOrigin.find((o) => o.origin === "donation")!.customers === 2 && sum.byOrigin.find((o) => o.origin === "noor")!.customers === 6, sum.byOrigin);
  const page = await H.chapaTxPage(admin, { biz: acct, origin: ["donation"] });
  check("transactions filter by origin", page.total === 2 && page.rows.every((r) => r.origin === "donation"), page.total);
  check("the transactions page shows the split by origin", (await H.chapaTxPage(admin, { biz: acct })).byOrigin.length === 2);
  const tries = await H.chapaCustomerTries(admin, acct, one("Elias", "noor")[0]!.key);
  check("a customer's tries are those of its origin only", tries.length === 1 && tries[0]!.origin === "noor", tries.map((t) => t.email));
  const rep = await H.chapaReport(admin, { biz: acct, refs: [page.rows[0]!.txRef] });
  check("an export can be limited to chosen payments", rep.report.totals.count === 1);

  // ---- Access by group ---------------------------------------------------------------------------------------
  const keys = groupKeysFor({ userId: "u1", roles: ["editing", "developer"], leads: ["editing"], positions: [{ department: "support", position: "lead" }] });
  check("groups come from roles, teams, leads and positions", ["user:u1", "team:editing", "lead:editing", "lead:*", "dept:dev", "dept:production", "dept:support", "dept:support:lead", "manager:*"].every((k) => keys.includes(k)) && !keys.includes("head:*"), keys);
  await saveAccessGrants(admin.id, [
    { group: "dept:dev", caps: ["corr.create", "users.manage"] },
    { group: "lead:editing", caps: ["corr.issue"] },
    { group: "nonsense", caps: ["corr.create"] },
  ]);
  check("a group cannot be made administrator, and unknown groups are dropped", !(await grantedCaps(["dept:dev"])).includes("users.manage" as never) && (await grantedCaps(["dept:dev"])).includes("corr.create"));
  const dev = await get<{ id: string }>("SELECT u.id FROM users u JOIN role_assignments r ON r.user_id = u.id WHERE r.role = 'developer' AND u.active = 1 LIMIT 1");
  if (dev) {
    const d = (await loadUser(dev.id))!;
    check("people in the department get the right without a role change", d.perms.includes("corr.create"), d.groups);
  }
  check("a team lead gets what was given to that team's leads", (await permsFor(["editing"], ["editing"], ["lead:editing"])).includes("corr.issue") && !(await permsFor(["editing"], [], ["team:editing"])).includes("corr.issue"));

  // Tools hub: an app given to a department reaches its people even when their role has no Tools hub.
  const cfg = await toolsConfig();
  await saveToolsAccess(admin, { enabled: true, apps: { ...cfg.apps, letters: { ...cfg.apps.letters, on: true, roles: ["admin"], groups: ["dept:dev"] } }, features: cfg.features });
  check("the Tools hub keeps the groups given an app", (await toolsConfig()).apps.letters.groups?.includes("dept:dev") === true);
  if (dev) check("a department given Letters gets Letters", (await toolsFor((await loadUser(dev.id))!)).apps.some((a) => a.key === "letters"));

  // ---- Company templates -------------------------------------------------------------------------------------
  const id = await CT.saveCompanyTemplate(admin, "hf", { title: "Green banner", data: { header: { left: "{company}", center: "", right: "" }, footer: { left: "", center: "", right: "" } }, isDefault: true });
  check("Admin adds a company header and footer", (await CT.listCompanyTemplates(admin, "hf")).some((t) => t.id === id && t.isDefault));
  check("it is the default", (await CT.defaultCompanyTemplate(admin, "hf"))?.id === id);
  await CT.saveCompanyTemplate(admin, "hf", { id, title: "Green banner 2", audience: ["dept:marketing"] });
  check("Admin renames it and chooses who sees it", (await CT.getCompanyTemplate(admin, "hf", id)).title === "Green banner 2");
  if (dev) {
    const d = (await loadUser(dev.id))!;
    check("people outside the chosen groups do not see it", !(await CT.listCompanyTemplates(d, "hf").catch(() => [])).some((t) => t.id === id));
    let refused = false;
    try {
      await CT.saveCompanyTemplate(d, "hf", { title: "Mine", data: {} });
    } catch {
      refused = true;
    }
    check("people without the right cannot add company templates", refused);
  }
  await CT.deleteCompanyTemplate(admin, "hf", id);
  check("Admin removes it", !(await CT.listCompanyTemplates(admin, "hf")).some((t) => t.id === id));
  void nowIso;
}

main()
  .catch((e) => {
    console.error(e);
    console.log("FAIL crashed");
    fail++;
  })
  .finally(async () => {
    await closeDb();
    console.log(`\n${pass} passed, ${fail} failed`);
    if (fail) process.exitCode = 1;
  });
