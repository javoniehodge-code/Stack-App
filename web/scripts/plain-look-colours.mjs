// Moves CSS modules' hand-written colours, ink borders and hard shadows onto the role names in globals.css
// (docs/plain-look-plan.md › Phase 2), without changing the party look by a single pixel.
//
// Party Mode uses many shades where the plain look has one role (a dozen greys of text, a dozen creams of line). Each
// colour becomes:
//   - var(--c-<role>) when it is exactly that role's party value;
//   - otherwise var(--p-<role>-<shade>), a party shade: in party it is the colour as written; in plain it is the role.
// The party shades are written into globals.css between the "party shades" markers, so the plain look's colours are
// still decided in one place. Borders: "2px solid" becomes "var(--border-w) solid". Hard offset shadows
// ("Npx Npx 0 <ink>") become var(--shadow-N) (4px: var(--card-shadow)); in plain they are none.
//
// Colours with no role (tag and Stack colours, status dots, warning and danger tints, colours inside data: URLs) are
// left as written and listed, for the PR.
//
// Text on a kept light fill: a pastel background left as written stays light in plain black too, so the text on it must
// stay dark. In a rule that keeps a light fill, a text colour that would be a text role becomes "on-stack" (dark ink in
// every look) instead. A rule that keeps a light fill but sets no text colour of its own is listed as "check": its text
// comes from another rule and needs a colour added by hand (the same as the inherited one, so party doesn't change).
//
//   node web/scripts/plain-look-colours.mjs <file.module.css>…   (rewrites the files and globals.css; prints the report)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const GLOBALS = path.join(here, "../src/app/globals.css");

// Each role's exact party value (globals.css :root). A colour equal to one of these becomes the role itself.
const ROLE_PARTY = {
  page: "oklch(98% 0.02 95)",
  card: "oklch(99.5% 0.01 95)",
  divider: "oklch(92% 0.02 95)",
  soft: "oklch(94.5% 0.025 95)",
  text: "oklch(19.4% 0.006 80)",
  "text-2": "oklch(42% 0.035 300)",
  muted: "oklch(50.8% 0.006 80)",
  icon: "oklch(47.1% 0.006 80)",
  pink: "oklch(55% 0.22 350)",
  "pink-fill": "oklch(55% 0.22 350)",
  "on-solid": "oklch(99.5% 0.01 95)",
  "on-pink": "oklch(99.5% 0.01 95)",
  "on-stack": "oklch(22% 0.04 300)",
  "pink-tint": "oklch(55% 0.22 350 / 0.14)",
  link: "oklch(42% 0.17 255)",
  danger: "oklch(56% 0.18 27)",
  dim: "oklch(22% 0.04 300 / 0.55)",
};
const INK = "oklch(22% 0.04 300)";

