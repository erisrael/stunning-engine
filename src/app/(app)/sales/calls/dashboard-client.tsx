"use client";

import * as React from "react";
import { toast } from "sonner";
import { AlertTriangleIcon, DownloadIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { marked } from "marked";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MetricCard } from "@/components/app/primitives";
import { BarsChart, ChartFrame, LinesChart } from "@/components/app/charts";
import { openExport, tableOf } from "@/components/app/export/rich-export";
import { CAT } from "@/lib/chart-colors";
import { cn } from "@/lib/utils";
import { callLogRowsAction, callNotesAiAction } from "@/app/actions/sales-calls";
import { GRADES } from "@/lib/sales-calls";
import type { AgentStats, Breakdown, CallFilters, Insight } from "@/server/sales-calls";

type Dash = {
  kpis: Record<string, number | null>;
  breakdowns: Breakdown[];
  trend: { date: string; calls: number; pickedUp: number; won: number; revenue: number }[];
  agents: AgentStats[];
  team: AgentStats;
  teamAverage: AgentStats;
  insights: Insight[];
  notes: { total: number; withNotes: number | null; themes: { key: string; label: string; count: number; share: number | null; examples: string[] }[]; unmatched: number };
};

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${v}%`);
const num = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toLocaleString());

// An agent's figure against the team: lower than the team by the margin is marked (higher is better unless lowerIsBetter).
function Cmp({ v, team, unit = "%", lowerIsBetter, margin = 10 }: { v: number | null; team: number | null; unit?: string; lowerIsBetter?: boolean; margin?: number }) {
  if (v === null) return <span className="text-muted-foreground">–</span>;
  const worse = team !== null && (lowerIsBetter ? v > team + margin : v < team - margin);
  return <span className={cn("tabular-nums", worse && "font-semibold text-[#D93025]")} title={worse ? `Team: ${team}${unit}` : undefined}>{`${v}${unit}`}{worse ? " ▼" : ""}</span>;
}

export function DashboardClient({ data, filters, batches, agents }: { data: Dash; filters: CallFilters; batches: { id: string; import_date: string; list_kind: string; created_count: number }[]; agents: { id: string; name: string }[] }) {
  const k = data.kpis;
  const [ai, setAi] = React.useState<string | null>(null);
  const [aiBusy, setAiBusy] = React.useState(false);
  const [question, setQuestion] = React.useState("");

  const askAi = async () => {
    setAiBusy(true);
    const r = await callNotesAiAction(filters, question || null);
    setAiBusy(false);
    if (!r.ok) return void toast.error(r.error);
    if (!r.data) return void toast.info("The AI is not set up (Admin, Assistant, AI), or there are no notes. The themes below are worked out without it.");
    setAi(String(r.data));
  };
  const filterInfo: [string, string][] = [
    ["From", filters.from ?? "Any"],
    ["To", filters.to ?? "Any"],
    ["List", filters.batchId ? batches.find((b) => b.id === filters.batchId)?.import_date ?? "" : "Every list"],
    ["Agent", filters.agentId ? agents.find((a) => a.id === filters.agentId)?.name ?? "" : "Every agent"],
    ["Grade", filters.grade ?? "Every grade"],
  ];
  const exportLog = () =>
    openExport({
      title: "Daily Parent Call Log",
      info: filterInfo,
      sources: {
        filtered: {
          count: k.calls,
          hint: "Every call with these filters, in the workbook's columns",
          load: async () => {
            const r = await callLogRowsAction(filters);
            if (!r.ok) throw new Error(r.error);
            const rows = r.data as Record<string, unknown>[];
            return tableOf(rows.length ? Object.keys(rows[0]) : [], rows);
          },
        },
      },
    });
  const agentHeaders = ["Agent Name", "Total Called", "Picked Up", "No Answer / Other", "Pickup Rate", "Closed - Won", "Win Rate (of picked up)", "Revenue (ETB)", "Follow-ups Overdue", "Avg calls per contact", "Follow-up completion", "Answered calls without notes", "Free demo offered", "Benefits explained"];
  const agentRow = (a: AgentStats) => [a.name, a.calls, a.pickedUp, a.calls - a.pickedUp, pct(a.pickupRate), a.won, pct(a.winRate), a.revenue, a.overdue, a.avgAttempts ?? "", pct(a.followUpCompletion), pct(a.emptyNotes), pct(a.demoOffered), pct(a.benefitsExplained)].map(String);
  const exportSummary = () =>
    openExport({
      title: "Sales Summary by Agent",
      info: filterInfo,
      sources: { filtered: { count: data.agents.length + 1, load: async () => tableOf(agentHeaders, [...data.agents.map(agentRow), agentRow({ ...data.team, name: "TOTAL" })]) } },
    });
  const exportBreakdowns = () =>
    openExport({
      title: "Parent calls breakdowns",
      info: filterInfo,
      sources: { filtered: { count: data.breakdowns.reduce((s, b) => s + b.rows.length, 0), load: async () => tableOf(["Question", "Answer", "Count", "Share", "Closed - Won", "Win rate"], data.breakdowns.flatMap((b) => b.rows.map((r) => [b.label, r.value, String(r.count), pct(r.share), String(r.won), pct(r.winRate)]))) } },
    });

  return (
    <div className="space-y-4" data-calls-dashboard>
      <form action="/sales/calls" className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3 text-xs">
        <input type="hidden" name="tab" value="dashboard" />
        <label className="flex flex-col gap-1">
          From
          <Input type="date" name="from" defaultValue={filters.from ?? ""} className="h-8 w-36" />
        </label>
        <label className="flex flex-col gap-1">
          To
          <Input type="date" name="to" defaultValue={filters.to ?? ""} className="h-8 w-36" />
        </label>
        <label className="flex flex-col gap-1">
          List
          <select name="batch" defaultValue={filters.batchId ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every list</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.import_date} ({b.created_count}, {b.list_kind})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Agent
          <select name="agent" defaultValue={filters.agentId ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every agent</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Grade
          <select name="grade" defaultValue={filters.grade ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every grade</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Registered as
          <select name="reg" defaultValue={filters.registeredAs ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Parents and students</option>
            <option value="parent">Parents</option>
            <option value="student">Students</option>
          </select>
        </label>
        <Button size="sm" type="submit">
          Show
        </Button>
        <a href="/sales/calls?tab=dashboard" className="self-center text-primary hover:underline">
          Clear
        </a>
        <div className="ml-auto flex flex-wrap gap-1">
          <Button size="sm" variant="outline" type="button" onClick={exportLog}>
            <DownloadIcon /> Call log
          </Button>
          <Button size="sm" variant="outline" type="button" onClick={exportSummary}>
            <DownloadIcon /> Summary by agent
          </Button>
          <Button size="sm" variant="outline" type="button" onClick={exportBreakdowns}>
            <DownloadIcon /> Breakdowns
          </Button>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6" data-kpis>
        <MetricCard label="Assigned" value={num(k.assigned)} hint={`${num(k.imported)} imported · ${num(k.notCalledYet)} not called yet`} />
        <MetricCard label="Calls made" value={num(k.calls)} hint={`${num(k.contactsCalled)} contacts · ${k.avgAttempts ?? "–"} per contact`} />
        <MetricCard label="Picked up" value={num(k.pickedUp)} hint={`${pct(k.pickupRate)} of calls`} />
        <MetricCard label="Not picked up" value={num(k.notPickedUp)} hint={`${num(k.unpicked)} waiting on the Unpicked list`} tone={k.unpicked ? "warning" : "default"} />
        <MetricCard label="Closed - Won" value={num(k.won)} hint={`${pct(k.winRate)} of answered calls · ${pct(k.conversionRate)} of people reached`} tone="success" />
        <MetricCard label="Revenue (ETB)" value={num(k.revenue)} hint={`${num(k.lost)} closed - lost`} />
        <MetricCard label="Interested" value={pct(k.interestRate)} hint="Of people reached: won, payment pending, follow-up or callback" />
        <MetricCard label="Pending follow-ups" value={num(k.pendingFollowUps)} hint={`${num(k.overdueFollowUps)} overdue`} tone={k.overdueFollowUps ? "danger" : "default"} />
      </div>

      {data.trend.length > 0 && (
        <ChartFrame title="Calls by day" description="Calls made, picked up and won each day" table={{ columns: ["Date", "Calls", "Picked up", "Won", "Revenue (ETB)"], rows: data.trend.map((d) => [d.date, d.calls, d.pickedUp, d.won, d.revenue]) }}>
          <LinesChart
            data={data.trend.map((d) => ({ date: d.date.slice(5), calls: d.calls, pickedUp: d.pickedUp, won: d.won }))}
            xKey="date"
            series={[
              { key: "calls", label: "Calls", color: CAT[0] },
              { key: "pickedUp", label: "Picked up", color: CAT[1] },
              { key: "won", label: "Won", color: CAT[2] },
            ]}
          />
        </ChartFrame>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">By agent, against the team</CardTitle>
          <CardDescription>The workbook&apos;s Sales Summary by Agent, and more. ▼ marks a figure clearly below the team.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full min-w-max text-xs" data-agent-table>
            <thead className="text-muted-foreground">
              <tr>
                {["Agent", "Calls", "Contacts", "Picked up", "Pick-up rate", "Won", "Win rate", "Revenue", "Calls per contact", "Follow-ups done", "Overdue", "No notes", "Free demo offered", "Benefits explained"].map((h) => (
                  <th key={h} className="px-2 py-1 text-left font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.agents.map((a) => (
                <tr key={a.agentId} className="border-t">
                  <td className="px-2 py-1.5 font-medium">{a.name}</td>
                  <td className="px-2 py-1.5 tabular-nums">{a.calls}</td>
                  <td className="px-2 py-1.5 tabular-nums">{a.contacts}</td>
                  <td className="px-2 py-1.5 tabular-nums">{a.pickedUp}</td>
                  <td className="px-2 py-1.5"><Cmp v={a.pickupRate} team={data.team.pickupRate} /></td>
                  <td className="px-2 py-1.5 tabular-nums">{a.won}</td>
                  <td className="px-2 py-1.5"><Cmp v={a.winRate} team={data.team.winRate} /></td>
                  <td className="px-2 py-1.5 tabular-nums">{a.revenue.toLocaleString()}</td>
                  <td className="px-2 py-1.5"><Cmp v={a.avgAttempts} team={data.team.avgAttempts} unit="" lowerIsBetter margin={(data.team.avgAttempts ?? 0) * 0.5} /></td>
                  <td className="px-2 py-1.5"><Cmp v={a.followUpCompletion} team={data.team.followUpCompletion} margin={15} /></td>
                  <td className={cn("px-2 py-1.5 tabular-nums", a.overdue >= 5 && "font-semibold text-[#D93025]")}>{a.overdue}</td>
                  <td className="px-2 py-1.5"><Cmp v={a.emptyNotes} team={data.team.emptyNotes} lowerIsBetter margin={20} /></td>
                  <td className="px-2 py-1.5"><Cmp v={a.demoOffered} team={data.team.demoOffered} margin={20} /></td>
                  <td className="px-2 py-1.5"><Cmp v={a.benefitsExplained} team={data.team.benefitsExplained} margin={20} /></td>
                </tr>
              ))}
              {data.agents.length > 0 && (
                <tr className="border-t-2 bg-muted/40 font-medium">
                  <td className="px-2 py-1.5">Team average</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.calls}</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.contacts}</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.pickedUp}</td>
                  <td className="px-2 py-1.5">{pct(data.team.pickupRate)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.won}</td>
                  <td className="px-2 py-1.5">{pct(data.team.winRate)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.revenue.toLocaleString()}</td>
                  <td className="px-2 py-1.5">{data.team.avgAttempts ?? "–"}</td>
                  <td className="px-2 py-1.5">{pct(data.team.followUpCompletion)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{data.teamAverage.overdue}</td>
                  <td className="px-2 py-1.5">{pct(data.team.emptyNotes)}</td>
                  <td className="px-2 py-1.5">{pct(data.team.demoOffered)}</td>
                  <td className="px-2 py-1.5">{pct(data.team.benefitsExplained)}</td>
                </tr>
              )}
            </tbody>
          </table>
          {!data.agents.length && <p className="text-sm text-muted-foreground">No calls with these filters.</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangleIcon className="size-4 text-[#E8710A]" /> Where each agent can improve
            </CardTitle>
            <CardDescription>Compared with the team, only where there are enough calls to judge.</CardDescription>
          </CardHeader>
          <CardContent>
            {!data.insights.length && <p className="text-sm text-muted-foreground">Nothing stands out.</p>}
            <ul className="space-y-1.5 text-sm" data-insights>
              {data.insights.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <span className={cn("mt-0.5 h-fit shrink-0 rounded px-1.5 text-[10px] font-semibold uppercase", x.severity === "high" ? "bg-[#D93025]/10 text-[#D93025]" : "bg-[#E8710A]/10 text-[#E8710A]")}>{x.severity === "high" ? "Major" : "Watch"}</span>
                  <span>
                    <span className="font-medium">{x.name}</span> · <span className="text-muted-foreground">{x.area}:</span> {x.text}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What the notes say</CardTitle>
            <CardDescription>
              {data.notes.total} calls with notes ({pct(data.notes.withNotes)} of calls). Themes found by words in English and Amharic; {data.notes.unmatched} notes fit none.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-2 text-sm" data-note-themes>
              {data.notes.themes.map((t) => (
                <li key={t.key}>
                  <div className="flex items-center gap-2">
                    <span className="flex-1">{t.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {t.count} · {pct(t.share)}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${t.share ?? 0}%`, background: CAT[0] }} />
                  </div>
                  {t.examples.length > 0 && <p className="mt-0.5 truncate text-xs text-muted-foreground">“{t.examples[0]}”</p>}
                </li>
              ))}
            </ul>
            <div className="space-y-2 rounded-lg border p-2">
              <div className="flex flex-wrap gap-2">
                <Input placeholder="Ask about the notes (optional)" value={question} onChange={(e) => setQuestion(e.target.value)} className="h-8 flex-1 text-xs" />
                <Button size="sm" variant="outline" disabled={aiBusy || !data.notes.total} onClick={askAi} data-notes-ai>
                  {aiBusy ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />} Analyze the notes with AI
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Sends the notes (without names or phone numbers) to the AI Admin set up. Counts as one question.</p>
              {ai && <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: String(marked.parse(ai.replace(/</g, "&lt;"))) }} />}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Every question, answer by answer</h2>
      </div>
      <div className="grid gap-4 lg:grid-cols-2" data-breakdowns>
        {data.breakdowns.map((b) => (
          <ChartFrame
            key={b.key}
            title={b.label}
            description={b.total ? `${b.total} answers${b.key === "reason_not_picked" ? " (calls not answered)" : ""}. The table also shows how often each ended in Closed - Won.` : "No answers yet"}
            table={{ columns: ["Answer", "Count", "Share", "Won", "Win rate"], rows: b.rows.map((r) => [r.value, r.count, pct(r.share), r.won, pct(r.winRate)]) }}
          >
            <BarsChart horizontal labelWidth={150} height={Math.max(120, b.rows.length * 30 + 30)} data={b.rows.map((r) => ({ answer: r.value.length > 26 ? `${r.value.slice(0, 25)}…` : r.value, count: r.count }))} xKey="answer" series={[{ key: "count", label: "Answers", color: CAT[0] }]} />
          </ChartFrame>
        ))}
      </div>
    </div>
  );
}
