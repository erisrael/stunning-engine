// Access by group: Admin gives rights (any capability of Roles & permissions, such as the Tools hub, Correspondence,
// approving, exporting) to a group of people instead of a role. A group is
//   user:<id>                 one person
//   role:<role>               everyone with a role
//   team:<stage>              a production team (recording, editing, uploading, publication)
//   lead:<stage> | lead:*     that team's leads, or every team lead
//   dept:<key>                everyone in a department (its roles, or a position there)
//   dept:<key>:head|lead      a department's heads, or its leads
//   head:* | manager:*        every department head, or every head and lead
// The grants are added to each person's permissions when they sign in (and when they switch role), so every page and
// every check follows them. Tool apps, letter templates and other lists use the same groups for "who gets it".

import { all, get, nowIso, run } from "./db";
import { DEPARTMENTS, DEPARTMENT_LABELS, DEPARTMENT_ROLES, STAGES, STAGE_LABELS, CAPABILITIES, roleLabel, type Capability, type Department, type Role, type Stage } from "@/lib/domain";

export type Grant = { group: string; caps: Capability[]; note?: string };
export type PositionRow = { department: string; position: string };

const GROUP = /^(user:[\w-]{3,80}|role:[a-z][a-z0-9_]{1,39}|team:[a-z]+|lead:([a-z]+|\*)|dept:[a-z][a-z0-9-]{1,23}(:(head|lead))?|head:\*|manager:\*)$/;
export const validGroup = (g: unknown): g is string => typeof g === "string" && GROUP.test(g);
// Rights a group can never be given (only a role can make someone an administrator).
const NEVER: Capability[] = ["users.manage"];
const KNOWN = new Set<string>(CAPABILITIES.map((c) => c.key));

// The groups a person is in, from their roles, led teams and department positions.
export function groupKeysFor(p: { userId: string; roles: Role[] | string[]; leads: Stage[] | string[]; positions: PositionRow[] }) {
  const out = new Set<string>([`user:${p.userId}`]);
  for (const r of p.roles) {
    out.add(`role:${r}`);
    if ((STAGES as readonly string[]).includes(r)) out.add(`team:${r}`);
  }
  for (const st of p.leads) out.add(`lead:${st}`), out.add("lead:*");
  for (const d of DEPARTMENTS) if (DEPARTMENT_ROLES[d].some((r) => (p.roles as string[]).includes(r))) out.add(`dept:${d}`);
  for (const pos of p.positions) {
    out.add(`dept:${pos.department}`);
    if (pos.position === "head" || pos.position === "lead") {
      out.add(`dept:${pos.department}:${pos.position}`);
      out.add("manager:*");
      if (pos.position === "head") out.add("head:*");
    }
  }
  return [...out];
}

// The grants, read often (every request's permissions), so cached for a few seconds.
let cache: { at: number; value: Promise<Grant[]> } | null = null;
export function accessGrants(): Promise<Grant[]> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  const value = (async () => {
    const row = await get<{ value: string }>("SELECT value FROM settings WHERE key = 'cfg.access_groups'");
    try {
      return cleanGrants((JSON.parse(row?.value ?? "{}") as { grants?: unknown }).grants);
    } catch {
      return [];
    }
  })();
  cache = { at: Date.now(), value };
  value.catch(() => (cache = null));
  return value;
}

export function cleanGrants(v: unknown): Grant[] {
  return (Array.isArray(v) ? v : [])
    .map((g) => g as Partial<Grant>)
    .filter((g) => validGroup(g.group))
    .map((g) => ({ group: g.group!, caps: [...new Set((Array.isArray(g.caps) ? g.caps : []).filter((c): c is Capability => KNOWN.has(String(c)) && !NEVER.includes(c as Capability)))], note: g.note ? String(g.note).slice(0, 200) : undefined }))
    .filter((g) => g.caps.length)
    .slice(0, 500);
}

export async function grantedCaps(groups: string[]): Promise<Capability[]> {
  const mine = new Set(groups);
  const out = new Set<Capability>();
  for (const g of await accessGrants()) if (mine.has(g.group)) for (const c of g.caps) out.add(c);
  return [...out];
}

export async function saveAccessGrants(actorId: string, grants: unknown) {
  const clean = cleanGrants(grants);
  await run(
    "INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('cfg.access_groups', ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
    JSON.stringify({ grants: clean }),
    nowIso(),
    actorId,
  );
  cache = null;
  return clean;
}

export async function positionsFor(ids: string[]) {
  if (!ids.length) return [] as (PositionRow & { user_id: string })[];
  return all<PositionRow & { user_id: string }>(`SELECT user_id, department, position FROM department_positions WHERE user_id IN (${ids.map(() => "?").join(",")})`, ...ids);
}

// Every group Admin can choose, with a readable name, for the pickers.
export type GroupOption = { key: string; label: string; kind: "person" | "role" | "team" | "lead" | "department" | "position" | "everyone" };
export async function groupCatalog(): Promise<GroupOption[]> {
  const [people, depts, roles] = await Promise.all([
    all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 ORDER BY name"),
    all<{ key: string; title: string }>("SELECT key, title FROM departments WHERE archived = 0 ORDER BY sort, title"),
    all<{ role: string }>("SELECT DISTINCT role FROM role_assignments ORDER BY role"),
  ]);
  const deptList = [...DEPARTMENTS.map((d) => ({ key: d as string, title: DEPARTMENT_LABELS[d as Department] })), ...depts];
  return [
    { key: "lead:*", label: "Every team lead", kind: "lead" },
    { key: "manager:*", label: "Every department head and lead", kind: "position" },
    { key: "head:*", label: "Every department head", kind: "position" },
    ...deptList.flatMap((d) => [
      { key: `dept:${d.key}`, label: `${d.title}: everyone`, kind: "department" as const },
      { key: `dept:${d.key}:head`, label: `${d.title}: heads`, kind: "position" as const },
      { key: `dept:${d.key}:lead`, label: `${d.title}: leads`, kind: "position" as const },
    ]),
    ...STAGES.flatMap((st) => [
      { key: `team:${st}`, label: `${STAGE_LABELS[st]} team`, kind: "team" as const },
      { key: `lead:${st}`, label: `${STAGE_LABELS[st]} team lead`, kind: "lead" as const },
    ]),
    ...roles.map((r) => ({ key: `role:${r.role}`, label: `Role: ${roleLabel(r.role)}`, kind: "role" as const })),
    ...people.map((p) => ({ key: `user:${p.id}`, label: p.name, kind: "person" as const })),
  ];
}