const parse = (c) => {
  let m = c.match(/^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
  if (m) return { L: +m[1], C: +m[2], H: +m[3], A: m[4] === undefined ? 1 : +m[4] };
  m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (m) return { rgb: [+m[1], +m[2], +m[3]], A: m[4] === undefined ? 1 : +m[4] };
  return null;
};

/** The role a colour plays, from its value and the property it is in; null when it has none (left as written). */
function roleOf(value, prop, onPink) {
  const p = parse(value);
  if (!p) return null;
  const isText = /^(color|caret-color|-webkit-text-fill-color|fill|stroke|text-decoration-color)$/.test(prop) || /^--(text|num|muted|on-)/.test(prop);
  const isBg = /^(background|background-color)$/.test(prop) || /^--(bg|surface|sunken|paper)/.test(prop);
  const isLine = /^(border|border-[a-z-]+|outline|outline-color|column-rule)$/.test(prop) || /^--(line|handle)/.test(prop);
  const isShadow = prop === "box-shadow";
  if (p.rgb) {
    const [r, g, b] = p.rgb;
    if (r === 0 && g === 0 && b === 0 && isBg && p.A >= 0.2 && p.A < 1) return "dim";
    if (r === 255 && g === 255 && b === 255 && p.A === 1) return isText ? (onPink ? "on-pink" : "on-solid") : "card";
    return null;
  }
  const { L, C, H, A } = p;
  const neutral = C <= 0.04 && (H === 300 || H === 80 || H === 95 || C <= 0.012);
  const pink = H >= 340 && H <= 355 && C >= 0.15;
  const pinkTint = H >= 340 && H <= 355 && C >= 0.02 && C < 0.15 && L >= 90;
  const red = (H <= 32 || H >= 355) && C >= 0.14 && L <= 60;
  // Ink and its translucent forms
  if (H === 300 && C === 0.04 && L === 22) {
    if (A < 1) return isBg ? (A >= 0.3 ? "dim" : "soft") : isShadow ? null : "divider";
    if (isText) return "text";
    if (isBg) return "solid";
    if (isLine) return "border";
    return null;
  }
  if (pink) return isBg ? "pink-fill" : "pink";
  if (pinkTint && isBg) return "pink-tint";
  if (red) return isBg ? null : "danger";
  // The party "highlight" yellow: a selected tool or tab. In plain a selected tool is the pink tint.
  if (H === 100 && C >= 0.15 && L >= 88 && isBg) return "pink-tint";
  if (!neutral) return null;
  if (A < 1) return null;
  if (isText) {
    if (L >= 97) return onPink ? "on-pink" : "on-solid";
    if (L <= 26) return "text";
    if (L <= 45) return "text-2";
    if (L <= 60) return "muted";
    return "icon";
  }
  if (isBg) {
    if (L >= 99.5) return "card";
    if (L >= 97.5) return L === 98 && C === 0.02 ? "page" : "card";
    if (L >= 88) return "soft";
    if (L <= 30) return "solid";
    return "icon";
  }
  if (isLine) {
    if (L <= 40) return "border";
    if (L >= 90.5) return "divider";
    return "border";
  }
  return null;
}

const slug = (v) => {
  const p = parse(v);
  if (p?.rgb) return `rgb-${p.rgb.join("-")}${p.A < 1 ? `-a${String(p.A).replace(".", "")}` : ""}`;
  const n = (x) => String(x).replace(/^0\./, "").replace(".", "_");
  return `${n(p.L)}-${n(p.C)}-${n(p.H)}${p.A < 1 ? `-a${n(p.A)}` : ""}`;
};
const COLOUR = /(oklch\([^)]*\)|rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b)/g;

const TEXT_ROLES = new Set(["text", "text-2", "muted", "icon", "on-solid"]);
const shades = new Map(); // name -> { party, role }
const shadows = new Set();
const pinkShadows = new Set();
const report = [];
for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, "utf8").split("\n");
  let selector = "";
  let inComment = false;
  // Whether a line's rule paints a pink background (white text on it is "on-pink", not "on-solid").
  const blockOf = (i) => {
    let a = i, b = i;
    while (a > 0 && !lines[a].includes("{")) a--;
    while (b < lines.length - 1 && !lines[b].includes("}")) b++;
    return lines.slice(a, b + 1).join("\n");
  };
  // Whether a line's rule keeps a light fill as written (a tag, status or warning tint): text on it stays dark.
  const keptLightBg = (i) =>
    [...blockOf(i).matchAll(/background(?:-color)?\s*:\s*(oklch\([^)]*\))/g)].some((m) => {
      const p = parse(m[1]);
      return p && p.L >= 85 && !roleOf(m[1], "background");
    });
  const ownText = (i) => /(^|[\s{;])color\s*:/.test(blockOf(i));
  const pinkBg = (i) => /background(-color)?\s*:\s*(oklch\((55|48|62|66)% 0\.2\d? 350\)|var\(--(pm-pink|accent)\))/.test(blockOf(i));
  const out = lines.map((line, i) => {
    const t = line.trim();
    if (t.startsWith("/*")) inComment = !t.includes("*/");
    else if (inComment) {
      if (t.includes("*/")) inComment = false;
      return line;
    }
    if (t.startsWith("/*") || inComment) return line;
    if (t.endsWith("{")) selector = t.slice(0, -1).trim();
    const decl = line.match(/^(\s*)([a-z-]+|--[a-zA-Z0-9-]+)(\s*:\s*)(.*)$/);
    const decls = decl ? [[decl[2], decl[4]]] : [...line.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2]]);
    if (!decls.length) return line;
    let next = line;
    for (const [prop, value] of decls) {
      let v = value;
      if (/url\(/.test(v)) {
        if (COLOUR.test(v.replace(/url\([^)]*\)/g, ""))) report.push(`${path.basename(file)}:${i + 1} ${prop}: colour beside a url(), left as written`);
        COLOUR.lastIndex = 0;
        if (/%23[0-9a-fA-F]{3,6}/.test(v)) report.push(`${path.basename(file)}:${i + 1} ${prop}: colour inside a data: URL (${selector}), left as written`);
        continue;
      }
      if (prop === "box-shadow") {
        v = v.replace(/\b(\d+)px (\d+)px 0 (oklch\(22% 0\.04 300\)|var\(--pm-ink\))/g, (all, x, y) => {
          if (x !== y) return all;
          if (x === "4") return "var(--card-shadow)";
          shadows.add(+x);
          return `var(--shadow-${x})`;
        });
        // A hard pink shadow (Publish): the same, in pink.
        v = v.replace(/\b(\d+)px (\d+)px 0 (oklch\(55% 0\.22 350\)|var\(--(?:pm-pink|c-pink)\))/g, (all, x, y) => {
          if (x !== y) return all;
          pinkShadows.add(+x);
          return `var(--shadow-pink-${x})`;
        });
      }
      v = v.replace(/\b2px solid\b/g, "var(--border-w) solid");
      v = v.replace(COLOUR, (c) => {
        let role = c.startsWith("#") ? null : roleOf(c, prop, pinkBg(i));
        if (TEXT_ROLES.has(role) && keptLightBg(i)) role = "on-stack";
        if (!role) {
          report.push(`${path.basename(file)}:${i + 1} ${prop}: ${c} (${selector}) has no role, left as written`);
          return c;
        }
        if (ROLE_PARTY[role] === c || (role === "border" && c === INK) || (role === "solid" && c === INK)) return `var(--c-${role})`;
        const name = `--p-${role}-${slug(c)}`;
        shades.set(name, { party: c, role });
        return `var(${name})`;
      });
      if (v !== value) next = next.replace(value, v);
      if (/^background(-color)?$/.test(prop) && keptLightBg(i) && !ownText(i))
        report.push(`${path.basename(file)}:${i + 1} CHECK ${t.includes("{") ? t.split("{")[0].trim() : selector}: keeps a light fill but sets no text colour; add one (on-stack, same as the inherited colour)`);
    }
    return next;
  });
  writeFileSync(file, out.join("\n"));
}

