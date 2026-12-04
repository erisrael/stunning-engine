"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DownloadIcon, Loader2Icon, RotateCcwIcon, ShuffleIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { assignBatchAction, batchContactsAction, commitCallImportAction, moveLogAction, previewCallImportAction, reassignContactsAction, sendBackAction } from "@/app/actions/sales-calls";
import { IMPORT_COLUMNS, LIST_KIND_LABEL, LIST_KINDS, type ImportKey, type ListKind } from "@/lib/sales-calls";
import type { CallAgent, ContactRow, ImportPreview, ImportTable } from "@/server/sales-calls";
import { displayName, otherName, RegisteredBadge } from "./call-form";
import { StatusChips } from "./agent-client";

type Batch = { id: string; import_date: string; list_kind: string; file_name: string | null; row_count: number; created_count: number; skipped_count: number; assign_mode: string | null; imported_by_name: string | null; unassigned: number; open: number; unpicked: number; closed: number };
type Move = { id: string; kind: string; at: string; reason: string | null; from_name: string | null; to_name: string | null; actor_name: string | null; contact_name: string | null; phone: string };

const SECTIONS = [
  { key: "import", label: "Import a list" },
  { key: "lists", label: "Lists and assigning" },
  { key: "agents", label: "Agents and rebalancing" },
  { key: "unpicked", label: "Unpicked" },
  { key: "log", label: "Change log" },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

const ACTION_CLS: Record<string, string> = { create: "text-[#188038]", merge: "text-[#1a73e8]", skip: "text-[#E8710A]", error: "text-[#D93025]" };
const ACTION_LABEL: Record<string, string> = { create: "Import", merge: "Merged", skip: "Skipped", error: "Error" };
const MOVE_LABEL: Record<string, string> = { assign: "Assigned", reassign: "Moved", recall: "Sent back to call again" };

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });

function useAct() {
  const router = useRouter();
  return async <T,>(p: Promise<{ ok: boolean; error?: string; data?: T }>, msg: (d: T) => string) => {
    const r = await p;
    if (!r.ok) {
      toast.error(r.error);
      return null;
    }
    toast.success(msg(r.data as T));
    router.refresh();
    return r.data as T;
  };
}

