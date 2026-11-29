// A Word letter (.docx or .dotx) drawn as a design, so a template made from it looks like the file: its header and
// footer (or the company letterhead), its paragraphs with their font, size, colour and spacing, its tables with their
// column widths, fills and borders, its pictures, and places for the signature and stamp. Measured in the browser.

import { cleanDesign, did, fill, shapeEl, textCss, textEl, textInner, type DElement, type Design, type DPage, type DText } from "@/lib/design";
import { letterDesign, type Brand } from "@/lib/design-templates";
import { headerFooterOfDocx, hfDesign, hfValues, type HeaderFooter } from "./page-layout";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MM = 96 / 25.4;

const kid = (el: Element | null | undefined, name: string) => (el ? Array.from(el.children).find((c) => c.localName === name) : undefined);
const kids = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const val = (el: Element | undefined, name = "val") => el?.getAttributeNS(W_NS, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const hex = (v: string | null) => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);
const twips = (v: string | null, d = 0) => (v === null || Number.isNaN(Number(v)) ? d : Number(v) / 56.6929);
const isOn = (el: Element | undefined) => !!el && !["0", "false", "none"].includes(val(el) ?? "");

type Style = { font: string; size: number; bold: boolean; italic: boolean; underline: boolean; color: string };
type Para = { text: string; style: Style; align: DText["align"]; after: number; line: number; bg: string | null; picture: { rid: string; w: number; h: number } | null; pageBreak: boolean };

// One paragraph. A text box in a design has one style, so the paragraph takes the style most of its letters have.
function readPara(p: Element, base: Style, after: number): Para {
  const pPr = kid(p, "pPr");
  let text = "";
  const weigh = new Map<string, { n: number; s: Style }>();
  let pageBreak = false;
  for (const r of Array.from(p.getElementsByTagNameNS(W_NS, "r"))) {
    let t = "";
    for (const n of Array.from(r.children)) {
      if (n.localName === "t") t += n.textContent ?? "";
      else if (n.localName === "tab") t += "    ";
      else if (n.localName === "br") {
        if (val(n, "type") === "page") pageBreak = true;
        else t += "\n";
      }
    }
    if (!t) continue;
    text += t;
    const rPr = kid(r, "rPr");
    const fonts = kid(rPr, "rFonts");
    const s: Style = {
      font: val(fonts, "ascii") ?? val(fonts, "cs") ?? base.font,
      size: Number(val(kid(rPr, "sz"))) / 2 || base.size,
      bold: kid(rPr, "b") ? isOn(kid(rPr, "b")) : base.bold,
      italic: kid(rPr, "i") ? isOn(kid(rPr, "i")) : base.italic,
      underline: kid(rPr, "u") ? isOn(kid(rPr, "u")) : base.underline,
      color: hex(val(kid(rPr, "color"))) ?? base.color,
    };
    const key = JSON.stringify(s);
    weigh.set(key, { n: (weigh.get(key)?.n ?? 0) + t.trim().length, s });
  }
  const style = [...weigh.values()].sort((a, b) => b.n - a.n)[0]?.s ?? base;
  const jc = val(kid(pPr, "jc"));
  const spacing = kid(pPr, "spacing");
  const line = Number(val(spacing, "line"));
  const extent = p.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent")[0];
  const blip = p.getElementsByTagNameNS(A_NS, "blip")[0];
  const rid = blip?.getAttributeNS(R_NS, "embed") ?? blip?.getAttribute("r:embed");
  const numbered = !!kid(pPr, "numPr");
  return {
    text: numbered && text.trim() ? `•  ${text}` : text,
    style,
    align: jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : jc === "both" ? "justify" : "left",
    after: twips(val(spacing, "after"), after),
    line: line && (val(spacing, "lineRule") ?? "auto") === "auto" ? Math.min(3, Math.max(1, (line / 240) * 1.2)) : 1.25,
    bg: hex(val(kid(pPr, "shd"), "fill")),
    picture: rid && extent ? { rid, w: Number(extent.getAttribute("cx")) / 36000, h: Number(extent.getAttribute("cy")) / 36000 } : null,
    pageBreak,
  };
}

const textBox = (p: Para, x: number, y: number, w: number, h: number): DElement =>
  textEl(p.text, x, y, w, h, { font: p.style.font, size: p.style.size, weight: p.style.bold ? 700 : 400, italic: p.style.italic, underline: p.style.underline, color: p.style.color, align: p.align, lineHeight: p.line, bg: p.bg });

// The height a text box needs at its width, as the editor will draw it.
function heightOf(e: DElement) {
  const t = e as DElement & DText;
  const probe = document.createElement("div");
  probe.style.cssText = `${textCss(t)};position:absolute;left:-10000px;top:0;visibility:hidden;height:auto;width:${e.w}mm`;
  probe.innerHTML = textInner(t);
  document.body.appendChild(probe);
  const h = probe.offsetHeight / MM;
  probe.remove();
  return Math.ceil((h + 0.6) * 10) / 10;
}

