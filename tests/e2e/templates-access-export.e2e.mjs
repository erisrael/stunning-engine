// Letters' header and footer (company letterhead or another: the MYSEED banner, on the page and in the PDF), company
// templates Admin keeps, Slides starting from the company's presentation templates, Admin's Access by group, and the
// export window (also for CSV files a page makes in the browser).
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));
const shots = path.join(process.env.SHOTS_DIR ?? path.join(here, "..", "..", "test-results"), "templates-access-export");
fs.mkdirSync(shots, { recursive: true });
const base = process.env.BASE_URL ?? "http://localhost:3123";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0;
const check = (label, ok, extra) => (console.log(`${ok ? "PASS" : "FAIL"} ${label}${!ok && extra !== undefined ? " " + String(extra).slice(0, 300) : ""}`), ok || fails++);
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const a = await ctx.newPage();
  const errors = [];
  a.on("pageerror", (e) => errors.push(e.message));
  // Names asked with window.prompt.
  a.on("dialog", (d) => (d.type() === "prompt" ? d.accept("Test banner") : d.accept()));
  await a.goto(`${base}/login`);
  await a.fill("input[name=email]", "admin@demo.local");
  await a.fill("input[name=password]", "Demo-Workflow-2026");
  await a.getByRole("button", { name: /log in/i }).click();
  await a.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 30000 });

  // ---- Letters: header and footer -------------------------------------------------------------------------------
  await a.goto(`${base}/tools/letters`);
  await a.waitForLoadState("networkidle").catch(() => {});
  await a.locator('[role="tablist"][aria-label="Letter mode"]').getByRole("tab", { name: "Write" }).click();
  await a.locator("[data-letter-hf-open]").click();
  const hfd = a.locator("[data-letter-hf-dialog]");
  await hfd.waitFor({ timeout: 15000 });
  await hfd.locator('[data-letter-hf="ready:myseed"]').waitFor({ timeout: 15000 });
  check("the header and footer can be the company letterhead or another", (await hfd.locator('[data-letter-hf="letterhead"]').count()) === 1 && (await hfd.locator('[data-letter-hf^="ready:"]').count()) >= 3);
  await hfd.locator('[data-letter-hf="ready:myseed"]').click();
  await hfd.locator("[data-letter-hf-preview] .hf-band").first().waitFor({ timeout: 10000 });
  check("the chosen one is previewed", /MYSEED/.test(await hfd.locator("[data-letter-hf-preview]").innerText()));
  await hfd.locator("[data-letter-hf-company]").click();
  await a.getByText("Everyone can now choose it").waitFor({ timeout: 15000 });
  check("Admin saves it as a company header and footer", true);
  await hfd.locator("[data-letter-hf-use]").click();
  await a.locator("[data-letter-header] .hf-band").waitFor({ timeout: 10000 });
  check("the letter's page shows the chosen header", /MYSEED/.test(await a.locator("[data-letter-header]").innerText()));
  check("and the chosen footer", (await a.locator("[data-letter-footer] .hf-band").count()) === 1);
  await a.screenshot({ path: path.join(shots, "letter-banner.png") });
  const [pdf] = await Promise.all([a.waitForEvent("popup", { timeout: 15000 }), a.getByRole("button", { name: /^PDF$/ }).click()]);
  await pdf.waitForLoadState("domcontentloaded");
  check("the PDF prints it on every page", (await pdf.locator(".hf-top .hf-band").count()) === 1 && (await pdf.locator(".hf-bottom").count()) === 1);
  await pdf.close();
  // The company header and footer is offered again.
  await a.locator("[data-letter-hf-open]").click();
  await hfd.locator('[data-letter-hf^="co:"]').first().waitFor({ timeout: 15000 });
  check("company headers and footers are listed for everyone", (await hfd.locator('[data-letter-hf^="co:"]').count()) >= 1);
  await hfd.getByRole("button", { name: "Cancel" }).click();

  // ---- Letters: company templates -------------------------------------------------------------------------------
  await a.getByRole("button", { name: "Your templates" }).click();
  const co = a.locator('[data-company-templates="letter"]');
  await co.waitFor({ timeout: 15000 });
  await co.locator("[data-company-save]").click();
  await co.locator("[data-company-template]").first().waitFor({ timeout: 15000 });
  check("Admin keeps a letter as a company template", (await co.locator("[data-company-template]").count()) >= 1);
  await co.getByRole("button", { name: /^Make .* the default$/ }).first().click();
  await co.getByText("default", { exact: true }).first().waitFor({ timeout: 15000 });
  check("Admin makes it the default", true);
  await a.screenshot({ path: path.join(shots, "company-templates.png") });
  await a.keyboard.press("Escape");

  // ---- Slides: the company's presentation templates -------------------------------------------------------------
  await a.goto(`${base}/tools/decks`);
  const gallery = a.locator("[data-company-templates]").first();
  await gallery.waitFor({ timeout: 20000 });
  const n = await a.locator("[data-company-template]").count();
  check("Slides offers the presentation templates of Admin", n >= 5, n);
  await a.locator('[data-company-template="myseed"]').click();
  await a.locator('[role="tablist"][aria-label="Ribbon"], [aria-label="Design"]').first().waitFor({ timeout: 20000 });
  check("a deck starts in the chosen template", true);
  await a.screenshot({ path: path.join(shots, "slides-template.png") });

  // ---- Admin: Access by group ---------------------------------------------------------------------------------
  await a.goto(`${base}/admin?tab=access-groups`);
  await a.locator("[data-access-groups]").waitFor({ timeout: 20000 });
  await a.getByLabel("Group to add").selectOption("dept:dev");
  await a.locator("[data-add-group]").click();
  await a.locator('[data-grant="dept:dev"] [data-preset="Correspondence: write"]').click();
  await a.locator('[data-grant="dept:dev"] [data-preset="Tools hub"]').click();
  await a.locator("[data-save-groups]").click();
  await a.getByText(/Saved\. People get the new rights/).waitFor({ timeout: 15000 });
  await a.reload();
  await a.locator('[data-grant="dept:dev"]').waitFor({ timeout: 20000 });
  check("rights given to a department are kept", (await a.locator('[data-grant="dept:dev"] [aria-pressed="true"]').count()) === 2);
  await a.screenshot({ path: path.join(shots, "access-groups.png") });
  await a.goto(`${base}/admin?tab=tools`);
  const groupPickers = a.getByRole("button", { name: /^Departments, teams and leads who get .* filter$/ });
  await groupPickers.first().waitFor({ timeout: 20000 });
  check("each Tools hub app can be given to departments, teams and leads", (await groupPickers.count()) >= 6, await groupPickers.count());

  // ---- The export window for a CSV a page makes itself -----------------------------------------------------------
  await a.goto(`${base}/dashboard`);
  await a.waitForLoadState("networkidle").catch(() => {});
  // The app has started when the export window can be opened.
  await a.waitForFunction(() => HTMLAnchorElement.prototype.hasOwnProperty("click"), null, { timeout: 30000 });
  await a.evaluate(() => {
    const blob = new Blob(["﻿Name,Amount,Team\r\nHana,100,A\r\nDawit,250,B\r\nMeron,50,A"], { type: "text/csv" });
    const x = document.createElement("a");
    x.href = URL.createObjectURL(blob);
    x.download = "team-payments.csv";
    x.click();
    URL.revokeObjectURL(x.href);
  });
  const dlg = a.locator("[data-rich-export]");
  await dlg.waitFor({ timeout: 15000 });
  await dlg.getByText("first 3 of 3 rows").waitFor({ timeout: 15000 });
  check("a page's own CSV opens the export window with its rows", true);
  await dlg.getByLabel("Group by").selectOption("Team");
  await dlg.getByText(/2 groups/).waitFor({ timeout: 5000 });
  check("rows can be grouped, with totals", /Amount 400/.test(await dlg.innerText()));
  await dlg.getByLabel("Only rows containing").fill("Dawit");
  await dlg.getByText("first 1 of 1 rows").waitFor({ timeout: 5000 });
  await dlg.locator('[data-export-format="xlsx"]').click();
  const [dl] = await Promise.all([a.waitForEvent("download", { timeout: 30000 }), dlg.locator("[data-export-go]").click()]);
  check("the Excel file downloads", /\.xlsx$/.test(dl.suggestedFilename()) && fs.statSync(await dl.path()).size > 2000, dl.suggestedFilename());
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
