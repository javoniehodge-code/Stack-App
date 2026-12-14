// Unit checks for @mentions in Stacks (src/lib/mentions.ts and the reader's parts in src/lib/format.ts): choosing,
// editing, deleting, undoing (a step's text coming back), trimming, and which "@words" are mentions. No network.
//
//   node --experimental-strip-types web/e2e/mentions.test.mjs
import { register } from "node:module";

// The app's modules import each other without the .ts ending (Next.js resolves it); do the same here.
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (/^\\.\\.?\\//.test(s) && !/\\.[cm]?[jt]sx?$/.test(s)) { try { return await next(s + ".ts", c); } catch {} }
      return next(s, c);
    }`),
);
const M = await import("../src/lib/mentions.ts");
const F = await import("../src/lib/format.ts");

let failed = 0;
const check = (name, ok, got) => {
  if (ok) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got));
  }
};
const BOB = { id: "00000000-0000-4000-8000-0000000000b1", handle: "bob" };
const CARA = { id: "00000000-0000-4000-8000-0000000000c1", handle: "cara.v" };

// MN-1. Choosing a suggestion for "@bo" writes "@bob " and keeps the mention at its "@"; the caret goes after it.
{
  const r = M.insertMention("Tacos by @bo", [], "text", 9, 12, BOB);
  check("MN-1 choose", r.text === "Tacos by @bob " && r.mentions.length === 1 && r.mentions[0].at === 9 && r.mentions[0].id === BOB.id && r.caret === 14, r);
  // In the middle of a sentence, no double space.
  const m = M.insertMention("Ask @ca now", [], "note", 4, 7, CARA);
  check("MN-1 choose mid-sentence", m.text === "Ask @cara.v now" && m.mentions[0].at === 4, m);
}

// MN-2. Typing before a mention moves it; typing after it leaves it.
{
  const ms = [{ in: "text", at: 9, ...BOB }];
  const before = M.moveMentions(ms, "text", "Tacos by @bob ", "Great tacos by @bob ", 6);
  check("MN-2 typed before", before.length === 1 && before[0].at === 15, before);
  const after = M.moveMentions(ms, "text", "Tacos by @bob ", "Tacos by @bob and more", 22);
  check("MN-2 typed after", after.length === 1 && after[0].at === 9, after);
  // Other fields' mentions aren't touched.
  const other = M.moveMentions([...ms, { in: "note", at: 0, ...CARA }], "text", "Tacos by @bob ", "x", 1);
  check("MN-2 other field kept", other.length === 1 && other[0].in === "note", other);
}

// MN-3. Editing or deleting part of the "@handle" removes the mention; the words stay plain.
{
  const ms = [{ in: "text", at: 9, ...BOB }];
  check("MN-3 typed inside", M.moveMentions(ms, "text", "Tacos by @bob ", "Tacos by @boxb ", 12).length === 0);
  check("MN-3 backspace in it", M.moveMentions(ms, "text", "Tacos by @bob ", "Tacos by @bo ", 12).length === 0);
  check("MN-3 deleted whole", M.moveMentions(ms, "text", "Tacos by @bob ", "Tacos by ", 9).length === 0);
  // Typing straight after it makes a longer @word: not the mention any more.
  check("MN-3 longer word", M.moveMentions(ms, "text", "Tacos by @bob", "Tacos by @bobby", 15).length === 0);
  // A full stop after it is fine.
  check("MN-3 full stop after", M.moveMentions(ms, "text", "Tacos by @bob", "Tacos by @bob.", 14).length === 1);
  // Typing a letter right before its "@" ("x@bob") isn't a mention any more either.
  check("MN-3 letter before @", M.moveMentions(ms, "text", "Tacos by @bob", "Tacos by x@bob", 10).length === 0);
}

// MN-4. Undo/redo: a step's text comes back with the step's mentions; any that no longer fit the text are left out
// when it's saved or shown.
{
  const ms = [{ in: "description", at: 5, ...BOB }];
  check("MN-4 fits", M.cleanMentions(ms, "description", "With @bob").length === 1);
  check("MN-4 doesn't fit", M.cleanMentions(ms, "description", "With @bo").length === 0);
  check("MN-4 duplicate place once", M.cleanMentions([...ms, ...ms], "description", "With @bob").length === 1);
}

// MN-5. Saved trimmed, as the database keeps text: positions move with the leading spaces.
{
  const t = M.trimMentions("  Ask @bob  ", [{ in: "note", at: 6, ...BOB }], "note");
  check("MN-5 trim", t.length === 1 && t[0].at === 4, t);
}

// MN-6. Ordinary text with @ never becomes a mention: suggestions only after a word boundary, and nothing is kept
// without choosing.
{
  check("MN-6 partial", JSON.stringify(M.partialAt("Ask @bo", 7)) === JSON.stringify({ start: 4, q: "bo" }));
  check("MN-6 email isn't", M.partialAt("mail me at a@bo", 15) === null);
  check("MN-6 typed handle isn't kept", M.mentionParts("Ask @bob", []).every((p) => !p.mention));
}

// MN-7. Positions count UTF-16 units, as the text box does: an emoji before it counts 2.
{
  const r = M.insertMention("🎉 @bo", [], "text", 3, 6, BOB);
  check("MN-7 emoji", r.text === "🎉 @bob " && r.mentions[0].at === 3 && M.mentionFits(r.text, r.mentions[0]), r);
}

// MN-8. The reader: a pick's heading shows the mention as its own part (a profile link), beside links on words.
{
  const parts = F.pickParts("Tacos by @bob at Fonda", [{ in: "text", at: 17, words: "Fonda", url: "https://fonda.mx" }], [{ in: "text", at: 9, ...BOB }]);
  const m = parts.find((p) => p.mention);
  check("MN-8 mention part", m && m.text === "@bob" && m.mention.id === BOB.id, parts);
  check("MN-8 link kept", parts.some((p) => p.href === "https://fonda.mx" && p.text === "Fonda"), parts);
  const flat = F.flatten({
    style: "numbered",
    sections: [{ label: null, lines: [{ id: "00000000-0000-4000-8000-000000000001", text: "Tacos by @bob", link: null, format: "num", note: "Ask @cara.v", mentions: [{ in: "text", at: 9, ...BOB }, { in: "note", at: 4, ...CARA }] }] }],
  });
  check("MN-8 flatten", flat[0].headParts.some((p) => p.mention?.handle === "bob") && flat[0].noteParts.some((p) => p.mention?.handle === "cara.v"), flat[0]);
  const d = M.mentionParts("With @bob and @cara.v.", [{ in: "description", at: 5, ...BOB }, { in: "description", at: 14, ...CARA }]);
  check("MN-8 description", d.filter((p) => p.mention).length === 2 && d.map((p) => p.text).join("") === "With @bob and @cara.v.", d);
}

// MN-9. Stored mentions that are malformed are ignored.
check("MN-9 read", M.readMentions([{ in: "text", at: 1, id: "x", handle: "Bad Handle" }, null, { in: "note", at: 0, id: "y", handle: "ok_one" }]).length === 1);

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log("all mention checks passed");
