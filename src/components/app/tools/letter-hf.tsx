"use client";

// Letters: the header and footer a letter is printed with. The company letterhead (Admin's, the default), the
// company's own headers and footers (Admin keeps them), the ready-made ones (the MYSEED banner and others), the
// person's saved ones (from Documents or here), or one designed for this letter in the header and footer designer.

import * as React from "react";
import { toast } from "sonner";
import { Building2Icon, PanelTopIcon, PencilRulerIcon, SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getCompanyTemplateAction, getFileAction, listCompanyTemplatesAction, listFilesAction, saveCompanyTemplateAction, saveFileAction } from "@/app/actions/tools";
import { DEFAULT_HF, HF_PRESETS, layoutOf, type Fields, type HeaderFooter } from "./page-layout";
import { HFDesignerDialog, ZonesPreview } from "./doc-layout-panel";
import type { Letterhead } from "@/lib/tools";
import { cn } from "@/lib/utils";

// The company letterhead as a header and footer, to design from it.
export function letterheadHF(lh: Letterhead): HeaderFooter {
  return {
    ...DEFAULT_HF,
    header: { left: [lh.company, lh.tagline].filter(Boolean).join("\n") ? "{company}" : "", center: "", right: "{address}\n{phone}\n{email}\n{website}" },
    footer: { left: [lh.company, lh.footer].filter(Boolean).join("\n"), center: "{address}", right: "{phone}\n{email}\n{website}" },
    logo: "left",
    ruleUnderHeader: true,
    ruleOverFooter: true,
    size: 8,
    color: "#475569",
  };
}
const clean = (raw: unknown) => layoutOf({ source: "custom", hf: raw }).hf;

type Option = { key: string; label: string; group: "company" | "ready" | "mine"; load: () => Promise<HeaderFooter | null> };

