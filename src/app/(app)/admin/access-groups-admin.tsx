"use client";

// Admin › People & roles › Access by group: give rights to a department, its heads or leads, a team, its leads, a
// role or one person, without changing anyone's role. Quick sets for the Tools hub and Correspondence (writing,
// issuing, approving through workflows); any other right of Roles & permissions can be added.

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CAPABILITIES, type Capability } from "@/lib/domain";
import { saveAccessGrantsAction } from "@/app/actions/access-groups";
import type { Grant, GroupOption } from "@/server/access-groups";
import { cn } from "@/lib/utils";

const PRESETS: { label: string; hint: string; caps: Capability[] }[] = [
  { label: "Tools hub", hint: "Notes, calendar, sheets, documents, slides and letters (which apps: Admin, Tools hub)", caps: ["tools.use"] },
  { label: "Correspondence: write", hint: "Write official letters and register incoming ones", caps: ["corr.create", "corr.directory"] },
  { label: "Correspondence: approve and sign", hint: "Act on approval steps when a workflow names them (with a position in the org chart)", caps: ["corr.create", "corr.stamp"] },
  { label: "Correspondence: issue", hint: "Give the official number, dispatch and void", caps: ["corr.issue"] },
  { label: "Correspondence: see everything", hint: "Every letter of the company, read only", caps: ["corr.view_all", "corr.audit"] },
  { label: "Export", hint: "Excel, CSV and PDF exports", caps: ["export.run", "export.report"] },
];
const NEVER = new Set(["users.manage"]);
const capLabel = (k: string) => CAPABILITIES.find((c) => c.key === k)?.label ?? k;
const KIND_LABEL: Record<GroupOption["kind"], string> = { department: "Departments", position: "Department heads and leads", team: "Teams", lead: "Team leads", role: "Roles", person: "People", everyone: "Everyone" };

export function AccessGroupsAdmin({ initial, groups }: { initial: Grant[]; groups: GroupOption[] }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<Grant[]>(initial);
  const [busy, setBusy] = React.useState(false);
  const [adding, setAdding] = React.useState("");
  const [q, setQ] = React.useState("");
  const label = (k: string) => groups.find((g) => g.key === k)?.label ?? k;
  const kinds = [...new Set(groups.map((g) => g.kind))];
  const set = (i: number, g: Grant) => setRows(rows.map((x, j) => (j === i ? g : x)));
  const shownCaps = CAPABILITIES.filter((c) => !NEVER.has(c.key) && (!q || `${c.label} ${c.group}`.toLowerCase().includes(q.toLowerCase())));

  const save = async () => {
    setBusy(true);
    const r = await saveAccessGrantsAction(rows);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    setRows(r.data as Grant[]);
    toast.success("Saved. People get the new rights on their next page.");
    router.refresh();
  };

  return (
    <Card data-access-groups>
      <CardHeader>
        <CardTitle className="text-base">Access by group</CardTitle>
        <CardDescription>Give rights to a department, its heads or leads, a team, its leads, a role or one person, on top of what their role gives. Use it for the Tools hub and for Correspondence, which not everyone should have. Making someone an administrator stays in Roles &amp; permissions.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs">
            <span className="font-medium">Add a group</span>
            <select className="h-9 min-w-72 rounded-md border bg-background px-2 text-sm" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Group to add">
              <option value="">Choose a department, team, lead or person…</option>
              {kinds.map((k) => (
                <optgroup key={k} label={KIND_LABEL[k]}>
                  {groups.filter((g) => g.kind === k && !rows.some((r) => r.group === g.key)).map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <Button variant="outline" disabled={!adding} onClick={() => (setRows([...rows, { group: adding, caps: [] }]), setAdding(""))} data-add-group>
            <PlusIcon /> Add
          </Button>
          <Input className="ml-auto h-9 w-64" placeholder="Find a right" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a right" />
        </div>
        {!rows.length && <p className="rounded-md border p-4 text-sm text-muted-foreground">No group has extra rights yet. Add one above.</p>}
        <div className="space-y-3">
          {rows.map((g, i) => (
            <div key={g.group} className="space-y-2 rounded-lg border p-3" data-grant={g.group}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{label(g.group)}</p>
                <span className="text-xs text-muted-foreground">{g.caps.length} rights</span>
                <Button size="icon" variant="ghost" className="ml-auto size-8" aria-label={`Remove ${label(g.group)}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <Trash2Icon />
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => {
                  const on = p.caps.every((c) => g.caps.includes(c));
                  return (
                    <button key={p.label} type="button" title={p.hint} aria-pressed={on} onClick={() => set(i, { ...g, caps: on ? g.caps.filter((c) => !p.caps.includes(c)) : [...new Set([...g.caps, ...p.caps])] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:text-foreground")} data-preset={p.label}>
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">Every right ({g.caps.map(capLabel).slice(0, 3).join("; ")}{g.caps.length > 3 ? "…" : ""})</summary>
                <div className="mt-2 grid max-h-64 gap-x-4 gap-y-1 overflow-auto sm:grid-cols-2">
                  {shownCaps.map((c) => (
                    <label key={c.key} className="flex items-start gap-2">
                      <input type="checkbox" className="mt-0.5 accent-[var(--primary)]" checked={g.caps.includes(c.key)} onChange={(e) => set(i, { ...g, caps: e.target.checked ? [...g.caps, c.key] : g.caps.filter((x) => x !== c.key) })} />
                      <span>
                        <span className="text-muted-foreground">{c.group}: </span>
                        {c.label}
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            </div>
          ))}
        </div>
        <Button disabled={busy} onClick={save} data-save-groups>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
