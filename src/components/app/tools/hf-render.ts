// A header and footer (designed, a banner, or three zones of text) drawn for one page of a letter or document: as
// HTML for the page on screen and the PDF, and as pictures for Word. Shared by Letters and Documents.

import { pageHtml, webFontsCss } from "@/lib/design";
import { esc } from "./doc-model";
import { bandHtml, bandPng, fillText, hfValues, type Fields, type HeaderFooter } from "./page-layout";

// Each band's height in mm (0 when it is plain text that sits in the page's margin).
export function hfHeights(hf: HeaderFooter) {
  return {
    header: hf.design?.header?.h ?? hf.art?.header?.heightMm ?? 0,
    footer: hf.design?.footer?.h ?? hf.art?.footer?.heightMm ?? 0,
  };
}

// One band as HTML, across the page (side margins in mm for the plain one).
export function hfBandHtml(hf: HeaderFooter, where: "header" | "footer", f: Fields, logoUrl: string, side = 22, page = "1", pages = "1") {
  const d = hf.design?.[where];
  if (d?.pages[0]) return `<style>${webFontsCss(d)}</style>${pageHtml(d, d.pages[0], hfValues(f), { logo: logoUrl })}`;
  const z = where === "header" ? hf.header : hf.footer;
  const art = hf.art?.[where];
  if (art) return bandHtml(art, z, f, logoUrl, where, page, pages);
  if (!z.left && !z.center && !z.right && !(where === "header" && hf.logo !== "none")) return "";
  const t = (x: string) => esc(fillText(x, f, page, pages)).replace(/\n/g, "<br>");
  const logo = where === "header" && hf.logo !== "none" ? `<img src="${esc(logoUrl)}" alt="" style="height:12mm;width:auto">` : "";
  const rule = where === "header" ? (hf.ruleUnderHeader ? `border-bottom:0.3mm solid ${hf.color};padding-bottom:2mm;` : "") : hf.ruleOverFooter ? `border-top:0.3mm solid ${hf.color};padding-top:2mm;` : "";
  return `<div style="display:flex;align-items:center;gap:4mm;margin:0 ${side}mm;${rule}font-size:${hf.size}pt;color:${hf.color};line-height:1.35"><div style="flex:1;display:flex;align-items:center;gap:3mm">${hf.logo === "left" ? logo : ""}<span>${t(z.left)}</span></div><div style="flex:1;text-align:center">${t(z.center)}</div><div style="flex:1;display:flex;align-items:center;justify-content:flex-end;gap:3mm;text-align:right"><span>${t(z.right)}</span>${hf.logo === "right" ? logo : ""}</div></div>`;
}

// The pictures Word needs for designed headers and footers and for banners (a Word file's own part goes in as it is).
export async function hfDocxBands(hf: HeaderFooter, f: Fields, logoUrl: string, pageW: number) {
  const { pageImage } = await import("@/components/app/design/design-export");
  const designPng = async (d: NonNullable<NonNullable<HeaderFooter["design"]>["header"]>) => {
    const url = await pageImage(d, 0, "png", hfValues(f), { logo: logoUrl }, 300);
    return Uint8Array.from(atob(url.split(",")[1]!), (c) => c.charCodeAt(0));
  };
  const h = hfHeights(hf);
  const headD = hf.design?.header;
  const footD = hf.design?.footer;
  return {
    bands: {
      header: headD ? await designPng(headD) : hf.art?.header && !hf.raw?.header ? await bandPng(hf.art.header, hf.header, f, logoUrl, "header", pageW) : null,
      footer: footD ? await designPng(footD) : hf.art?.footer && !hf.raw?.footer ? await bandPng(hf.art.footer, hf.footer, f, logoUrl, "footer", pageW) : null,
      headerMm: h.header,
      footerMm: h.footer,
    },
    // A Word file's own part is used only where no design replaced it.
    hf: { ...hf, raw: hf.raw ? { header: headD ? undefined : hf.raw.header, footer: footD ? undefined : hf.raw.footer } : undefined } as HeaderFooter,
  };
}

// A page printed with the header and footer on every page: fixed bands, and the text kept clear of them by a table
// whose head and foot repeat on each printed page.
export function hfPrintFrame(hf: HeaderFooter, f: Fields, logoUrl: string, body: string, m: { top: number; bottom: number; left: number; right: number }) {
  const h = hfHeights(hf);
  const top = Math.max(m.top, h.header ? h.header + 6 : 0);
  const bottom = Math.max(m.bottom, h.footer ? h.footer + 5 : 0);
  const html = `<div class="hf-top">${hfBandHtml(hf, "header", f, logoUrl, m.left)}</div><div class="hf-bottom">${hfBandHtml(hf, "footer", f, logoUrl, m.left)}</div><table class="hf-page"><thead><tr><td><div style="height:${top}mm"></div></td></tr></thead><tfoot><tr><td><div style="height:${bottom}mm"></div></td></tr></tfoot><tbody><tr><td style="padding:0 ${m.right}mm 0 ${m.left}mm">${body}</td></tr></tbody></table>`;
  const css = `@page{size:A4;margin:0}body{margin:0}.hf-top{position:fixed;top:${h.header ? 0 : 8}mm;left:0;right:0}.hf-bottom{position:fixed;bottom:${h.footer ? 0 : 8}mm;left:0;right:0}table.hf-page{width:100%;margin:0;border-collapse:collapse}table.hf-page>thead>tr>td,table.hf-page>tfoot>tr>td,table.hf-page>tbody>tr>td{border:0;padding:0}`;
  return { html, css };
}
