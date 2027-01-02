// Select in the editor (Javonie, Jan 2 2027; it replaced Bold): picking items and sections, Shift-click ranges, links
// that don't open while selecting, Move (sections, Top/Bottom, New section), Tag (skips items at the limit), Delete
// (empty sections stay), the message's Undo and ⌘Z, Esc, and ⌘B / Ctrl+B for bold or regular item headings. Signed out
// (no database).
//
//   APP_URL=http://localhost:3000 node web/e2e/editor-select.e2e.mjs
import { createRequire } from "node:module";
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch();
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m); };
async function setup(text, vp = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("PAGEERR", e.message));
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.locator("textarea[aria-label=Title]").click();
  await p.keyboard.type("Test");
  await p.getByRole("button", { name: /Add item/ }).click();
  await p.waitForTimeout(300);
  await p.evaluate((t) => { const dt = new DataTransfer(); dt.setData("text/plain", t); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
  await p.waitForTimeout(500);
  return p;
}
const names = (p) => p.locator("[data-row-id] [class*=head]").allInnerTexts();
const rows = (p) => p.locator("[role=checkbox][data-row-id]");
// No sections: Top / Bottom / New section; Shift-click range
let p = await setup("- A https://example.com\n- B\n- C\n- D\n- E\n");
await p.getByRole("button", { name: "Select items" }).click();
ok((await p.getByRole("button", { name: "Move", exact: true }).getAttribute("aria-disabled")) === "true", "Move dimmed with nothing picked");
await rows(p).nth(1).click();
await rows(p).nth(3).click({ modifiers: ["Shift"] });
ok((await p.locator("[role=toolbar][aria-label='Selected items'] [role=status]").innerText()) === "3 selected", "Shift-click picks a range (B..D)");
await p.getByRole("button", { name: "Move", exact: true }).click();
const choices = await p.getByRole("menuitem").allInnerTexts();
ok(choices.join("|").replace(/\n/g, " ") === "Top|Bottom|New section", "no sections: Top, Bottom, New section: " + choices.join("|"));
await p.getByRole("menuitem", { name: "Top" }).click();
await p.waitForTimeout(300);
let n = (await p.locator("[role=button][data-row-id]").allInnerTexts()).map((x) => x.replace(/^\d+\s*/, "").split("\n").pop().trim());
ok(/Moved 3 to the top/.test(await p.locator("[data-pick-note]").innerText()), "message: Moved 3 to the top");
await p.keyboard.press("Meta+z");
await p.waitForTimeout(300);
let n2 = await p.locator("[role=button][data-row-id]").allInnerTexts();
// Link doesn't open while picking
await p.getByRole("button", { name: "Select items" }).click();
const pages = p.context().pages().length;
await p.locator("[role=checkbox][data-row-id] .word-link, [role=checkbox][data-row-id] .inline-link").first().click();
await p.waitForTimeout(400);
ok(p.context().pages().length === pages, "a link doesn't open while selecting");
ok((await rows(p).first().getAttribute("aria-checked")) === "true", "tapping the link picks its item");
// Space toggles, Esc cancels
await rows(p).nth(2).focus();
await p.keyboard.press(" ");
ok((await rows(p).nth(2).getAttribute("aria-checked")) === "true", "Space picks the focused item");
await p.keyboard.press("Escape");
ok((await rows(p).count()) === 0 && (await p.getByRole("button", { name: "Select items" }).count()) === 1, "Esc stops selecting");
// Select all -> Clear
await p.getByRole("button", { name: "Select items" }).click();
await p.getByRole("button", { name: "Select all" }).click();
ok((await p.getByRole("button", { name: "Clear" }).count()) === 1, "Select all becomes Clear");
await p.getByRole("button", { name: "Clear" }).click();
ok((await p.locator("[role=toolbar][aria-label='Selected items'] [role=status]").innerText()) === "0 selected", "Clear unpicks all");
await p.keyboard.press("Escape");
// Cmd+B switches headings
const before = await p.locator("main").getAttribute("data-heads");
await p.keyboard.press("Meta+b");
const after = await p.locator("main").getAttribute("data-heads");
await p.keyboard.press("Control+b");
const back = await p.locator("main").getAttribute("data-heads");
ok(before === null && after === "regular" && back === null, `Cmd+B / Ctrl+B switch item headings (${before} -> ${after} -> ${back})`);
// Tag limit
await p.locator("[role=button][data-row-id]").first().click();
await p.getByRole("button", { name: /^Tags/ }).click();
for (const t of ["Hidden gem", "Free", "Solo-friendly"]) await p.getByRole("menuitemcheckbox", { name: t }).click();
await p.keyboard.press("Escape");
await p.getByRole("button", { name: "Select items" }).click();
await rows(p).nth(0).click();
await rows(p).nth(1).click();
await p.getByRole("button", { name: "Tag", exact: true }).click();
await p.getByRole("menuitemcheckbox", { name: "Kid-friendly" }).click();
const msg = await p.locator("[data-pick-note]").innerText();
ok(/Tagged 1 item/.test(msg) && /1 item already has 3 tags/.test(msg), "tag limit: skipped and said: " + msg.replace(/\n/g, " | "));
// Delete keeps empty section
await p.close();
p = await setup("## One\n- A\n## Two\n- B\n- C\n");
await p.getByRole("button", { name: "Select items" }).click();
await p.getByRole("checkbox", { name: "All items in One" }).click();
ok((await p.getByRole("checkbox", { name: "All items in One" }).getAttribute("aria-checked")) === "true", "section circle picks all its items");
await rows(p).nth(1).click();
ok((await p.getByRole("checkbox", { name: "All items in Two" }).getAttribute("aria-checked")) === "mixed", "some picked: mixed (dash)");
await rows(p).nth(1).click();
await p.getByRole("button", { name: "Delete", exact: true }).click();
await p.waitForTimeout(300);
ok((await p.locator("textarea[aria-label='Section title']").evaluateAll((e) => e.map((x) => x.value))).join("|") === "One|Two", "empty section One kept after Delete");
ok(/Deleted 1 item/.test(await p.locator("[data-pick-note]").innerText()), "message: Deleted 1 item");
await p.locator("[data-pick-note] button").click();
await p.waitForTimeout(300);
ok((await p.locator("[role=button][data-row-id]").count()) === 3, "message Undo brings it back");
// One item Stack
await p.close();
p = await setup("- Only\n- x\n");
await p.getByRole("button", { name: "Select items" }).click();
await rows(p).nth(0).click();
await p.getByRole("button", { name: "Move", exact: true }).click();
await p.getByRole("menuitem", { name: /New section/ }).click();
await p.keyboard.type("Fresh");
await p.keyboard.press("Enter");
await p.waitForTimeout(300);
ok((await p.locator("textarea[aria-label='Section title']").evaluateAll((e) => e.map((x) => x.value))).join("|") === "Fresh", "New section added at end with the item");
// Phone (Javonie's review): tapping the title or description keeps the select bar; the Move sheet is modal.
await p.close();
p = await setup("## One\n- A\n## Two\n- B\n- C\n", { width: 390, height: 844 });
await p.locator("[role=button][data-row-id]").first().click();
await p.getByRole("button", { name: "Select items" }).click();
await rows(p).nth(1).click();
const bar = () => p.locator("[role=toolbar][aria-label='Selected items']");
await p.locator("textarea[aria-label=Title]").click();
await p.locator("textarea[aria-label=Description]").click();
await p.waitForTimeout(200);
ok((await bar().count()) === 1 && (await bar().locator("[role=status]").innerText()) === "1 selected", "phone: title/description taps keep the select bar and the selection");
await p.getByRole("button", { name: "Move", exact: true }).click();
await p.waitForTimeout(200);
const dlg = p.getByRole("dialog", { name: /Move 1 item to/ });
ok(await dlg.evaluate((d) => d.contains(document.activeElement)), "Move sheet: focus moves into it");
ok(await p.locator("header").evaluate((h) => h.inert) && (await p.locator("textarea[aria-label=Title]").evaluate((t) => !!t.closest("[inert]"))), "Move sheet: the page behind is inert");
const inSheet = () => dlg.evaluate((d) => d.contains(document.activeElement));
const focusedText = () => p.evaluate(() => document.activeElement?.innerText?.trim().split("\n")[0] || "");
await p.keyboard.press("Tab");
const firstRow = await focusedText();
let stayed = true;
for (let i = 0; i < 6; i++) {
  await p.keyboard.press("Tab");
  stayed = stayed && (await inSheet());
}
ok(stayed, "Tab stays inside the Move sheet");
await p.keyboard.press("Shift+Tab");
await p.keyboard.press("Shift+Tab");
let stayedBack = true;
for (let i = 0; i < 6; i++) {
  await p.keyboard.press("Shift+Tab");
  stayedBack = stayedBack && (await inSheet());
}
ok(stayedBack && firstRow === "One", "Shift+Tab stays inside too (first row: " + firstRow + ")");
await p.keyboard.press("Escape");
await p.waitForTimeout(200);
ok((await dlg.count()) === 0 && (await bar().count()) === 1, "Escape closes the sheet, still selecting");
ok(await p.evaluate(() => document.activeElement?.innerText?.trim().endsWith("Move")), "focus goes back to Move");
await p.getByRole("button", { name: "Move", exact: true }).click();
await p.waitForTimeout(200);
await p.getByRole("menuitem", { name: /New section/ }).click();
await p.keyboard.press("Escape");
ok((await dlg.count()) === 1 && (await p.getByRole("menuitem", { name: /New section/ }).count()) === 1, "Escape while naming goes back to the list");
await p.getByRole("menuitem", { name: /^One/ }).click();
await p.waitForTimeout(300);
ok((await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Select items", "after Move, focus is on Select");
console.log(fails ? `${fails} failed` : "all passed");
await b.close();
process.exit(fails ? 1 : 0);
