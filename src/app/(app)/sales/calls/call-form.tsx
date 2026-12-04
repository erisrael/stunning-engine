"use client";

// The call form in the three layouts Admin can allow: Form (every question on one page, grouped by script step),
// Step by step (one question, then Next) and Sheet (one row per contact, like the Excel log).
import * as React from "react";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { amountFor, fieldShown, REGISTERED_AS_LABEL, type CallConfig, type CallField, type ScriptStep } from "@/lib/sales-calls";
import type { ContactRow } from "@/server/sales-calls";

export type Answers = Record<string, string>;

export function FieldInput({ f, value, onChange, disabled, compact, autoFocus }: { f: CallField; value: string; onChange: (v: string) => void; disabled?: boolean; compact?: boolean; autoFocus?: boolean }) {
  const cls = cn("w-full rounded-md border bg-background px-2 text-sm disabled:opacity-40", compact ? "h-8" : "h-9");
  if (f.type === "select")
    return (
      <select aria-label={f.label} className={cls} value={value} disabled={disabled} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} data-call-field={f.key}>
        <option value="">{compact ? "" : "Choose…"}</option>
        {(f.options ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  if (f.type === "longtext")
    return compact ? (
      <Input aria-label={f.label} className="h-8 min-w-48" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} data-call-field={f.key} />
    ) : (
      <Textarea aria-label={f.label} rows={4} value={value} disabled={disabled} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} data-call-field={f.key} />
    );
  return <Input aria-label={f.label} className={compact ? "h-8" : undefined} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} min={f.type === "number" ? 0 : undefined} value={value} disabled={disabled} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} data-call-field={f.key} />;
}

// The script step for a form step ("Step 3: …" goes with "ደረጃ 3"), by its number.
export function scriptFor(step: string | undefined, script: ScriptStep[]) {
  const n = step?.match(/\d+/)?.[0];
  return n ? script.find((s) => s.step.match(/\d+/)?.[0] === n) ?? null : null;
}

function ScriptHint({ s }: { s: ScriptStep | null }) {
  if (!s) return null;
  return (
    <details className="rounded-md border bg-muted/30 px-2 py-1 text-xs" open>
      <summary className="cursor-pointer font-medium">
        {s.step} · {s.title}
      </summary>
      <p className="mt-1 whitespace-pre-line leading-relaxed">{s.script}</p>
      {s.objective && <p className="mt-1 text-muted-foreground">{s.objective}</p>}
    </details>
  );
}

const missing = (cfg: CallConfig, a: Answers) => cfg.fields.filter((f) => f.required && fieldShown(f, a) && !String(a[f.key] ?? "").trim());

function AmountLine({ cfg, a }: { cfg: CallConfig; a: Answers }) {
  const amount = amountFor(a.plan_chosen, cfg.prices);
  if (!amount) return null;
  return <p className="text-sm">Amount: <span className="font-semibold tabular-nums">{amount.toLocaleString()} ETB</span> ({a.plan_chosen})</p>;
}

// Form: every question asked so far, grouped by script step.
export function FormLayout({ cfg, onSave, busy }: { cfg: CallConfig; onSave: (a: Answers) => void; busy: boolean }) {
  const [a, setA] = React.useState<Answers>({});
  const shown = cfg.fields.filter((f) => fieldShown(f, a));
  const groups: { step: string; fields: CallField[] }[] = [];
  for (const f of shown) {
    const step = f.step ?? "";
    const g = groups.at(-1);
    if (g && g.step === step) g.fields.push(f);
    else groups.push({ step, fields: [f] });
  }
  const need = missing(cfg, a);
  return (
    <div className="space-y-4" data-call-layout="form">
      {groups.map((g, i) => (
        <section key={`${g.step}-${i}`} className="space-y-2">
          {g.step && <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.step}</h3>}
          <ScriptHint s={scriptFor(g.step, cfg.script)} />
          <div className="grid gap-3 sm:grid-cols-2">
            {g.fields.map((f) => (
              <label key={f.key} className={cn("flex flex-col gap-1 text-sm", f.type === "longtext" && "sm:col-span-2")}>
                <span>
                  {f.label}
                  {f.required && <span className="text-destructive"> *</span>}
                </span>
                <FieldInput f={f} value={a[f.key] ?? ""} onChange={(v) => setA({ ...a, [f.key]: v })} />
                {f.help && <span className="text-xs text-muted-foreground">{f.help}</span>}
              </label>
            ))}
          </div>
        </section>
      ))}
      <AmountLine cfg={cfg} a={a} />
      <Button disabled={busy || need.length > 0} onClick={() => onSave(a)} data-save-call>
        {busy ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Save call
      </Button>
      {need.length > 0 && <p className="text-xs text-muted-foreground">Still to answer: {need.map((f) => f.label).join(", ")}</p>}
    </div>
  );
}

