// Company templates: letter templates and headers and footers that Admin (or people allowed to change the official
// letterhead) keeps for the whole company. Everyone with the tool sees them, or only the groups Admin chooses (a
// department, its heads or leads, a team, team leads, a role or a person). Admin adds them (from what is open, or
// from a person's own template), renames them, replaces them, sets the default one, orders and removes them.

import { all, get, nowIso, parseJson, run, uid } from "./db";
import { audit, WorkflowError } from "./workflow";
import { can, type AppUser } from "./users";
import { requireTool } from "./tools";
import { validGroup } from "./access-groups";
import { FILE_KINDS } from "./tools-data";

export const COMPANY_KINDS = { letter: "letters", hf: "docs", doc: "docs", deck: "decks", sheet: "sheets" } as const;
export type CompanyKind = keyof typeof COMPANY_KINDS;
const MAX = 4_000_000;
type Row = { id: string; kind: string; title: string; data: string; audience: string; is_default: number; sort: number; updated_at: string };
export type CompanyTemplate = { id: string; kind: CompanyKind; title: string; audience: string[]; isDefault: boolean; sort: number; updatedAt: string };

export function canManageCompanyTemplates(user: AppUser) {
  return (can(user, "users.manage") || can(user, "tools.letterhead")) && !(user as AppUser & { previewBy?: unknown }).previewBy;
}
function need(user: AppUser) {
  if (!canManageCompanyTemplates(user)) throw new WorkflowError("FORBIDDEN", "Only Admin and people allowed to change the official letterhead manage company templates.");
}
const kindOk = (k: string): k is CompanyKind => k in COMPANY_KINDS;
const sees = (user: AppUser, audience: string[]) => !audience.length || canManageCompanyTemplates(user) || audience.some((g) => user.groups?.includes(g));
const view = (r: Row): CompanyTemplate => ({ id: r.id, kind: r.kind as CompanyKind, title: r.title, audience: parseJson<string[]>(r.audience, []), isDefault: !!Number(r.is_default), sort: Number(r.sort), updatedAt: r.updated_at });

export async function listCompanyTemplates(user: AppUser, kind: CompanyKind) {
  if (!kindOk(kind)) throw new WorkflowError("VALIDATION", "Unknown kind of template.");
  await requireTool(user, COMPANY_KINDS[kind]);
  const rows = await all<Row>("SELECT id, kind, title, '' AS data, audience, is_default, sort, updated_at FROM tool_company_templates WHERE kind = ? AND deleted_at IS NULL ORDER BY is_default DESC, sort, LOWER(title)", kind);
  return rows.map(view).filter((t) => sees(user, t.audience));
}

export async function getCompanyTemplate(user: AppUser, kind: CompanyKind, id: string) {
  await requireTool(user, COMPANY_KINDS[kind]);
  const r = await get<Row>("SELECT * FROM tool_company_templates WHERE id = ? AND kind = ? AND deleted_at IS NULL", id, kind);
  if (!r || !sees(user, parseJson<string[]>(r.audience, []))) throw new WorkflowError("NOT_FOUND", "Template not found.");
  return { ...view(r), data: parseJson<unknown>(r.data, {}) };
}

