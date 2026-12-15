// Compares two runs of plain-look-shots.e2e.mjs picture by picture and lists the ones that differ
// (docs/plain-look-plan.md › Phase 2: "Party look must be pixel-identical"). With a third folder, it saves a picture of
// each difference there (changed pixels in magenta over a faded copy of the first picture).
//
// Both folders must hold exactly the screens in plain-look-screens.mjs, each a readable, non-empty picture: a missing,
// extra, empty or unreadable picture fails the comparison as an incomplete run, before any pixel is compared.
// Exit 0: every picture identical. Exit 1: pictures differ. Exit 2: a folder is missing, empty or incomplete.
//
//   node web/e2e/plain-look-compare.mjs <before-dir> <after-dir> [diff-dir]
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { SCREENS } from "./plain-look-screens.mjs";

const [A, B, OUT] = process.argv.slice(2);
if (!A || !B) {
  console.error("usage: node web/e2e/plain-look-compare.mjs <before-dir> <after-dir> [diff-dir]");
  process.exit(2);
}

// The runs must be complete before they are compared.
const invalid = [];
for (const [label, dir] of [["before", A], ["after", B]]) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    invalid.push(`${label}: ${dir} isn't a folder`);
    continue;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith(".png"));
  if (!files.length) invalid.push(`${label}: ${dir} holds no pictures`);
  for (const n of SCREENS) {
    const f = path.join(dir, `${n}.png`);
    if (!existsSync(f)) invalid.push(`${label}: missing ${n}.png`);
    else if (statSync(f).size === 0) invalid.push(`${label}: ${n}.png is empty`);
  }
  for (const f of files) if (!SCREENS.includes(f.replace(/\.png$/, ""))) invalid.push(`${label}: unexpected ${f} (not in plain-look-screens.mjs)`);
}
if (invalid.length) {
  console.log(`INCOMPLETE: ${invalid.length} problem(s)\n  ${invalid.join("\n  ")}`);
  process.exit(2);
}

if (OUT) mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
let differ = 0;
const unreadable = [];
for (const name of SCREENS) {
  const n = `${name}.png`;
  const url = (d) => "data:image/png;base64," + readFileSync(path.join(d, n)).toString("base64");
  const r = await page.evaluate(
    async ([a, b, wantDiff]) => {
      const load = (src) => new Promise((ok, no) => Object.assign(new Image(), { onload() { ok(this); }, onerror: () => no(), src }));
      let ia, ib;
      try {
        ia = await load(a);
      } catch {
        return { unreadable: "before" };
      }
      try {
        ib = await load(b);
      } catch {
        return { unreadable: "after" };
      }
      if (!ia.width || !ia.height) return { unreadable: "before" };
      if (!ib.width || !ib.height) return { unreadable: "after" };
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
  if (r.unreadable) {
    unreadable.push(`${r.unreadable}: ${n} isn't a readable picture`);
  } else if (r.size) {
    differ++;
    console.log(`SIZE  ${n} — ${r.size}`);
  } else if (r.changed) {
    differ++;
    console.log(`DIFF  ${n} — ${r.changed} pixels (${((100 * r.changed) / r.total).toFixed(2)}%)`);
    if (r.diff) writeFileSync(path.join(OUT, n), Buffer.from(r.diff.split(",")[1], "base64"));
  } else console.log(`same  ${n}`);
}
await browser.close();
if (unreadable.length) {
  console.log(`\nINCOMPLETE: ${unreadable.length} problem(s)\n  ${unreadable.join("\n  ")}`);
  process.exit(2);
}
console.log(`\n${SCREENS.length - differ} of ${SCREENS.length} identical`);
process.exit(differ ? 1 : 0);
