// Counting, publishing and showing agree on typed web addresses (review of PR 268, Dec 27): for each text, the
// editor's typedUrls / countedLength (src/lib/linkEdits.ts), the database's private.typed_urls / private.counted_length
// (20270110000000_typed_links_dont_count) and the links a published pick shows (pickParts in src/lib/format.ts) find
// the same addresses, and the editor and the database the same length. Fixed cases plus random
// ones. Needs a disposable local test database with every migration applied (read-only queries).
//
//   TEST_DB="host=/tmp port=55433 dbname=<test db> user=postgres" node --experimental-strip-types web/e2e/typed-links-align.test.mjs
import { register } from "node:module";
import { execFileSync } from "node:child_process";

register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (/^\\.\\.?\\//.test(s) && !/\\.[cm]?[jt]sx?$/.test(s)) { try { return await next(s + ".ts", c); } catch {} }
      return next(s, c);
    }`),
);
const L = await import("../src/lib/linkEdits.ts");
const F = await import("../src/lib/format.ts");
const DB = process.env.TEST_DB;
if (!DB || !/^host=\/\S+/.test(DB)) {
  console.error("refusing to run: set TEST_DB to a local socket connection (host=/...)");
  process.exit(2);
}

const fixed = [
  "Kai publishes a weekly newsletter. https://densediscovery.com/issues/12?utm_source=share",
  "www.goog https://localhost www.a.com",
  "https://www.goog and https://www.com and www.www.a.com",
  "(see https://x.com/a) and https://example.com/wiki/It_(novel).",
  "https://a.com, www.b.mx! http://c.co.uk/x? [www.d.io]",
  "https://a.com:8080/x https://a.com:123456 https://xn--caf-dma.com https://café.com",
  "https://a-b.com/" + "x".repeat(2040) + " https://a.com/" + "y".repeat(2100),
  "foowww.a.com xhttps://b.com 'https://c.com' \"www.d.com\"",
  "https://.com https://a..com https://a.c https://a.com... www.",
  "emoji 🎉 https://a.com/🎉 then words",
  "HTTPS://A.COM WWW.B.ORG Http://C.Net",
  "https://user:pw@a.com https://a.com#frag https://a.com?x=(1)",
];
let seed = 7;
const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
const pick = (xs) => xs[rnd(xs.length)];
// Address-like runs with something off now and then: a missing or odd ending, www twice, ports, brackets, punctuation.
const address = () =>
  pick(["https://", "http://", "www.", "https://www.", "HTTP://", "htp://", "https://www.www."]) +
  Array.from({ length: rnd(3) }, () => pick(["a", "b-c", "xn--p1ai", "é", "", "x_y"]) + ".").join("") +
  pick(["com", "mx", "c", "co.uk", "xn--p1ai", "", "localhost", "123"]) +
  pick(["", ":8080", ":123456", ":"]) +
  pick(["", "/", "/a(b)", "/a)", "?q=[1]", "#f", "/🎉", "/" + "z".repeat(2030 + rnd(40))]) +
  pick(["", ".", ",", "!", ")", "]", "'", '"', "...", ".)"]);
const words = ["see", "(", "[", "and", "🎉", "x", "'", ""];
const random = Array.from({ length: 600 }, () => Array.from({ length: 1 + rnd(4) }, () => (rnd(3) ? address() : pick(words))).join(pick([" ", " ", ""])));
const cases = [...fixed, ...random];

// One query for all: each case's addresses (joined with a newline) and counted length, as JSON.
const lit = (t) => "'" + t.replace(/'/g, "''") + "'";
const sql = `select json_agg(json_build_object('u', array_to_json(private.typed_urls(t)), 'n', private.counted_length(t)) order by i)
  from unnest(array[${cases.map(lit).join(",")}]::text[]) with ordinality as x(t, i)`;
const out = JSON.parse(execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", sql], { encoding: "utf8", env: { ...process.env, PGOPTIONS: "-c default_transaction_read_only=on" }, maxBuffer: 1 << 26 }));

let failed = 0;
cases.forEach((t, i) => {
  const js = L.typedUrls(t);
  const db = out[i].u ?? [];
  // Lengths: the database counts code points, the editor UTF-16 units; compare in code points.
  const jsLen = [...t].length - js.reduce((n, u) => n + [...u].length, 0);
  // What a published pick shows as links in the text, as typed (each link's address without an added https://).
  const shown = F.pickParts(t, []).filter((x) => x.href).map((x) => x.href);
  const want = js.map((u) => (/^https?:/i.test(u) ? u : `https://${u}`));
  if (JSON.stringify(js) !== JSON.stringify(db) || jsLen !== out[i].n || JSON.stringify(shown) !== JSON.stringify(want)) {
    failed++;
    if (failed <= 10) console.log("FAIL", JSON.stringify(t.slice(0, 120)), JSON.stringify({ js, db, shown, jsLen, dbLen: out[i].n }));
  }
});

// Mixed: typed addresses with links on words (some over parts of an address) and links in the text (some placed
// inside an address). A published pick never shows a typed address that wasn't counted, never shows a piece of one
// as a link, and never shows more links than were counted (typed addresses + the pick's links).
let mixedFailed = 0;
const mixed = [
  { t: "https://a.com.é and more", links: [{ at: 13, words: ".é", url: "https://w.com" }] },
  { t: "go https://a.com/xy now", links: [{ at: 17, words: "xy", url: "https://w.com" }] },
  { t: "go https://a.com/path now", links: [{ at: 10, url: "https://in.com" }] },
  { t: "see www.a.com and www.b.com", links: [{ at: 4, words: "www", url: "https://w.com" }] },
  ...cases.slice(0, 300).map((t) => {
    const links = Array.from({ length: rnd(3) }, () => {
      const at = rnd(t.length + 1);
      if (rnd(2)) return { at, url: "https://in.com" };
      const words = t.slice(at, at + 1 + rnd(12)).trim();
      return words ? { at, words, url: "https://w.com" } : { at, url: "https://in.com" };
    });
    return { t, links };
  }),
];
for (const { t, links } of mixed) {
  const parts = F.pickParts(t, links);
  const counted = L.typedUrls(t).map((u) => (/^https?:/i.test(u) ? u : `https://${u}`));
  const typedShown = parts.filter((x) => x.typed).map((x) => x.href);
  const left = [...counted];
  const allCounted = typedShown.every((h) => {
    const i = left.indexOf(h);
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
  const clickable = parts.filter((x) => x.href).length;
  if (!allCounted || clickable > counted.length + links.length) {
    mixedFailed++;
    if (mixedFailed <= 10) console.log("FAIL mixed", JSON.stringify({ t: t.slice(0, 120), links, typedShown, counted, clickable }));
  }
}
failed += mixedFailed;
console.log(mixedFailed ? `${mixedFailed} of ${mixed.length} mixed cases show an uncounted link` : `all ${mixed.length} mixed cases (typed addresses with links on words and in the text) show only counted links`);
const withLinks = cases.filter((t) => L.typedUrls(t).length).length;
console.log(failed ? `${failed} of ${cases.length} cases disagree` : `all ${cases.length} cases agree in the editor, the database and the published pick (${withLinks} have an address)`);
process.exit(failed ? 1 : 0);