// Adds one (no id) or changes one: its title, contents, who sees it, whether it is the default, its place.
export async function saveCompanyTemplate(user: AppUser, kind: CompanyKind, input: { id?: string; title?: string; data?: unknown; audience?: string[]; isDefault?: boolean; sort?: number; fromMine?: string }) {
  need(user);
  if (!kindOk(kind)) throw new WorkflowError("VALIDATION", "Unknown kind of template.");
  let data = input.data;
  // From one of the person's own templates (Your templates, or saved headers and footers).
  if (input.fromMine) {
    const own = kind === "hf" ? "hf" : (`tpl_${kind}` as keyof typeof FILE_KINDS);
    const r = await get<{ title: string; data: string }>("SELECT title, data FROM tool_files WHERE id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", input.fromMine, user.id, own);
    if (!r) throw new WorkflowError("NOT_FOUND", "That template is not one of yours.");
    data = parseJson<unknown>(r.data, {});
    input = { ...input, title: input.title ?? r.title };
  }
  const json = data === undefined ? null : JSON.stringify(data ?? {});
  if (json && json.length > MAX) throw new WorkflowError("VALIDATION", "This template is too large (pictures make it big; use smaller ones).");
  const title = input.title === undefined ? undefined : String(input.title).trim().slice(0, 200) || "Untitled template";
  const audience = input.audience === undefined ? undefined : JSON.stringify([...new Set(input.audience.filter(validGroup))].slice(0, 100));
  const now = nowIso();
  if (input.isDefault) await run("UPDATE tool_company_templates SET is_default = 0 WHERE kind = ?", kind);
  if (input.id) {
    const cur = await get<{ title: string }>("SELECT title FROM tool_company_templates WHERE id = ? AND kind = ? AND deleted_at IS NULL", input.id, kind);
    if (!cur) throw new WorkflowError("NOT_FOUND", "Template not found.");
    await run(
      `UPDATE tool_company_templates SET title = COALESCE(?, title), data = COALESCE(?, data), audience = COALESCE(?, audience), is_default = COALESCE(?, is_default), sort = COALESCE(?, sort), updated_by = ?, updated_at = ? WHERE id = ?`,
      title ?? null, json, audience ?? null, input.isDefault === undefined ? null : input.isDefault ? 1 : 0, input.sort === undefined ? null : Math.round(Number(input.sort) || 0), user.id, now, input.id,
    );
    await audit({ actor: user }, { action: "tools.company_template", summary: `${user.name} changed the company ${kind === "hf" ? "header and footer" : `${kind} template`} "${title ?? cur.title}"` });
    return input.id;
  }
  if (!json) throw new WorkflowError("VALIDATION", "Nothing to keep as a template.");
  const id = uid("tct_");
  const sort = Number((await get<{ n: number }>("SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM tool_company_templates WHERE kind = ?", kind))?.n ?? 0);
  await run(
    "INSERT INTO tool_company_templates (id, kind, title, data, audience, is_default, sort, created_by, updated_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, kind, title ?? "Untitled template", json, audience ?? "[]", input.isDefault ? 1 : 0, sort, user.id, user.id, now, now,
  );
  await audit({ actor: user }, { action: "tools.company_template", summary: `${user.name} added the company ${kind === "hf" ? "header and footer" : `${kind} template`} "${title ?? "Untitled template"}"` });
  return id;
}

export async function deleteCompanyTemplate(user: AppUser, kind: CompanyKind, id: string) {
  need(user);
  const r = await get<{ title: string }>("SELECT title FROM tool_company_templates WHERE id = ? AND kind = ? AND deleted_at IS NULL", id, kind);
  if (!r) return;
  await run("UPDATE tool_company_templates SET deleted_at = ?, is_default = 0 WHERE id = ?", nowIso(), id);
  await audit({ actor: user }, { action: "tools.company_template", summary: `${user.name} removed the company template "${r.title}"` });
}

// The default one of a kind (for example the header and footer new letters start with), if Admin set one.
export async function defaultCompanyTemplate(user: AppUser, kind: CompanyKind) {
  const r = await get<Row>("SELECT * FROM tool_company_templates WHERE kind = ? AND is_default = 1 AND deleted_at IS NULL", kind);
  if (!r || !sees(user, parseJson<string[]>(r.audience, []))) return null;
  return { ...view(r), data: parseJson<unknown>(r.data, {}) };
}

// What a tool page needs for its company templates: whether this person manages them, and the groups to choose from.
export async function companyShelf(user: AppUser) {
  const canManage = canManageCompanyTemplates(user);
  if (!canManage) return { canManage, groups: [] as { key: string; label: string }[] };
  const { groupCatalog } = await import("./access-groups");
  return { canManage, groups: (await groupCatalog()).map((g) => ({ key: g.key, label: g.label })) };
}
