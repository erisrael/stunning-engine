"use client";

// The export window used across Myseed: before anything is downloaded, a preview of exactly what will come out, and
// the choices: which rows (filtered as on the page, every row, or only the rows ticked), which columns (all, some, in
// any order), a search inside the rows, sorting, grouping, a totals row, and the format (Excel, CSV or PDF), with a
// file name and the page's orientation for the PDF. The file is made in the browser from the rows the page gives (or
// fetches from its own export address), so every export works the same way.
//
// Pages open it with openExport({ ... }). Links to an export address (…?format=xlsx|csv) open it by themselves
// (RichExportHost listens for them); data-export-* attributes on the link add every-row and ticked-row choices:
//   data-export-title="Chapa transactions"   data-export-all="/api/...&format=csv"
//   data-export-key="Reference"              data-export-selected="ref1,ref2"
//   data-export="off"                        leaves a link alone (a template download, for example)

import * as React from "react";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, FileSpreadsheetIcon, FileTextIcon, Loader2Icon, PrinterIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ColumnPicker, PreviewTable } from "@/components/app/export-columns";
import { cn } from "@/lib/utils";

export type ExportTable = { headers: string[]; rows: string[][]; info?: [string, string][] };
export type ExportScope = "filtered" | "all" | "selected" | "page";
export type ExportSource = { count?: number | null; hint?: string; load: () => Promise<ExportTable> };
export type ExportFormat = "xlsx" | "csv" | "pdf";
export type ExportRequest = {
  title: string;
  sources: Partial<Record<ExportScope, ExportSource>>;
  start?: ExportScope;
  format?: ExportFormat;
  // Columns ticked at first (all when not given).
  columns?: string[];
  // Text about the export (filters, who and when) for the PDF and the Excel About sheet.
  info?: [string, string][];
  // Called before the file is made (to record the export); returning false stops it.
  onExport?: (x: { scope: ExportScope; rows: number; columns: string[]; format: ExportFormat }) => Promise<boolean | void> | boolean | void;
};

const SCOPE_LABEL: Record<ExportScope, string> = { filtered: "Filtered rows", all: "Every row", selected: "Selected rows", page: "This page" };
const SCOPE_HINT: Record<ExportScope, string> = { filtered: "As the page shows them, with its filters", all: "Every row, without the page's filters", selected: "Only the rows you ticked", page: "The rows on screen now" };
const FORMATS: { key: ExportFormat; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "xlsx", label: "Excel", hint: "Styled sheet, filters on, frozen header, totals; a sheet per group", icon: FileSpreadsheetIcon },
  { key: "csv", label: "CSV", hint: "Plain rows for any spreadsheet or system", icon: FileTextIcon },
  { key: "pdf", label: "PDF", hint: "A4 report with the company header, page numbers and totals", icon: PrinterIcon },
];

// ---------------------------------------------------------------------------------------------------------------
// Opening it
// ---------------------------------------------------------------------------------------------------------------

let opener: ((r: ExportRequest) => void) | null = null;
export function openExport(r: ExportRequest) {
  if (opener) opener(r);
  else toast.error("The export window is not ready yet. Try again in a moment.");
}

// A table from rows already on the page (objects or arrays).
export function tableOf(headers: string[], rows: (string[] | Record<string, unknown>)[]): ExportTable {
  return { headers, rows: rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? "")) : headers.map((h) => cellText((r as Record<string, unknown>)[h])))) };
}
const cellText = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v));

// ---------------------------------------------------------------------------------------------------------------
// Reading an export address (CSV, Excel or JSON) into rows
// ---------------------------------------------------------------------------------------------------------------

function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') (cell += '"'), i++;
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell), out.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), out.push(row);
  return out;
}

