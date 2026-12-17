// Unit checks for Explore search's matched pick (src/lib/searchMatch.ts): which pick shows under a result's title and
// with what context. No network. With TEST_DB set (a local database with 20270101000000_search_relevance applied), it
// also checks that the ported rules rate words exactly like the database's private.search_strength.
//
//   node --experimental-strip-types web/e2e/search-match.test.mjs
//   TEST_DB="host=/tmp port=55433 dbname=<db> user=postgres" node --experimental-strip-types web/e2e/search-match.test.mjs
import { execFileSync } from "node:child_process";
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (/^\\.\\.?\\//.test(s) && !/\\.[cm]?[jt]sx?$/.test(s)) { try { return await next(s + ".ts", c); } catch {} }
      return next(s, c);
    }`),
);
const S = await import("../src/lib/searchMatch.ts");

let failed = 0;
const check = (name, ok, got) => {
  if (ok) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got));
  }
};
const pick = (text, extra = {}) => ({ text, format: "num", ...extra });
const stack = (title, ...lines) => ({ title, sections: [{ label: null, lines }] });
const m = (st, q) => S.matchedPick(st, S.queryWords(q));

// SM-1. A pick heading match: the creator's own heading, no context.
{
  const st = stack("12 Albums I Recommend Listening to on Rainy Days", pick("Blonde — Frank Ocean"), pick("The Miseducation of Lauryn Hill — Lauryn Hill", { note: "Every track." }), pick("Kind of Blue"));
  const r = m(st, "Lauryn Hill");
  check("SM-1. Lauryn Hill shows the album's heading, no context", r?.heading === "The Miseducation of Lauryn Hill — Lauryn Hill" && r.context === "" && r.index === 1, r);
}

// SM-2. A tag-only match: the heading plus the matching tag as written.
{
  const st = stack("Where to stay", pick("San Juan Airbnb", { tags: ["Group trip"] }), pick("Puerto Rico $150–$350", { note: "Ocean view room.", tags: ["Solo-friendly", "Walkable"] }));
  const r = m(st, "solo-friendly");
  check("SM-2. solo-friendly shows Puerto Rico $150–$350 · Solo-friendly", r?.heading === "Puerto Rico $150–$350" && r.context === "Solo-friendly", r);
  const r2 = m(st, "solo friendly");
  check("SM-2b. solo friendly (no hyphen) finds the same tag", r2?.context === "Solo-friendly", r2);
}

// SM-3. A note-only match: the heading plus the shortest useful piece of the note.
{
  const st = stack("Brunch spots", pick("Café Regina", { note: "Get the guava pastelillo." }), pick("Lote 23"));
  const r = m(st, "guava");
  check("SM-3. A short note shows whole: Café Regina · Get the guava pastelillo.", r?.heading === "Café Regina" && r.context === "Get the guava pastelillo.", r);
  const long = stack("Brunch spots", pick("Café Regina", { note: "Arrive before nine because the line gets long on weekends, and get the guava pastelillo with a cortado on the side." }));
  const r2 = m(long, "guava");
  check("SM-3b. A long note shows a piece around the word, cut at word boundaries with …", r2?.context.includes("guava pastelillo") && r2.context.startsWith("…") && r2.context.length <= 64 && !/\s…$/.test(r2.context), r2);
}

// SM-4. A title-only match: no line; and a match only at Stack level or on the creator: no line either.
{
  const st = stack("Lauryn Hill deep cuts", pick("Ex-Factor"), pick("To Zion"));
  check("SM-4. The title explains Lauryn Hill: no line", m(st, "Lauryn Hill") === null);
  const desc = { ...stack("Rainy day albums", pick("Blonde")), description: "Lots of Lauryn Hill vibes" };
  check("SM-4b. A match only in the description: no line", m(desc, "Lauryn Hill") === null);
  check("SM-4c. A title that explains only part of the query still shows the pick for the rest", m(stack("Coffee in San Juan", pick("Café Regina", { tags: ["Kid-friendly"] })), "kid-friendly coffee")?.context === "Kid-friendly");
}

// SM-5. Café and playground: kid-friendly is on the playground, coffee on the café. One pick is shown, with only its
// own heading, note and tags: never "Café · Kid-friendly".
{
  const st = stack("Old San Juan with kids", pick("Café Cuatro Sombras", { note: "Best coffee in town." }), pick("Parque de las Palomas", { tags: ["Kid-friendly"] }));
  const r = m(st, "kid-friendly coffee");
  const own = (x) => (x.heading === "Café Cuatro Sombras" && /coffee/i.test(x.context) && !/kid/i.test(x.context)) || (x.heading === "Parque de las Palomas" && /Kid-friendly/.test(x.context) && !/coffee/i.test(x.context));
  check("SM-5. kid-friendly coffee on two picks: one pick, its own context only", !!r && own(r), r);
  const both = stack("Old San Juan with kids", pick("Café Cuatro Sombras", { note: "Best coffee in town." }), pick("Parque de las Palomas", { tags: ["Kid-friendly"] }), pick("Kid-friendly coffee bar", { note: "" }));
  check("SM-5b. A pick that explains both words wins over ones that explain one", m(both, "kid-friendly coffee")?.index === 2, m(both, "kid-friendly coffee"));
}

// SM-6. Choosing: most words first, then strength (whole word > word start > inside; heading over note/tags), then
// the creator's order.
{
  const st = stack("Picks", pick("Cookies"), pick("Coffee Lab"), pick("Taco stand"));
  check("SM-6. co: word starts beat a match inside a word; ties keep the first (Cookies)", m(st, "co")?.index === 0, m(st, "co"));
  const head = stack("Picks", pick("Lab", { tags: ["Coffee"] }), pick("Coffee Lab"));
  check("SM-6b. The same strength in a heading beats it in a tag", m(head, "coffee")?.index === 1, m(head, "coffee"));
  const whole = stack("Picks", pick("Coffeehouse"), pick("The coffee cart"));
  check("SM-6c. A whole word beats a word start", m(whole, "coffee")?.index === 1, m(whole, "coffee"));
  const tie = stack("Picks", pick("Ramen A"), pick("Ramen B"));
  check("SM-6d. A tie keeps the creator's order", m(tie, "ramen")?.index === 0);
  const sections = { title: "Picks", sections: [{ label: "North", lines: [pick("Pizza")] }, { label: "South", lines: [pick("Ramen South")] }] };
  check("SM-6e. Picks are counted across sections in reading order", m(sections, "ramen")?.index === 1);
}

// SM-7. Query reading matches the database: lower case, hyphens as spaces, distinct words, 10 at most, literal.
{
  check("SM-7. Words: lower case, hyphens split, distinct", JSON.stringify(S.queryWords("Kid-Friendly  kid COFFEE").map((x) => x.w)) === '["kid","friendly","coffee"]');
  check("SM-7b. At most 10 words", S.queryWords("a b c d e f g h i j k l").length === 10);
  check("SM-7c. Punctuation is literal: 100% finds 100%, not 1000", m(stack("Picks", pick("1000 islands"), pick("100% agave")), "100%")?.index === 1);
  check("SM-7d. An empty query shows nothing", m(stack("Picks", pick("A")), "  ") === null);
}

// SM-8. Edits: the line follows the pick as it is now (the result carries the current sections).
{
  const before = stack("Albums", pick("Lauryn Hill — Unplugged"), pick("Blonde"));
  const after = stack("Albums", pick("Blonde"), pick("MTV Unplugged No. 2.0 — Lauryn Hill"));
  const removed = stack("Albums", pick("Blonde"));
  check("SM-8. A renamed or moved pick shows as it is now; a removed one is gone", m(before, "lauryn hill")?.heading === "Lauryn Hill — Unplugged" && m(after, "lauryn hill")?.heading === "MTV Unplugged No. 2.0 — Lauryn Hill" && m(removed, "lauryn hill") === null);
}

// SM-9. Parity with the database's private.search_strength (and search_norm / search_words), on texts with accents,
// punctuation, hyphens and emoji.
if (process.env.TEST_DB) {
  const texts = ["Café Regina", "kid-friendly coffee", "The Miseducation of Lauryn Hill", "100% agave", "@examples", "Puerto Rico $150–$350", "Tacos al pastor", "co-op", "Ñandú  bar", "🍜 Ramen-ya", "coffee/tea", "Solo-friendly | Walkable"];
  const words = ["co", "coffee", "kid", "friendly", "lauryn", "hill", "100%", "@examples", "150", "$350", "al", "op", "ñandú", "ramen", "ya", "tea", "solo", "walk", "é"];
  const rows = [];
  for (const t of texts) for (const w of words) rows.push([t, w]);
  const vals = rows.map(([t, w], i) => `(${i}, $q$${t}$q$, $q$${w}$q$)`).join(",");
  const sql = `select string_agg(private.search_strength(private.search_norm(t), private.search_words(private.search_norm(t)), private.search_norm(w), btrim(private.search_words(private.search_norm(w))))::text, ',' order by i) from (values ${vals}) v(i, t, w)`;
  const db = execFileSync("psql", ["-X", "-At", process.env.TEST_DB, "-c", sql]).toString().trim().split(",").map(Number);
  const js = rows.map(([t, w]) => {
    const tn = S.searchNorm(t), wn = S.searchNorm(w);
    return S.searchStrength(tn, S.searchWords(tn), wn, S.searchWords(wn).trim());
  });
  const diff = rows.map(([t, w], i) => (db[i] !== js[i] ? `${t} / ${w}: db ${db[i]}, app ${js[i]}` : null)).filter(Boolean);
  check(`SM-9. The ported rules rate ${rows.length} text/word pairs exactly as the database does`, db.length === js.length && diff.length === 0, diff.slice(0, 5));
} else console.log("skip SM-9 (set TEST_DB to compare with the database)");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
