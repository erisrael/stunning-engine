// Which pages a person can open, by the same rules as the pages and the sidebar. The assistant uses it so it only
// lists, suggests and opens pages the person's role can reach.

import { can, type AppUser } from "./users";
import type { Capability } from "@/lib/domain";
import { PLACES } from "@/lib/assistant";

type Rule = { prefix: string; any?: Capability[]; check?: (u: AppUser) => Promise<boolean> | boolean };

// A department page: the department itself, and Configure, Team and Analyze by its rights.
const dept = (key: string, view?: string) => async (u: AppUser) => {
  const { workAccess } = await import("./dept-config");
  const a = await workAccess(u, key).catch(() => null);
  if (!a) return false;
  if (view === "configure") return a.rights.configure;
  if (view === "team" || view === "analyze") return a.rights.seeAll;
  if (view === "access") return (await import("./dept-access")).managesAccess(a, u);
  return true;
};

// Longest prefix first.
const RULES: Rule[] = [
  { prefix: "/legacy-cms", check: async u => (await Promise.all(u.roles.map(r => import("./legacy-cms").then(c=>c.allowedCategoriesForUser(r,u.id))))).some(a=>a.length>0) },
  // Chapa: Finance, Admin, or a person Admin gave Chapa (Admin, Chapa access).
  { prefix: "/finance/chapa", check: async (u) => ["finance.access", "finance.view", "users.manage"].some((c) => can(u, c as Capability)) || (await (await import("./chapa-access")).hasChapaGrant(u)) },
  { prefix: "/admin/data", any: ["data.manage"] },
  { prefix: "/admin", any: ["users.manage", "data.manage"] },
  { prefix: "/audit", any: ["users.manage"] },
  { prefix: "/settings", any: ["settings.manage"] },
  { prefix: "/hr", any: ["hr.access"] },
  { prefix: "/finance", any: ["finance.access", "finance.view", "finance.payroll", "finance.owner_approve"] },
  { prefix: "/company", any: ["company.view"] },
  { prefix: "/present", any: ["company.view"] },
  { prefix: "/owners", any: ["owners.view"] },
  { prefix: "/reports", any: ["reports.view"] },
  { prefix: "/coverage", any: ["nav.coverage"] },
  { prefix: "/overview", any: ["nav.overview"] },
  { prefix: "/my-work", check: () => true },
  { prefix: "/handovers/settings", any: ["settings.manage", "users.manage"] },
  { prefix: "/handovers", any: ["nav.handovers"] },
  { prefix: "/calendar", any: ["nav.calendar"] },
  { prefix: "/import-export", any: ["import.run"] },
  { prefix: "/assign", any: ["assign.bulk"] },
  { prefix: "/checklists", any: ["checklists.manage"] },
  { prefix: "/content", any: ["nav.list"] },
  { prefix: "/pipeline", any: ["nav.board"] },
  { prefix: "/sheet", any: ["nav.sheet"] },
  { prefix: "/items/new", any: ["items.create"] },
  { prefix: "/questions", any: ["nav.questions"] },
  { prefix: "/email", any: ["email.send"] },
  { prefix: "/team", any: ["nav.team", "team.view"] },
  { prefix: "/strategy", any: ["perf.library", "perf.view_company", "users.manage", "owners.view"] },
  { prefix: "/sessions", check: async (u) => can(u, "team.view") || u.roles.includes("recording") || (await (await import("./sessions")).canPlanSessions(u)) },
  { prefix: "/curriculum", check: async (u) => (await (await import("./curriculum-fix")).curriculumRights(u)).rename || (await import("./editorial")).assignableStages(u).length > 0 },
  { prefix: "/legacy", check: async (u) => {
    const { canUseLegacy, legacyConfig } = await import("./legacy");
    return canUseLegacy(u) && ((await legacyConfig()).on || can(u, "settings.manage") || can(u, "users.manage"));
  } },
  { prefix: "/support", check: async (u) => !!(await (await import("./support-desk")).supportNav(u)) },
  { prefix: "/call-records", check: async (u) => (await import("./call-records")).canOpenCallRecords(u) },
  { prefix: "/dev", check: dept("dev") },
  { prefix: "/marketing", check: dept("marketing") },
  { prefix: "/sales", check: dept("sales") },
  { prefix: "/operations/people", check: async (u) => (await (await import("./people-ops")).peopleOpsAccess(u)).allowed },
  { prefix: "/operations", check: dept("operations") },
  { prefix: "/correspondence/setup", check: async (u) => { const c = await import("./corr/core"); return c.corrCan(u, "admin") || c.corrCan(u, "audit"); } },
  { prefix: "/correspondence", check: async (u) => (await import("./corr/core")).hasCorrespondence(u) },
  { prefix: "/tools", check: async (u) => (await (await import("./tools")).toolsFor(u)).apps.length > 0 },
  { prefix: "/studio", check: (u) => can(u, "studio.access") || can(u, "owners.view") },
  { prefix: "/kiosk", any: ["attendance.manage", "attendance.capture"] },
  { prefix: "/teachers", check: (u) => ["items.plan", "hr.access", "finance.access", "team.view", "presenters.view", "presenters.register", "presenters.assign"].some((c) => can(u, c as Capability)) },
  { prefix: "/presenters", check: (u) => ["items.plan", "hr.access", "finance.access", "team.view"].some((c) => can(u, c as Capability)) },
  { prefix: "/recognition", check: async () => (await (await import("./recognition")).recognitionConfig()).enabled },
];

export async function canOpenPath(u: AppUser, href: string): Promise<boolean> {
  const path = href.split(/[?#]/)[0]!;
  if(path === "/admin" && new URLSearchParams(href.split("?")[1] ?? "").get("tab") !== "data") return can(u,"users.manage");
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  // Parent calls: whoever has one of its rights (Operations and the COO need not be in Sales).
  if (path === "/sales/calls") return (["salescalls.log", "salescalls.manage", "salescalls.dashboard", "salescalls.setup"] as Capability[]).some((c) => can(u, c));
  const d = path.match(/^\/d\/([a-z0-9-]+)(?:\/(\w+))?/) ?? path.match(/^\/(dev|marketing|sales)(?:\/(\w+))?$/) ?? (path.startsWith("/operations/people") ? null : path.match(/^\/(operations)(?:\/(\w+))?$/));
  if (d) return dept(d[1]!, d[2])(u);
  // Support's lead tabs (phone menu, queues, setup…) are for support leads and Admin; agents get the desk.
  if (path === "/support") {
    const tab = new URLSearchParams(href.split("?")[1] ?? "").get("tab");
    if (tab && ["ivr", "queues", "board", "monitor", "help", "content", "telegram", "bots", "apps", "systems", "config", "settings"].includes(tab))
      return can(u, "users.manage") || can(u, "support.lead") || (tab === "ivr" && can(u, "support.ivr")) || (tab === "queues" && can(u, "support.queues")) || (tab === "content" && can(u, "support.content"));
  }
  const rule = RULES.filter((r) => path === r.prefix || path.startsWith(`${r.prefix}/`)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!rule) return true;
  if (rule.any && rule.any.some((c) => can(u, c))) return true;
  if (rule.check) return !!(await rule.check(u));
  return false;
}

// The assistant's page list, for this person: the places they can open ({home} filled in, or left out).
export async function placesFor(u: AppUser, home: string | null) {
  const out: { name: string; href: string }[] = [];
  for (const p of PLACES) {
    if (p.href.includes("{home}") && !home) continue;
    const href = p.href.replace("{home}", home ?? "");
    if (await canOpenPath(u, href)) out.push({ name: p.name, href });
  }
  return out;
}
