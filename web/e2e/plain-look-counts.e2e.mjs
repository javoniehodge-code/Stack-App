// Card action rows at every count width (plain look PR 7): opens the test page /dev/card-counts (served only when the
// app runs with CARD_HARNESS=1), which draws Explore's Trending card and the feed card with simulated counts, from all
// zero up to "88.8M" with everything pressed. For each look and phone width it checks that every action button and
// Show all is on screen inside its card, uncut and not overlapping its neighbour, and saves one picture per look and
// width. Exits 1 on any failure.
//
//   APP_URL=http://localhost:3000 [LOOKS=white,black] [SHOTS=<dir>] node web/e2e/plain-look-counts.e2e.mjs
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error(`refusing to run: ${APP} isn't local`);
  process.exit(2);
}
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = require("/opt/node22/lib/node_modules/playwright"));
}

// LOOKS=white,black to choose (both by default).
const ALL_LOOKS = { white: "scheme=light", black: "scheme=dark" };
const LOOKS = (process.env.LOOKS || "white,black").split(",").map((k) => [k, ALL_LOOKS[k]]);
if (LOOKS.some(([, q]) => !q)) {
  console.error("LOOKS takes white and black");
  process.exit(2);
}
const WIDTHS = [320, 375, 390];
const failures = [];
const browser = await chromium.launch();
try {
  for (const [look, q] of LOOKS) {
    for (const width of WIDTHS) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const res = await page.goto(`${APP}/dev/card-counts?${q}`, { waitUntil: "networkidle" });
      if (!res || res.status() !== 200) {
        failures.push(`${look} ${width}: test page answered ${res?.status()} (start the app with CARD_HARNESS=1)`);
        await page.close();
        continue;
      }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const report = await page.evaluate(() => {
        const out = [];
        for (const section of document.querySelectorAll("[data-case]")) {
          for (const holder of section.querySelectorAll("[data-kind]")) {
            const name = `${section.dataset.case}/${holder.dataset.kind}`;
            const card = holder.firstElementChild;
            const row = card.querySelector("[class*=barRow]");
            const items = [...row.querySelectorAll("[class*=barGroup] > *"), row.querySelector("[class*=showAll]")];
            const c = card.getBoundingClientRect();
            const boxes = items.map((el) => ({ el, r: el.getBoundingClientRect(), label: el.getAttribute("aria-label") || el.textContent.trim() }));
            const problems = [];
            // Explore's Trending cards have only comments and likes, then Show all (Javonie, Dec 16); the rest have all five.
            const want = holder.dataset.kind === "trending" ? 3 : 6;
            if (boxes.length !== want) problems.push(`expected ${want} controls, found ${boxes.length}`);
            for (const { el, r, label } of boxes) {
              const s = getComputedStyle(el);
              if (r.width < 1 || r.height < 1 || s.visibility === "hidden" || s.display === "none") problems.push(`${label}: not shown`);
              if (r.left < c.left - 0.5 || r.right > c.right + 0.5) problems.push(`${label}: outside the card (${Math.round(r.left - c.left)}..${Math.round(r.right - c.left)} of ${Math.round(c.width)})`);
              if (r.right > window.innerWidth + 0.5 || r.left < -0.5) problems.push(`${label}: off screen`);
              if (el.scrollWidth > el.clientWidth + 1) problems.push(`${label}: text cut (${el.scrollWidth} > ${el.clientWidth})`);
            }
            for (let i = 1; i < boxes.length; i++) {
              if (boxes[i].r.left < boxes[i - 1].r.right - 0.5) problems.push(`${boxes[i - 1].label} overlaps ${boxes[i].label}`);
            }
            out.push({ name, tight: row.hasAttribute("data-tight"), problems });
          }
        }
        return out;
      });
      for (const r of report) for (const p of r.problems) failures.push(`${look} ${width} ${r.name}: ${p}`);
      for (const e of errors) failures.push(`${look} ${width}: page error ${e}`);
      const tight = report.filter((r) => r.tight).map((r) => r.name);
      console.log(`${look} ${width}px: ${report.length} cards, ${report.reduce((n, r) => n + r.problems.length, 0)} problems; tight rows: ${tight.join(", ") || "none"}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/counts-${look}-${width}.png`, fullPage: true });
      await page.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`\n${failures.length} problems:\n` + failures.join("\n"));
  process.exit(1);
}
console.log("\nall action rows fit");
