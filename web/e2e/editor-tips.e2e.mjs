// Editor Tips (Javonie, Dec 28): the Tips box beside the editor on a wide window (open until closed, kept), the Tips
// button's menu on a phone or a narrower window (tapping outside closes it), and no one-line hints. Signed out (the
// guest editor keeps the box's setting on the device, so no database is needed).
//
//   APP_URL=http://localhost:3000 node web/e2e/editor-tips.e2e.mjs
import { createRequire } from "node:module";
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const { chromium } = createRequire(import.meta.url)("playwright");
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m);
};
const b = await chromium.launch();
const NAMES = ["Paste", "Enter", "Sec", "Select", "Move", "Link", "Links", "Tags", "Add", "Above"];

async function editor(vp, touch) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch });
  const p = await ctx.newPage();
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.locator("textarea").first().click();
  await p.keyboard.type("Jersey run clubs");
  await p.getByRole("button", { name: /Add item/ }).click();
  await p.waitForTimeout(300);
  await p.keyboard.type("Run club meetup");
  return p;
}
const tipsBtn = (p) => p.locator("button[aria-label=Tips]");
const box = (p) => p.getByRole("region", { name: "Tips" });
const menu = (p) => p.getByRole("dialog", { name: "Tips" });
const names = async (l) =>
  (
    await l.locator("li > span:last-child > span:first-child").allInnerTexts()
  ).map((x) => x.trim());

// ── Phone (375): the Tips button opens the menu ──
const p = await editor({ width: 375, height: 760 }, true);
ok(
  (await p.locator("[data-editor-hint]").count()) === 0,
  "P-1. no one-line hint under the item",
);
const tools = await p
  .locator("[role=toolbar][aria-label=Format]")
  .evaluate((row) => ({
    fits: row.scrollWidth <= row.clientWidth + 1,
    // Tips sits at the right end, after the row (Javonie, Jan 2 2027: where Bold was).
    labels: [...row.parentElement.querySelectorAll("button")]
      .map((x) => x.getAttribute("aria-label") || x.innerText.trim())
      .join("|"),
  }));
ok(
  tools.fits && tools.labels.endsWith("Tags|Tips") && tools.labels.includes("Select items|Reorder|Undo"),
  "P-2. toolbar: Select, Move, Undo together; Tips at the end; fits at 375",
);
ok(
  (await menu(p).count()) === 0 &&
    (await tipsBtn(p).getAttribute("aria-expanded")) === "false",
  "P-3. menu closed until Tips is tapped",
);
await tipsBtn(p).click();
await p.waitForTimeout(300);
ok(await menu(p).isVisible(), "P-4. Tips opens the menu");
ok(
  JSON.stringify(await names(menu(p))) === JSON.stringify([...NAMES, "Menu"]),
  "P-5. phone tips in order, with the toolbar pill's",
);
ok(
  (await menu(p).innerText()).includes("Drafts save on their own"),
  "P-6. Drafts line at the bottom",
);
const caretFocus = await p.evaluate(() =>
  document.activeElement?.getAttribute("data-fid"),
);
ok(!!caretFocus, "P-7. opening Tips keeps the caret in the item");
await p.mouse.click(20, 720);
await p.waitForTimeout(300);
ok((await menu(p).count()) === 0, "P-8. tapping outside closes it");
await p.getByText("Run club meetup").click();
await p.waitForTimeout(300);
await tipsBtn(p).click();
await p.waitForTimeout(200);
await p.getByRole("button", { name: "Close tips" }).click();
await p.waitForTimeout(200);
ok((await menu(p).count()) === 0, "P-9. ✕ closes it");
await tipsBtn(p).click();
await p.keyboard.press("Escape");
await p.waitForTimeout(200);
ok((await menu(p).count()) === 0, "P-10. Escape closes it");
await tipsBtn(p).click();
await tipsBtn(p).click();
await p.waitForTimeout(200);
ok((await menu(p).count()) === 0, "P-11. Tips again closes it");
await p.context().close();

// 320: the menu fits the window.
const q = await editor({ width: 320, height: 700 }, true);
await tipsBtn(q).click();
await q.waitForTimeout(300);
const r = await menu(q).boundingBox();
ok(r && r.x >= 0 && r.x + r.width <= 320, "P-12. menu fits at 320");
await q.context().close();

// Short windows (as with the iPhone keyboard open, or landscape): the menu stops above the bottom and scrolls inside.
for (const vp of [
  { width: 390, height: 420 },
  { width: 844, height: 390 },
]) {
  const k = await editor(vp, true);
  await tipsBtn(k).click();
  await k.waitForTimeout(300);
  const m = await menu(k).boundingBox();
  const last = menu(k).getByText("Drafts save on their own");
  await last.scrollIntoViewIfNeeded();
  const lb = await last.boundingBox();
  ok(
    m && m.y + m.height <= vp.height && lb && lb.y + lb.height <= vp.height,
    `P-13. ${vp.width}x${vp.height}: menu fits above the bottom; the last line scrolls into view`,
  );
  await k.context().close();
}

// ── Narrow desktop (1200): no room for the box, so the menu ──
const n = await editor({ width: 1200, height: 860 }, false);
ok((await box(n).count()) === 0, "N-1. no box at 1200");
await tipsBtn(n).click();
await n.waitForTimeout(300);
ok(
  (await menu(n).isVisible()) &&
    JSON.stringify(await names(menu(n))) === JSON.stringify(NAMES),
  "N-2. Tips opens the menu (no pill tip: the toolbar always shows)",
);
await n.mouse.click(100, 600);
await n.waitForTimeout(300);
ok((await menu(n).count()) === 0, "N-3. clicking outside closes it");
await n.context().close();

// ── Wide desktop (1440): the box beside the editor ──
const d = await editor({ width: 1440, height: 900 }, false);
ok(await box(d).isVisible(), "D-1. box open by default");
const tb = await d
  .locator("[role=toolbar][aria-label=Format]")
  .evaluate((el) => el.parentElement.getBoundingClientRect().toJSON());
const bb = await box(d).boundingBox();
ok(
  bb &&
    Math.abs(bb.y - tb.top) <= 1 &&
    bb.x >= tb.right + 30 &&
    bb.x + bb.width <= 1440 - 20,
  "D-2. box right of the editor, level with the toolbar",
);
ok(bb && bb.y + bb.height <= 900, "D-3. box fits the window");
ok(
  JSON.stringify(await names(box(d))) === JSON.stringify(NAMES),
  "D-4. desktop tips in order",
);
await d.mouse.click(100, 600);
await d.waitForTimeout(300);
ok(await box(d).isVisible(), "D-5. clicking elsewhere leaves the box open");
await d.getByRole("button", { name: "Close tips" }).click();
await d.waitForTimeout(200);
ok((await box(d).count()) === 0, "D-6. ✕ closes the box");
await d.reload({ waitUntil: "networkidle" });
await d.waitForTimeout(800);
ok(
  (await box(d).count()) === 0 &&
    (await tipsBtn(d).getAttribute("data-tips")) === "off",
  "D-7. closed stays closed after a reload",
);
await tipsBtn(d).click();
await d.waitForTimeout(200);
ok(await box(d).isVisible(), "D-8. Tips opens it again");
await d.reload({ waitUntil: "networkidle" });
await d.waitForTimeout(800);
ok(await box(d).isVisible(), "D-9. open stays open after a reload");
await d.context().close();

await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