// Step by step: one question at a time; questions that do not apply are skipped; a summary before saving.
export function WizardLayout({ cfg, onSave, busy }: { cfg: CallConfig; onSave: (a: Answers) => void; busy: boolean }) {
  const [a, setA] = React.useState<Answers>({});
  const [i, setI] = React.useState(0);
  const shown = cfg.fields.filter((f) => fieldShown(f, a));
  const done = i >= shown.length;
  const f = shown[Math.min(i, shown.length - 1)];
  const canNext = !f?.required || !!String(a[f.key] ?? "").trim();
  const next = () => canNext && setI(i + 1);
  return (
    <div className="space-y-3" data-call-layout="wizard">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((Math.min(i, shown.length) / Math.max(1, shown.length)) * 100)}%` }} />
        </div>
        {done ? "Review" : `${i + 1} of ${shown.length}`}
      </div>
      {!done && f ? (
        <div
          className="space-y-3"
          onKeyDown={(e) => {
            if (e.key === "Enter" && f.type !== "longtext") (e.preventDefault(), next());
          }}
        >
          {f.step && <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{f.step}</p>}
          <ScriptHint s={scriptFor(f.step, cfg.script)} />
          <label className="flex flex-col gap-2">
            <span className="text-base font-medium">
              {f.label}
              {f.required && <span className="text-destructive"> *</span>}
            </span>
            {f.type === "select" && (f.options ?? []).length <= 9 ? (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={f.label}>
                {(f.options ?? []).map((o) => (
                  <Button
                    key={o}
                    type="button"
                    size="sm"
                    variant={a[f.key] === o ? "default" : "outline"}
                    role="radio"
                    aria-checked={a[f.key] === o}
                    onClick={() => {
                      const na = { ...a, [f.key]: o };
                      setA(na);
                      setI(i + 1);
                    }}
                    data-choice={o}
                  >
                    {o}
                  </Button>
                ))}
              </div>
            ) : (
              <FieldInput key={f.key} f={f} value={a[f.key] ?? ""} onChange={(v) => setA({ ...a, [f.key]: v })} autoFocus />
            )}
            {f.help && <span className="text-xs text-muted-foreground">{f.help}</span>}
          </label>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={i === 0} onClick={() => setI(i - 1)}>
              <ArrowLeftIcon /> Back
            </Button>
            <Button size="sm" disabled={!canNext} onClick={next} data-wizard-next>
              {f.required || a[f.key] ? "Next" : "Skip"} <ArrowRightIcon />
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            {shown
              .filter((x) => a[x.key])
              .map((x) => (
                <React.Fragment key={x.key}>
                  <dt className="text-muted-foreground">{x.label}</dt>
                  <dd>
                    <button type="button" className="text-left hover:underline" onClick={() => setI(shown.indexOf(x))}>
                      {a[x.key]}
                    </button>
                  </dd>
                </React.Fragment>
              ))}
          </dl>
          <AmountLine cfg={cfg} a={a} />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setI(Math.max(0, shown.length - 1))}>
              <ArrowLeftIcon /> Back
            </Button>
            <Button disabled={busy || missing(cfg, a).length > 0} onClick={() => onSave(a)} data-save-call>
              {busy ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Save call
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// Sheet: like the Excel log, one row per contact still to call; a question that does not apply is greyed out.
export function SheetLayout({ cfg, contacts, onSave, busyId }: { cfg: CallConfig; contacts: ContactRow[]; onSave: (contactId: string, a: Answers) => void; busyId: string | null }) {
  const [rows, setRows] = React.useState<Record<string, Answers>>({});
  const cols = cfg.fields.filter((f) => f.visible);
  const open = contacts.filter((c) => c.status === "open");
  if (!open.length) return <p className="text-sm text-muted-foreground">Nobody to call in this list.</p>;
  return (
    <div className="overflow-auto rounded-lg border" data-call-layout="sheet">
      <table className="w-full min-w-max border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            <th className="sticky left-0 z-20 bg-muted px-2 py-2 text-left font-medium">Contact</th>
            <th className="px-2 py-2 text-left font-medium">Phone</th>
            <th className="px-2 py-2 text-left font-medium">Calls</th>
            {cols.map((f) => (
              <th key={f.key} className="px-2 py-2 text-left font-medium whitespace-nowrap">
                {f.label}
                {f.required && <span className="text-destructive"> *</span>}
              </th>
            ))}
            <th className="px-2 py-2" />
          </tr>
        </thead>
        <tbody>
          {open.map((c) => {
            const a = rows[c.id] ?? {};
            const need = missing(cfg, a);
            return (
              <tr key={c.id} className="border-t align-top" data-sheet-row={c.id}>
                <td className="sticky left-0 z-[1] bg-card px-2 py-1.5">
                  <RegisteredBadge c={c} />
                  <div className="font-medium">{displayName(c)}</div>
                  {otherName(c) && <div className="text-muted-foreground">{otherName(c)}</div>}
                </td>
                <td className="px-2 py-1.5 whitespace-nowrap">
                  <a className="text-primary hover:underline" href={`tel:${c.phone}`}>
                    {c.phone}
                  </a>
                </td>
                <td className="px-2 py-1.5 tabular-nums">{c.attempts}</td>
                {cols.map((f) => (
                  <td key={f.key} className="px-1 py-1">
                    <FieldInput compact f={f} value={a[f.key] ?? ""} disabled={!fieldShown(f, a)} onChange={(v) => setRows({ ...rows, [c.id]: { ...a, [f.key]: v } })} />
                  </td>
                ))}
                <td className="px-2 py-1">
                  <Button size="xs" disabled={busyId === c.id || need.length > 0} title={need.length ? `Still to answer: ${need.map((f) => f.label).join(", ")}` : undefined} onClick={() => onSave(c.id, a)}>
                    {busyId === c.id ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Save
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const displayName = (c: Pick<ContactRow, "registeredAs" | "parentName" | "studentName">) => (c.registeredAs === "student" ? c.studentName || c.parentName : c.parentName || c.studentName) || "No name";
export const otherName = (c: Pick<ContactRow, "registeredAs" | "parentName" | "studentName">) => (c.registeredAs === "student" ? (c.parentName ? `Parent: ${c.parentName}` : null) : c.studentName ? `Student: ${c.studentName}` : null);

export function RegisteredBadge({ c }: { c: Pick<ContactRow, "registeredAs"> }) {
  return (
    <span className={cn("inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold", c.registeredAs === "student" ? "bg-[#9334e6]/10 text-[#9334e6]" : "bg-[#1a73e8]/10 text-[#1a73e8]")} data-registered-as={c.registeredAs}>
      Registered as {REGISTERED_AS_LABEL[c.registeredAs]}
    </span>
  );
}

// Pricing & Offers and the closing tips, for the agent during the call.
export function PricePanel({ cfg }: { cfg: CallConfig }) {
  return (
    <div className="space-y-2 text-xs">
      <table className="w-full">
        <thead className="text-muted-foreground">
          <tr>
            <th className="text-left font-medium">Plan</th>
            <th className="text-right font-medium">Price</th>
            <th className="text-right font-medium">Per month</th>
            <th className="text-right font-medium">Saving</th>
          </tr>
        </thead>
        <tbody>
          {cfg.prices.map((p) => {
            const full = p.months * p.oldMonthly;
            return (
              <tr key={p.plan}>
                <td>{p.plan}</td>
                <td className="text-right tabular-nums">{p.price.toLocaleString()} ETB</td>
                <td className="text-right tabular-nums">{Math.round(p.price / p.months).toLocaleString()}</td>
                <td className="text-right tabular-nums">{full > p.price ? `${Math.round(((full - p.price) / full) * 100)}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cfg.priceNote && <p className="text-muted-foreground">{cfg.priceNote}</p>}
      {cfg.tips.length > 0 && (
        <ol className="list-decimal space-y-0.5 pl-4">
          {cfg.tips.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