export function LetterHFButton({ value, onChange, letterhead, fields, canManage }: { value: HeaderFooter | null; onChange: (hf: HeaderFooter | null, label: string) => void; letterhead: Letterhead; fields: Fields; canManage: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [designing, setDesigning] = React.useState(false);
  const [options, setOptions] = React.useState<Option[]>([]);
  const [pick, setPick] = React.useState<{ key: string; hf: HeaderFooter | null; label: string }>({ key: value ? "current" : "letterhead", hf: value, label: value ? "This letter's own" : "Company letterhead" });
  const logo = letterhead.logo || "/api/branding/logo";
  React.useEffect(() => {
    if (!open) return;
    setPick({ key: value ? "current" : "letterhead", hf: value, label: value ? "This letter's own" : "Company letterhead" });
    void (async () => {
      const [co, mine] = await Promise.all([listCompanyTemplatesAction("hf"), listFilesAction("hf")]);
      const company: Option[] = co.ok ? ((co.data as { id: string; title: string; isDefault: boolean }[]) ?? []).map((t) => ({ key: `co:${t.id}`, label: `${t.title}${t.isDefault ? " (default)" : ""}`, group: "company" as const, load: async () => { const r = await getCompanyTemplateAction("hf", t.id); return r.ok ? clean((r.data as { data: unknown }).data) : null; } })) : [];
      const own: Option[] = mine.ok ? ((mine.data as { id: string; title: string }[]) ?? []).map((t) => ({ key: `my:${t.id}`, label: t.title, group: "mine" as const, load: async () => { const r = await getFileAction("hf", t.id); return r.ok ? clean((r.data as { data: unknown }).data) : null; } })) : [];
      const ready: Option[] = HF_PRESETS.map((p) => ({ key: `ready:${p.key}`, label: p.label, group: "ready" as const, load: async () => p.hf }));
      setOptions([...company, ...ready, ...own]);
    })();
  }, [open, value]);
  const choose = async (o: Option) => {
    const hf = await o.load();
    if (!hf) return toast.error("That header and footer could not be read.");
    setPick({ key: o.key, hf, label: o.label });
  };
  const shown = pick.hf;
  const groupTitle = { company: "Company headers and footers", ready: "Ready-made", mine: "My saved ones" } as const;
  const card = (key: string, label: string, hint: string, on: () => void) => (
    <button key={key} type="button" onClick={on} className={cn("rounded-lg border p-2 text-left text-sm", pick.key === key && "border-primary bg-primary/5")} data-letter-hf={key}>
      <span className="block truncate font-medium">{label}</span>
      <span className="block text-[11px] text-muted-foreground">{hint}</span>
    </button>
  );
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-letter-hf-open>
        <PanelTopIcon /> Header and footer: {value ? "chosen" : "company letterhead"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl" data-letter-hf-dialog>
          <DialogHeader>
            <DialogTitle>Header and footer of the letter</DialogTitle>
            <DialogDescription>The company letterhead, a company header and footer, a ready-made one, one of yours, or design one. It is used on the page, in the PDF, in Word and in the design.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-3">
            {card("letterhead", "Company letterhead", "Admin's official letterhead (default)", () => setPick({ key: "letterhead", hf: null, label: "Company letterhead" }))}
            {value && card("current", "This letter's own", "As it is now", () => setPick({ key: "current", hf: value, label: "This letter's own" }))}
          </div>
          {(["company", "ready", "mine"] as const).map((g) => {
            const list = options.filter((o) => o.group === g);
            if (!list.length) return g === "company" ? <p key={g} className="text-xs text-muted-foreground">{canManage ? "No company headers and footers yet: design one, then save it for the company." : "Admin has not added company headers and footers yet."}</p> : null;
            return (
              <div key={g} className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold">{g === "company" && <Building2Icon className="size-3.5 text-primary" />}{groupTitle[g]}</p>
                <div className="grid gap-2 sm:grid-cols-3">{list.map((o) => card(o.key, o.label, g === "company" ? "Kept by Admin" : g === "ready" ? "Ready-made" : "Saved by you", () => void choose(o)))}</div>
              </div>
            );
          })}
          <div className="space-y-4 rounded-md border bg-white p-3 text-slate-900" data-letter-hf-preview>
            {shown ? (
              <>
                <ZonesPreview z={shown.header} hf={shown} f={fields} where="header" logo={logo} />
                <p className="text-center text-xs text-slate-400">Letter text</p>
                <ZonesPreview z={shown.footer} hf={shown} f={fields} where="footer" logo={logo} />
              </>
            ) : (
              <p className="text-center text-xs text-slate-500">The company letterhead: {letterhead.company}, its logo and contacts, and the footer with the address and contacts.</p>
            )}
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setDesigning(true)} data-letter-hf-design>
                <PencilRulerIcon /> Design it…
              </Button>
              {shown && (
                <Button variant="ghost" onClick={async () => { const n = window.prompt("Name it, to keep it under My saved ones", pick.label); if (!n?.trim()) return; const r = await saveFileAction("hf", { title: n.trim(), data: { ...shown, raw: undefined } }); if (r.ok) toast.success("Saved"); else toast.error(r.error); }}>
                  <SaveIcon /> Keep as mine
                </Button>
              )}
              {canManage && shown && (
                <Button variant="ghost" onClick={async () => { const n = window.prompt("Name of the company header and footer", pick.label); if (!n?.trim()) return; const r = await saveCompanyTemplateAction("hf", { title: n.trim(), data: { ...shown, raw: undefined } }); if (r.ok) toast.success("Everyone can now choose it"); else toast.error(r.error); }} data-letter-hf-company>
                  <Building2Icon /> Save for the company
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button onClick={() => (onChange(pick.hf, pick.label), setOpen(false))} data-letter-hf-use>Use it</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {designing && (
        <HFDesignerDialog open onOpenChange={(v) => !v && setDesigning(false)} hf={pick.hf ?? letterheadHF(letterhead)} pageW={210} fields={fields} logo={logo} onSave={(hf) => (setPick({ key: "current", hf, label: "Designed for this letter" }), onChange(hf, "Designed for this letter"))} />
      )}
    </>
  );
}
