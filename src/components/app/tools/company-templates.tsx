"use client";

// Company templates in a tool: the ones Admin keeps for everyone, listed first (the default one marked). People
// start from them; Admin (and people allowed to change the letterhead) also add them, rename them, replace them with
// what is open, choose who sees them, make one the default, and remove them.

import * as React from "react";
import { toast } from "sonner";
import { Building2Icon, PencilIcon, RefreshCwIcon, StarIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MultiSelect } from "@/components/app/multi-select";
import { deleteCompanyTemplateAction, getCompanyTemplateAction, listCompanyTemplatesAction, saveCompanyTemplateAction } from "@/app/actions/tools";
import type { CompanyKind, CompanyTemplate } from "@/server/company-templates";
import { cn } from "@/lib/utils";

export type CompanyShelfProps<T> = {
  kind: CompanyKind;
  canManage: boolean;
  // Who can be chosen to see a template (departments, teams, leads, people).
  groups?: { key: string; label: string }[];
  onUse: (data: T, title: string) => void;
  // What is open now, to keep or to replace a template with.
  current?: { title: string; data: T } | null;
  // Bumped by the page when a template was added elsewhere (from Your templates).
  refresh?: number;
  onList?: (list: CompanyTemplate[]) => void;
};

export function CompanyTemplates<T>({ kind, canManage, groups = [], onUse, current, refresh = 0, onList }: CompanyShelfProps<T>) {
  const [list, setList] = React.useState<CompanyTemplate[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    const r = await listCompanyTemplatesAction(kind);
    const l = r.ok ? ((r.data as CompanyTemplate[]) ?? []) : [];
    setList(l);
    onList?.(l);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  React.useEffect(() => void load(), [load, refresh]);
  const save = async (input: Parameters<typeof saveCompanyTemplateAction>[1], done: string) => {
    const r = await saveCompanyTemplateAction(kind, input);
    if (!r.ok) return toast.error(r.error);
    toast.success(done);
    await load();
  };
  const opts = groups.map((g) => ({ value: g.key, label: g.label }));
  if (list && !list.length && !canManage) return null;
  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/[0.03] p-3" data-company-templates={kind}>
      <div className="flex flex-wrap items-center gap-2">
        <Building2Icon className="size-4 text-primary" />
        <p className="text-sm font-medium">Company templates</p>
        <span className="text-xs text-muted-foreground">{canManage ? "Kept by Admin for everyone; you can change them." : "Kept by Admin for everyone."}</span>
        {canManage && current && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => save({ title: current.title, data: current.data }, `"${current.title}" is now a company template`)} data-company-save>
            Save this as a company template
          </Button>
        )}
      </div>
      {list === null ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !list.length ? (
        <p className="text-xs text-muted-foreground">None yet. Save what is open, or share one of your own templates below (the building icon).</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((t) => (
            <li key={t.id} className={cn("flex items-center gap-1 rounded-md border bg-background", t.isDefault && "border-primary")} data-company-template={t.title}>
              <button
                type="button"
                className="min-w-0 flex-1 px-3 py-2 text-left text-sm hover:bg-muted"
                disabled={busy === t.id}
                onClick={async () => {
                  setBusy(t.id);
                  const r = await getCompanyTemplateAction(kind, t.id);
                  setBusy(null);
                  if (!r.ok) return toast.error(r.error);
                  onUse((r.data as { data: T }).data, t.title);
                }}
              >
                <span className="flex items-center gap-1 font-medium">
                  <span className="truncate">{t.title}</span>
                  {t.isDefault && <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">default</span>}
                </span>
                <span className="block text-[11px] text-muted-foreground">{t.audience.length ? `For ${t.audience.length} group${t.audience.length > 1 ? "s" : ""}` : "For everyone"} · start from it</span>
              </button>
              {canManage && (
                <span className="flex shrink-0 items-center pr-1">
                  <IconBtn label={`Rename ${t.title}`} onClick={() => { const n = window.prompt("New name", t.title); if (n?.trim()) void save({ id: t.id, title: n.trim() }, "Renamed"); }}><PencilIcon /></IconBtn>
                  {current && <IconBtn label={`Replace ${t.title} with what is open`} onClick={() => confirm(`Replace "${t.title}" with what is open now? Everyone starting from it gets the new one.`) && void save({ id: t.id, data: current.data }, "Template replaced")}><RefreshCwIcon /></IconBtn>}
                  <IconBtn label={t.isDefault ? `${t.title} is the default` : `Make ${t.title} the default`} active={t.isDefault} onClick={() => void save({ id: t.id, isDefault: !t.isDefault }, t.isDefault ? "No default now" : "Default set")}><StarIcon /></IconBtn>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" aria-label={`Who sees ${t.title}`} title="Who sees it" className="rounded p-1.5 opacity-60 hover:bg-muted hover:opacity-100"><UsersIcon className="size-3.5" /></button>
                    </PopoverTrigger>
                    <PopoverContent className="w-80 space-y-2 p-3" align="end">
                      <p className="text-xs font-medium">Who sees &ldquo;{t.title}&rdquo;</p>
                      <MultiSelect label="Departments, teams, leads or people" options={opts} value={t.audience} onChange={(v: string[]) => void save({ id: t.id, audience: v }, v.length ? "Shown to the chosen groups" : "Shown to everyone")} placeholder="Everyone with the tool" />
                    </PopoverContent>
                  </Popover>
                  <IconBtn label={`Remove ${t.title}`} onClick={() => confirm(`Remove the company template "${t.title}"? Files already made from it stay as they are.`) && void deleteCompanyTemplateAction(kind, t.id).then((r) => (r.ok ? (toast.success("Removed"), void load()) : toast.error(r.error)))}><Trash2Icon /></IconBtn>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cn("rounded p-1.5 opacity-60 hover:bg-muted hover:opacity-100 [&_svg]:size-3.5", active && "text-primary opacity-100 [&_svg]:fill-current")}>
      {children}
    </button>
  );
}

// "Share with the company": a person's own template becomes a company one (Admin only).
export async function shareWithCompany(kind: CompanyKind, mineId: string, title: string) {
  const r = await saveCompanyTemplateAction(kind, { fromMine: mineId, title });
  if (!r.ok) return toast.error(r.error), false;
  toast.success(`"${title}" is now a company template`);
  return true;
}
