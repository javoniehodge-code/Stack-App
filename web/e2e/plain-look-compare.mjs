// Compares two folders of screenshots from plain-look-shots.e2e.mjs, picture by picture, and lists the ones that differ
// (docs/plain-look-plan.md › Phase 2: "Party look must be pixel-identical"). With a third folder, it saves a picture of
// each difference there (changed pixels in magenta over a faded copy of the first picture). Exit 1 if any differ.
//
//   node web/e2e/plain-look-compare.mjs <before-dir> <after-dir> [diff-dir]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [A, B, OUT] = process.argv.slice(2);
if (!A || !B) {
  console.error("usage: node web/e2e/plain-look-compare.mjs <before-dir> <after-dir> [diff-dir]");
  process.exit(2);
}
if (OUT) mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
const names = [...new Set([...readdirSync(A), ...readdirSync(B)])].filter((n) => n.endsWith(".png")).sort();
let differ = 0;
for (const n of names) {
  if (!existsSync(path.join(A, n)) || !existsSync(path.join(B, n))) {
    differ++;
    console.log(`ONLY  ${n} — in ${existsSync(path.join(A, n)) ? "before" : "after"} only`);
    continue;
  }
  const url = (d) => "data:image/png;base64," + readFileSync(path.join(d, n)).toString("base64");
  const r = await page.evaluate(
    async ([a, b, wantDiff]) => {
      const load = (src) => new Promise((ok, no) => Object.assign(new Image(), { onload() { ok(this); }, onerror: no, src }));
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      if (ia.width !== ib.width || ia.height !== ib.height) return { size: `${ia.width}×${ia.height} vs ${ib.width}×${ib.height}` };
      const px = (img) => {
        const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
        const x = c.getContext("2d");
        x.drawImage(img, 0, 0);
        return x.getImageData(0, 0, c.width, c.height);
      };
      const da = px(ia), db = px(ib);
      let changed = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const same = da.data[i] === db.data[i] && da.data[i + 1] === db.data[i + 1] && da.data[i + 2] === db.data[i + 2];
        if (!same) changed++;
        if (wantDiff) {
          if (same) for (let k = 0; k < 3; k++) da.data[i + k] = 255 - (255 - da.data[i + k]) * 0.25;
          else [da.data[i], da.data[i + 1], da.data[i + 2]] = [255, 0, 200];
        }
      }
      let diff = null;
      if (wantDiff && changed) {
        const c = Object.assign(document.createElement("canvas"), { width: ia.width, height: ia.height });
        c.getContext("2d").putImageData(da, 0, 0);
        diff = c.toDataURL("image/png");
      }
      return { changed, total: da.data.length / 4, diff };
    },
    [url(A), url(B), !!OUT],
  );
  if (r.size) {
    differ++;
    console.log(`SIZE  ${n} — ${r.size}`);
  } else if (r.changed) {
    differ++;
    console.log(`DIFF  ${n} — ${r.changed} pixels (${((100 * r.changed) / r.total).toFixed(2)}%)`);
    if (r.diff) writeFileSync(path.join(OUT, n), Buffer.from(r.diff.split(",")[1], "base64"));
  } else console.log(`same  ${n}`);
}
await browser.close();
console.log(`\n${names.length - differ} of ${names.length} identical`);
process.exit(differ ? 1 : 0);
