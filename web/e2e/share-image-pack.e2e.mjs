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

// longlinks: links wider than the column (an 80-character linked heading, a long linked phrase in a note, a link name
// with no spaces) wrap inside it, in the measured layout and in the saved image.
// Which picks (by place in the Stack, from 0) each page holds: the pack's pictures for nfl, art and europe; the page
// rules for the others (worked out by hand from the spec's sizes, and checked against the drawn images).
const EXPECT = {
  nfl: ["0,1,2,3,4,5"],
  art: ["0,1,2,3,4", "5"],
  europe: ["0,1,2,3,4"],
  long: null,
  mixed: null,
  longlinks: null,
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
      if (key === "longlinks") {
        // Links wider than the column wrap inside it (Javonie, Dec 17): every line of every link, and every character
        // of the picks, stays inside the 365-wide column.
        const out = await page.locator("[data-share-measure]").last().evaluate((root) => {
          const o = root.getBoundingClientRect();
          const bad = [];
          for (const a of root.querySelectorAll(".inline-link, .word-link"))
            for (const r of a.getClientRects()) if (r.right > o.right + 0.5 || r.left < o.left - 0.5) bad.push(`${a.textContent.slice(0, 30)}… ${Math.round(r.left - o.left)}-${Math.round(r.right - o.left)}`);
          const range = document.createRange();
          const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let t = tw.nextNode(); t; t = tw.nextNode()) {
            range.selectNodeContents(t);
            for (const r of range.getClientRects()) if (r.width && r.right > o.right + 0.5) bad.push(`text "${t.textContent.slice(0, 30)}" ends at ${Math.round(r.right - o.left)}`);
          }
          return bad;
        });
        check(`${scheme} longlinks: every link and character inside the column`, !out.length, out.join("; "));
      }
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
        if (key === "longlinks") {
          // Nothing drawn in the right margin (x 386-404 of 405) from under the head to the footer: no text runs off.
          const ink = await page.evaluate(async (src) => {
            const im = new Image();
            im.src = src;
            await im.decode();
            const c = document.createElement("canvas");
            c.width = im.width;
            c.height = im.height;
            const x = c.getContext("2d");
            x.drawImage(im, 0, 0);
            const k = im.width / 405;
            const d = x.getImageData(0, 0, im.width, im.height).data;
            const px = (X, Y) => {
              const i = (Math.round(Y * k) * im.width + Math.round(X * k)) * 4;
              return [d[i], d[i + 1], d[i + 2]];
            };
            const page = px(5, 20);
            const hits = [];
            for (let Y = 170; Y < 660; Y += 0.5) for (let X = 386.5; X < 404; X += 0.5) if (px(X, Y).some((v, j) => Math.abs(v - page[j]) > 24)) hits.push(`${X},${Y}`);
            return hits;
          }, `data:image/png;base64,${png.toString("base64")}`);
          check(`${scheme} longlinks ${i + 1}: nothing drawn past the column's right edge`, !ink.length, ink.slice(0, 8).join(" "));
        }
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
