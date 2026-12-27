// Editor tips pack (Dec 17): the hint line's context hints, retiring hints, the Tips button and ✕, signed out (the
// guest editor keeps the setting on the device, so no database is needed). Signed-in sync (profiles.editor_tips across
// devices, Settings › Editor tips) was checked against a stand-in Supabase; see the PR.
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
const p = await b.newPage({ viewport: { width: 375, height: 760 } });
const retired = () => p.evaluate(() => (localStorage.getItem("stack-editor-tips:retired:guest") || "").split(",").filter(Boolean));
const hint = async () => (await p.locator("[data-editor-hint]").allInnerTexts()).join(" | ").replace(/\s+/g, " ");
await p.goto(APP + "/new", { waitUntil: "networkidle" });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: "networkidle" });
await p.waitForTimeout(800);
await p.locator("textarea").first().click();
await p.keyboard.type("Jersey run clubs");
await p.getByRole("button", { name: /Add item/ }).click();
await p.waitForTimeout(300);
await p.keyboard.type("Run club meetup");
ok((await hint()).includes("Press Enter to add a note"), "item name: Press Enter to add a note");
const tools = await p.locator("[role=toolbar][aria-label=Format]").evaluate((row) => ({ fits: row.scrollWidth <= row.clientWidth + 1, labels: [...row.querySelectorAll("button")].map((x) => x.getAttribute("aria-label") || x.innerText.trim()).join("|") }));
ok(tools.fits && tools.labels.includes("Tags|Tips|Undo"), "toolbar has Tips between Tags and Undo and fits at 375");
ok((await p.locator("button[aria-label=Tips]").getAttribute("data-tips")) === "on", "Tips on by default");
await p.keyboard.press("Enter");
await p.waitForTimeout(200);
ok((await retired()).includes("ctx-name"), "Enter in an item name retires its hint");
ok((await hint()).includes("Press Enter to start a new item"), "note of the last item: Press Enter to start a new item");
await p.keyboard.type("Saturday runs");
await p.waitForTimeout(2600);
ok((await hint()).includes("Press Enter to start a new item"), "context hints stay (no rotation) while the caret is there");
await p.locator('[role=toolbar] button:has-text("Link")').click();
await p.waitForTimeout(300);
ok((await retired()).includes("rename"), "Link with nothing selected retires rename");
await p.keyboard.press("Escape");
await p.waitForTimeout(300);
// List ⌄ → Bulleted retires "Tap List to select numbers or bullets".
await p.locator("[role=toolbar] button[aria-label^='List type']").click();
await p.locator("[role=menu][aria-label='List type'] [role=menuitemradio]").nth(1).click();
await p.waitForTimeout(300);
ok((await retired()).includes("list"), "choosing bullets from List retires list");
// Undo, then Redo from Undo's ⌄ menu, retires "Tap Undo ⌄ to find Redo".
await p.locator("[role=toolbar] button[aria-label=Undo]").click();
await p.locator("button[aria-label='More: Redo']").click();
await p.getByRole("button", { name: "Redo", exact: true }).click();
await p.waitForTimeout(300);
ok((await retired()).includes("redo"), "Redo from Undo's ⌄ retires redo");
await p.getByRole("button", { name: "Duplicate item" }).click();
await p.waitForTimeout(300);
ok((await retired()).includes("copy"), "Duplicate retires copy");
await p.locator('[role=toolbar] button:has-text("Tags")').click();
await p.waitForTimeout(400);
await p.locator("[role=menuitemcheckbox]:not([aria-disabled])").first().click();
await p.waitForTimeout(300);
ok((await retired()).includes("tags"), "adding a tag retires tags");
await p.keyboard.press("Escape");
await p.waitForTimeout(300);
await p.locator("[role=toolbar] button[aria-label=Section]").click();
await p.waitForTimeout(300);
ok((await retired()).includes("sec"), "Sec retires sec");
await p.keyboard.type("This week");
ok((await hint()).includes("Press Enter to add the first item"), "empty section header: Press Enter to add the first item");
await p.keyboard.press("Enter");
await p.waitForTimeout(300);
ok((await retired()).includes("ctx-sec"), "Enter in a header retires its hint");
await p.locator("[role=toolbar] button[aria-label=Reorder]").click();
await p.waitForTimeout(300);
ok((await retired()).includes("order"), "Order retires order");
await p.locator("button[aria-label='Done reordering']").click();
await p.waitForTimeout(300);
await p.locator("button[aria-label='Show toolbar']").click();
await p.waitForTimeout(300);
ok((await retired()).includes("open"), "the top row's menu button retires open");
// The turn-off tip (Javonie, Dec 17), on one line at 320.
await p.evaluate(() => localStorage.setItem("stack-editor-tips:retired:guest", "ctx-name,ctx-note,ctx-sec,sec,list,rename,date,copy,order,tags,redo,open,drafts"));
await p.setViewportSize({ width: 320, height: 700 });
await p.getByRole("button", { name: /Add item/ }).click();
await p.waitForTimeout(300);
const offTip = await p.locator("[data-editor-hint] span").first().evaluate((s) => ({ t: s.innerText.replace(/\s+/g, " "), one: s.scrollWidth <= s.clientWidth + 1 }));
ok(offTip.t.includes("from the menu to turn off tips") && offTip.one && (await p.locator("[data-editor-hint] [aria-label=Tips]").count()) === 1, "turn-off tip: Select [Tips] from the menu to turn off tips, one line at 320");
await p.setViewportSize({ width: 375, height: 760 });
await p.getByRole("button", { name: "Done", exact: true }).first().click();
// Only "Drafts save on their own" left: it retires after three showings, then the line goes; Tips stays on.
await p.evaluate(() => localStorage.setItem("stack-editor-tips:retired:guest", "ctx-name,ctx-note,ctx-sec,sec,list,rename,date,copy,order,tags,redo,open,off"));
await p.getByRole("button", { name: /Add item/ }).click();
await p.waitForTimeout(300);
ok((await hint()) === "Drafts save on their own", "general tips show when the caret isn't in a hint's spot");
await p.waitForTimeout(16000);
ok((await retired()).includes("drafts") && (await p.locator("[data-editor-hint]").count()) === 0, "Drafts tip retires after 3 showings; no line once all are retired");
ok((await p.locator("button[aria-label=Tips]").getAttribute("data-tips")) === "on", "Tips stays on");
await p.locator("button[aria-label=Tips]").click();
await p.locator("button[aria-label=Tips]").click();
await p.waitForTimeout(300);
ok((await retired()).length === 0 && (await p.locator("[data-editor-hint]").count()) === 1, "off then on brings every hint back");
await p.locator('button[aria-label="Turn off tips"]').click();
await p.waitForTimeout(300);
ok((await p.locator("button[aria-label=Tips]").getAttribute("data-tips")) === "off" && (await p.locator("[data-editor-hint]").count()) === 0, "✕ turns tips off");
await p.reload({ waitUntil: "networkidle" });
ok((await p.evaluate(() => localStorage.getItem("stack-editor-tips:on:guest"))) === "0", "off is kept after a reload");
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
