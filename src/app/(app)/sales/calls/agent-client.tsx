"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BookOpenTextIcon, Loader2Icon, PhoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { contactDetailAction, logCallAction, setMyCallLayoutAction } from "@/app/actions/sales-calls";
import { CONTACT_STATUS_LABEL, LAYOUT_LABEL, type CallConfig, type CallLayout } from "@/lib/sales-calls";
import type { AttemptRow, ContactRow, ListScope } from "@/server/sales-calls";
import { displayName, FormLayout, otherName, PricePanel, RegisteredBadge, SheetLayout, WizardLayout, type Answers } from "./call-form";

const SCOPES: { key: ListScope; label: string }[] = [
  { key: "today", label: "Today's list" },
  { key: "open", label: "All to call" },
  { key: "followups", label: "Follow-ups" },
  { key: "unpicked", label: "Unpicked" },
  { key: "closed", label: "Closed" },
];

export const FLAG_CLS: Record<string, string> = {
  OVERDUE: "bg-[#D93025]/10 text-[#D93025]",
  "Due today": "bg-[#E8710A]/10 text-[#E8710A]",
  Upcoming: "bg-muted text-muted-foreground",
  Done: "bg-[#188038]/10 text-[#188038]",
};
export const STATUS_CLS: Record<string, string> = { open: "bg-[#1a73e8]/10 text-[#1a73e8]", unpicked: "bg-[#E8710A]/10 text-[#E8710A]", closed: "bg-[#188038]/10 text-[#188038]" };

export function StatusChips({ c }: { c: ContactRow }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-medium", STATUS_CLS[c.status])}>{c.status === "closed" ? c.outcome ?? "Closed" : CONTACT_STATUS_LABEL[c.status]}</span>
      {c.followUpFlag && c.status !== "closed" && <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-medium", FLAG_CLS[c.followUpFlag])}>{c.followUpFlag === "OVERDUE" ? "Follow-up overdue" : `Follow-up ${c.followUpFlag.toLowerCase()}`}</span>}
      {c.attempts > 0 && <span className="text-[10px] text-muted-foreground">{c.attempts} {c.attempts === 1 ? "call" : "calls"}{c.recalls ? ` · sent back ${c.recalls}×` : ""}</span>}
    </span>
  );
}

