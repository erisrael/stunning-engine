// Letters, your own templates: a Word letter keeps its look (header, shaded band, table), opens on a page in the
// design editor, comes first in the Design ribbon's templates, and design mode is never an empty page.
// LETTER_DOCX=<path> runs it with a Word file of your own instead of the one made here.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));
const shots = path.join(process.env.SHOTS_DIR ?? path.join(here, "..", "..", "test-results"), "letter-templates");
fs.mkdirSync(shots, { recursive: true });
const base = process.env.BASE_URL ?? "http://localhost:3123";
const own = process.env.LETTER_DOCX || null;

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const p = (text, rpr = "") => `<w:p><w:r><w:rPr>${rpr}</w:rPr><w:t>${text}</w:t></w:r></w:p>`;
const cell = (w, text, fill) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:fill="${fill}"/>` : ""}</w:tcPr>${p(text)}</w:tc>`;
async function sample() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>');
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document ${W}><w:body>${p("To: The Manager")}<w:tbl><w:tblGrid><w:gridCol w:w="9000"/></w:tblGrid><w:tr>${cell(9000, "Subject: Faster internet", "EEF5EA")}</w:tr></w:tbl>${p("Dear Sir,")}${p("Please raise our speed.", '<w:color w:val="1F4E79"/>')}<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="6000"/></w:tblGrid><w:tr>${cell(3000, "Account", "539C43")}${cell(6000, "Template Test PLC")}</w:tr></w:tbl>${p("Sincerely,")}<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2700" w:right="1080" w:bottom="1800" w:left="1080"/></w:sectPr></w:body></w:document>`,
  );
  zip.file("word/_rels/document.xml.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="h1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>');
  zip.file("word/header1.xml", `<?xml version="1.0"?><w:hdr ${W}>${p("OWN HEADER LINE")}</w:hdr>`);
  const file = path.join(shots, "Template-Test.docx");
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
  return file;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0;
const check = (label, ok, extra) => (console.log(`${ok ? "PASS" : "FAIL"} ${label}${!ok && extra !== undefined ? " " + String(extra).slice(0, 300) : ""}`), ok || fails++);
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const a = await ctx.newPage();
  const errors = [];
  a.on("pageerror", (e) => errors.push(e.message));
  await a.goto(`${base}/login`);
  await a.fill("input[name=email]", "admin@demo.local");
  await a.fill("input[name=password]", "Demo-Workflow-2026");
  await a.getByRole("button", { name: /log in/i }).click();
  await a.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 30000 });

  const file = own ?? (await sample());
  const name = path.basename(file).replace(/\.[^.]+$/, "");
  const ribbon = '[role="tablist"][aria-label="Ribbon"]';
  const modeTab = (label) => a.locator('[role="tablist"][aria-label="Letter mode"]').getByRole("tab", { name: label });
  const shelf = a.locator('[data-template-shelf="tpl_letter"]');
  const openShelf = async () => {
    await a.getByRole("button", { name: "Your templates" }).click();
    await shelf.waitFor({ timeout: 15000 });
  };
  const useTemplate = async (title) => {
    await shelf.locator("li button", { hasText: title }).first().click();
    await shelf.waitFor({ state: "hidden", timeout: 15000 });
  };

  await a.goto(`${base}/tools/letters`);
  await a.waitForLoadState("networkidle").catch(() => {});
  await modeTab("Write").click();
  await openShelf();
  await shelf.locator('input[type="file"]').setInputFiles(file);
  await shelf.locator("li button", { hasText: name }).waitFor({ timeout: 30000 });
  await useTemplate(name);
  await a.waitForSelector(ribbon, { timeout: 20000 });
  check("a Word template opens in the design editor", true);
  const sheet = a.locator("[data-page-bg]").first();
  await sheet.waitFor({ timeout: 15000 });
  const text = await sheet.innerText();
  if (!own) {
    check("the file's own header is on the page", text.includes("OWN HEADER LINE"), text);
    check("its subject band, text and table are on the page", ["Subject: Faster internet", "Please raise our speed.", "Template Test PLC"].every((t) => text.includes(t)), text);
    const html = await sheet.innerHTML();
    check("the band and the table keep their fills", /#eef5ea/i.test(html) && /#539c43/i.test(html));
  }
  await a.waitForTimeout(1500);
  // The whole page, zoomed to fit the window.
  await a.getByRole("slider", { name: "Zoom" }).fill("50");
  await sheet.scrollIntoViewIfNeeded();
  await a.waitForTimeout(500);
  await sheet.screenshot({ path: path.join(shots, "imported.png") });

  // The Design ribbon: your template comes first, also after the page is opened again.
  const first = async () => {
    await a.locator(ribbon).getByRole("tab", { name: "design" }).click();
    const t = a.locator(`button[title="Your template: ${name}"]`);
    await t.waitFor({ timeout: 20000 });
    return t.evaluate((el) => el.parentElement.firstElementChild === el);
  };
  check("your template is first in the Design ribbon", await first());
  await a.reload();
  await a.waitForLoadState("networkidle").catch(() => {});
  await modeTab("Design").click();
  await a.waitForSelector(ribbon, { timeout: 20000 });
  check("it is still first after reloading", await first());
  await a.screenshot({ path: path.join(shots, "ribbon.png") });

  // A template saved without a design, opened while Design is selected, and a new letter: a page every time.
  await a.reload();
  await a.waitForLoadState("networkidle").catch(() => {});
  await modeTab("Write").click();
  await openShelf();
  await shelf.getByRole("button", { name: "Save this as a template" }).click();
  await shelf.locator("li button", { hasText: "Letter" }).first().waitFor({ timeout: 15000 });
  await a.keyboard.press("Escape");
  await modeTab("Design").click();
  await a.waitForSelector(ribbon, { timeout: 20000 });
  await openShelf();
  await useTemplate("Letter");
  check("a template without a design shows a page in design mode", await a.locator("[data-page-bg]").first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  await a.getByRole("button", { name: /My letters/ }).click();
  await a.getByRole("button", { name: /New letter/ }).click();
  await a.keyboard.press("Escape");
  check("a new letter shows a page in design mode", await a.locator("[data-page-bg]").first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  check("no script errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  console.error(e);
  console.log("FAIL crashed");
  fails++;
} finally {
  await browser.close();
}
console.log(`\n${fails ? `${fails} failed` : "all passed"}`);
if (fails) process.exitCode = 1;
