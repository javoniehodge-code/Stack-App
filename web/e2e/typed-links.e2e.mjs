// Typed or pasted web addresses don't count towards a pick's heading or subheading length (owner, Dec 27); they count
// towards its 3 links instead, and subheadings can be up to 350 characters. Signed out (the guest editor needs no
// database). The database's matching check is web/supabase/tests/typed_links_dont_count.test.sql.
//
//   APP_URL=http://localhost:3000 [SHOTS=<dir>] node web/e2e/typed-links.e2e.mjs
import { createRequire } from "node:module";
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const SHOTS = process.env.SHOTS;
const { chromium } = createRequire(import.meta.url)("playwright");
let fails = 0;
const ok = (c, m, extra = "") => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m, c ? "" : extra);
};
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const shot = (name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
await p.goto(APP + "/new", { waitUntil: "networkidle" });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: "networkidle" });
await p.waitForTimeout(800);
await p.locator("textarea").first().click();
await p.keyboard.type("Newsletters");
await p.getByRole("button", { name: /Add item/ }).click();
await p.waitForTimeout(300);
const head = p.getByRole("textbox", { name: "Item heading" });
const sub = p.getByRole("textbox", { name: "Item subheading" });
const counterText = () => p.getByText(/^subheading \d+\/350/).first().innerText().catch(() => "");

// 1. The owner's case: words plus a pasted address. Only the words count.
await head.fill("Dense Discovery - 38,000+ followers. A unique discovery tool");
await head.press("Enter");
const words = "Kai publishes a weekly newsletter with a handpicked list of the 'best of' across categories including tools, books, media, and sources of inspiration.";
await sub.fill(words + " https://densediscovery.com/issues/some-long-path?utm_source=share");
await p.waitForTimeout(200);
ok(!(await p.getByText(/^subheading \d+\/\d+/).first().isVisible().catch(() => false)), "1. 150 characters of words plus a pasted address: no counter yet (it shows from 280 of 350)");
await sub.fill("s".repeat(300) + " https://densediscovery.com/issues/" + "x".repeat(200));
await p.waitForTimeout(200);
ok((await counterText()) === "subheading 301/350", "1b. a long pasted address isn't counted (the space before it is)", await counterText());
await shot("01-counter-300-with-address");
await sub.fill("s".repeat(351) + " www.example.com");
await p.waitForTimeout(200);
ok((await counterText()) === "subheading 352/350 · 2 over", "1c. past 350 of words it says how far over", await counterText());
await sub.fill("s".repeat(300) + " www.goog");
await p.waitForTimeout(200);
ok((await counterText()) === "subheading 309/350", "1d. an unfinished address (www.goog) still counts", await counterText());

// 2. Headings: 80 of words plus an address is fine.
await head.fill("h".repeat(79) + " https://prrunclub.com");
await p.waitForTimeout(200);
const hTexts = await p.getByText(/^heading \d+\/80/).allInnerTexts();
ok(hTexts.length === 1 && /^heading 80\/80( ·|$)/.test(hTexts[0]) && !/heading 80\/80 · \d+ over/.test(hTexts[0]), "2. a heading's typed address isn't counted (80/80, not over)", JSON.stringify(hTexts));

// 3. Typed addresses count towards the 3 links: with 3 typed, Link says the pick is full.
await head.fill("Run clubs https://a.com");
await sub.fill("see www.b.com and https://c.com");
await p.waitForTimeout(200);
await p.locator('[role=toolbar] button:has-text("Link")').click();
await p.waitForTimeout(300);
ok(await p.getByText("A pick can have up to 3 links. Remove one to add another.").isVisible(), "3. with 3 typed addresses, Link says the pick is full");
await shot("02-link-full");
await p.waitForTimeout(3500);

// 4. A 4th typed address stays as typed; closed, the pick says to remove one.
await sub.fill("see www.b.com, https://c.com and https://d.com");
await p.getByRole("button", { name: "Done", exact: true }).first().click();
await p.waitForTimeout(400);
ok(await p.getByText("4 links · remove 1", { exact: true }).isVisible(), "4. 4 links in all: the closed pick says 4 links · remove 1");
await shot("03-four-links");

await b.close();
console.log(fails ? `${fails} failed` : "all typed links checks passed");
process.exit(fails ? 1 : 0);