function AgentPicker({ agents, value, onChange }: { agents: CallAgent[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {agents.map((a) => (
        <label key={a.id} className={cn("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", value.includes(a.id) && "border-primary bg-primary/5")}>
          <Checkbox checked={value.includes(a.id)} onCheckedChange={(v) => onChange(v ? [...value, a.id] : value.filter((x) => x !== a.id))} aria-label={a.name} />
          {a.name} <span className="text-muted-foreground">({a.open} to call)</span>
        </label>
      ))}
      {agents.length > 1 && (
        <Button size="xs" variant="ghost" onClick={() => onChange(value.length === agents.length ? [] : agents.map((a) => a.id))}>
          {value.length === agents.length ? "None" : "All"}
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- import
function ImportSection({ onImported }: { onImported: (batchId: string) => void }) {
  const act = useAct();
  const [kind, setKind] = React.useState<ListKind>("mixed");
  const [date, setDate] = React.useState(today());
  const [includeOpen, setIncludeOpen] = React.useState(false);
  const [file, setFile] = React.useState<{ name: string; base64: string } | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, ImportKey | null>>({});
  const [res, setRes] = React.useState<{ table: ImportTable; preview: ImportPreview } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [show, setShow] = React.useState<"all" | "problems">("all");

  const preview = async (f = file, m = mapping, k = kind, inc = includeOpen) => {
    if (!f) return;
    setBusy(true);
    const r = await previewCallImportAction(f, { listKind: k, mapping: Object.keys(m).length ? m : undefined, includeOpen: inc });
    setBusy(false);
    if (!r.ok) {
      setRes(null);
      return void toast.error(r.error);
    }
    const d = r.data as { table: ImportTable; preview: ImportPreview };
    setRes(d);
    setMapping(d.preview.mapping);
  };
  const pick = (x: File | undefined) => {
    if (!x) return;
    const rd = new FileReader();
    rd.onload = () => {
      const f = { name: x.name, base64: String(rd.result).split(",")[1] ?? "" };
      setFile(f);
      setMapping({});
      void preview(f, {});
    };
    rd.readAsDataURL(x);
  };
  const commit = async () => {
    if (!res) return;
    setBusy(true);
    const d = await act(commitCallImportAction(res.table, { listKind: kind, mapping, includeOpen, importDate: date, fileName: file?.name }), (x: { created: number }) => `${x.created} contacts imported. Now share them between the agents.`);
    setBusy(false);
    if (d) {
      setRes(null);
      setFile(null);
      onImported((d as { batchId: string }).batchId);
    }
  };
  const rows = res ? res.preview.rows.filter((r) => show === "all" || r.action !== "create") : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Import a list from the CMS</CardTitle>
        <CardDescription>Export students or parents from the CMS as Excel or CSV and upload it here. Every row is checked and shown before anything is saved; rows with errors are left out.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            Kind of list
            <select className="h-9 rounded-md border bg-background px-2" value={kind} onChange={(e) => (setKind(e.target.value as ListKind), void preview(file, mapping, e.target.value as ListKind))} data-list-kind>
              {LIST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {LIST_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            List date
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          </label>
          <label className="flex flex-col gap-1">
            File
            <Input type="file" accept=".xlsx,.csv" onChange={(e) => pick(e.target.files?.[0])} data-import-file />
          </label>
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="self-center text-muted-foreground">Templates:</span>
            {LIST_KINDS.map((k) => (
              <a key={k} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted" href={`/api/sales-calls/template?kind=${k}`}>
                <DownloadIcon className="size-3" /> {k === "mixed" ? "Mixed" : k === "parent" ? "Parents" : "Students"}
              </a>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={includeOpen} onCheckedChange={(v) => (setIncludeOpen(!!v), void preview(file, mapping, kind, !!v))} />
          Import numbers that are already on someone&apos;s list too (normally skipped)
        </label>
        {busy && <Loader2Icon className="animate-spin" />}
        {res && (
          <>
            <div className="rounded-md border p-2">
              <p className="mb-1 text-xs font-medium">Columns found</p>
              <div className="flex flex-wrap gap-2">
                {res.table.headings.map((h) => (
                  <label key={h} className="flex items-center gap-1 text-xs">
                    <span className="text-muted-foreground">{h} →</span>
                    <select
                      className="h-7 rounded border bg-background px-1"
                      value={mapping[h] ?? ""}
                      onChange={(e) => {
                        const m = { ...mapping, [h]: (e.target.value || null) as ImportKey | null };
                        setMapping(m);
                        void preview(file, m);
                      }}
                    >
                      <option value="">Keep as other details</option>
                      {IMPORT_COLUMNS.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs" data-import-counts>
              <span>{res.preview.counts.total} rows:</span>
              <span className={ACTION_CLS.create}>{res.preview.counts.create} to import</span>
              <span className={ACTION_CLS.merge}>{res.preview.counts.merge} merged (same phone)</span>
              <span className={ACTION_CLS.skip}>{res.preview.counts.skip} already on a list</span>
              <span className={ACTION_CLS.error}>{res.preview.counts.error} with errors</span>
              <select className="ml-auto h-7 rounded border bg-background px-1" value={show} onChange={(e) => setShow(e.target.value as "all" | "problems")}>
                <option value="all">Every row</option>
                <option value="problems">Only rows not imported as they are</option>
              </select>
            </div>
            <div className="max-h-96 overflow-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {["Row", "", "Registered as", "Name", "Phone", "Grade", "Children", "Messages"].map((h, i) => (
                      <th key={i} className="px-2 py-1 text-left font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 1000).map((r) => (
                    <tr key={r.row} className="border-t align-top" data-preview-row={r.row} data-action={r.action}>
                      <td className="px-2 py-1 tabular-nums">{r.row}</td>
                      <td className={cn("px-2 py-1 font-medium", ACTION_CLS[r.action])}>{ACTION_LABEL[r.action]}</td>
                      <td className="px-2 py-1">{r.registeredAs ? (r.registeredAs === "student" ? "Student" : "Parent") : ""}</td>
                      <td className="px-2 py-1">
                        {r.parentName}
                        {r.studentName ? <span className="text-muted-foreground"> {r.parentName ? "· " : ""}{r.studentName}</span> : null}
                      </td>
                      <td className="px-2 py-1 whitespace-nowrap">{r.phone}</td>
                      <td className="px-2 py-1">{r.grade}</td>
                      <td className="px-2 py-1">{r.children ?? ""}</td>
                      <td className="px-2 py-1">
                        {r.errors.map((e, i) => (
                          <p key={`e${i}`} className="text-[#D93025]">
                            {e}
                          </p>
                        ))}
                        {r.warnings.map((w, i) => (
                          <p key={`w${i}`} className="text-muted-foreground">
                            {w}
                          </p>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 1000 && <p className="p-2 text-xs text-muted-foreground">Showing the first 1,000 rows.</p>}
            </div>
            <Button disabled={busy || !res.preview.counts.create} onClick={commit} data-commit-import>
              <UploadIcon /> Import {res.preview.counts.create} contacts
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------- lists and assigning
function AssignPanel({ batch, agents }: { batch: Batch; agents: CallAgent[] }) {
  const act = useAct();
  const [mode, setMode] = React.useState<"auto" | "manual" | "pick">("auto");
  const [chosen, setChosen] = React.useState<string[]>(agents.map((a) => a.id));
  const [considerLoad, setConsiderLoad] = React.useState(true);
  const [counts, setCounts] = React.useState<Record<string, string>>({});
  const [contacts, setContacts] = React.useState<ContactRow[] | null>(null);
  const [ticked, setTicked] = React.useState<string[]>([]);
  const [to, setTo] = React.useState(agents[0]?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    batchContactsAction(batch.id).then((r) => (r.ok ? setContacts(r.data as ContactRow[]) : toast.error(r.error)));
  }, [batch.id, batch.unassigned, batch.open]);
  const total = Object.values(counts).reduce((s, v) => s + (Number(v) || 0), 0);
  const per = chosen.length ? Math.floor(batch.unassigned / chosen.length) : 0;
  const run = async () => {
    setBusy(true);
    const input =
      mode === "auto" ? { mode, agentIds: chosen, considerLoad } : mode === "manual" ? { mode, counts: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v) || 0])) } : { mode, contactIds: ticked, agentId: to };
    await act(assignBatchAction(batch.id, input as never), (d: { assigned: number }) => `${d.assigned} contacts assigned`);
    setTicked([]);
    setBusy(false);
  };
  return (
    <div className="space-y-3 rounded-lg border p-3" data-assign-panel={batch.id}>
      <div className="flex flex-wrap gap-1">
        {(["auto", "manual", "pick"] as const).map((m) => (
          <Button key={m} size="xs" variant={mode === m ? "default" : "outline"} onClick={() => setMode(m)} data-assign-mode={m}>
            {m === "auto" ? "Share evenly" : m === "manual" ? "A number per agent" : "Pick contacts"}
          </Button>
        ))}
      </div>
      {mode === "auto" && (
        <div className="space-y-2 text-xs">
          <AgentPicker agents={agents} value={chosen} onChange={setChosen} />
          <label className="flex items-center gap-2">
            <Checkbox checked={considerLoad} onCheckedChange={(v) => setConsiderLoad(!!v)} /> The extra contacts (when it does not divide evenly) go to the agents with the fewest to call
          </label>
          <p className="text-muted-foreground">
            {batch.unassigned} waiting ÷ {chosen.length || "no"} agents = {per} each{chosen.length && batch.unassigned % chosen.length ? `, ${batch.unassigned % chosen.length} get one more` : ""}.
          </p>
        </div>
      )}
      {mode === "manual" && (
        <div className="space-y-2 text-xs">
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((a) => (
              <label key={a.id} className="flex items-center gap-2">
                <Input type="number" min={0} className="h-7 w-20" value={counts[a.id] ?? ""} onChange={(e) => setCounts({ ...counts, [a.id]: e.target.value })} aria-label={`Number for ${a.name}`} />
                {a.name} <span className="text-muted-foreground">({a.open} to call)</span>
              </label>
            ))}
          </div>
          <p className={cn(total > batch.unassigned ? "text-[#D93025]" : "text-muted-foreground")}>
            {total} of {batch.unassigned} waiting{total < batch.unassigned ? `; ${batch.unassigned - total} stay unassigned` : ""}.
          </p>
        </div>
      )}
      {mode === "pick" && (
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2">
            Give the ticked contacts to
            <select className="h-7 rounded border bg-background px-1" value={to} onChange={(e) => setTo(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <span className="text-muted-foreground">{ticked.length} ticked</span>
          </div>
          <div className="max-h-72 overflow-auto rounded border">
            {(contacts ?? []).filter((c) => c.status === "open").map((c) => (
              <label key={c.id} className="flex items-center gap-2 border-b px-2 py-1 last:border-0">
                <Checkbox checked={ticked.includes(c.id)} onCheckedChange={(v) => setTicked(v ? [...ticked, c.id] : ticked.filter((x) => x !== c.id))} />
                <span className="w-40 truncate">{displayName(c)}</span>
                <span className="w-28">{c.phone}</span>
                <span className="w-16">{c.grade}</span>
                <span className="text-muted-foreground">{c.agentName ?? "No agent"}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <Button size="sm" disabled={busy || (mode === "auto" ? !chosen.length || !batch.unassigned : mode === "manual" ? !total || total > batch.unassigned : !ticked.length || !to)} onClick={run} data-run-assign>
        {busy ? <Loader2Icon className="animate-spin" /> : <ShuffleIcon />} Assign
      </Button>
    </div>
  );
}

function ListsSection({ batches, agents, focus }: { batches: Batch[]; agents: CallAgent[]; focus: string | null }) {
  const [open, setOpen] = React.useState<string | null>(focus ?? batches.find((b) => b.unassigned > 0)?.id ?? null);
  React.useEffect(() => setOpen((o) => focus ?? o), [focus]);
  if (!batches.length) return <p className="text-sm text-muted-foreground">No list imported yet.</p>;
  return (
    <div className="space-y-2">
      {batches.map((b) => (
        <Card key={b.id} data-batch={b.id}>
          <CardContent className="space-y-2 pt-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="font-medium">
                List of {b.import_date} <span className="text-xs font-normal text-muted-foreground">· {b.list_kind === "mixed" ? "mixed" : `${b.list_kind}s`}{b.file_name ? ` · ${b.file_name}` : ""}{b.imported_by_name ? ` · by ${b.imported_by_name}` : ""}</span>
              </p>
              <span className="text-xs">{b.created_count} contacts</span>
              <span className={cn("text-xs", b.unassigned ? "font-medium text-[#E8710A]" : "text-muted-foreground")}>{b.unassigned} without an agent</span>
              <span className="text-xs text-muted-foreground">{b.open} to call · {b.unpicked} unpicked · {b.closed} closed</span>
              <Button size="xs" variant={open === b.id ? "default" : "outline"} className="ml-auto" onClick={() => setOpen(open === b.id ? null : b.id)}>
                Assign
              </Button>
            </div>
            {open === b.id && <AssignPanel batch={b} agents={agents} />}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------- agents and rebalancing
function AgentsSection({ agents }: { agents: CallAgent[] }) {
  const act = useAct();
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState<string[]>([]);
  const [onlyNotCalled, setOnlyNotCalled] = React.useState(true);
  const [reason, setReason] = React.useState("");
  const max = Math.max(1, ...agents.map((a) => a.open));
  const avg = agents.length ? agents.reduce((s, a) => s + a.open, 0) / agents.length : 0;
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Each agent&apos;s load now</CardTitle>
          <CardDescription>People who may log calls (Parent calls, Log calls). Average {Math.round(avg)} to call each.</CardDescription>
        </CardHeader>
        <CardContent>
          {!agents.length && <p className="text-sm text-muted-foreground">Nobody may log calls yet. Give the Sales role, or the Parent calls, Log calls permission, to the agents.</p>}
          <table className="w-full text-sm" data-agent-loads>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Agent</th>
                <th className="py-1 text-left font-medium">To call</th>
                <th className="py-1 text-right font-medium">Called today</th>
                <th className="py-1 text-right font-medium">Follow-ups due</th>
                <th className="py-1 text-right font-medium">Unpicked</th>
                <th className="py-1 text-right font-medium">Closed</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="py-1.5">{a.name}</td>
                  <td className="py-1.5">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-32 overflow-hidden rounded-full bg-muted">
                        <div className={cn("h-full rounded-full", a.open > avg * 1.25 ? "bg-[var(--st-paused-fg)]" : "bg-primary")} style={{ width: `${(a.open / max) * 100}%` }} />
                      </div>
                      <span className="tabular-nums">{a.open}</span>
                    </div>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{a.calledToday}</td>
                  <td className="py-1.5 text-right tabular-nums">{a.dueFollowUps}</td>
                  <td className="py-1.5 text-right tabular-nums">{a.unpicked}</td>
                  <td className="py-1.5 text-right tabular-nums">{a.closed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Move an agent&apos;s contacts</CardTitle>
          <CardDescription>When someone is absent or has too many. Calls already made stay with who made them; every move is in the change log.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <label className="flex items-center gap-2">
            From
            <select className="h-8 rounded border bg-background px-2" value={from} onChange={(e) => setFrom(e.target.value)} data-rebalance-from>
              <option value="">Choose an agent</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.open} to call)
                </option>
              ))}
            </select>
          </label>
          <p>To (one agent gets them all; several share them evenly, the lightest loads first):</p>
          <AgentPicker agents={agents.filter((a) => a.id !== from)} value={to} onChange={setTo} />
          <label className="flex items-center gap-2">
            <Checkbox checked={onlyNotCalled} onCheckedChange={(v) => setOnlyNotCalled(!!v)} /> Only contacts not called yet (follow-ups stay with the agent)
          </label>
          <Input placeholder="Why (for the log), e.g. absent today" value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 max-w-md" />
          <Button size="sm" disabled={!from || !to.length} onClick={() => act(reassignContactsAction({ fromAgentId: from, toAgentIds: to, onlyNotCalled, reason }), (d: { moved: number }) => `${d.moved} contacts moved`)} data-rebalance>
            <ShuffleIcon /> Move
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------- unpicked
function UnpickedSection({ rows, agents }: { rows: ContactRow[]; agents: CallAgent[] }) {
  const act = useAct();
  const [agent, setAgent] = React.useState("");
  const [min, setMin] = React.useState("");
  const [ticked, setTicked] = React.useState<string[]>([]);
  const [to, setTo] = React.useState<string>("same");
  const [share, setShare] = React.useState<string[]>([]);
  const [reason, setReason] = React.useState("");
  const list = rows.filter((r) => (!agent || r.agentId === agent) && (!min || r.attempts >= Number(min)));
  const send = async () => {
    await act(sendBackAction({ contactIds: ticked, to: to === "share" ? "auto" : to, agentIds: share, reason }), (d: { sent: number }) => `${d.sent} sent back to be called again`);
    setTicked([]);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Unpicked: waiting to be called again</CardTitle>
        <CardDescription>The last call was not answered (No Answer, Switched Off, Wrong Number, Call Back Later). They come back to an agent only when you send them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-8 rounded border bg-background px-2" value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
            <option value="">Every agent</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            Called at least
            <Input type="number" min={1} className="h-8 w-16" value={min} onChange={(e) => setMin(e.target.value)} /> times
          </label>
          <Button size="xs" variant="ghost" onClick={() => setTicked(ticked.length === list.length ? [] : list.map((r) => r.id))}>
            {ticked.length === list.length && list.length ? "Untick all" : `Tick all ${list.length}`}
          </Button>
        </div>
        <div className="max-h-96 overflow-auto rounded border">
          {!list.length && <p className="p-3 text-muted-foreground">Nothing waiting.</p>}
          {list.map((c) => (
            <label key={c.id} className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5 last:border-0" data-unpicked={c.id}>
              <Checkbox checked={ticked.includes(c.id)} onCheckedChange={(v) => setTicked(v ? [...ticked, c.id] : ticked.filter((x) => x !== c.id))} />
              <RegisteredBadge c={c} />
              <span className="w-40 truncate font-medium">{displayName(c)}</span>
              <span className="w-28">{c.phone}</span>
              <span className="font-medium">{c.lastResult}</span>
              <StatusChips c={c} />
              <span className="ml-auto text-muted-foreground">
                {c.agentName ?? "No agent"} · list of {c.importDate}
                {otherName(c) ? ` · ${otherName(c)}` : ""}
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          Send {ticked.length} back to
          <select className="h-8 rounded border bg-background px-2" value={to} onChange={(e) => setTo(e.target.value)} data-send-to>
            <option value="same">the same agent</option>
            <option value="share">several agents, evenly</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Input placeholder="Note (e.g. try in the evening)" value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 max-w-xs" />
          <Button size="sm" disabled={!ticked.length || (to === "share" && !share.length)} onClick={send} data-send-back>
            <RotateCcwIcon /> Call again
          </Button>
        </div>
        {to === "share" && <AgentPicker agents={agents} value={share} onChange={setShare} />}
      </CardContent>
    </Card>
  );
}

function LogSection() {
  const [rows, setRows] = React.useState<Move[] | null>(null);
  React.useEffect(() => {
    moveLogAction(null).then((r) => (r.ok ? setRows(r.data as Move[]) : toast.error(r.error)));
  }, []);
  if (!rows) return <Loader2Icon className="animate-spin" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Who changed what</CardTitle>
        <CardDescription>The latest 200 assignments, moves and send-backs.</CardDescription>
      </CardHeader>
      <CardContent>
        {!rows.length && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
        <ul className="divide-y text-xs" data-move-log>
          {rows.map((m) => (
            <li key={m.id} className="flex flex-wrap gap-x-2 py-1.5">
              <span className="text-muted-foreground">{new Date(m.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Addis_Ababa" })}</span>
              <span className="font-medium">{m.actor_name ?? "Someone"}</span>
              <span>{MOVE_LABEL[m.kind] ?? m.kind}</span>
              <span>
                {m.contact_name ?? m.phone}
                {m.from_name ? ` from ${m.from_name}` : ""}
                {m.to_name ? ` to ${m.to_name}` : ""}
              </span>
              {m.reason && <span className="text-muted-foreground">({m.reason})</span>}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function ManageClient({ batches, agents, unpicked, section: initial }: { batches: Batch[]; agents: CallAgent[]; unpicked: ContactRow[]; section: string | null }) {
  const [section, setSection] = React.useState<Section>((SECTIONS.find((s) => s.key === initial)?.key ?? (batches.some((b) => b.unassigned) ? "lists" : "import")) as Section);
  const [focus, setFocus] = React.useState<string | null>(null);
  return (
    <div className="space-y-3" data-calls-manage>
      <nav className="flex flex-wrap gap-1" aria-label="Operations">
        {SECTIONS.map((s) => (
          <Button key={s.key} size="sm" variant={section === s.key ? "default" : "outline"} onClick={() => setSection(s.key)} data-section={s.key}>
            {s.label}
            {s.key === "unpicked" && unpicked.length > 0 && <span className="ml-1 rounded-full bg-[#E8710A] px-1.5 text-[10px] text-white">{unpicked.length}</span>}
            {s.key === "lists" && batches.some((b) => b.unassigned) && <span className="ml-1 size-2 rounded-full bg-[#E8710A]" />}
          </Button>
        ))}
      </nav>
      {section === "import" && <ImportSection onImported={(id) => (setFocus(id), setSection("lists"))} />}
      {section === "lists" && <ListsSection batches={batches} agents={agents} focus={focus} />}
      {section === "agents" && <AgentsSection agents={agents} />}
      {section === "unpicked" && <UnpickedSection rows={unpicked} agents={agents} />}
      {section === "log" && <LogSection />}
    </div>
  );
}
