// The Stack share image (docs/packs/share-image/share-image-spec.md, Dec 17): the pack's Stacks in the real share sheet,
// from the test page /dev/share-image (the dev server started with CARD_HARNESS=1; no database). Checks which picks
// land on each page and saves every image (the sheet's own Save, 1080×1920) to SHOTS/<white|black>/<stack>-<n>.png for
// the side-by-side check with the pack's pictures (e2e/share-image-compare.mjs).
//
//   APP_URL=http://localhost:3000 SHOTS=<dir> node web/e2e/share-image-pack.e2e.mjs
//
// Exits 1 on any failed check or page error.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const APP = process.env.APP_URL || "http://localhost:3000";
const SHOTS = process.env.SHOTS || "/tmp/share-image-shots";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error(`refusing to run: ${APP} isn't local`);
  process.exit(2);
}

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

// Which picks (by place in the Stack, from 0) each page holds: the pack's pictures for nfl, art and europe; the page
// rules for the others (worked out by hand from the spec's sizes, and checked against the drawn images).
const EXPECT = {
  nfl: ["0,1,2,3,4,5"],
  art: ["0,1,2,3,4", "5"],
  europe: ["0,1,2,3,4"],
  long: null,
  mixed: null,
};

const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    const dir = `${SHOTS}/${scheme === "dark" ? "black" : "white"}`;
    mkdirSync(dir, { recursive: true });
    for (const [key, want] of Object.entries(EXPECT)) {
      const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, acceptDownloads: true });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${APP}/dev/share-image?s=${key}&scheme=${scheme}`);
      await page.locator("canvas[data-picks]").first().waitFor({ timeout: 30000 });
      const pages = await page.locator("canvas[data-picks]").evaluateAll((els) => els.map((e) => e.getAttribute("data-picks")));
      if (want) check(`${scheme} ${key}: picks per page ${want.join(" | ")}`, JSON.stringify(pages) === JSON.stringify(want), pages.join(" | "));
      // Every pick once, in order.
      const all = pages.join(",").split(",").map(Number);
      check(`${scheme} ${key}: every pick once, in order`, all.every((v, i) => v === i), all.join(","));
      if (key === "long") check(`${scheme} long: 15 picks on more than one page`, all.length === 15 && pages.length > 1, pages.join(" | "));
      // Save: one download per page, 1080×1920.
      const saveBtn = page.getByRole("button", { name: /^Save/ });
      const downloads = [];
      page.on("download", (d) => downloads.push(d));
      await saveBtn.click();
      await page.waitForTimeout(1500);
      check(`${scheme} ${key}: Save gives one image per page`, downloads.length === pages.length, downloads.length);
      for (let i = 0; i < downloads.length; i++) {
        const file = `${dir}/${key}-${i + 1}.png`;
        await downloads[i].saveAs(file);
        const png = readFileSync(file);
        const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
        check(`${scheme} ${key} ${i + 1}: 1080×1920`, w === 1080 && h === 1920, `${w}×${h}`);
      }
      check(`${scheme} ${key}: no page errors`, !errors.length, errors.join("; "));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
console.log(problems.length ? `\n${problems.length} failed` : "\nall passed");
process.exit(problems.length ? 1 : 0);
