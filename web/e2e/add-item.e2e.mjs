// The open item's + (Javonie, Dec 28; it replaced Duplicate): a blank item right below the one you're on, or right
// above it with the cursor at the very start of its name; Sec at the start of an item (the first one too) adds a
// section above it. Signed out (the guest editor), so no database is needed.
//
//   APP_URL=http://localhost:3000 node web/e2e/add-item.e2e.mjs
import { createRequire } from "node:module";
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const { chromium } = createRequire(import.meta.url)("playwright");
let fails = 0;
const ok = (c, m, why = "") => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m, c ? "" : why);
};
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(APP + "/new", { waitUntil: "networkidle" });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: "networkidle" });
await p.waitForTimeout(800);

/** The items' names in order (an open item's from its field), and section titles as "#title". */
const rows = () =>
  p.evaluate(() =>
    [...document.querySelectorAll("[data-row-id]")].map((e) => {
      const sec = e.querySelector("textarea[aria-label='Section title']");
      const head = e.matches("[class*=sectionHead]");
      const f = e.querySelector("textarea[data-fid]:not([data-fid$='-sub'])");
      const v = sec ? sec.value : f ? f.value : e.innerText.split("\n").map((x) => x.trim()).filter((x) => x && !/^\d+$/.test(x))[0] || "";
      return (head || sec ? "#" : "") + v;
    }),
  );
const plus = () => p.locator("[data-pick-card]").getByRole("button", { name: "Add an item", exact: true });
const focusedName = () => p.evaluate(() => (document.activeElement?.matches("textarea[data-fid]:not([data-fid$='-sub'])") ? document.activeElement.value : null));

await p.locator("textarea").first().click();
await p.keyboard.type("Run clubs");
await p.getByRole("button", { name: /Add item/ }).click();
await p.waitForTimeout(300);
await p.keyboard.type("Alpha");
ok((await p.getByRole("button", { name: "Duplicate item" }).count()) === 0, "AI-1. no Duplicate button: the open item has + in its place");

// AI-2: + with the cursor at the end of the name: a blank item below, opened with the cursor in it.
await plus().click();
await p.waitForTimeout(300);
ok((await focusedName()) === "", "AI-2a. + opens a blank item with the cursor in its name");
await p.keyboard.type("Charlie");
let r = await rows();
ok(JSON.stringify(r) === JSON.stringify(["Alpha", "Charlie"]), "AI-2b. + adds below the item you're on", JSON.stringify(r));

// AI-3: + with the cursor at the very start of the name: a blank item above.
await p.keyboard.press("Home");
await p.keyboard.press("Control+Home");
await plus().click();
await p.waitForTimeout(300);
await p.keyboard.type("Bravo");
r = await rows();
ok(JSON.stringify(r) === JSON.stringify(["Alpha", "Bravo", "Charlie"]), "AI-3. + at the start of a name adds above it", JSON.stringify(r));

// AI-4: an empty item's + is faded and adds nothing (it's already a blank item).
await plus().click();
await p.waitForTimeout(300);
const faded = await plus().getAttribute("aria-disabled");
await plus().click({ force: true });
await p.waitForTimeout(300);
await p.keyboard.type("Delta");
r = await rows();
ok(faded === "true" && JSON.stringify(r.filter(Boolean)) === JSON.stringify(["Alpha", "Bravo", "Delta", "Charlie"]), "AI-4. + on an empty item is faded and adds nothing", JSON.stringify(r));

// AI-5: Undo takes the last + away in one step.
await p.locator("[role=toolbar] button[aria-label=Undo]").click();
await p.waitForTimeout(300);
r = await rows();
ok(!r.includes("Delta"), "AI-5. Undo removes it", JSON.stringify(r));

// AI-6 (Javonie, Dec 28): Sec with the cursor at the start of the very first item adds a section above it.
await p.getByText("Alpha", { exact: true }).click();
await p.waitForTimeout(300);
await p.keyboard.press("Control+Home");
await p.keyboard.press("Home");
await p.locator("[role=toolbar] button[aria-label=Section]").click();
await p.waitForTimeout(300);
await p.keyboard.type("Week one");
r = await rows();
ok(r[0] === "#Week one" && r[1] === "Alpha", "AI-6. Sec at the start of the first item puts a section above it", JSON.stringify(r));

ok(errors.length === 0, "AI-7. no page errors", errors.join(" | "));
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