// The Word file's header or footer as locked letterhead parts across the page.
export function bandElements(hf: HeaderFooter, where: "header" | "footer", pageW: number, pageH: number, values: Record<string, string>) {
  const art = hf.art?.[where];
  const zones = hf[where];
  if (!art && !`${zones.left}${zones.center}${zones.right}`.trim()) return { elements: [] as DElement[], height: 0 };
  const d = hfDesign(hf, where, pageW);
  const pg = d.pages[0]!;
  const top = where === "header" ? 0 : pageH - d.h;
  const els: DElement[] = [];
  if (pg.bgGradient || pg.bg !== "#ffffff") els.push(shapeEl("rect", 0, top, pageW, d.h, { fill: pg.bg, gradient: pg.bgGradient ?? null }));
  if (pg.bgImage) els.push({ id: did(), kind: "image", src: pg.bgImage, fit: "cover", x: 0, y: top, w: pageW, h: d.h, rotate: 0, opacity: 1 } as DElement);
  for (const e of pg.elements) els.push({ ...e, y: e.y + top, ...(e.kind === "text" ? { text: fill(e.text, values) } : {}) } as DElement);
  return { elements: els.map((e, i) => ({ ...e, locked: true, name: `Letterhead: ${where} ${i + 1}` })), height: d.h };
}

