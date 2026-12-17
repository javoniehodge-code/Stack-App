// The Stack page's share image, opened from a real Stack (docs/packs/share-image/share-image-spec.md, Dec 17; it
// replaced the stack-page pack § 9): no box, page 1 filled before page 2, and only the last page has the "Make your own
// Stack" pill in the Stack's colour, right under its last pick. Dates stay. (e2e/share-image-pack.e2e.mjs checks the
// pack's pictures themselves.) Same environment as stack-swipe.e2e.mjs; it writes only the people it creates
// (shareimg.<who>@stack.test). Keeps the exported images in SHOTS.
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> [SCHEME=light|dark] \
//     node web/e2e/stack-share-image.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SECRET = env("JWT_SECRET"),
  SHOTS = env("SHOTS");
const SCHEME = process.env.SCHEME || "";
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);
for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

// ---- Seed (the pack's two Stacks) ---------------------------------------------------------------------------------
const created = [];
const cleanup = () => {
  if (!created.length || process.env.KEEP) return;
  const ids = created.map((u) => `'${u}'`).join(",");
  write(`delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
};
const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^shareimg\\.[a-z]+@stack\\.test$'`);
if (leftover) write(`delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover})`);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'shareimg.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'shareimg${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  return id;
};
const author = person("stack", "Stack");
const me = person("me", "Sam Reader");
const pick = (text, link, linkName = "", tags = [], note = "", when = null) => ({ id: crypto.randomUUID(), text, note, links: [{ url: link, name: linkName }], format: "num", tags, ...(when ? { when } : {}) });
/** `picks`: the picks, or the sections ({ label, lines }). */
const stackOf = (title, desc, picks, emoji, color, cat) => {
  const sections = picks[0]?.lines ? picks : [{ label: null, lines: picks }];
  const n = sections.reduce((k, x) => k + x.lines.length, 0);
  const id = write(
    `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at, theme_emoji, theme_color, categories)
     values ('${author}', ${q(title)}, ${q(desc)}, ${q(JSON.stringify(sections))}, 'published', 'public', ${n},
       now() - interval '2 days', ${q(emoji)}, ${q(color)}, array[${q(cat)}]) returning id`,
  ).split("\n")[0];
  return { id, path: `/shareimgstack/${sql(`select slug from public.stacks where id = '${id}'`)}`, color };
};
// Picture 07: five picks, one page.
const HOTELS = stackOf(
  "Europe Hotel Bucket List",
  "Our favorite Google Map Saves",
  [
    pick("Borgo Egnazia in Puglia, Italy", "https://instagram.com/borgoegnazia", "", ["Must do", "$$$"]),
    pick("Splendido Mare in Portofino, Italy", "https://instagram.com/splendidomare", "", ["Book ahead"]),
    pick("Airelles Saint-Tropez in France", "https://airelles.com/saint-tropez", "Château de La Messardière"),
    pick("Torel 1884 in Porto, Portugal", "https://guide.michelin.com/torel", "Michelin Guide - Torel 1884"),
    pick("Manon Les Suites in Copenhagen, Denmark", "https://instagram.com/manonlessuites"),
  ],
  "✈️",
  "#8fe0b8",
  "Travel",
);
// Share image pack 02 and 03: six picks with notes in two sections (one with a date), two pages.
const ART = stackOf(
  "6 Resources I Recommend to Any Aspiring Artist",
  "The courses and channels that actually moved my drawing forward, free and paid.",
  [
    {
      label: "Courses",
      lines: [
        pick("Schoolism", "https://schoolism.com", "", ["Must do"], "Online art courses across disciplines, taught by industry insiders."),
        pick("Concept Design Academy", "https://conceptdesignacad.com", "", [], "Specialized, hands-on classes. Pricey but focused."),
        pick("Proko", "https://proko.com", "", ["Must do"], "Anatomy and figure drawing, clear and practical.", { date: "2027-06-12", start: "15:00" }),
      ],
    },
    {
      label: "Free practice",
      lines: [
        pick("FZD Design Cinema", "https://youtube.com/fzd", "FZD YouTube channel", ["Beginner", "Eye-opening"], "In-depth art lessons on YouTube."),
        pick("Line of Action", "https://line-of-action.com", "", ["Beginner"], "Free timed figure drawing sessions."),
        pick("Ctrl+Paint", "https://ctrlpaint.com", "", [], "Free digital painting lessons, start to finish."),
      ],
    },
  ],
  "🎨",
  "#dde07c",
  "Art & Design",
);

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `shareimg.${uid.slice(0, 4)}@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const url = (path) => {
  const u = new URL(path, APP);
  if (SCHEME) u.searchParams.set("scheme", SCHEME);
  return u.toString();
};
const errors = [];
const tag = SCHEME === "dark" ? "dark" : "light";
// A desktop-width window so Save downloads the PNGs (a phone shares them).
const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true, reducedMotion: "reduce" });
await ctx.addCookies([sessionCookie(me)]);
const p = await ctx.newPage();
p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));

/** Opens the Stack's Share screen, saves its images, and returns { picks per image, the PNG paths, measured dates }. */
async function exportsOf(st, name) {
  await p.goto(url(st.path), { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Share", exact: true }).first().click();
  const canvases = p.locator("canvas[data-picks]");
  await canvases.first().waitFor({ timeout: 10000 });
  await p.waitForTimeout(500);
  const picks = await canvases.evaluateAll((els) => els.map((el) => el.dataset.picks));
  // The dated pick's time line and the creator row's date range, in the measured layout.
  const dates = await p.locator("[data-share-measure]").evaluateAll((els) => els.map((e) => e.textContent).join(" "));
  const save = p.getByRole("button", { name: /^Save (\d+ images|image)$/ });
  const files = [];
  const got = new Promise((done) => {
    const on = (d) => {
      files.push(d);
      if (files.length === picks.length) {
        p.off("download", on);
        done();
      }
    };
    p.on("download", on);
  });
  await save.click();
  await Promise.race([got, p.waitForTimeout(15000)]);
  const paths = [];
  for (const [i, d] of files.entries()) {
    const to = `${SHOTS}/${name}-${i + 1}-${tag}.png`;
    await d.saveAs(to);
    paths.push(to);
  }
  return { picks, paths, dates };
}

/** A saved PNG read in the page (405 × 720 frame): its size, page colour, the pill's top (in the Stack's colour `rgb`) and
 *  the column where the old box's edge was. */
async function pixels(path, rgb) {
  const b64 = readFileSync(path).toString("base64");
  return p.evaluate(async ({ src, rgb }) => {
    const im = new Image();
    im.src = src;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = im.width;
    c.height = im.height;
    const x = c.getContext("2d");
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data;
    const k = im.width / 405;
    const px = (X, Y) => {
      const i = (Math.round(Y * k) * im.width + Math.round(X * k)) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
    // The page colour (top left under the strip), the pill's centre, the column where the old box's edge was (x 18.5,
    // y 300-640), and the size.
    const page = px(5, 20);
    // The pill: the first row (from y 100) where both x 120 and x 285 are in the Stack's colour; its top y.
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 10);
    let pill = null;
    for (let y = 100; y < 715 && !pill; y += 1) if (near(px(120, y), rgb) && near(px(285, y), rgb)) pill = { y };
    const column = [];
    for (let y = 300; y < 640; y += 2) column.push(px(18.5, y));
    return { w: im.width, h: im.height, page, pill, column };
  }, { src: `data:image/png;base64,${b64}`, rgb });
}
const same = (a, b, tol = 6) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
// The Stack's colour as the browser paints it.
const rgbOf = (css) =>
  p.evaluate((c) => {
    const x = document.createElement("canvas").getContext("2d");
    x.fillStyle = c;
    x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, css);

try {
  // Picture 07: one page.
  const one = await exportsOf(HOTELS, "07-one-page");
  check("SI-1 five picks fit on one image", one.picks.length === 1 && one.picks[0] === "0,1,2,3,4", one.picks.join(" | "));
  const green = await rgbOf(HOTELS.color);
  const o = await pixels(one.paths[0], green);
  check("SI-2 a real 1080×1920 PNG", o.w === 1080 && o.h === 1920, `${o.w}x${o.h}`);
  check("SI-3 the one page has the pill in the Stack's colour", !!o.pill, JSON.stringify(o.pill));
  check("SI-4 no box around the picks (no fill or edge where it was)", o.column.every((c) => same(c, o.page, 3)), o.column.find((c) => !same(c, o.page, 3)));

  // Share image pack 02 and 03 (Dec 17): page 1 is filled first; the last pick moves to page 2 when the message
  // wouldn't fit under it.
  const two = await exportsOf(ART, "08-09-two-pages");
  check("SI-5 dates stay (the pick's time and the Stack's date after the creator)", /Sat · 3:00 PM/.test(two.dates) && /· Jun 12/.test(two.dates), two.dates.slice(0, 300));
  check("SI-6 page 1 filled first, the last pick on page 2", two.picks.join(" | ") === "0,1,2,3,4 | 5", two.picks.join(" | "));
  const yellow = await rgbOf(ART.color);
  const [a, b] = await Promise.all(two.paths.map((x) => pixels(x, yellow)));
  check("SI-7 page 1 has no pill", !a.pill, JSON.stringify(a.pill));
  check("SI-7 the last page has the pill in the Stack's colour", !!b.pill, `${JSON.stringify(b.pill)} vs ${yellow}`);
  // Under the last pick (not pinned to the bottom): one pick on page 2 ends well above the footer.
  check("SI-8 the pill sits under the last pick, not at the bottom", b.pill && b.pill.y < 300, JSON.stringify(b.pill));
  check("SI-4 no box on either page", [a, b].every((x) => x.column.every((c) => same(c, x.page, 3))));
} finally {
  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  cleanup();
}
console.log(problems.length ? `${problems.length} failed` : "all passed");
process.exit(problems.length ? 1 : 0);