// Report files start with a few "Label, value" lines and a blank line before the table: those become the info.
function tableFromGrid(grid: string[][]): ExportTable {
  const blank = (r: string[]) => r.every((c) => !c.trim());
  const firstBlank = grid.slice(0, 40).findIndex(blank);
  let info: [string, string][] = [];
  let body = grid;
  if (firstBlank > 0 && grid.slice(0, firstBlank).every((r) => r.filter((c) => c.trim()).length <= 2)) {
    info = grid.slice(0, firstBlank).filter((r) => r[0]?.trim()).map((r) => [r[0]!.trim(), (r[1] ?? "").trim()] as [string, string]);
    body = grid.slice(firstBlank + 1);
  }
  body = body.filter((r) => !blank(r));
  const headers = (body[0] ?? []).map((h) => h.trim().replace(/^'/, ""));
  const rows = body.slice(1).map((r) => headers.map((_, i) => (r[i] ?? "").replace(/^'(?=[=+\-@])/, "")));
  return { headers, rows, info };
}

async function xlsxToGrid(buf: ArrayBuffer): Promise<string[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  // The data sheet: the one with the most rows (reports put a Summary sheet first).
  const ws = [...wb.worksheets].sort((a, b) => b.rowCount - a.rowCount)[0];
  if (!ws) return [];
  const grid: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r) => {
    const vals = (r.values as unknown[]).slice(1).map((v) => {
      if (v == null) return "";
      if (v instanceof Date) return v.toISOString().slice(0, 19).replace("T", " ");
      if (typeof v === "object") {
        const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
        return o.richText ? o.richText.map((x) => x.text).join("") : String(o.text ?? o.result ?? "");
      }
      return String(v);
    });
    grid.push(vals);
  });
  return grid;
}

// A CSV text (from a server action, say) as rows.
export const tableFromCsv = (text: string): ExportTable => tableFromGrid(parseCsv(text));

export async function fetchTable(url: string): Promise<ExportTable> {
  const u = new URL(url, window.location.origin);
  if (u.searchParams.get("format") === "xlsx") u.searchParams.set("format", "csv");
  let res = await fetch(u.toString(), { credentials: "same-origin" });
  // An address that only makes Excel: read the workbook instead.
  if (!res.ok && u.searchParams.get("format") === "csv") {
    u.searchParams.set("format", "xlsx");
    res = await fetch(u.toString(), { credentials: "same-origin" });
  }
  if (!res.ok) throw new Error((await res.text()).slice(0, 300) || `The export answered ${res.status}.`);
  const type = res.headers.get("Content-Type") ?? "";
  if (/spreadsheetml|excel/.test(type)) return tableFromGrid(await xlsxToGrid(await res.arrayBuffer()));
  if (/json/.test(type)) {
    const j = (await res.json()) as unknown;
    const list = (Array.isArray(j) ? j : ((j as { rows?: unknown[]; data?: unknown[] }).rows ?? (j as { data?: unknown[] }).data ?? [])) as Record<string, unknown>[];
    const headers = [...new Set(list.flatMap((r) => (r && typeof r === "object" && !Array.isArray(r) ? Object.keys(r) : [])))];
    return tableOf(headers, list);
  }
  return tableFromGrid(parseCsv(await res.text()));
}

// ---------------------------------------------------------------------------------------------------------------
// Making the files
// ---------------------------------------------------------------------------------------------------------------

const NUM = /^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$/;
const asNumber = (s: string) => (NUM.test(s.trim()) ? Number(s.trim().replace(/,/g, "")) : null);
// A column is a number column when nearly all its filled cells are numbers (and it is not a phone or a reference).
function numberColumns(headers: string[], rows: string[][]) {
  return new Set(
    headers.filter((h, i) => {
      if (/phone|mobile|tel|id$|ref|code|number|no\.?$|year|zip|postal|account/i.test(h) && !/amount|total|count|sum|paid|price|fee|balance/i.test(h)) return false;
      const filled = rows.map((r) => r[i] ?? "").filter((c) => c.trim());
      return filled.length > 0 && filled.filter((c) => asNumber(c) !== null).length / filled.length >= 0.95;
    }),
  );
}
const fmtNum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const csvCell = (v: string) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && asNumber(s) === null) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.dataset.export = "off";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

type Shaped = { headers: string[]; rows: string[][]; groups: { label: string; rows: string[][] }[] | null; totals: (string | null)[] | null; numeric: Set<string> };

async function makeXlsx(s: Shaped, title: string, info: [string, string][]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Myseed";
  wb.created = new Date();
  const green = "FF074924";
  const sheet = (name: string, rows: string[][], withTotals: boolean) => {
    const ws = wb.addWorksheet(name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.headers.map((h, i) => ({ header: h, key: String(i), width: Math.min(60, Math.max(10, h.length + 2, ...rows.slice(0, 300).map((r) => (r[i] ?? "").length + 2))) }));
    for (const r of rows) ws.addRow(s.headers.map((h, i) => (s.numeric.has(h) ? (asNumber(r[i] ?? "") ?? r[i] ?? "") : (r[i] ?? ""))));
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: green } }));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(1, s.headers.length) } };
    s.headers.forEach((h, i) => s.numeric.has(h) && (ws.getColumn(i + 1).numFmt = "#,##0.##"));
    if (withTotals && s.totals) {
      const sums = s.headers.map((h, i) => (s.numeric.has(h) ? rows.reduce((a, r) => a + (asNumber(r[i] ?? "") ?? 0), 0) : null));
      const t = ws.addRow(sums.map((v, i) => (i === 0 && v === null ? `Total (${rows.length} rows)` : (v ?? ""))));
      t.font = { bold: true };
      t.eachCell((c) => (c.border = { top: { style: "thin" } }));
    }
  };
  sheet("Data", s.rows, true);
  if (s.groups && s.groups.length > 1) for (const g of s.groups.slice(0, 40)) sheet(g.label, g.rows, true);
  const about = wb.addWorksheet("About");
  about.columns = [{ width: 24 }, { width: 80 }];
  about.addRow([title]).font = { bold: true, size: 15, color: { argb: green } };
  about.addRow([]);
  for (const [k, v] of [...info, ["Rows", String(s.rows.length)], ["Columns", s.headers.join(", ")], ["Exported", new Date().toLocaleString()]] as [string, string][]) about.addRow([k, v]).getCell(1).font = { bold: true };
  if (s.groups && s.groups.length > 1) {
    about.addRow([]);
    about.addRow(["Group", "Rows"]).font = { bold: true };
    for (const g of s.groups) about.addRow([g.label, g.rows.length]);
  }
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function makeCsv(s: Shaped) {
  const lines = [s.headers, ...s.rows, ...(s.totals ? [s.totals.map((v, i) => (i === 0 && v === null ? "Total" : (v ?? "")))] : [])].map((r) => r.map(csvCell).join(","));
  return new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

function pdfHtml(s: Shaped, title: string, info: [string, string][], landscape: boolean) {
  const table = (rows: string[][]) => {
    const sums = s.totals ? s.headers.map((h, i) => (s.numeric.has(h) ? rows.reduce((a, r) => a + (asNumber(r[i] ?? "") ?? 0), 0) : null)) : null;
    return `<table><thead><tr>${s.headers.map((h) => `<th class="${s.numeric.has(h) ? "n" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${s.headers.map((h, i) => `<td class="${s.numeric.has(h) ? "n" : ""}">${esc(r[i] ?? "")}</td>`).join("")}</tr>`).join("")}${sums ? `<tr class="t">${sums.map((v, i) => `<td class="${v !== null ? "n" : ""}">${v !== null ? fmtNum(v) : i === 0 ? `Total (${rows.length})` : ""}</td>`).join("")}</tr>` : ""}</tbody></table>`;
  };
  const meta = [...info, ["Rows", fmtNum(s.rows.length)], ["Exported", new Date().toLocaleString()]] as [string, string][];
  const groups = s.groups && s.groups.length > 1 ? s.groups : null;
  const body = groups ? `<table class="sum"><thead><tr><th>Group</th><th class="n">Rows</th><th class="n">Share</th></tr></thead><tbody>${groups.map((g) => `<tr><td>${esc(g.label)}</td><td class="n">${fmtNum(g.rows.length)}</td><td class="n">${Math.round((g.rows.length / Math.max(1, s.rows.length)) * 100)}%</td></tr>`).join("")}</tbody></table>${groups.map((g) => `<h2>${esc(g.label)} <small>${fmtNum(g.rows.length)} rows</small></h2>${table(g.rows)}`).join("")}` : table(s.rows);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:12mm 10mm 14mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:7pt sans-serif;color:#8a919c}@bottom-left{content:"${esc(title).replace(/"/g, "")}";font:7pt sans-serif;color:#8a919c}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
body{font:8pt "Segoe UI",Arial,"Noto Sans Ethiopic",sans-serif;color:#292d34;margin:0}
header{display:flex;gap:10px;align-items:center;border-bottom:2px solid #074924;padding-bottom:6px;margin-bottom:8px}
header img{height:34px}h1{font-size:15pt;margin:0}dl{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;margin:0 0 8px;font-size:7.5pt;color:#656f7d}dt{font-weight:600;color:#292d34}
h2{font-size:10pt;margin:10px 0 3px;break-after:avoid}h2 small{font-weight:400;color:#656f7d;font-size:7.5pt}
table{width:100%;border-collapse:collapse;margin-bottom:6px}thead{display:table-header-group}tr{break-inside:avoid}
th{background:#074924;color:#fff;text-align:left;padding:3px 4px;font-size:7pt;font-weight:600}td{border-bottom:1px solid #e8eaed;padding:2px 4px;vertical-align:top;word-break:break-word}
tbody tr:nth-child(even){background:#fafbfc}.n{text-align:right;font-variant-numeric:tabular-nums}tr.t td{font-weight:700;border-top:1.5px solid #292d34;background:#f4f8f2}
table.sum{width:auto;min-width:50%}
.bar{position:sticky;top:0;background:#e9ebef;padding:8px;text-align:center}@media print{.bar{display:none}}
</style></head><body><div class="bar"><button onclick="print()">Print or save as PDF</button></div><header><img src="/api/branding/logo" alt=""><div><h1>${esc(title)}</h1></div></header><dl>${meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd style="margin:0">${esc(v)}</dd>`).join("")}</dl>${body}<script>window.addEventListener("load",()=>setTimeout(()=>print(),400))</script></body></html>`;
}

// ---------------------------------------------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------------------------------------------

type Prefs = { format: ExportFormat; columns: string[] | null; totals: boolean; orientation: "auto" | "portrait" | "landscape" };
const prefKey = (title: string) => `myseed.export.${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`;

export function RichExportHost() {
  const [req, setReq] = React.useState<ExportRequest | null>(null);
  React.useEffect(() => {
    opener = (r) => setReq(r);
    // Export links anywhere in the app open this window instead of downloading straight away.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.dataset.export === "off" || a.hasAttribute("download")) return;
      const u = new URL(a.href, window.location.origin);
      const format = u.searchParams.get("format");
      const isExport = a.dataset.export === "on" || (u.origin === window.location.origin && u.pathname.startsWith("/api/") && !u.pathname.startsWith("/api/templates") && (format === "xlsx" || format === "csv"));
      if (!isExport) return;
      e.preventDefault();
      e.stopPropagation();
      const title = a.dataset.exportTitle || a.closest("[data-export-title]")?.getAttribute("data-export-title") || document.title.replace(/\s*[|·-].*$/, "") || "Export";
      const keyCol = a.dataset.exportKey;
      const selected = a.dataset.exportSelected ? new Set(a.dataset.exportSelected.split(",").filter(Boolean)) : null;
      const sources: ExportRequest["sources"] = { filtered: { load: () => fetchTable(u.toString()) } };
      if (a.dataset.exportAll) sources.all = { load: () => fetchTable(a.dataset.exportAll!) };
      if (keyCol && selected?.size)
        sources.selected = {
          count: selected.size,
          load: async () => {
            const t = await fetchTable(u.toString());
            const at = t.headers.indexOf(keyCol);
            return { ...t, rows: at < 0 ? [] : t.rows.filter((r) => selected.has(r[at] ?? "")) };
          },
        };
      setReq({ title, sources, start: selected?.size ? "selected" : "filtered", format: format === "csv" ? "csv" : "xlsx" });
    };
    document.addEventListener("click", onClick, true);
    // CSV files the page makes itself (a list exported in the browser) come here too before they download, so they
    // get the same preview and choices. Files marked data-export="off" (saving one's own sheet) download as they are.
    const click = HTMLAnchorElement.prototype.click;
    const revoke = URL.revokeObjectURL;
    // Pages let go of the file right after the click; it is kept until it has been read here.
    const reading = new Set<string>();
    URL.revokeObjectURL = (url: string) => {
      if (reading.has(url)) return;
      revoke.call(URL, url);
    };
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      const name = this.download || "";
      if (this.dataset.export === "off" || !/\.csv$/i.test(name) || !this.href.startsWith("blob:")) return click.call(this);
      const href = this.href;
      reading.add(href);
      const self = this;
      void fetch(href)
        .then((r) => r.text())
        .then((text) => {
          const t = tableFromCsv(text);
          if (!t.headers.length) return click.call(self);
          setReq({ title: name.replace(/\.csv$/i, "").replace(/[-_]+/g, " ").trim() || "Export", format: "xlsx", sources: { filtered: { count: t.rows.length, hint: "The rows this page exports", load: async () => t } } });
        })
        .catch(() => click.call(self))
        .finally(() => {
          reading.delete(href);
          setTimeout(() => revoke.call(URL, href), 5000);
        });
    };
    return () => {
      opener = null;
      document.removeEventListener("click", onClick, true);
      HTMLAnchorElement.prototype.click = click;
      URL.revokeObjectURL = revoke;
    };
  }, []);
  return req ? <ExportDialog req={req} onClose={() => setReq(null)} /> : null;
}

function ExportDialog({ req, onClose }: { req: ExportRequest; onClose: () => void }) {
  const scopes = (["selected", "filtered", "page", "all"] as const).filter((k) => req.sources[k]);
  const [scope, setScope] = React.useState<ExportScope>(req.start && req.sources[req.start] ? req.start : scopes[0]!);
  const [table, setTable] = React.useState<ExportTable | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const saved = React.useMemo<Partial<Prefs>>(() => {
    try {
      return JSON.parse(localStorage.getItem(prefKey(req.title)) ?? "{}") as Partial<Prefs>;
    } catch {
      return {};
    }
  }, [req.title]);
  const [format, setFormat] = React.useState<ExportFormat>(req.format ?? saved.format ?? "xlsx");
  const [cols, setCols] = React.useState<string[] | null>(null);
  const [q, setQ] = React.useState("");
  const [sortBy, setSortBy] = React.useState("");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [groupBy, setGroupBy] = React.useState("");
  const [totals, setTotals] = React.useState(saved.totals ?? true);
  const [orientation, setOrientation] = React.useState<Prefs["orientation"]>(saved.orientation ?? "auto");
  const [name, setName] = React.useState(req.title);
  const [busy, setBusy] = React.useState(false);

  // Each choice of rows is read once and kept while the window is open.
  const cache = React.useRef(new Map<ExportScope, ExportTable>());
  React.useEffect(() => {
    let live = true;
    const have = cache.current.get(scope);
    if (have) return void (setTable(have), setLoading(false), setError(null));
    setLoading(true);
    setError(null);
    req.sources[scope]!
      .load()
      .then((t) => {
        if (!live) return;
        cache.current.set(scope, t);
        setTable(t);
        setLoading(false);
      })
      .catch((e: unknown) => live && (setError(e instanceof Error ? e.message : "The rows could not be read."), setLoading(false)));
    return () => void (live = false);
  }, [scope, req.sources]);

  // Columns: the page's (or remembered) choice, kept to the columns this export has.
  const headers = table?.headers ?? [];
  React.useEffect(() => {
    if (!table || cols) return;
    const want = req.columns ?? saved.columns ?? null;
    const keep = want?.filter((c) => table.headers.includes(c));
    // A report's "Group" column that only repeats another column starts unticked.
    const g = table.headers.indexOf("Group");
    const repeats = g >= 0 && table.headers.some((h, i) => i !== g && table.rows.length > 0 && table.rows.every((r) => (r[i] ?? "") === (r[g] ?? "")));
    setCols(keep?.length ? keep : repeats ? table.headers.filter((h) => h !== "Group") : table.headers);
  }, [table, cols, req.columns, saved.columns]);
  const chosen = (cols ?? headers).filter((c) => headers.includes(c));

  const shaped = React.useMemo<Shaped | null>(() => {
    if (!table) return null;
    const idx = chosen.map((c) => table.headers.indexOf(c));
    let rows = table.rows;
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      rows = rows.filter((r) => r.some((c) => c.toLowerCase().includes(n)));
    }
    const out = rows.map((r) => idx.map((i) => r[i] ?? ""));
    const numeric = numberColumns(chosen, out);
    const si = chosen.indexOf(sortBy);
    if (si >= 0) {
      const num = numeric.has(sortBy);
      out.sort((a, b) => {
        const x = a[si] ?? "";
        const y = b[si] ?? "";
        const c = num ? (asNumber(x) ?? 0) - (asNumber(y) ?? 0) : x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
        return sortDir === "asc" ? c : -c;
      });
    }
    const gi = chosen.indexOf(groupBy);
    let groups: Shaped["groups"] = null;
    if (gi >= 0) {
      const m = new Map<string, string[][]>();
      for (const r of out) {
        const k = r[gi]?.trim() || "(empty)";
        m.set(k, [...(m.get(k) ?? []), r]);
      }
      groups = [...m].map(([label, rs]) => ({ label, rows: rs })).sort((a, b) => b.rows.length - a.rows.length);
    }
    const totalsRow = totals && numeric.size ? chosen.map((h, i) => (numeric.has(h) ? fmtNum(out.reduce((a, r) => a + (asNumber(r[i] ?? "") ?? 0), 0)) : null)) : null;
    return { headers: chosen, rows: out, groups, totals: totalsRow, numeric };
  }, [table, chosen, q, sortBy, sortDir, groupBy, totals]);

  const info = [...(req.info ?? []), ...(table?.info ?? []), ["Rows chosen", SCOPE_LABEL[scope]] as [string, string], ...(q.trim() ? [["Search", q.trim()] as [string, string]] : []), ...(groupBy ? [["Grouped by", groupBy] as [string, string]] : []), ...(sortBy ? [["Sorted by", `${sortBy} (${sortDir === "asc" ? "A to Z" : "Z to A"})`] as [string, string]] : [])];

  const go = async () => {
    if (!shaped || !shaped.headers.length) return toast.error("Choose at least one column.");
    try {
      localStorage.setItem(prefKey(req.title), JSON.stringify({ format, columns: cols, totals, orientation } satisfies Prefs));
    } catch {}
    const file = (name.trim() || req.title).replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) || "export";
    setBusy(true);
    try {
      if (req.onExport && (await req.onExport({ scope, rows: shaped.rows.length, columns: shaped.headers, format })) === false) return setBusy(false);
      if (format === "csv") download(makeCsv(shaped), `${file}.csv`);
      else if (format === "xlsx") download(await makeXlsx(shaped, name || req.title, info), `${file}.xlsx`);
      else {
        const landscape = orientation === "auto" ? shaped.headers.length > 7 : orientation === "landscape";
        const w = window.open("", "_blank");
        if (!w) throw new Error("The browser blocked the PDF window. Allow pop-ups for this site.");
        w.document.write(pdfHtml(shaped, name || req.title, info, landscape));
        w.document.close();
      }
      toast.success(`${shaped.rows.length.toLocaleString()} rows exported`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The export did not finish.");
    }
    setBusy(false);
  };

  const sel = "h-8 rounded-md border bg-background px-2 text-xs";
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-5xl" data-rich-export>
        <DialogHeader>
          <DialogTitle>Export: {req.title}</DialogTitle>
          <DialogDescription>Check the preview, choose the rows, columns and format, then download.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="space-y-3">
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-xs font-semibold">Rows</legend>
              {scopes.map((k) => (
                <label key={k} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm", scope === k && "border-primary bg-primary/5")} data-export-scope={k}>
                  <input type="radio" name="export-scope" className="mt-1 accent-[var(--primary)]" checked={scope === k} onChange={() => setScope(k)} />
                  <span>
                    <span className="font-medium">{SCOPE_LABEL[k]}</span>
                    {req.sources[k]!.count != null && <span className="ml-1 text-xs text-muted-foreground">({req.sources[k]!.count!.toLocaleString()})</span>}
                    <span className="block text-xs text-muted-foreground">{req.sources[k]!.hint ?? SCOPE_HINT[k]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-xs font-semibold">Format</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {FORMATS.map((f) => (
                  <button key={f.key} type="button" title={f.hint} aria-pressed={format === f.key} onClick={() => setFormat(f.key)} className={cn("flex flex-col items-center gap-1 rounded-lg border p-2 text-xs", format === f.key ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted")} data-export-format={f.key}>
                    <f.icon className="size-4" />
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">{FORMATS.find((f) => f.key === format)!.hint}</p>
            </fieldset>
            <div className="grid gap-2 text-xs">
              <label className="grid gap-1">
                <span className="font-semibold">File name</span>
                <Input className="h-8 text-xs" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="grid grid-cols-[1fr_auto] gap-1">
                <label className="grid gap-1">
                  <span className="font-semibold">Sort by</span>
                  <select className={sel} value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort by">
                    <option value="">As on the page</option>
                    {chosen.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <Button type="button" size="icon" variant="outline" className="mt-auto size-8" disabled={!sortBy} aria-label={sortDir === "asc" ? "Ascending" : "Descending"} onClick={() => setSortDir(sortDir === "asc" ? "desc" : "asc")}>
                  {sortDir === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
                </Button>
              </div>
              <label className="grid gap-1">
                <span className="font-semibold">Group by</span>
                <select className={sel} value={groupBy} onChange={(e) => setGroupBy(e.target.value)} aria-label="Group by">
                  <option value="">No grouping</option>
                  {chosen.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" className="accent-[var(--primary)]" checked={totals} onChange={(e) => setTotals(e.target.checked)} /> Totals row for number columns
              </label>
              {format === "pdf" && (
                <label className="grid gap-1">
                  <span className="font-semibold">Page</span>
                  <select className={sel} value={orientation} onChange={(e) => setOrientation(e.target.value as Prefs["orientation"])} aria-label="Orientation">
                    <option value="auto">A4, turned to fit the columns</option>
                    <option value="portrait">A4 portrait</option>
                    <option value="landscape">A4 landscape</option>
                  </select>
                </label>
              )}
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <div>
              <p className="mb-1 text-xs font-semibold">Columns</p>
              {headers.length ? <ColumnPicker columns={headers.map((h) => ({ key: h, label: h }))} value={chosen} onChange={(v) => setCols(v)} defaults={req.columns?.filter((c) => headers.includes(c))} /> : <p className="text-xs text-muted-foreground">{loading ? "Reading the rows…" : "No columns."}</p>}
            </div>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-2 left-2 size-3.5 text-muted-foreground" />
              <Input className="h-8 pl-7 text-xs" placeholder="Only rows containing… (optional)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Only rows containing" />
            </div>
            <PreviewTable labels={shaped?.headers ?? []} rows={(shaped?.rows ?? []).slice(0, 60)} total={shaped ? shaped.rows.length : null} loading={loading} error={error} />
            {shaped?.groups && shaped.groups.length > 1 && (
              <p className="text-xs text-muted-foreground">
                {shaped.groups.length} groups: {shaped.groups.slice(0, 6).map((g) => `${g.label} (${g.rows.length})`).join(", ")}
                {shaped.groups.length > 6 ? "…" : ""}
              </p>
            )}
            {shaped?.totals && <p className="text-xs text-muted-foreground">Totals: {shaped.headers.map((h, i) => (shaped.totals![i] !== null ? `${h} ${shaped.totals![i]}` : null)).filter(Boolean).join(" · ")}</p>}
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">{shaped ? `${shaped.rows.length.toLocaleString()} rows × ${shaped.headers.length} columns` : ""}</span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={go} disabled={busy || loading || !!error || !shaped?.headers.length} data-export-go>
              {busy ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />} Download {FORMATS.find((f) => f.key === format)!.label}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