export function AttemptsTable({ attempts }: { attempts: AttemptRow[] }) {
  if (!attempts.length) return <p className="text-xs text-muted-foreground">Not called yet.</p>;
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th className="px-2 py-1 text-left font-medium">#</th>
            <th className="px-2 py-1 text-left font-medium">When</th>
            <th className="px-2 py-1 text-left font-medium">Agent</th>
            <th className="px-2 py-1 text-left font-medium">Result</th>
            <th className="px-2 py-1 text-left font-medium">Outcome</th>
            <th className="px-2 py-1 text-left font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {attempts.map((a) => (
            <tr key={a.id} className="border-t align-top">
              <td className="px-2 py-1 tabular-nums">{a.attemptNo}</td>
              <td className="px-2 py-1 whitespace-nowrap">{new Date(a.calledAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Addis_Ababa" })}</td>
              <td className="px-2 py-1">{a.agentName ?? ""}</td>
              <td className="px-2 py-1">{String(a.answers.call_result ?? "")}</td>
              <td className="px-2 py-1">
                {String(a.answers.outcome ?? "")}
                {a.amount ? ` · ${a.amount.toLocaleString()} ETB` : ""}
                {a.answers.reason_lost ? ` · ${a.answers.reason_lost}` : ""}
              </td>
              <td className="px-2 py-1 whitespace-pre-line">{String(a.answers.notes ?? "")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AgentClient({ cfg, layout: initialLayout, contacts, scope, date }: { cfg: CallConfig; layout: CallLayout; contacts: ContactRow[]; scope: ListScope; date: string | null }) {
  const router = useRouter();
  const [layout, setLayout] = React.useState<CallLayout>(initialLayout);
  const [sel, setSel] = React.useState<string | null>(contacts.find((c) => c.status === "open")?.id ?? null);
  const [detail, setDetail] = React.useState<{ contact: ContactRow; attempts: AttemptRow[] } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [showScript, setShowScript] = React.useState(false);

  React.useEffect(() => {
    if (!sel) return setDetail(null);
    let live = true;
    contactDetailAction(sel).then((r) => live && (r.ok ? setDetail(r.data as never) : toast.error(r.error)));
    return () => {
      live = false;
    };
  }, [sel]);

  const changeLayout = async (l: CallLayout) => {
    setLayout(l);
    const r = await setMyCallLayoutAction(l);
    if (!r.ok) toast.error(r.error);
  };

  const save = async (contactId: string, a: Answers) => {
    setBusy(contactId);
    const r = await logCallAction(contactId, { answers: a, layout });
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    const st = (r.data as { status: string }).status;
    toast.success(st === "closed" ? "Saved. The contact is closed." : st === "unpicked" ? "Saved. Not picked up: it goes to the Unpicked list for Operations." : "Saved. It stays on your list.");
    // Next: the following contact still to call.
    const i = contacts.findIndex((c) => c.id === contactId);
    const next = contacts.slice(i + 1).find((c) => c.status === "open") ?? contacts.find((c) => c.status === "open" && c.id !== contactId);
    setSel(next?.id ?? null);
    setFormKey((k) => k + 1);
    router.refresh();
  };

  const href = (s: ListScope) => `/sales/calls?tab=list&scope=${s}${date ? `&date=${date}` : ""}`;
  const open = contacts.filter((c) => c.status === "open").length;

  return (
    <div className="space-y-3" data-calls-agent>
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Which contacts">
          {SCOPES.map((s) => (
            <Link key={s.key} href={href(s.key)} className={cn("rounded-full border px-3 py-1 text-xs", scope === s.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")} data-scope={s.key}>
              {s.label}
            </Link>
          ))}
        </nav>
        <form action="/sales/calls" className="flex items-center gap-1 text-xs">
          <input type="hidden" name="tab" value="list" />
          <input type="hidden" name="scope" value={scope === "today" ? "all" : scope} />
          <label className="text-muted-foreground" htmlFor="list-date">
            List of
          </label>
          <Input id="list-date" type="date" name="date" defaultValue={date ?? ""} className="h-7 w-36 text-xs" />
          <Button size="xs" variant="outline" type="submit">
            Show
          </Button>
          {date && (
            <Link href={`/sales/calls?tab=list&scope=${scope}`} className="text-primary hover:underline">
              Any date
            </Link>
          )}
        </form>
        <div className="ml-auto flex items-center gap-2">
          {cfg.layouts.length > 1 && (
            <select aria-label="Layout" className="h-8 rounded-md border bg-background px-2 text-xs" value={layout} onChange={(e) => changeLayout(e.target.value as CallLayout)} data-layout-picker>
              {cfg.layouts.map((l) => (
                <option key={l} value={l}>
                  {LAYOUT_LABEL[l]}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" variant="outline" onClick={() => setShowScript(!showScript)}>
            <BookOpenTextIcon /> Script and prices
          </Button>
        </div>
      </div>

      {showScript && (
        <Card>
          <CardContent className="grid gap-4 pt-4 lg:grid-cols-[2fr_1fr]">
            <ol className="space-y-2 text-xs">
              {cfg.script.map((s, i) => (
                <li key={i} className="rounded-md border p-2">
                  <p className="font-semibold">
                    {s.step} · {s.title}
                  </p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed">{s.script}</p>
                  {s.objective && <p className="mt-1 text-muted-foreground">{s.objective}</p>}
                </li>
              ))}
            </ol>
            <PricePanel cfg={cfg} />
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        {contacts.length} {contacts.length === 1 ? "contact" : "contacts"}
        {open !== contacts.length ? `, ${open} to call` : ""}. A call that is not answered goes to the Unpicked list; Operations sends it back to be called again.
      </p>

      {layout === "sheet" && (scope === "today" || scope === "open" || scope === "followups") ? (
        <SheetLayout key={formKey} cfg={cfg} contacts={contacts} busyId={busy} onSave={save} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(260px,360px)_1fr]">
          <div className="max-h-[70vh] space-y-1.5 overflow-auto pr-1" role="listbox" aria-label="Contacts">
            {!contacts.length && <p className="rounded-lg border p-4 text-sm text-muted-foreground">Nobody here. {scope === "today" ? "Operations shares today's list when it is imported." : ""}</p>}
            {contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={sel === c.id}
                onClick={() => setSel(c.id)}
                className={cn("w-full rounded-lg border p-2 text-left text-sm transition-colors", sel === c.id ? "border-primary bg-primary/5" : "hover:bg-muted/50", c.status !== "open" && "opacity-75")}
                data-contact={c.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{displayName(c)}</p>
                    {otherName(c) && <p className="truncate text-xs text-muted-foreground">{otherName(c)}</p>}
                  </div>
                  <RegisteredBadge c={c} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.phone}
                  {c.grade ? ` · ${c.grade}` : ""} · list of {c.importDate}
                </p>
                <div className="mt-1">
                  <StatusChips c={c} />
                </div>
              </button>
            ))}
          </div>

          <Card className="min-w-0">
            {!detail ? (
              <CardContent className="py-10 text-center text-sm text-muted-foreground">{sel ? <Loader2Icon className="mx-auto animate-spin" /> : "Choose a contact."}</CardContent>
            ) : (
              <>
                <CardHeader className="space-y-1 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{displayName(detail.contact)}</CardTitle>
                    <RegisteredBadge c={detail.contact} />
                    <StatusChips c={detail.contact} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <a href={`tel:${detail.contact.phone}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline" data-call-phone>
                      <PhoneIcon className="size-4" /> {detail.contact.phone}
                    </a>
                    {detail.contact.phoneAlt && (
                      <a href={`tel:${detail.contact.phoneAlt}`} className="text-primary hover:underline">
                        {detail.contact.phoneAlt}
                      </a>
                    )}
                    {otherName(detail.contact) && <span className="text-muted-foreground">{otherName(detail.contact)}</span>}
                    {detail.contact.grade && <span>{detail.contact.grade}</span>}
                    {detail.contact.children !== null && <span>{detail.contact.children} children</span>}
                  </div>
                  {Object.keys(detail.contact.extra).length > 0 && (
                    <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                      {Object.entries(detail.contact.extra).map(([k, v]) => (
                        <div key={k}>
                          <dt className="inline">{k}: </dt>
                          <dd className="inline text-foreground">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  <AttemptsTable attempts={detail.attempts} />
                  {detail.contact.status === "open" ? (
                    <div className="rounded-lg border p-3">
                      <p className="mb-3 text-sm font-semibold">Call {detail.contact.attempts + 1}</p>
                      {layout === "wizard" ? (
                        <WizardLayout key={`${sel}-${formKey}`} cfg={cfg} busy={busy === sel} onSave={(a) => save(detail.contact.id, a)} />
                      ) : (
                        <FormLayout key={`${sel}-${formKey}`} cfg={cfg} busy={busy === sel} onSave={(a) => save(detail.contact.id, a)} />
                      )}
                    </div>
                  ) : (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm">
                      {detail.contact.status === "closed" ? `Closed: ${detail.contact.outcome ?? ""}.` : "Not picked up. It waits on the Unpicked list until Operations sends it back to be called again."}
                    </p>
                  )}
                </CardContent>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
