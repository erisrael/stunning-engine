"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, Loader2Icon, PlusIcon, RotateCcwIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { saveCallConfigAction } from "@/app/actions/sales-calls";
import { DEFAULT_CALL_CONFIG, LAYOUT_LABEL, LAYOUTS, type CallConfig, type CallField, type FieldType } from "@/lib/sales-calls";
import { FormLayout, WizardLayout } from "./call-form";

const TYPES: { key: FieldType; label: string }[] = [
  { key: "select", label: "List (choose one)" },
  { key: "text", label: "Short text" },
  { key: "longtext", label: "Long text" },
  { key: "number", label: "Number" },
  { key: "date", label: "Date" },
];

function FieldEditor({ f, all, onChange, onMove, onRemove, first, last }: { f: CallField; all: CallField[]; onChange: (f: CallField) => void; onMove: (d: -1 | 1) => void; onRemove: () => void; first: boolean; last: boolean }) {
  const core = f.key === "call_result" || f.key === "outcome";
  const cond = f.showWhen ? all.find((x) => x.key === f.showWhen!.field) : null;
  return (
    <div className="space-y-2 rounded-lg border p-3 text-xs" data-field-editor={f.key}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-col">
          <Button size="icon" variant="ghost" className="size-5" disabled={first} onClick={() => onMove(-1)} aria-label="Up">
            <ArrowUpIcon className="size-3" />
          </Button>
          <Button size="icon" variant="ghost" className="size-5" disabled={last} onClick={() => onMove(1)} aria-label="Down">
            <ArrowDownIcon className="size-3" />
          </Button>
        </div>
        <Input aria-label="Question" value={f.label} onChange={(e) => onChange({ ...f, label: e.target.value })} className="h-8 min-w-64 flex-1 text-sm font-medium" />
        <select aria-label="Kind of answer" className="h-8 rounded border bg-background px-1" value={f.type} disabled={f.builtIn} onChange={(e) => onChange({ ...f, type: e.target.value as FieldType, options: e.target.value === "select" ? f.options ?? [] : undefined })}>
          {TYPES.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          <Checkbox checked={f.visible} disabled={core} onCheckedChange={(v) => onChange({ ...f, visible: !!v })} /> Asked
        </label>
        <label className="flex items-center gap-1">
          <Checkbox checked={f.required} disabled={core} onCheckedChange={(v) => onChange({ ...f, required: !!v })} /> Required
        </label>
        {f.builtIn ? <span className="text-muted-foreground">From the workbook</span> : (
          <Button size="icon" variant="ghost" className="size-7" onClick={onRemove} aria-label="Remove the question">
            <Trash2Icon className="size-3.5" />
          </Button>
        )}
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <label className="flex flex-col gap-1">
          Script step (heading in the form)
          <Input value={f.step ?? ""} onChange={(e) => onChange({ ...f, step: e.target.value })} className="h-8" />
        </label>
        <label className="flex flex-col gap-1">
          Help under the question
          <Input value={f.help ?? ""} onChange={(e) => onChange({ ...f, help: e.target.value })} className="h-8" />
        </label>
        {f.type === "select" && (
          <label className="flex flex-col gap-1 md:col-span-2">
            Choices (one per line)
            <Textarea rows={Math.min(9, Math.max(2, (f.options ?? []).length))} value={(f.options ?? []).join("\n")} onChange={(e) => onChange({ ...f, options: e.target.value.split("\n") })} onBlur={(e) => onChange({ ...f, options: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} />
          </label>
        )}
        <div className="flex flex-wrap items-center gap-1 md:col-span-2">
          Ask it
          <select
            className="h-8 rounded border bg-background px-1"
            value={f.showWhen?.field ?? ""}
            disabled={core && f.key === "call_result"}
            onChange={(e) => onChange({ ...f, showWhen: e.target.value ? { field: e.target.value, in: [] } : null })}
            aria-label="Ask it when"
          >
            <option value="">always</option>
            {all
              .filter((x) => x.key !== f.key && x.type === "select")
              .map((x) => (
                <option key={x.key} value={x.key}>
                  when {x.label} is…
                </option>
              ))}
          </select>
          {cond &&
            (cond.options ?? []).map((o) => (
              <label key={o} className="flex items-center gap-1 rounded border px-1.5 py-0.5">
                <Checkbox checked={f.showWhen!.in.includes(o)} onCheckedChange={(v) => onChange({ ...f, showWhen: { field: cond.key, in: v ? [...f.showWhen!.in, o] : f.showWhen!.in.filter((x) => x !== o) } })} /> {o}
              </label>
            ))}
        </div>
      </div>
    </div>
  );
}

export function SetupClient({ config }: { config: CallConfig }) {
  const router = useRouter();
  const [c, setC] = React.useState<CallConfig>(config);
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState<"form" | "wizard" | null>(null);
  const setField = (i: number, f: CallField) => setC({ ...c, fields: c.fields.map((x, j) => (j === i ? f : x)) });
  const move = (i: number, d: -1 | 1) => {
    const fs = [...c.fields];
    [fs[i], fs[i + d]] = [fs[i + d], fs[i]];
    setC({ ...c, fields: fs });
  };
  const save = async () => {
    setBusy(true);
    const r = await saveCallConfigAction(c);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setC(r.data as CallConfig);
    toast.success("Call form saved. Agents see it on their next contact.");
    router.refresh();
  };
  return (
    <div className="space-y-4" data-calls-setup>
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy} data-save-setup>
          {busy ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} Save
        </Button>
        <Button variant="outline" onClick={() => setPreview(preview === "form" ? null : "form")}>Try the form</Button>
        <Button variant="outline" onClick={() => setPreview(preview === "wizard" ? null : "wizard")}>Try step by step</Button>
        <Button variant="ghost" onClick={() => confirm("Go back to the workbook's questions, prices and script? Save afterwards to keep it.") && setC(DEFAULT_CALL_CONFIG)}>
          <RotateCcwIcon /> Back to the workbook
        </Button>
      </div>
      {preview && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Try it (nothing is saved)</CardTitle>
          </CardHeader>
          <CardContent>{preview === "form" ? <FormLayout cfg={c} busy={false} onSave={() => toast.info("This is only a try-out.")} /> : <WizardLayout cfg={c} busy={false} onSave={() => toast.info("This is only a try-out.")} />}</CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Layouts agents may use</CardTitle>
          <CardDescription>Agents pick the one that suits them among those ticked; new agents start with the default.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4 text-sm">
          {LAYOUTS.map((l) => (
            <label key={l} className="flex items-center gap-2">
              <Checkbox
                checked={c.layouts.includes(l)}
                onCheckedChange={(v) => {
                  const ls = v ? [...c.layouts, l] : c.layouts.filter((x) => x !== l);
                  if (!ls.length) return;
                  setC({ ...c, layouts: ls, defaultLayout: ls.includes(c.defaultLayout) ? c.defaultLayout : ls[0] });
                }}
                data-layout={l}
              />
              {LAYOUT_LABEL[l]}
            </label>
          ))}
          <label className="flex items-center gap-2">
            Default
            <select className="h-8 rounded border bg-background px-2" value={c.defaultLayout} onChange={(e) => setC({ ...c, defaultLayout: e.target.value as CallConfig["defaultLayout"] })}>
              {c.layouts.map((l) => (
                <option key={l} value={l}>
                  {LAYOUT_LABEL[l]}
                </option>
              ))}
            </select>
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Questions</CardTitle>
          <CardDescription>In the order asked. The workbook&apos;s questions can be renamed, hidden, made required and given other choices; Call Result and Call Outcome / Status are always asked. Your own questions show in the dashboard and the export too.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {c.fields.map((f, i) => (
            <FieldEditor key={f.key} f={f} all={c.fields} first={i === 0} last={i === c.fields.length - 1} onChange={(nf) => setField(i, nf)} onMove={(d) => move(i, d)} onRemove={() => setC({ ...c, fields: c.fields.filter((_, j) => j !== i) })} />
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const key = `q_${Date.now().toString(36)}`;
              setC({ ...c, fields: [...c.fields, { key, label: "New question", type: "select", options: ["Yes", "No"], required: false, visible: true, builtIn: false, step: "", showWhen: { field: "call_result", in: ["Answered"] } }] });
            }}
            data-add-question
          >
            <PlusIcon /> Add a question
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Plans and prices</CardTitle>
          <CardDescription>Plan Chosen sets the amount (ETB) of a call. The plan names must match the choices of Plan Chosen.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {c.prices.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input aria-label="Plan" value={p.plan} onChange={(e) => setC({ ...c, prices: c.prices.map((x, j) => (j === i ? { ...x, plan: e.target.value } : x)) })} className="h-8 w-32" />
              <label className="flex items-center gap-1">Months <Input type="number" min={1} value={p.months} onChange={(e) => setC({ ...c, prices: c.prices.map((x, j) => (j === i ? { ...x, months: Number(e.target.value) } : x)) })} className="h-8 w-16" /></label>
              <label className="flex items-center gap-1">Price (ETB) <Input type="number" min={0} value={p.price} onChange={(e) => setC({ ...c, prices: c.prices.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)) })} className="h-8 w-24" /></label>
              <label className="flex items-center gap-1">Old monthly rate <Input type="number" min={0} value={p.oldMonthly} onChange={(e) => setC({ ...c, prices: c.prices.map((x, j) => (j === i ? { ...x, oldMonthly: Number(e.target.value) } : x)) })} className="h-8 w-20" /></label>
              <span className="text-muted-foreground">{p.months ? `${Math.round(p.price / p.months)} per month` : ""}</span>
              <Button size="icon" variant="ghost" className="size-7" onClick={() => setC({ ...c, prices: c.prices.filter((_, j) => j !== i) })} aria-label="Remove plan">
                <Trash2Icon className="size-3.5" />
              </Button>
            </div>
          ))}
          <Button size="xs" variant="outline" onClick={() => setC({ ...c, prices: [...c.prices, { plan: "", months: 1, price: 0, oldMonthly: 0 }] })}>
            <PlusIcon /> Add a plan
          </Button>
          <label className="flex flex-col gap-1">
            Note under the prices
            <Textarea rows={2} value={c.priceNote} onChange={(e) => setC({ ...c, priceNote: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            Closing tips for agents (one per line)
            <Textarea rows={4} value={c.tips.join("\n")} onChange={(e) => setC({ ...c, tips: e.target.value.split("\n") })} />
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Call script</CardTitle>
          <CardDescription>Shown to agents next to the questions of the same step (ደረጃ 3 goes with Step 3).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {c.script.map((s, i) => (
            <div key={i} className="grid gap-2 rounded-lg border p-2 md:grid-cols-[10rem_1fr]">
              <div className="space-y-1">
                <Input aria-label="Step" value={s.step} onChange={(e) => setC({ ...c, script: c.script.map((x, j) => (j === i ? { ...x, step: e.target.value } : x)) })} className="h-8" />
                <Input aria-label="Title" value={s.title} onChange={(e) => setC({ ...c, script: c.script.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} className="h-8" />
                <Button size="xs" variant="ghost" onClick={() => setC({ ...c, script: c.script.filter((_, j) => j !== i) })}>
                  <Trash2Icon /> Remove
                </Button>
              </div>
              <div className="space-y-1">
                <Textarea aria-label="What the agent says" rows={3} value={s.script} onChange={(e) => setC({ ...c, script: c.script.map((x, j) => (j === i ? { ...x, script: e.target.value } : x)) })} />
                <Input aria-label="Objective" placeholder="Key objective and guidance" value={s.objective} onChange={(e) => setC({ ...c, script: c.script.map((x, j) => (j === i ? { ...x, objective: e.target.value } : x)) })} className="h-8" />
              </div>
            </div>
          ))}
          <Button size="xs" variant="outline" onClick={() => setC({ ...c, script: [...c.script, { step: `Step ${c.script.length + 1}`, title: "", script: "", objective: "" }] })}>
            <PlusIcon /> Add a step
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
