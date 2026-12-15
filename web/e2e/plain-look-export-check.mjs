// Checks that the share images a run saved (plain-look-shots.e2e.mjs › <SHOTS>/exports/) are the same, pixel for pixel,
// as another run's: the export keeps the party palette in every look until the shared image is restyled (owner,
// Dec 14). Compare a party run with a plain run, white or black.
// Exit 0: the same images. Exit 1: they differ. Exit 2: a run has no exports, a different number, or a file that isn't
// a 1080×1920 PNG.
//
//   node web/e2e/plain-look-export-check.mjs <party-run-dir> <other-run-dir>
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [A, B] = process.argv.slice(2);
if (!A || !B) {
  console.error("usage: node web/e2e/plain-look-export-check.mjs <party-run-dir> <other-run-dir>");
  process.exit(2);
}
const list = (run) => {
  const dir = path.join(run, "exports");
  return existsSync(dir) ? readdirSync(dir).filter((f) => /^export-\d+\.png$/.test(f)).sort() : [];
};
const problems = [];
const [la, lb] = [list(A), list(B)];
if (!la.length) problems.push(`${A}: no exports`);
if (!lb.length) problems.push(`${B}: no exports`);
if (la.join() !== lb.join()) problems.push(`different exports: ${la.join(", ") || "none"} / ${lb.join(", ") || "none"}`);
for (const run of [A, B])
  for (const f of list(run)) {
    const b = readFileSync(path.join(run, "exports", f));
    if (!(b.length > 24 && b.subarray(1, 4).toString() === "PNG")) problems.push(`${run}: ${f} isn't a PNG`);
    else if (b.readUInt32BE(16) !== 1080 || b.readUInt32BE(20) !== 1920) problems.push(`${run}: ${f} isn't 1080x1920`);
  }
if (problems.length) {
  console.log(`INCOMPLETE: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(2);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
let differ = 0;
for (const f of la) {
  const url = (run) => "data:image/png;base64," + readFileSync(path.join(run, "exports", f)).toString("base64");
  const n = await page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((ok, no) => Object.assign(new Image(), { onload() { ok(this); }, onerror: () => no(), src }));
    const [ia, ib] = [await load(a), await load(b)];
    const data = (im) => {
      const c = Object.assign(document.createElement("canvas"), { width: im.width, height: im.height });
      const x = c.getContext("2d");
      x.drawImage(im, 0, 0);
      return x.getImageData(0, 0, im.width, im.height).data;
    };
    const [da, db] = [data(ia), data(ib)];
    let d = 0;
    for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) d++;
    return d;
  }, [url(A), url(B)]);
  console.log(`${n ? "DIFF" : "same"}  ${f}${n ? ` — ${n} pixels` : ""}`);
  if (n) differ++;
}
await browser.close();
console.log(`\n${la.length - differ} of ${la.length} exports identical`);
process.exit(differ ? 1 : 0);