// ownBand: the file's header and footer are used (people who may change the letterhead); otherwise, and when the
// file has none, the company's letterhead.
export async function designFromWord(file: File, brand: Brand, ownBand: boolean): Promise<Design> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const read = async (name: string) => (await zip.file(name)?.async("string")) ?? "";
  const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const doc = parse(await read("word/document.xml"));
  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("This is not a Word document.");
  const rels = new Map(Array.from(parse(await read("word/_rels/document.xml.rels")).getElementsByTagName("Relationship")).map((r) => [r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? ""]));
  const defaults = parse(await read("word/styles.xml")).getElementsByTagNameNS(W_NS, "docDefaults")[0];
  const base: Style = { font: "Calibri", size: Number(val(defaults?.getElementsByTagNameNS(W_NS, "sz")[0])) / 2 || 11, bold: false, italic: false, underline: false, color: "#111827" };
  const baseAfter = twips(val(defaults?.getElementsByTagNameNS(W_NS, "spacing")[0], "after"));

  const sect = Array.from(doc.getElementsByTagNameNS(W_NS, "sectPr")).at(-1);
  const size = kid(sect, "pgSz");
  const mar = kid(sect, "pgMar");
  const W = Math.round(twips(val(size, "w"), 210) * 10) / 10;
  const H = Math.round(twips(val(size, "h"), 297) * 10) / 10;
  const left = twips(val(mar, "left"), 22);
  const width = Math.max(60, W - left - twips(val(mar, "right"), 22));

  const hf = ownBand ? await headerFooterOfDocx(file) : null;
  const values = hfValues({ title: "", author: "", date: "{{issue_date}}", company: brand.company, address: brand.address, phone: brand.phone, email: brand.email, website: brand.website });
  let chrome: DElement[] = [];
  let headH = 34;
  let footH = 22;
  if (hf) {
    const h = bandElements(hf, "header", W, H, values);
    const f = bandElements(hf, "footer", W, H, values);
    chrome = [...h.elements, ...f.elements];
    headH = h.height;
    footH = f.height;
  }
  if (!chrome.length) {
    const none = { ref: "", date: "", to: "", subject: "", salutation: "", body: "", closing: "", signName: "", signTitle: "" };
    chrome = letterDesign(brand, none, "classic").pages[0]!.elements.filter((e) => e.name?.startsWith("Letterhead"));
    headH = 34;
    footH = 22;
  }
  const top = Math.max(twips(val(mar, "top"), 25), headH + 3);
  const bottom = H - Math.max(twips(val(mar, "bottom"), 25), footH + 3);

  const pages: DPage[] = [];
  let els: DElement[] = [];
  let y = top;
  const newPage = () => {
    pages.push({ id: did(), bg: "#ffffff", elements: [...chrome.map((e) => ({ ...e, id: did() })), ...els] });
    els = [];
    y = top;
  };
  const room = (h: number) => {
    if (y + h > bottom && els.length) newPage();
  };
  const picture = async (rid: string) => {
    const target = rels.get(rid)?.replace(/^\.?\//, "");
    const ext = target?.split(".").pop()?.toLowerCase();
    const mime = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : null;
    const data = mime ? await zip.file(`word/${target}`)?.async("base64") : null;
    return data && data.length < 1_500_000 ? `data:${mime};base64,${data}` : null;
  };

  for (const node of Array.from(body.children)) {
    if (node.localName === "p") {
      const p = readPara(node, base, baseAfter);
      if (p.pageBreak && els.length) newPage();
      const src = p.picture ? await picture(p.picture.rid) : null;
      if (src && p.picture) {
        const w = Math.min(width, p.picture.w);
        const h = (p.picture.h / Math.max(1, p.picture.w)) * w;
        room(h);
        const x = left + (p.align === "center" ? (width - w) / 2 : p.align === "right" ? width - w : 0);
        els.push({ id: did(), kind: "image", src, fit: "contain", x, y, w, h, rotate: 0, opacity: 1 } as DElement);
        y += h + p.after;
        if (!p.text.trim()) continue;
      }
      if (!p.text.trim()) {
        // An empty line is space; it never starts a page of its own.
        y += (p.style.size * 25.4 * p.line) / 72 + p.after;
        continue;
      }
      const el = textBox(p, left, y, width, 10);
      el.h = heightOf(el);
      room(el.h);
      el.y = y;
      els.push(el);
      y += el.h + p.after;
    } else if (node.localName === "tbl") {
      const tblPr = kid(node, "tblPr");
      const grid = kids(kid(node, "tblGrid") ?? node, "gridCol").map((g) => twips(val(g, "w")));
      const total = grid.reduce((a, b) => a + b, 0);
      const tableW = total > 0 ? Math.min(width, total) : width;
      const scale = total > 0 ? tableW / total : 1;
      const tx = left + (val(kid(tblPr, "jc")) === "center" ? (width - tableW) / 2 : 0);
      for (const tr of kids(node, "tr")) {
        let x = tx;
        let col = 0;
        const cells = kids(tr, "tc").map((tc) => {
          const tcPr = kid(tc, "tcPr");
          const span = Number(val(kid(tcPr, "gridSpan"))) || 1;
          const w = total > 0 ? grid.slice(col, col + span).reduce((a, b) => a + b, 0) * scale : tableW / Math.max(1, kids(tr, "tc").length);
          col += span;
          const mar = kid(tcPr, "tcMar");
          const pad = (side: string, d: number) => twips(val(kid(mar, side), "w"), d);
          const inner = { l: pad("left", 1.9), r: pad("right", 1.9), t: pad("top", 0.8), b: pad("bottom", 0.8) };
          let h = inner.t;
          const texts: DElement[] = [];
          for (const p of kids(tc, "p").map((e) => readPara(e, base, 0))) {
            if (!p.text.trim()) continue;
            const el = textBox(p, x + inner.l, h, Math.max(5, w - inner.l - inner.r), 10);
            el.h = heightOf(el);
            texts.push(el);
            // The space after a cell's last paragraph is left out.
            h += el.h;
          }
          const cell = { x, w, h: h + inner.b, texts, fill: hex(val(kid(tcPr, "shd"), "fill")), borders: kid(tcPr, "tcBorders") };
          x += w;
          return cell;
        });
        const rowH = Math.max(twips(val(kid(kid(tr, "trPr"), "trHeight"))), 6, ...cells.map((c) => c.h));
        room(rowH);
        for (const c of cells) {
          if (c.fill) els.push(shapeEl("rect", c.x, y, c.w, rowH, { fill: c.fill }));
          // A side's border is the cell's own, else the table's.
          for (const side of ["top", "bottom", "left", "right"] as const) {
            const b = kid(c.borders, side) ?? kid(kid(tblPr, "tblBorders"), side);
            if (!b || ["none", "nil"].includes(val(b) ?? "none")) continue;
            const t = Math.max(0.2, ((Number(val(b, "sz")) || 4) / 8) * 0.3528);
            // Word's "automatic" border colour is black.
            const color = hex(val(b, "color")) ?? "#000000";
            const flat = side === "top" || side === "bottom";
            els.push(shapeEl("rect", side === "right" ? c.x + c.w - t : c.x, side === "bottom" ? y + rowH - t : y, flat ? c.w : t, flat ? t : rowH, { fill: color }));
          }
          const used = c.texts.reduce((s, e) => s + e.h, 0);
          const lift = Math.max(0, (rowH - used) / 2);
          let at = y + lift;
          for (const e of c.texts) {
            els.push({ ...e, y: at });
            at += e.h;
          }
        }
        y += rowH;
      }
      y += 2;
    }
  }
  // Places for the company signature and stamp, under the text.
  room(30);
  els.push(
    { id: did(), kind: "slot", slot: "signature", label: "Signature", x: left, y, w: 50, h: 16, rotate: 0, opacity: 1 } as DElement,
    { id: did(), kind: "slot", slot: "stamp", label: "Stamp", x: left + 52, y: Math.max(top, y - 6), w: 30, h: 30, rotate: 0, opacity: 1 } as DElement,
  );
  newPage();
  return cleanDesign({ v: 1, w: W, h: H, unit: "mm", pages });
}
