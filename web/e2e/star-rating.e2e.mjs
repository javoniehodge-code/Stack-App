// The star rating (owner, Dec 27; migration 20270115000000_star_rating): in the tag picker, 5 stars in one pill where
// Worth a detour was. Whole stars only; tapping the last filled star again clears it; it's one of the 3 tags and can
// change even at 3; one per item. Free and the prices are one set (one replaces the other). Must do shows ❗. Runs as a
// signed-out visitor on /new (the draft stays on the device), so it needs only the app, no database.
//
//   APP_URL=http://localhost:3000 node web/e2e/star-rating.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { createRequire } from "node:module";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const APP = process.env.APP_URL || refuse("set APP_URL");
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) refuse(`${APP} isn't local`);
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const settle = (ms = 350) => page.waitForTimeout(ms);
const bar = page.locator("header [role=toolbar]");
const panel = page.getByRole("menu", { name: "Tags" });
const tag = (name) => panel.getByRole("menuitemcheckbox", { name, exact: true });
const star = (n) => panel.getByRole("menuitemradio", { name: n === 1 ? "1 star" : `${n} stars`, exact: true });
const rating = panel.getByRole("group", { name: /^Rating/ });
const chips = async () => (await panel.locator("[class*=tagsPreview] button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label"))));
const filled = () => rating.evaluate((g) => [...g.querySelectorAll("path")].filter((p) => p.getAttribute("fill") !== "none").length);

await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill("Stars");
await page.getByText("Empty line — tap to write").click();
await page.keyboard.type("Fuunji");
await settle(1000);
await bar.getByRole("button", { name: /^Tags/ }).click();
await settle();

// SR-1: where Worth a detour was (screen 1, row 1, third cell), one cell the size of the others; Must do is ❗.
const place = await panel.evaluate((p) => {
  const screen = p.querySelector("[role=group]");
  const cells = [...screen.children];
  const r = cells[2].getBoundingClientRect(), o = cells[1].getBoundingClientRect();
  return { third: cells[2].getAttribute("aria-label"), sameSize: Math.abs(r.width - o.width) < 1 && Math.abs(r.height - o.height) < 1, detour: p.innerText.includes("Worth a detour"), stars: cells[2].querySelectorAll("svg").length };
});
const mustDo = (await tag("Must do").innerText()).replace(/\s+/g, " ").trim();
check("SR-1. The rating is the third cell of screen 1, Worth a detour's size, with 5 stars; Worth a detour is gone; Must do shows ❗", place.third === "Rating" && place.sameSize && !place.detour && place.stars === 5 && mustDo === "❗ Must do", JSON.stringify({ place, mustDo }));

// SR-2: tapping the 4th star fills 4 and adds one tag; the chip shows the stars.
await star(4).click();
await settle();
const two = { filled: await filled(), chips: await chips(), count: (await panel.locator("[class*=tagsCount]").innerText()).trim(), chipStars: await panel.locator("[class*=tagsPreview] [role=img]").getAttribute("aria-label") };
check("SR-2. Star 4 fills stars 1-4, adds the tag 4 stars (1/3), and the chip shows 4 of 5 stars", two.filled === 4 && two.chips.join() === "Remove tag 4 stars" && two.count === "1/3" && two.chipStars === "4 of 5 stars", JSON.stringify(two));

// SR-3: star 2 swaps it (still one tag); tapping star 2 again clears it.
await star(2).click();
await settle();
const swapped = { filled: await filled(), chips: await chips() };
await star(2).click();
await settle();
const cleared = { filled: await filled(), chips: await chips() };
check("SR-3. Star 2 swaps the rating in (one tag); tapping the last filled star again clears it", swapped.filled === 2 && swapped.chips.join() === "Remove tag 2 stars" && cleared.filled === 0 && cleared.chips.length === 0, JSON.stringify({ swapped, cleared }));

// SR-4: at 3 other tags the rating can't be added; with a rating among the 3 it can still change.
await tag("Must do").click();
await tag("Hidden gem").click();
await tag("Cash only").click();
await settle();
const blocked = await rating.getAttribute("aria-disabled");
await star(3).click({ force: true });
await settle();
const stillThree = await chips();
await tag("Cash only").click();
await star(5).click();
await settle();
await star(1).click();
await settle();
const changed = await chips();
check("SR-4. At 3 tags the rating is off; with a rating among the 3 it still changes (5 to 1)", blocked === "true" && !stillThree.some((c) => c.includes("star")) && changed.join() === "Remove tag Must do,Remove tag Hidden gem,Remove tag 1 star", JSON.stringify({ blocked, stillThree, changed }));

// SR-5: Free and the prices are one set (owner, Dec 27): $ replaces Free, Free replaces $$, even at 3 tags.
await tag("Hidden gem").click();
await tag("Free").click();
await settle();
await tag("$").click();
await settle();
const afterPrice = await chips();
await tag("$$").click();
await tag("Free").click();
await settle();
const afterFree = await chips();
check("SR-5. Choosing $ replaces Free and choosing Free replaces $$ (one of Free and the prices), even at 3 tags", afterPrice.join() === "Remove tag Must do,Remove tag 1 star,Remove tag $" && afterFree.join() === "Remove tag Must do,Remove tag 1 star,Remove tag Free", JSON.stringify({ afterPrice, afterFree }));

// SR-7: on narrow phones the 5 stars shrink to fit inside their pill (320 and 375 wide).
const fit = {};
for (const w of [320, 375]) {
  await page.setViewportSize({ width: w, height: 760 });
  await settle(400);
  fit[w] = await rating.evaluate((g) => {
    const r = g.getBoundingClientRect();
    const b = [...g.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
    return { inside: b[0].left >= r.left + 1 && b[4].right <= r.right - 1, noScroll: g.scrollWidth <= g.clientWidth, star: Math.round(g.querySelector("svg").getBoundingClientRect().width * 10) / 10 };
  });
}
check("SR-7. At 320 and 375 wide the 5 stars sit inside their pill (smaller at 320, 15px at 375)", [320, 375].every((w) => fit[w].inside && fit[w].noScroll) && fit[320].star >= 10 && fit[375].star === 15, JSON.stringify(fit));

check("SR-6. No page errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(problems.length ? `\n${problems.length} failed` : "\nall star rating checks passed");
process.exit(problems.length ? 1 : 0);
