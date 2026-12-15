// Writes the "party palette" block into globals.css: every variable :root defines, at its Party Mode value, on
// [data-palette="party"]. All of them, not only the ones the plain look sets: a variable such as --pm-ink: var(--c-solid)
// is resolved where it is declared, so it must be declared again inside the scope to pick up the party --c-solid. An element with that attribute (the share images' off-screen card) keeps the party
// colours in every look, until the shared image gets its own plain restyle (docs/plain-look-plan.md).
//
//   node web/scripts/plain-look-party-scope.mjs   (rewrites the block between its markers; run after any globals.css change)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const GLOBALS = path.join(path.dirname(new URL(import.meta.url).pathname), "../src/app/globals.css");
const START = "/* ── party palette (written by web/scripts/plain-look-party-scope.mjs) ── */";
const END = "/* ── end of party palette ── */";

let css = readFileSync(GLOBALS, "utf8");
if (css.includes(START)) css = css.slice(0, css.indexOf(START)) + css.slice(css.indexOf(END) + END.length).replace(/^\n+/, "");
const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");

const party = new Map();
const plain = new Set();
for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim();
  const decls = [...m[2].matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g)];
  if (sel === ":root") for (const d of decls) party.set(d[1], d[2].trim());
  else if (sel.startsWith(':root[data-look="plain"]')) for (const d of decls) plain.add(d[1]);
}
const missing = [...plain].filter((n) => !party.has(n));
if (missing.length) throw new Error(`no party value for ${missing.join(", ")}`);

const block = `${START}
[data-palette="party"] {
  color-scheme: light;
${[...party.keys()].sort().map((n) => `  ${n}: ${party.get(n)};`).join("\n")}
}
${END}`;
// Before the "html,\nbody {" rule, never between its two selectors (that made the palette apply to <html> and left
// <html> without the page background, Dec 15).
const at = css.indexOf("\nhtml,\nbody {\n");
if (at < 0) throw new Error('globals.css has no "html,\\nbody {" rule to put the palette before');
css = `${css.slice(0, at)}\n${block}\n${css.slice(at)}`;
writeFileSync(GLOBALS, css);
console.log(`party palette: ${party.size} variables (${plain.size} of them set by the plain look)`);
