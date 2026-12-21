// Link preview pictures (link previews pack, Dec 21): every card from the test route /dev/link-preview/{card} (the
// dev server started with CARD_HARNESS=1; no database) is a 1200×630 PNG. Saves each to SHOTS/<card>.png for the
// side-by-side check with the pack's images/02-05. Also checks the home page's tags: the default picture, "Tundra"
// as the title, siteName and X's big-picture card.
//
//   APP_URL=http://localhost:3000 SHOTS=<dir> node web/e2e/link-previews.e2e.mjs
//
// Exits 1 on any failed check.
import { mkdirSync, writeFileSync } from "node:fs";

const APP = process.env.APP_URL || "http://localhost:3000";
const SHOTS = process.env.SHOTS || "/tmp/link-preview-shots";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error(`refusing to run: ${APP} isn't local`);
  process.exit(2);
}
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

const size = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

for (const card of ["stack", "stack-long", "profile", "profile-empty", "list", "list-done", "default"]) {
  const r = await fetch(`${APP}/dev/link-preview/${card}`);
  const buf = Buffer.from(await r.arrayBuffer());
  check(`LP ${card}: 200 PNG`, r.ok && r.headers.get("content-type") === "image/png", `${r.status} ${r.headers.get("content-type")}`);
  if (r.ok) {
    check(`LP ${card}: 1200×630`, size(buf).join("x") === "1200x630", size(buf).join("x"));
    writeFileSync(`${SHOTS}/${card}.png`, buf);
  }
}

const html = await (await fetch(`${APP}/`)).text();
const meta = (p) => html.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`))?.[1] ?? null;
check("LP home: og:title Tundra", meta("og:title") === "Tundra", meta("og:title"));
check("LP home: og:site_name Tundra", meta("og:site_name") === "Tundra", meta("og:site_name"));
check("LP home: og:description is the tagline", meta("og:description") === "Short lists of anything worth remembering.", meta("og:description"));
check("LP home: og:image is the default picture", /\/opengraph-image/.test(meta("og:image") ?? ""), meta("og:image"));
check("LP home: og:image is 1200×630", meta("og:image:width") === "1200" && meta("og:image:height") === "630", `${meta("og:image:width")}x${meta("og:image:height")}`);
check("LP home: X big-picture card", meta("twitter:card") === "summary_large_image", meta("twitter:card"));
const img = meta("og:image");
if (img) {
  const r = await fetch(new URL(new URL(img).pathname + new URL(img).search, APP));
  check("LP home: default picture loads", r.ok && r.headers.get("content-type") === "image/png", r.status);
}

if (problems.length) {
  console.log(`\n${problems.length} failed`);
  process.exit(1);
}
console.log("\nall passed");