// globals.css: the party shades and shadows, kept sorted, merged with the ones earlier runs wrote.
let g = readFileSync(GLOBALS, "utf8");
const START = "/* ── party shades (written by web/scripts/plain-look-colours.mjs) ── */";
const END = "/* ── end of party shades ── */";
const old = g.includes(START) ? g.slice(g.indexOf(START), g.indexOf(END) + END.length) : "";
// Any value and any plain variable: shades added by hand (a hex party value, a plain name other than a --c- role) are kept.
for (const m of old.matchAll(/^\s*(--p-[a-z0-9_-]+): ([^;]+);\s*\/\* plain: (--[a-z0-9-]+) \*\/$/gm)) {
  if (!shades.has(m[1])) shades.set(m[1], { party: m[2], role: m[3].startsWith("--c-") ? m[3].slice(4) : m[3] });
}
const plainVar = (role) => (role.startsWith("--") ? role : `--c-${role}`);
for (const m of old.matchAll(/--shadow-(\d+):/g)) shadows.add(+m[1]);
for (const m of old.matchAll(/--shadow-pink-(\d+):/g)) pinkShadows.add(+m[1]);
const names = [...shades.keys()].sort();
const block = `${START}
/* A party shade keeps a colour exactly as Party Mode wrote it; in the plain look it is the role named beside it. They
   go away with party (plan PR 21). */
:root {
${[...shadows].sort((a, b) => a - b).map((n) => `  --shadow-${n}: ${n}px ${n}px 0 oklch(22% 0.04 300);`).join("\n")}
${[...pinkShadows].sort((a, b) => a - b).map((n) => `  --shadow-pink-${n}: ${n}px ${n}px 0 oklch(55% 0.22 350);`).join("\n")}
${names.map((n) => `  ${n}: ${shades.get(n).party}; /* plain: ${plainVar(shades.get(n).role)} */`).join("\n")}
}
:root[data-look="plain"] {
${[...shadows].sort((a, b) => a - b).map((n) => `  --shadow-${n}: none;`).join("\n")}
${[...pinkShadows].sort((a, b) => a - b).map((n) => `  --shadow-pink-${n}: none;`).join("\n")}
${names.map((n) => `  ${n}: var(${plainVar(shades.get(n).role)});`).join("\n")}
}
${END}`;
g = old ? g.replace(old, block) : g.replace("\n* {\n", `\n${block}\n\n* {\n`);
writeFileSync(GLOBALS, g);
console.log(`${names.length} party shades, ${shadows.size + pinkShadows.size} shadows in globals.css`);
console.log(report.length ? `left as written (${report.length}):\n  ${report.join("\n  ")}` : "nothing left as written");

// The share images keep the party palette until their restyle: rewrite that block too.
await import("./plain-look-party-scope.mjs");
