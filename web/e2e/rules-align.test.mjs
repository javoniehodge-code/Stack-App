// The app and the database agree on the rules they both keep (hardcoded values audit, Javonie Dec 29):
//   1. the 8 theme colours, 20 theme emoji and 20 categories (src/lib/format.ts vs theme_colors(), theme_emojis(),
//      stack_categories_list()), in the same order;
//   2. reserved usernames (RESERVED_HANDLES in src/lib/handles.ts vs handle_is_reserved()), and every top-level
//      address the app serves (src/app's folders and root files) that would pass as a username is reserved in both;
//   3. a profile name's limit (NAME_MAX vs profiles_name_check and create_profile);
//   4. page sizes fit the database's caps: Explore asks for EXPLORE_PAGE + 1 to know whether there's more, and the
//      Following feed ends when a page comes back shorter than PAGE_SIZE, so neither may be cut by the cap.
// Needs a disposable local test database with every migration applied (read-only queries).
//
//   TEST_DB="host=/tmp port=55433 dbname=<test db> user=postgres" node --experimental-strip-types web/e2e/rules-align.test.mjs
import { register } from "node:module";
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (/^\\.\\.?\\//.test(s) && !/\\.[cm]?[jt]sx?$/.test(s)) { try { return await next(s + ".ts", c); } catch {} }
      return next(s, c);
    }`),
);
const F = await import("../src/lib/format.ts");
const H = await import("../src/lib/handles.ts");
const Q = await import("../src/lib/queries.ts");
const DB = process.env.TEST_DB;
if (!DB || !/^host=\/\S+/.test(DB)) {
  console.error("refusing to run: set TEST_DB to a local socket connection (host=/...)");
  process.exit(2);
}
const sql = (q) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: "-c default_transaction_read_only=on" },
  }).trim();
const json = (q) => JSON.parse(sql(`select to_json((${q}))`));
const def = (fn) => sql(`select pg_get_functiondef('${fn}'::regprocedure)`);

let failed = 0;
const check = (id, ok, msg) => {
  if (ok) console.log(`ok  ${id}`);
  else {
    failed++;
    console.log(`FAIL ${id}: ${msg}`);
  }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. Themes and categories.
const colours = json("public.theme_colors()");
check("RA-1 colours", same(F.THEME_COLORS, colours), `app ${JSON.stringify(F.THEME_COLORS)} vs database ${JSON.stringify(colours)}`);
const emojis = json("public.theme_emojis()");
check("RA-2 emoji", same(F.THEME_EMOJIS, emojis), `app ${JSON.stringify(F.THEME_EMOJIS)} vs database ${JSON.stringify(emojis)}`);
const cats = json("public.stack_categories_list()");
const appCats = F.CATEGORIES.map((c) => c.name);
check("RA-3 categories", same(appCats, cats), `app ${JSON.stringify(appCats)} vs database ${JSON.stringify(cats)}`);

// 2. Reserved usernames: the database's list is the quoted names in handle_is_reserved()'s array.
const body = def("public.handle_is_reserved(text)");
const arr = body.match(/array\s*\[([\s\S]*?)\]/i);
const dbReserved = arr ? [...arr[1].replace(/--[^\n]*/g, "").matchAll(/'([^']*)'/g)].map((m) => m[1]) : [];
const appSet = new Set(H.RESERVED_HANDLES);
const dbSet = new Set(dbReserved);
const onlyApp = [...appSet].filter((h) => !dbSet.has(h));
const onlyDb = [...dbSet].filter((h) => !appSet.has(h));
check("RA-4 reserved lists", dbReserved.length > 0 && !onlyApp.length && !onlyDb.length, `only in the app: ${onlyApp.join(", ") || "-"}; only in the database: ${onlyDb.join(", ") || "-"}`);
const wrong = H.RESERVED_HANDLES.filter((h) => sql(`select public.handle_is_reserved('${h.replace(/'/g, "''")}')`) !== "t");
check("RA-5 reserved in the database", !wrong.length, `handle_is_reserved() says no to ${wrong.join(", ")}`);

// The app's top-level addresses: route folders, plus the files Next serves at the root (icon.svg, robots.ts as
// robots.txt…). Components, layouts and styles in src/app aren't addresses.
const appDir = fileURLToPath(new URL("../src/app/", import.meta.url));
const SPECIAL = { robots: "robots.txt", sitemap: "sitemap.xml", manifest: "manifest.webmanifest" };
const top = [];
for (const name of readdirSync(appDir)) {
  if (statSync(join(appDir, name)).isDirectory()) {
    if (!/^[[(_@]/.test(name)) top.push(name);
  } else if (/\.(svg|png|jpe?g|ico|txt|xml|webmanifest)$/.test(name)) top.push(name);
  else {
    const m = name.match(/^(icon|apple-icon|opengraph-image|twitter-image|robots|sitemap|manifest)\.[jt]sx?$/);
    if (m) top.push(SPECIAL[m[1]] ?? m[1]);
  }
}
// Only names that would pass as a username can collide (the format rules, not the reserved list).
const fitsFormat = (h) => /^[a-z0-9._]{3,30}$/.test(h) && !/^[._]|[._]$/.test(h);
const unreserved = top.filter((t) => fitsFormat(t.toLowerCase()) && !appSet.has(t.toLowerCase()));
check("RA-6 top-level addresses reserved", top.length > 5 && !unreserved.length, `not reserved, but served at /<name>: ${unreserved.join(", ")}`);

// 3. Profile name limit.
const nameCheck = sql("select pg_get_constraintdef(oid) from pg_constraint where conname = 'profiles_name_check' and conrelid = 'public.profiles'::regclass");
const checkMax = Number(nameCheck.match(/<=\s*(\d+)/)?.[1] ?? nameCheck.match(/and\s+(\d+)/i)?.[1]);
const createMax = Number(def("public.create_profile(text,text,text)").match(/char_length\(nm\)\s*>\s*(\d+)/)?.[1]);
check("RA-7 name limit", H.NAME_MAX === checkMax && H.NAME_MAX === createMax, `app ${H.NAME_MAX}, profiles_name_check ${checkMax}, create_profile ${createMax}`);

// 4. Page sizes against each function's cap: limit least(greatest(coalesce(p_limit, N), 1), CAP).
const cap = (fn) => Number(def(fn).match(/least\(greatest\([^)]*\)?,\s*1\),\s*(\d+)\)/)?.[1]);
for (const fn of ["public.search_stacks(text,integer,integer)", "public.category_stacks(text,integer,integer)"]) {
  const c = cap(fn);
  check(`RA-8 ${fn.split("(")[0]} page`, Number.isFinite(c) && Q.EXPLORE_PAGE + 1 <= c, `asks for ${Q.EXPLORE_PAGE + 1} (EXPLORE_PAGE + 1), the database gives at most ${c}`);
}
const feedCap = cap("public.following_feed(integer,integer)");
check("RA-9 following_feed page", Number.isFinite(feedCap) && Q.PAGE_SIZE <= feedCap, `asks for ${Q.PAGE_SIZE} (PAGE_SIZE), the database gives at most ${feedCap}`);

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
