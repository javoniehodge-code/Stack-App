// Plain look baseline (docs/plain-look-plan.md › Phase 0): opens every screen and sheet at phone width with seeded data
// and saves one screenshot each, so a restyle can be checked against the app as it was. Compare two runs with
// plain-look-compare.mjs. The run fails (exit 1) unless it took every screen in plain-look-screens.mjs, and no other,
// with no page error; a refused target exits 2.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. Sign-in is a session cookie signed with the test JWT secret (the test gateway answers /auth/v1/user
// from it), so no inbox is needed. It writes only the people it creates (look.<run>.*@stack.test) and their data, and
// removes them at the end.
// Names, handles and addresses are fixed (look.<who>@stack.test), so two runs give the same pictures; people left by an
// interrupted run are removed first.
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> [SCHEME=light|dark] \
//     node web/e2e/plain-look-shots.e2e.mjs
//
// LOOK and SCHEME are added to every address as ?look= and ?scheme= (from PR 1 of the plan on; before it they do nothing).
//
// Exports: from the Share screen it presses Save and keeps the PNGs it downloads in <SHOTS>/exports/ (export-1.png, …).
// Each must be a real 1080×1920 PNG, or the run fails. plain-look-export-check.mjs compares two runs' exports.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { SCREENS } from "./plain-look-screens.mjs";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
const SECRET = env("JWT_SECRET"), SHOTS = env("SHOTS");
// The party look is gone (plan step 21, Dec 16): every run is plain; LOOK stays "plain" for the checks below.
process.env.LOOK = "plain";
const LOOK = "plain", SCHEME = process.env.SCHEME || "";

const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);

for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
console.log(`target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`);
mkdirSync(SHOTS, { recursive: true });
// A fresh folder each run, so a picture left by an earlier run can never stand in for one this run failed to take.
if (readdirSync(SHOTS).some((f) => f.endsWith(".png"))) refuse(`${SHOTS} already holds pictures; give an empty or new folder`);

const created = [];
const cleanup = () => {
  if (!created.length) return;
  const ids = created.map((u) => `'${u}'`).join(",");
  write(`delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
  console.log(`cleaned up ${created.length} people created by this run`);
};
process.on("uncaughtException", (e) => {
  console.error(String(e.stderr || e.message).split("\n").slice(0, 3).join("\n"));
  try {
    cleanup();
  } finally {
    process.exit(1);
  }
});

const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^look\\.[a-z]+@stack\\.test$'`);
if (leftover) write(`delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover})`);

// ---- Seed: the pack's sample people and Stacks --------------------------------------------------------------------
// The feed is ordered by feed_at (shared_at, else published_at). shared_at is set a day ahead so these Stacks always
// sit above the fixture Stack, whose time is fixed while "now" moves; published_at, which the screens show, stays in
// the recent past.
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name, extra = "") => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'look.${tag}@stack.test')`);
  write(
    `insert into public.profiles (id, handle, name, bio) values ('${id}', 'look${tag}', ${q(name)}, ${q(extra)})
     on conflict (id) do update set handle = excluded.handle, name = excluded.name, bio = excluded.bio`,
  );
  return id;
};
const me = person("ari", "Ari Rivera", "Lists of places I keep going back to.");
const renata = person("ren", "Renata Díaz", "Mexico City, mostly bars.");
const marcus = person("mar", "Marcus Webb", "Reader. Slow walker.");
const dee = person("dee", "Dee Park", "");
const handle = (id) => sql(`select handle from public.profiles where id = '${id}'`);

const pick = (text, note, extra = {}) => ({ id: crypto.randomUUID(), text, note, link: null, format: "num", ...extra });
const stack = (author, s) => {
  const lines = s.sections.reduce((n, x) => n + x.lines.length, 0);
  return write(
    `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at, shared_at,
       theme_emoji, theme_color, location, forked_from_id)
     values ('${author}', ${q(s.title)}, ${q(s.description || "")}, ${q(JSON.stringify(s.sections))}, 'published',
       '${s.visibility || "public"}', ${lines}, now() - interval '${s.ago || 60} minutes',
       now() + interval '1 day' - interval '${s.ago || 60} minutes', ${q(s.emoji || "📋")},
       ${q(s.color || "oklch(86% 0.13 85)")}, ${q(s.location || "")}, ${s.forkOf ? `'${s.forkOf}'` : "null"})
     returning id`,
  ).split("\n")[0];
};
const when = (date, start) => ({ when: { date, start } });
const BARS = stack(renata, {
  title: "Mexico City Bars",
  description: "Where I actually drink after three trips — mezcal dens, rooftop spots, and one very loud cantina.",
  emoji: "🍸",
  color: "oklch(86% 0.13 85)",
  location: "Mexico City",
  ago: 30,
  sections: [
    {
      label: "Friday",
      lines: [
        pick("Licorería Limantour", "No menu, just tell them what you like", { tags: ["Must-do"], ...when("2027-01-08", "19:00") }),
        pick("Departamento", "Rooftop, arrive before 8pm", when("2027-01-08", "21:30")),
        pick("Baltra Bar", "Small, dark, perfect", when("2027-01-08", "23:00")),
      ],
    },
    {
      label: "Saturday",
      lines: [
        pick("Hanky Panky", "Hidden speakeasy, book ahead", when("2027-01-09", "20:00")),
        pick("Salón Ríos", "Big group friendly", when("2027-01-09", "22:00")),
        pick("Bósforo", "Mezcal only, no sign outside", when("2027-01-09", "23:30")),
        pick("Cantina La Mascota", "Free food with every drink", when("2027-01-09", "18:00")),
      ],
    },
  ],
});
const BOOKS = stack(marcus, {
  title: "Books That Actually Changed How I Think",
  description: "Not the usual self-help list. These rewired how I make decisions.",
  emoji: "📖",
  color: "oklch(84% 0.09 260)",
  ago: 90,
  sections: [
    { label: "Old", lines: [pick("Meditations", "Marcus Aurelius"), pick("The Art of War", "Sun Tzu")] },
    {
      label: "New",
      lines: [pick("Thinking, Fast and Slow", "Daniel Kahneman"), pick("Antifragile", "Nassim Taleb"), pick("The Mom Test", "Rob Fitzpatrick"), pick("Range", "David Epstein")],
    },
  ],
});
const TOKYO = stack(me, {
  title: "Tokyo eats",
  description: "Ramen, sushi counters and one perfect bakery.",
  emoji: "🍜",
  color: "oklch(84% 0.12 40)",
  location: "Tokyo",
  ago: 200,
  sections: [{ label: null, lines: [pick("Fuunji", "Tsukemen, go early"), pick("Ichiran", "Solo booths"), pick("Sushi Dai", "Queue at 5am")] }],
});
stack(me, {
  title: "Secret coffee spots",
  emoji: "☕",
  color: "oklch(85% 0.1 160)",
  visibility: "private",
  ago: 400,
  sections: [{ label: null, lines: [pick("Glitch", "Single origin"), pick("Onibus", "Cortado")] }],
});
const REMIX = stack(me, {
  title: "Mexico City Bars (my take)",
  description: "Renata's list with my own stops.",
  emoji: "🍸",
  color: "oklch(86% 0.13 85)",
  location: "Mexico City",
  ago: 20,
  forkOf: BARS,
  sections: [{ label: null, lines: [pick("Licorería Limantour", "Still the best"), pick("Gin Gin", "Gin, obviously")] }],
});
write(
  `insert into public.drafts (id, owner_id, content, step, updated_at) values
   ('${crypto.randomUUID()}', '${me}', ${q(JSON.stringify({ v: 2, title: "Lisbon weekend", sections: [{ label: "", lines: [pick("Time Out Market", "Go hungry")] }] }))}, 'build', now() - interval '2 hours')`,
);
// One statement each, so each gets its own time and the inbox's order is the same on every run.
for (const [a, b] of [[me, renata], [marcus, me], [renata, me]]) write(`insert into public.follows (follower_id, followee_id) values ('${a}', '${b}')`);
// Every public Stack gets a different number of likes (Bars 4, Tokyo 3, Books 2, the remix 1; the fixture Stack has 0),
// because Explore's Trending is ordered by likes alone and ties would come back in any order.
const likes = [[me, BARS], [marcus, BARS], [renata, BARS], [dee, BARS], [renata, TOKYO], [marcus, TOKYO], [dee, TOKYO], [me, BOOKS], [dee, BOOKS], [renata, REMIX]];
for (const [a, b] of likes) write(`insert into public.likes (user_id, stack_id) values ('${a}', '${b}')`);
write(`insert into public.saves (user_id, stack_id) values ('${me}', '${BOOKS}'), ('${renata}', '${TOKYO}')`);
write(`insert into public.reposts (user_id, stack_id, note) values ('${marcus}', '${BARS}', 'Going in March')`);
write(
  `insert into public.comments (stack_id, author_id, body, created_at) values
   ('${BARS}', '${marcus}', 'Bósforo is unreal. Thanks for this.', now() - interval '20 minutes'),
   ('${BARS}', '${me}', 'Adding Gin Gin to my version.', now() - interval '10 minutes'),
   ('${TOKYO}', '${renata}', 'Fuunji line is worth it.', now() - interval '5 minutes')`,
);
// A reply and comment likes (pack 18): Renata answers Marcus; two people like Marcus's comment and you like the reply,
// so the sheet shows a thread, a count and a liked ♡.
const bosforo = `(select id from public.comments where stack_id = '${BARS}' and author_id = '${marcus}')`;
write(`insert into public.comments (stack_id, author_id, parent_id, body, created_at) values ('${BARS}', '${renata}', ${bosforo}, 'Ask for the mezcal flight this time.', now() - interval '15 minutes')`);
write(`insert into public.comment_likes (user_id, comment_id) values ('${renata}', ${bosforo}), ('${dee}', ${bosforo})`);
write(`insert into public.comment_likes (user_id, comment_id) select '${me}', id from public.comments where stack_id = '${BARS}' and author_id = '${renata}'`);
const asMe = (s) => write(`begin; set local "request.jwt.claims" = '{"sub":"${me}","role":"authenticated"}'; set local role authenticated; ${s}; commit;`);
asMe(`select public.create_bucket('Mexico City trip', '🌮', 'oklch(86% 0.13 85)')`);
asMe(`select public.create_bucket('Tokyo eats', '🍜', 'oklch(84% 0.12 40)')`);
const bucket = (name) => sql(`select id from public.buckets where owner_id = '${me}' and name = ${q(name)}`);
const pickIds = (sid) => JSON.parse(sql(`select json_agg(l->>'id') from public.stacks s, jsonb_array_elements(s.sections) x, jsonb_array_elements(x->'lines') l where s.id = '${sid}'`));
const add = (b, sid, ids) => asMe(`select public.add_bucket_picks('${b}', ${q(JSON.stringify(ids.map((p) => ({ stack: sid, pick: p }))))})`);
add(bucket("Mexico City trip"), BARS, pickIds(BARS).slice(0, 5));
add(bucket("Tokyo eats"), TOKYO, pickIds(TOKYO));
write(`update public.bucket_items set done_at = now() - interval '3 days' where owner_id = '${me}' and pick_id = '${pickIds(BARS)[0]}'`);
const meHandle = handle(me), renHandle = handle(renata);
const slug = (id) => sql(`select slug from public.stacks where id = '${id}'`);
const mxSlug = sql(`select slug from public.buckets where id = '${bucket("Mexico City trip")}'`);

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }), p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `look.ari@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const look = (path) => {
  const u = new URL(path, APP);
  if (SCHEME) u.searchParams.set("scheme", SCHEME);
  return u.toString();
};
const taken = [], missed = [];
async function capture(page, name, steps) {
  try {
    if (!SCREENS.includes(name)) throw new Error("not in plain-look-screens.mjs");
    if (taken.includes(name)) throw new Error("taken twice");
    await steps();
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
    taken.push(name);
    console.log(`shot  ${name}`);
  } catch (e) {
    missed.push(name);
    console.log(`MISS  ${name} — ${String(e.message).split("\n")[0]}`);
  }
}
const go = (page, path) => page.goto(look(path), { waitUntil: "networkidle" });
const tap = (page, role, name, opts = {}) => page.getByRole(role, { name, ...opts }).first().click();

const errors = [];
const watch = (pg, who) => pg.on("pageerror", (e) => errors.push(`${who}: ${String(e.message).split("\n")[0]}`));

// Signed out
const out = await (await browser.newContext(phone)).newPage();
watch(out, "signed out");
await capture(out, "out-01-feed", () => go(out, "/"));
await capture(out, "out-02-explore", () => go(out, "/explore"));
await capture(out, "out-03-stack", () => go(out, `/${renHandle}/${slug(BARS)}`));
await capture(out, "out-04-profile", () => go(out, "/profile"));
await capture(out, "out-05-sign-in-sheet", async () => {
  await go(out, "/profile");
  await tap(out, "button", "Sign in / Create account");
  await out.getByRole("dialog").waitFor();
});
await capture(out, "out-06-sign-in-email", async () => {
  await tap(out, "button", "Continue with email");
  await out.getByLabel("Email address").waitFor();
});

// Signed in as Ari
const ctx = await browser.newContext(phone);
await ctx.addCookies([sessionCookie(me)]);
const page = await ctx.newPage();
watch(page, "signed in");
const close = async () => {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
};

await capture(page, "01-feed-for-you", () => go(page, "/"));
await capture(page, "01b-feed-following", async () => {
  await go(page, "/");
  await tap(page, "tab", "Following", { exact: true });
});
await capture(page, "01c-feed-scrolled", async () => {
  await go(page, "/");
  await page.mouse.wheel(0, 900);
});
await capture(page, "02-explore", () => go(page, "/explore"));
await capture(page, "02b-explore-search", async () => {
  await go(page, "/explore");
  await page.getByLabel("Search stacks").fill("bars");
  await page.keyboard.press("Enter");
});
const BARS_URL = `/${renHandle}/${slug(BARS)}`;
await capture(page, "04-stack-dates", () => go(page, BARS_URL));
await capture(page, "05-stack-dates-scrolled", async () => {
  await go(page, BARS_URL);
  await page.mouse.wheel(0, 900);
});
const barProblems = [];
// The plain look's action bar stays on screen on every Stack (owner, Dec 15): scrolled to the very end, the dock is
// still pinned to the bottom of the screen, not slid away or attached to the card's end as party's long Stacks do.
if (process.env.LOOK === "plain") {
  await go(page, BARS_URL);
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(700);
  const dock = await page.evaluate(() => {
    const d = document.querySelector('[class*="pmDock"]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    return { attached: d.hasAttribute("data-attached"), hidden: d.hasAttribute("data-hidden"), bottom: Math.round(r.bottom), top: Math.round(r.top), vh: innerHeight, y: Math.round(scrollY) };
  });
  console.log(`bar check: page ${tall}px, dock ${JSON.stringify(dock)}`);
  if (!dock || dock.attached || dock.hidden || dock.top < 0 || Math.abs(dock.bottom - dock.vh) > 2) barProblems.push(`Stack page bar left the screen after scrolling: ${JSON.stringify(dock)}`);
}
// The plain Stack page's colour strip is the top of the page and scrolls away with it (owner, Dec 15), whether the
// Stack is opened on its own or from a profile (the reader): the pixel 3px from the top is the Stack's colour at the
// top of the page and the page colour once scrolled (nothing stays pinned there).
if (process.env.LOOK === "plain") {
  const sharp = createRequire(import.meta.url)("sharp");
  const topPixel = async () => {
    const buf = await page.screenshot({ clip: { x: 6, y: 3, width: 1, height: 1 } });
    const { data } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    return `${data[0]},${data[1]},${data[2]}`;
  };
  const pageColour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  for (const [how, open] of [
    ["on its own", () => go(page, BARS_URL)],
    ["from a profile", async () => {
      await go(page, `/${renHandle}`);
      await page.getByText("Mexico City Bars").first().click();
      await page.waitForURL((u) => u.pathname === BARS_URL);
    }],
  ]) {
    await open();
    await page.waitForTimeout(500);
    const seen = [await topPixel()];
    for (const dy of [300, 600]) {
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(400);
      seen.push(await topPixel());
    }
    const page0 = pageColour.match(/\d+/g)?.slice(0, 3).join(",");
    if (seen[0] === page0 || seen.slice(1).some((c) => c !== page0)) barProblems.push(`strip (${how}): top pixel ${seen.join(" / ")}, page ${page0}`);
  }
}
await capture(page, "23-stack-no-dates", () => go(page, `/${handle(marcus)}/${slug(BOOKS)}`));
await capture(page, "18-comments", async () => {
  await go(page, BARS_URL);
  await page.getByRole("button", { name: /comment/i }).first().click();
  await page.getByRole("dialog").waitFor();
});
// The feed's own comments sheet (from a card's 💬), which is a different sheet from the Stack page's.
await capture(page, "feed-comments", async () => {
  await go(page, "/");
  await page.locator("article").filter({ has: page.getByText("Mexico City Bars", { exact: true }) }).first().getByRole("button", { name: /comment/i }).first().click();
  await page.getByRole("dialog").waitFor();
});
await capture(page, "19-repost-sheet", async () => {
  await go(page, BARS_URL);
  await page.getByRole("button", { name: /^Repost/ }).first().click();
  await page.getByRole("dialog").waitFor();
});
await capture(page, "share-sheet", async () => {
  await go(page, BARS_URL);
  await page.getByRole("button", { name: /^Share/ }).first().click();
  await page.getByRole("dialog").waitFor();
});
// The real export: Save on the Share screen downloads each image (desktop), kept in <SHOTS>/exports/.
const exportProblems = [];
// Save on the open Share screen, keeping each image in <SHOTS>/<dir>/; returns the saved paths.
async function saveExports(dir) {
  const saved = [];
  try {
    const save = page.getByRole("button", { name: /^Save (\d+ images|image)$/ }).first();
    // The button's count settles once the images are cut (it can say "Save image" for a moment while they are).
    let label = "";
    for (let i = 0, prev = null; i < 20; i++, prev = label) {
      label = (await save.textContent()) ?? "";
      if (label === prev) break;
      await page.waitForTimeout(400);
    }
    const want = Number(label.match(/\d+/)?.[0] ?? 1);
    const files = [];
    const got = new Promise((done) => {
      const on = async (d) => {
        files.push(d);
        if (files.length === want) (page.off("download", on), done());
      };
      page.on("download", on);
    });
    await save.click();
    await Promise.race([got, page.waitForTimeout(15000)]);
    if (files.length !== want) exportProblems.push(`${dir}: ${files.length} of ${want} images downloaded`);
    mkdirSync(`${SHOTS}/${dir}`, { recursive: true });
    for (const [i, d] of files.entries()) {
      const to = `${SHOTS}/${dir}/export-${i + 1}.png`;
      await d.saveAs(to);
      const b = readFileSync(to);
      const png = b.length > 24 && b.subarray(1, 4).toString() === "PNG";
      const size = png ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : "";
      if (!png) exportProblems.push(`${dir}: ${d.suggestedFilename()} isn't a PNG`);
      else if (size !== "1080x1920") exportProblems.push(`${dir}: ${d.suggestedFilename()} is ${size}, not 1080x1920`);
      else saved.push(to);
    }
    console.log(`export ${files.length} image(s) in ${SHOTS}/${dir}`);
  } catch (e) {
    exportProblems.push(`${dir}: ${String(e.message).split("\n")[0]}`);
  }
  return saved;
}
await saveExports("exports");
await capture(page, "stack-own-more-sheet", async () => {
  await go(page, `/${meHandle}/${slug(TOKYO)}`);
  await tap(page, "button", "Edit, visibility and delete");
  await page.getByRole("dialog").or(page.getByRole("menu")).first().waitFor();
});
// The bucket sheet for selected picks (stack-page pack 03): Select, tick the first pick, Save 1 to bucket….
await capture(page, "bucket-choose-sheet", async () => {
  await go(page, BARS_URL);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  // Select starts with the saved picks ticked: clear them, then tick the first pick.
  await page.getByRole("button", { name: "Select all" }).click();
  await page.getByRole("button", { name: "Select none" }).click();
  await page.locator("main article [data-pick]").first().click();
  await page.getByRole("button", { name: "Save 1 to bucket…" }).click();
  await page.getByRole("dialog").waitFor();
});
await capture(page, "21-remixed-stack", () => go(page, `/${meHandle}/${slug(REMIX)}`));
// A short Stack (pack 21): the bar sits at the bottom of the screen, not right under the picks.
if (process.env.LOOK === "plain") {
  const dock = await page.evaluate(() => {
    const r = document.querySelector('[class*="pmDock"]')?.getBoundingClientRect();
    return r && { bottom: Math.round(r.bottom), vh: innerHeight };
  });
  if (!dock || Math.abs(dock.bottom - dock.vh) > 2) barProblems.push(`short Stack: bar at ${JSON.stringify(dock)}, not at the bottom`);
}
// The remix mark on a published remix (10i): its card opens under the band (party) or the creator row (plain), names
// the original, closes with Escape and with a tap elsewhere, and Open goes to the original. Pictures of the open card
// go to <SHOTS>/remix/ (not compared); any step that fails fails the run.
const remixProblems = [];
try {
  mkdirSync(`${SHOTS}/remix`, { recursive: true });
  await go(page, `/${meHandle}/${slug(REMIX)}`);
  const mark = page.locator("[data-remix-mark]:visible").first();
  const card = page.locator("[data-remix-card]");
  const openCard = async () => {
    await mark.click();
    await card.getByText("Mexico City Bars").waitFor({ timeout: 10000 });
  };
  await openCard();
  const text = await card.innerText();
  if (!/Remixed from/.test(text) || !/Renata/.test(text)) remixProblems.push(`remix: card says "${text.replace(/\s+/g, " ")}"`);
  const anchor = await mark.evaluate((b) => {
    const a = b.closest("[data-card-band], [data-remix-anchor]");
    return a ? { kind: a.hasAttribute("data-card-band") ? "band" : "creator row", bottom: a.getBoundingClientRect().bottom } : null;
  });
  const box = await card.boundingBox();
  const vw = page.viewportSize().width;
  if (!anchor) remixProblems.push("remix: the mark has no band or creator row to open under");
  else if (!box || box.y < anchor.bottom || box.y > anchor.bottom + 20) remixProblems.push(`remix: card at y ${box?.y}, not under the ${anchor.kind} (${anchor.bottom})`);
  if (box && (box.x < 0 || box.x + box.width > vw)) remixProblems.push(`remix: card off screen (${box.x}..${box.x + box.width} of ${vw})`);
  console.log(`remix card under the ${anchor?.kind}`);
  await page.screenshot({ path: `${SHOTS}/remix/open.png` });
  await page.keyboard.press("Escape");
  if (await card.isVisible()) remixProblems.push("remix: Escape didn't close the card");
  await openCard();
  // A tap on the page's left margin, just under the card (party's frame, plain's page edge): nothing else there.
  const open = await card.boundingBox();
  await page.mouse.click(4, open.y + open.height + 12);
  await page.waitForTimeout(200);
  if (await card.isVisible()) remixProblems.push("remix: a tap elsewhere didn't close the card");
  await openCard();
  await card.getByRole("link", { name: "Open" }).click();
  await page.waitForURL((u) => u.pathname === BARS_URL, { timeout: 10000 });
} catch (e) {
  remixProblems.push(`remix: ${String(e.message).split("\n")[0]}`);
}
// The browser's colours in the plain look (Dec 15): after that tap through to the original (a client-side navigation,
// where Next writes its own theme colour back), every theme-color tag and the page under the browser's toolbars are
// still the look's page colour, never party's cream or the Stack's colour.
if (LOOK === "plain") {
  const want = SCHEME === "dark" ? "#0f0d13" : "#ffffff";
  const seen = await page.evaluate(() => ({
    metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content),
    html: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
  }));
  const hex = (rgb) => "#" + (rgb.match(/\d+/g) || []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
  if (!seen.metas.length || seen.metas.some((c) => c.toLowerCase() !== want)) remixProblems.push(`browser colour: theme-color ${seen.metas.join(", ")}, want ${want}`);
  if (hex(seen.html) !== want || hex(seen.body) !== want) remixProblems.push(`browser colour: page ${seen.html} / ${seen.body}, want ${want}`);
}
await capture(page, "11-inbox", () => go(page, "/notifications"));
await capture(page, "03-profile", () => go(page, "/profile"));
await capture(page, "03b-profile-scrolled", async () => {
  await go(page, "/profile");
  await page.mouse.wheel(0, 700);
});
await capture(page, "profile-menu", async () => {
  await go(page, "/profile");
  await tap(page, "button", "Profile menu");
  await page.getByRole("dialog").or(page.getByRole("menu")).first().waitFor();
});
await capture(page, "12-edit-profile", async () => {
  await go(page, "/profile");
  // Plain: Edit profile is a button on the profile (pack 03), no longer in ⋯.
  if (LOOK !== "plain") await tap(page, "button", "Profile menu");
  await page.getByRole("button", { name: "Edit profile" }).or(page.getByRole("menuitem", { name: "Edit profile" })).first().click();
  await page.getByLabel(/Display name|Name/).first().waitFor();
});
// The bio field focused (pack 12: the active row's pink underline), then the photo sheet over it.
await capture(page, "photo-menu", async () => {
  await page.getByLabel("Bio").first().click();
  await page.getByRole("button", { name: /profile photo/ }).first().click();
  await page.getByRole("dialog", { name: "Profile photo" }).waitFor();
});
await capture(page, "edit-links", async () => {
  await go(page, "/profile");
  if (LOOK === "plain") await page.getByRole("button", { name: /^Connect/ }).first().click();
  else await page.getByRole("tab", { name: /^Connect/ }).or(page.getByRole("button", { name: /^Connect/ })).first().click();
  await page.getByRole("button", { name: /Edit links/ }).first().click();
  await page.getByRole("dialog", { name: "Edit links" }).waitFor();
});
for (const tab of ["Buckets", "Drafts", "Saved", "Reposts"]) {
  await capture(page, `profile-tab-${tab.toLowerCase()}`, async () => {
    await go(page, "/profile");
    await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).or(page.getByRole("button", { name: new RegExp(`^${tab}`) })).first().click();
  });
}
await capture(page, "13-bucket-open", () => go(page, `/${meHandle}/buckets/${mxSlug}`));
await capture(page, "22-profile-other-user", () => go(page, `/${renHandle}`));
await capture(page, "follow-list", () => go(page, `/u/${meHandle}/followers`));
await capture(page, "09-editor-new", () => go(page, "/new"));
await capture(page, "08-editor-pick-open", async () => {
  await go(page, "/new");
  await page.getByPlaceholder("Name your Stack").first().fill("Mexico City Bars");
  await page.getByText("Empty line \u2014 tap to write").first().click();
  await page.keyboard.type("Licorería Limantour");
});
await capture(page, "editor-date-panel", async () => {
  await tap(page, "button", "Date");
  await page.waitForTimeout(300);
});
// A day and a real time range picked, so the time fields show their text and clock on the panel's fill.
await capture(page, "editor-date-time", async () => {
  await page.locator("button[data-today]").first().click();
  await page.getByRole("switch", { name: "Add a time" }).click();
  await page.getByLabel("Start time", { exact: true }).fill("20:30");
  await tap(page, "button", "+ End time");
  await page.getByLabel("End time", { exact: true }).fill("22:45");
  await page.waitForTimeout(300);
});
// Tags: one from each of three groups (the most a pick takes), so the panel and the chips show their pastel fills.
await capture(page, "editor-tags-panel", async () => {
  await close();
  await tap(page, "button", "Tags", { exact: true });
  const option = (name) => page.getByRole("menuitemcheckbox", { name, exact: true }).first().click();
  await option("Must do");
  await option("$$");
  await tap(page, "button", "Tag screen 2 of 4");
  await option("Start here");
  await page.waitForTimeout(300);
});
await capture(page, "editor-tag-chips", async () => {
  await page.getByRole("menu").getByText("Done", { exact: true }).click();
  await page.getByRole("menu").waitFor({ state: "hidden" });
});
await capture(page, "10-finalize", async () => {
  await close();
  if (await page.getByRole("button", { name: "Done editing" }).isVisible()) await tap(page, "button", "Done editing");
  await page.getByRole("button", { name: "Finalize" }).first().click();
  await page.getByRole("button", { name: "Publish" }).first().waitFor();
});
// Inbox in plain (Javonie, Dec 15): the tab is a bell with a dot, and a grouped like shows two overlapping avatars.
if (process.env.LOOK === "plain") {
  const ib = await browser.newContext(phone);
  await ib.addCookies([sessionCookie(me)]);
  const ip = await ib.newPage();
  watch(ip, "inbox");
  try {
    await go(ip, "/notifications");
    await ip.getByRole("heading", { name: "Inbox" }).waitFor();
    const got = await ip.evaluate(() => {
      const tab = document.querySelector('nav[aria-label="Main"] a[href="/notifications"]');
      const shown = (sel) => [...(tab?.querySelectorAll(sel) ?? [])].filter((e) => e.getBoundingClientRect().width > 0).length;
      const pair = document.querySelector("[data-pair]");
      const box = pair?.getBoundingClientRect();
      // Both small avatars shown and inside the 38px spot.
      const faces = pair ? [...pair.children].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.width < 30 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && box.width >= 37; }).length : 0;
      return { icons: shown("svg"), bell: !!tab?.querySelector('[class*="plainIcon"] svg') && tab.querySelector('[class*="plainIcon"] svg').getBoundingClientRect().width > 0, faces };
    });
    if (!got.bell || got.icons !== 1) barProblems.push(`inbox: tab icon (bell shown ${got.bell}, ${got.icons} icons)`);
    if (got.faces !== 2) barProblems.push(`inbox: grouped like shows ${got.faces} small avatars, want 2`);
    await ip.screenshot({ path: `${SHOTS}/extras/inbox.png` });
  } catch (e) {
    barProblems.push(`inbox: ${e.message.split("\n")[0]}`);
  } finally {
    await ib.close();
  }
}
// Finalize in plain (pack 10, plan PR 15): ← Edit and Publish 54 tall, Publish in the gradient, no bar behind them.
if (process.env.LOOK === "plain") {
  const fin = await page.evaluate(() => {
    const pub = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Publish");
    const edit = pub?.closest("footer")?.querySelector("button");
    const cs = (el) => (el ? getComputedStyle(el) : null);
    return { pubH: pub?.getBoundingClientRect().height, editH: edit?.getBoundingClientRect().height, pubBg: cs(pub)?.backgroundImage, footBorder: cs(pub?.closest("footer"))?.borderTopWidth };
  });
  if (fin.pubH !== 54 || fin.editH !== 54) barProblems.push(`finalize: Edit/Publish heights ${fin.editH}/${fin.pubH}, want 54`);
  if (!/gradient/.test(fin.pubBg || "")) barProblems.push(`finalize: Publish not in the gradient (${fin.pubBg})`);
  if (fin.footBorder !== "0px") barProblems.push(`finalize: a rule above the bottom bar (${fin.footBorder})`);
}
await capture(page, "settings", () => go(page, "/settings"));
await capture(page, "settings-account", () => go(page, "/settings/account"));
await capture(page, "settings-blocked", () => go(page, "/settings/blocked"));
await capture(page, "settings-stacks", () => go(page, "/settings/stacks"));

// The creator's photo in the share images (owner, Dec 15): with a profile photo set (a test picture in one solid colour,
// served for the avatars bucket here), Share's first image must show it in the author's avatar, in every look; the
// images are kept in <SHOTS>/exports-photo/ (not compared). Last, so no other screen shows the photo.
{
  const sharp = createRequire(import.meta.url)("sharp");
  const TEST_PHOTO = [0, 194, 168];
  const photo = await sharp({ create: { width: 96, height: 96, channels: 3, background: { r: TEST_PHOTO[0], g: TEST_PHOTO[1], b: TEST_PHOTO[2] } } }).png().toBuffer();
  await ctx.route("**/storage/v1/object/public/avatars/**", (r) => r.fulfill({ status: 200, body: photo, contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
  write(`update public.profiles set photo = '${renata}/${crypto.randomUUID()}.jpg' where id = '${renata}'`);
  await go(page, BARS_URL);
  await page.getByRole("button", { name: /^Share/ }).first().click();
  await page.getByRole("dialog").waitFor();
  const [first] = await saveExports("exports-photo");
  if (first) {
    const { data, info } = await sharp(first).raw().toBuffer({ resolveWithObject: true });
    let hits = 0;
    // The plain image's creator row sits under the title (pack 06, Dec 16), so the top 760 px of 1920.
    for (let y = 0; y < 760; y++)
      for (let x = 0; x < info.width; x++) {
        const o = (y * info.width + x) * info.channels;
        if (Math.abs(data[o] - TEST_PHOTO[0]) < 4 && Math.abs(data[o + 1] - TEST_PHOTO[1]) < 4 && Math.abs(data[o + 2] - TEST_PHOTO[2]) < 4) hits++;
      }
    console.log(`photo export: ${hits} pixels of the test photo in the top of image 1`);
    if (hits < 400) exportProblems.push(`exports-photo: the creator's photo isn't in image 1's avatar (${hits} pixels)`);
  }
}
// The plain Stack page's line over the title (pack 04): with a category and a place set, "FOOD & DRINK · 7 PICKS ·
// 📍 MEXICO CITY"; and its date line gives the days it spans ("Jan 8 – 9 · 2 days"). Picture in <SHOTS>/extras/.
if (process.env.LOOK === "plain") {
  write(`update public.stacks set is_place = true, categories = array['Food & Drink'] where id = '${BARS}'`);
  await go(page, BARS_URL);
  mkdirSync(`${SHOTS}/extras`, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/extras/stack-category-place.png` });
  const kicker = (await page.locator('[class*="plKicker"]').first().textContent()) ?? "";
  if (kicker !== "Food & Drink · 7 picks · 📍 Mexico City") barProblems.push(`kicker: "${kicker}"`);
  const range = (await page.locator("[data-stack-page] [data-date-range]").first().innerText()).replace(/\s+/g, " ").trim();
  if (!/Jan 8 – 9 · 2 days$/.test(range)) barProblems.push(`date line: "${range}"`);
}
// Your plain profile (pack 03): the counts box (with "Show stack and follower counts" on), the Private tile opening as
// the third pill ("🔒 Private", "Only you"), and Connect's sheet. Pictures in <SHOTS>/extras/.
if (process.env.LOOK === "plain") {
  write(`update public.profiles set show_follow_counts = true where id = '${me}'`);
  try {
    await go(page, "/profile");
    mkdirSync(`${SHOTS}/extras`, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/extras/profile-counts.png` });
    const stats = (await page.locator('[class*="heroStats"]').first().innerText()).replace(/\s+/g, " ").trim();
    if (!/^\d+ Stacks? \d+ Followers? \d+ Following$/.test(stats)) barProblems.push(`profile counts: "${stats}"`);
    await page.getByRole("button", { name: /^Private/ }).click();
    await page.getByRole("tab", { name: "🔒 Private", selected: true }).waitFor();
    if (!/[?&]list=private/.test(page.url())) barProblems.push(`private tile: address ${page.url()}`);
    await page.screenshot({ path: `${SHOTS}/extras/profile-private.png` });
    await page.getByRole("tab", { name: "Stacks" }).click();
    await page.getByRole("tab", { name: "🔒 Private" }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Profile menu" }).click();
    const menu = page.getByRole("dialog", { name: "Profile menu" });
    await menu.waitFor();
    if (await menu.getByRole("button", { name: "Edit profile" }).count()) barProblems.push("plain ⋯ menu still has Edit profile");
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Connect" }).click();
    await page.getByRole("dialog", { name: "Connect" }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/extras/profile-connect.png` });
  } catch (e) {
    barProblems.push(`plain profile: ${e.message.split("\n")[0]}`);
  } finally {
    write(`update public.profiles set show_follow_counts = false where id = '${me}'`);
  }
}
// Someone else's profile (pack 22): the centred head, a round back button, Share beside ⋯, "Following" as a soft
// button (you follow Renata) that turns into a pink Follow when tapped (and back), Connect ▾ opening their links in a
// sheet, and no Connect tab. Picture: extras/visitor-follow.png.
if (process.env.LOOK === "plain") {
  try {
    await go(page, `/${renHandle}`);
    const follow = page.getByRole("button", { name: /^(Follow|Following)$/ }).filter({ visible: true });
    const look = () => follow.first().evaluate((b) => ({ text: b.textContent.trim(), bg: getComputedStyle(b).backgroundColor, h: Math.round(b.getBoundingClientRect().height) }));
    const pinkFill = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--c-pink-fill)"; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; });
    if ((await follow.count()) !== 1) barProblems.push(`visitor: ${await follow.count()} Follow buttons showing, want 1`);
    const before = await look();
    if (before.text !== "Following" || before.bg === pinkFill || before.h !== 42) barProblems.push(`visitor: followed button ${JSON.stringify(before)}`);
    await follow.first().click();
    await page.waitForTimeout(600);
    const after = await look();
    if (after.text !== "Follow" || after.bg !== pinkFill) barProblems.push(`visitor: Follow isn't pink after unfollowing ${JSON.stringify(after)}`);
    await page.screenshot({ path: `${SHOTS}/extras/visitor-follow.png` });
    await follow.first().click();
    await page.waitForTimeout(600);
    if ((await look()).text !== "Following") barProblems.push("visitor: following again didn't stick");
    if (await page.getByRole("tab", { name: "Connect" }).filter({ visible: true }).count()) barProblems.push("visitor: a Connect tab still shows");
    const backW = await page.getByRole("button", { name: "Back" }).first().evaluate((b) => Math.round(b.getBoundingClientRect().width));
    if (backW !== 38) barProblems.push(`visitor: back button is ${backW}px wide, want a 38px circle`);
    if (!(await page.getByRole("button", { name: "Share profile" }).first().isVisible())) barProblems.push("visitor: no Share button beside ⋯");
    await page.getByRole("button", { name: /^Connect/ }).filter({ visible: true }).first().click();
    await page.getByRole("dialog", { name: "Connect" }).waitFor();
    await page.keyboard.press("Escape");
    // The Reposts pill (Javonie, Dec 15): Renata has none; Marcus reposted Bars, shown with its maker's @handle.
    const repostsPill = page.getByRole("tab", { name: "Reposts" }).filter({ visible: true });
    await repostsPill.click();
    await page.getByText("No reposts yet.").waitFor();
    await go(page, `/${handle(marcus)}`);
    await page.getByRole("tab", { name: "Reposts" }).filter({ visible: true }).click();
    const tile = page.getByText(`@${renHandle}`).filter({ visible: true });
    await tile.first().waitFor();
    if ((await tile.count()) !== 1) barProblems.push(`visitor: ${await tile.count()} repost tiles, want 1`);
    await page.screenshot({ path: `${SHOTS}/extras/visitor-reposts.png` });
  } catch (e) {
    barProblems.push(`visitor: ${e.message.split("\n")[0]}`);
  }
}
// Edit profile (pack 12): every field is an underlined row (no box, no fill), the row you're typing in gets a pink
// underline, Save is a pink pill, the photo has a pink ring, and the bio row grows with its text. Picture:
// extras/edit-profile-bio.png.
if (process.env.LOOK === "plain") {
  try {
    await go(page, "/profile");
    await page.getByRole("button", { name: "Edit profile" }).first().click();
    const bio = page.getByLabel("Bio");
    await bio.fill("Coffee, books and small decisions, mostly in San Juan. Lists of places I keep going back to.");
    await bio.focus();
    const got = await page.evaluate(() => {
      const css = (sel) => getComputedStyle(document.querySelector(sel));
      const name = css("#ep-name");
      const bio = css("#ep-bio");
      const bioEl = document.querySelector("#ep-bio");
      const save = [...document.querySelectorAll("button[type=submit]")].find((b) => b.textContent.trim() === "Save");
      const avatar = document.querySelector('[aria-label$="profile photo"] > span');
      return {
        nameBg: name.backgroundColor, nameBorder: name.borderTopWidth + "/" + name.borderBottomWidth, nameLine: name.borderBottomColor,
        bioLine: bio.borderBottomColor, bioShadow: bio.boxShadow, bioFits: bioEl.scrollHeight <= bioEl.clientHeight + 1,
        saveBg: save && getComputedStyle(save).backgroundColor, ring: avatar && getComputedStyle(avatar).borderTopColor,
        pink: getComputedStyle(document.documentElement).getPropertyValue("--c-pink-fill").trim(),
      };
    });
    const rgb = (c) => c.replace(/\s/g, "");
    const pink = await page.evaluate((c) => { const d = document.createElement("i"); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, got.pink);
    if (got.nameBg !== "rgba(0, 0, 0, 0)") barProblems.push(`edit profile: Name field has a fill (${got.nameBg})`);
    if (got.nameBorder !== "0px/1px") barProblems.push(`edit profile: Name field borders ${got.nameBorder}, want only an underline`);
    if (rgb(got.nameLine) === rgb(pink)) barProblems.push("edit profile: an idle row's underline is pink");
    if (rgb(got.bioLine) !== rgb(pink) || !/inset/.test(got.bioShadow)) barProblems.push(`edit profile: the active row's underline isn't pink (${got.bioLine}, ${got.bioShadow})`);
    if (!got.bioFits) barProblems.push("edit profile: the bio row scrolls instead of growing");
    if (rgb(got.saveBg || "") !== rgb(pink)) barProblems.push(`edit profile: Save isn't a pink pill (${got.saveBg})`);
    if (rgb(got.ring || "") !== rgb(pink)) barProblems.push(`edit profile: no pink ring on the photo (${got.ring})`);
    await page.screenshot({ path: `${SHOTS}/extras/edit-profile-bio.png` });
    await page.getByRole("button", { name: "Cancel" }).first().click();
    // Edit links: an empty link's icon is grey and faded; typing into it brings the colour back.
    await page.getByRole("dialog", { name: "Edit profile" }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: /^Connect/ }).first().click();
    await page.getByRole("button", { name: /Edit links/ }).first().click();
    const links = page.getByRole("dialog", { name: "Edit links" });
    await links.waitFor();
    const tile = () => page.evaluate(() => {
      const row = document.querySelector('[aria-label="TikTok username"]').closest("[class*=rowBody]").parentElement;
      const s = getComputedStyle(row.firstElementChild);
      return s.filter + " " + s.opacity;
    });
    await page.waitForTimeout(300);
    const before = await tile();
    await page.getByLabel("TikTok username").fill("lookari");
    await page.waitForTimeout(300);
    const after = await tile();
    if (!/grayscale\(1\) 0\.4/.test(before)) barProblems.push(`edit links: an empty icon isn't greyed out (${before})`);
    if (!/^none 1$/.test(after)) barProblems.push(`edit links: a filled icon isn't in colour (${after})`);
    await page.screenshot({ path: `${SHOTS}/extras/edit-links-filled.png` });
    await links.getByRole("button", { name: "Cancel" }).click();
  } catch (e) {
    barProblems.push(`edit profile: ${e.message.split("\n")[0]}`);
  }
}
// Comments (pack 18; Javonie, Dec 15), on the Stack page and from a feed card: no Hide/Done, "N · title" in the
// header, names with "· 20m" (not @handles), a ♡ per comment, a round send arrow; a short pull springs back, a long
// pull down closes the sheet, and so does a tap outside it. Pictures: extras/comments-*.png.
if (process.env.LOOK === "plain") {
  const sheetCheck = async (where, open) => {
    try {
      await open();
      const dialog = page.getByRole("dialog").first();
      await dialog.waitFor();
      await page.waitForTimeout(300);
      const text = (await dialog.innerText()).replace(/\s+/g, " ");
      if (await dialog.getByRole("button", { name: /^(Hide|Done)$/ }).isVisible().catch(() => false)) barProblems.push(`${where}: Hide/Done still shows`);
      if (!/Comments \d+ · Mexico City Bars/.test(text)) barProblems.push(`${where}: header says "${text.slice(0, 60)}"`);
      if (/@look/.test(text.split("Add a comment")[0])) barProblems.push(`${where}: a comment still shows an @handle`);
      if (!/Renata Díaz · \d+m/.test(text)) barProblems.push(`${where}: no "name · time" on a comment`);
      const hearts = await dialog.getByRole("button", { name: /Like comment|Unlike comment/ }).count();
      if (hearts < 3) barProblems.push(`${where}: ${hearts} hearts, want one per comment (3)`);
      if (!(await dialog.getByRole("button", { name: "Unlike comment" }).count())) barProblems.push(`${where}: your liked reply isn't shown liked`);
      await page.screenshot({ path: `${SHOTS}/extras/comments-${where}.png` });
      const box = await dialog.boundingBox();
      const pull = async (dy) => {
        await page.mouse.move(box.x + box.width / 2, box.y + 14);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y + 14 + dy, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(450);
      };
      await pull(30);
      if (!(await dialog.isVisible())) barProblems.push(`${where}: a short pull closed the sheet`);
      await pull(260);
      if (await dialog.isVisible()) barProblems.push(`${where}: pulling down didn't close the sheet`);
      await open();
      await dialog.waitFor();
      await page.mouse.click(box.x + box.width / 2, 40);
      await page.waitForTimeout(400);
      if (await dialog.isVisible()) barProblems.push(`${where}: a tap outside didn't close the sheet`);
    } catch (e) {
      barProblems.push(`${where}: ${e.message.split("\n")[0]}`);
    }
  };
  mkdirSync(`${SHOTS}/extras`, { recursive: true });
  await sheetCheck("stack", async () => {
    await go(page, BARS_URL);
    await page.getByRole("button", { name: /comment/i }).first().click();
  });
  await sheetCheck("feed", async () => {
    await go(page, "/");
    await page.locator("article").filter({ has: page.getByText("Mexico City Bars", { exact: true }) }).first().getByRole("button", { name: /comment/i }).first().click();
  });
}
// Home's bucket row (pack 01 cards; Javonie, Dec 15): your buckets sit in a horizontal row above the feed, with no
// Buckets tab and no ring; a card opens its bucket, which shows ⋯ (no privacy pill or link), no owner row on your own
// bucket, and Hide on Done that sticks after a reload. Pictures: extras/home-buckets.png, extras/bucket-open.png,
// extras/bucket-done-hidden.png.
if (process.env.LOOK === "plain") {
  try {
    await go(page, "/");
    const row = page.getByRole("list", { name: "Your buckets" });
    await row.waitFor();
    const cards = row.locator("a");
    if ((await cards.count()) < 1) barProblems.push("home buckets: no cards in the row");
    if (await page.getByRole("tab", { name: "Buckets" }).count()) barProblems.push("home buckets: a Buckets tab is still there");
    if (await page.getByRole("button", { name: /^Buckets: / }).count()) barProblems.push("home buckets: the ring is still there");
    const feedCard = page.locator('[class*="pmFeedCard"], main article').first();
    await feedCard.waitFor();
    const rb = await row.boundingBox();
    const fb = await feedCard.boundingBox();
    if (!rb || !fb || rb.y + rb.height > fb.y + 1) barProblems.push("home buckets: the row is not above the feed");
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (sideways) barProblems.push("home buckets: the page scrolls sideways");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/extras/home-buckets.png` });
    // The sun/moon switch in the top right (Javonie, Dec 15, in place of the "14" ring) flips white and black and back.
    const start = await page.evaluate(() => document.documentElement.dataset.scheme);
    const flip = start === "dark" ? "light" : "dark";
    await page.getByRole("button", { name: `Switch to ${flip}` }).click();
    await page.waitForTimeout(600);
    const flipped = await page.evaluate(() => [document.documentElement.dataset.scheme, localStorage.getItem("stack-scheme"), document.querySelector('meta[name="theme-color"]')?.getAttribute("content")]);
    if (flipped[0] !== flip || flipped[1] !== flip) barProblems.push(`scheme switch: got ${flipped.join(", ")}`);
    if (flipped[2] !== (flip === "dark" ? "#0f0d13" : "#ffffff")) barProblems.push(`scheme switch: toolbar colour ${flipped[2]}`);
    await page.screenshot({ path: `${SHOTS}/extras/home-switched.png`, clip: { x: 0, y: 0, width: page.viewportSize().width, height: 160 } });
    await page.getByRole("button", { name: `Switch to ${start}` }).click();
    await page.waitForTimeout(600);
    if ((await page.evaluate(() => document.documentElement.dataset.scheme)) !== start) barProblems.push("scheme switch: did not switch back");
    // The bucket with a done item, so Hide can be checked.
    await cards.filter({ hasText: /done/ }).first().click();
    await page.waitForURL(/\/buckets\//);
    await page.getByRole("button", { name: "Bucket menu", exact: true }).waitFor();
    for (const [what, loc] of [
      ["privacy pill", page.locator('[class*="visPill"]')],
      ["copy link", page.getByRole("button", { name: "Copy link" })],
      ["owner row", page.locator('a[data-mine]')],
      ["× on an item", page.getByRole("button", { name: /^Remove / })],
      ["Stack tag on an item", page.locator('[class*="plTag"]')],
    ]) {
      if (await loc.first().isVisible().catch(() => false)) barProblems.push(`open bucket: the ${what} still shows`);
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-open.png`, fullPage: true });
    const hide = page.getByRole("button", { name: "Hide" });
    if (await hide.count()) {
      await hide.click();
      if (await page.locator("#done-list").isVisible()) barProblems.push("open bucket: Hide left the done list showing");
      await page.reload();
      await page.getByRole("button", { name: "Show" }).waitFor();
      if (await page.locator("#done-list").isVisible()) barProblems.push("open bucket: Hide did not stick after a reload");
      await page.screenshot({ path: `${SHOTS}/extras/bucket-done-hidden.png`, fullPage: true });
      await page.getByRole("button", { name: "Show" }).click();
      await page.locator("#done-list").waitFor();
    } else {
      barProblems.push("open bucket: no Hide button (the test bucket needs a done item)");
    }
  } catch (e) {
    barProblems.push(`home buckets: ${e.message.split("\n")[0]}`);
  }
}
// Touch dragging on both comment sheets (Javonie, Dec 15), with real touch events on an iPhone 15 profile: a short
// pull springs back, a long pull closes, a swipe down inside a list that's scrolled down scrolls the list (the sheet
// stays), and Reply, ♡ and typing still work. The trash sits under the ♡. Ten extra comments make the list scroll;
// they go afterwards.
if (process.env.LOOK === "plain") {
  for (let i = 1; i <= 10; i++) write(`insert into public.comments (stack_id, author_id, body, created_at) values ('${BARS}', '${dee}', 'Extra note number ${i} for scrolling.', now() - interval '${i} seconds')`);
  const tc = await browser.newContext({ ...devices["iPhone 15"], reducedMotion: "no-preference" });
  await tc.addCookies([sessionCookie(me)]);
  const tp = await tc.newPage();
  watch(tp, "touch");
  const cdp = await tc.newCDPSession(tp);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const swipe = async (x, y0, y1, steps = 14) => {
    await touch("touchStart", x, y0);
    for (let i = 1; i <= steps; i++) {
      await touch("touchMove", x, y0 + ((y1 - y0) * i) / steps);
      await tp.waitForTimeout(16);
    }
    await touch("touchEnd");
    await tp.waitForTimeout(500);
  };
  const touchCheck = async (where, listSel, open) => {
    const fail = (m) => barProblems.push(`touch ${where}: ${m}`);
    try {
      await open();
      const dialog = tp.getByRole("dialog").first();
      await dialog.waitFor();
      await tp.waitForTimeout(400);
      const box = await dialog.boundingBox();
      const x = box.x + box.width / 2;
      // The trash (your own comment) sits under the ♡, at the bottom of the comment.
      const pos = await dialog.evaluate((d) => {
        const t = d.querySelector('[aria-label="Delete your comment"]')?.getBoundingClientRect();
        const row = d.querySelector('[aria-label="Delete your comment"]')?.closest('[id^="comment-"], [class*="fcComment"]');
        const h = row?.querySelector('[aria-label="Like comment"], [aria-label="Unlike comment"]')?.getBoundingClientRect();
        const r = row?.getBoundingClientRect();
        return t && h && r && { under: t.top >= h.bottom - 1 && Math.abs(t.left + t.width / 2 - (h.left + h.width / 2)) < 4, nearBottom: r.bottom - t.bottom < 16 };
      });
      if (!pos || !pos.under || !pos.nearBottom) fail(`trash isn't under the ♡ at the comment's bottom (${JSON.stringify(pos)})`);
      await swipe(x, box.y + 14, box.y + 54);
      if (!(await dialog.isVisible())) fail("a short pull closed the sheet");
      else if (await dialog.evaluate((d) => d.style.transform)) fail("a short pull didn't spring back");
      const list = dialog.locator(listSel).first();
      const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight + 20);
      if (!scrolls) fail("the list is too short to test scrolling");
      else {
        const bottom = await list.evaluate((el) => (el.scrollTop = el.scrollHeight, el.scrollTop));
        const lb = await list.boundingBox();
        await swipe(x, lb.y + 60, lb.y + 260);
        const after = await list.evaluate((el) => el.scrollTop);
        if (!(await dialog.isVisible())) fail("a swipe inside a scrolled list closed the sheet");
        else if (await dialog.evaluate((d) => d.style.transform)) fail("a swipe inside a scrolled list moved the sheet");
        if (!(after < bottom - 40)) fail(`a swipe down didn't scroll the list (${bottom} → ${after})`);
        await list.evaluate((el) => (el.scrollTop = 0));
      }
      await dialog.getByRole("button", { name: "Reply" }).first().tap();
      await tp.waitForTimeout(300);
      if (!(await dialog.getByText(/Replying to/).isVisible())) fail("Reply didn't start a reply");
      await dialog.getByRole("button", { name: "Cancel reply" }).tap();
      const heart = dialog.getByRole("button", { name: /^(Like|Unlike) comment$/ }).first();
      const was = await heart.getAttribute("aria-pressed");
      await heart.tap();
      await tp.waitForTimeout(600);
      const now = await dialog.getByRole("button", { name: /^(Like|Unlike) comment$/ }).first().getAttribute("aria-pressed");
      if (now === was) fail("tapping ♡ didn't change it");
      await dialog.getByRole("button", { name: /^(Like|Unlike) comment$/ }).first().tap();
      await tp.waitForTimeout(600);
      const field = dialog.locator("textarea, input").last();
      // Reply put "@handle " in the box (Cancel reply keeps it, as before); start from empty.
      await field.fill("");
      await field.tap();
      await tp.keyboard.type("hello there");
      if ((await field.inputValue()) !== "hello there") fail(`typing gave "${await field.inputValue()}"`);
      await field.fill("");
      await tp.screenshot({ path: `${SHOTS}/extras/touch-${where}.png` });
      const box2 = await dialog.boundingBox();
      await swipe(x, box2.y + 14, box2.y + 320);
      if (await dialog.isVisible()) fail("a long pull didn't close the sheet");
    } catch (e) {
      fail(e.message.split("\n")[0]);
    }
  };
  await touchCheck("stack", '[class*="commentList"]', async () => {
    await go(tp, BARS_URL);
    await tp.getByRole("button", { name: /comment/i }).first().tap();
  });
  await touchCheck("feed", '[class*="fcList"]', async () => {
    await go(tp, "/");
    await tp.locator("article").filter({ has: tp.getByText("Mexico City Bars", { exact: true }) }).first().getByRole("button", { name: /comment/i }).first().tap();
  });
  await tc.close();
  write(`delete from public.comments where stack_id = '${BARS}' and body like 'Extra note number %'`);
}
// Someone else's profile on a phone (Javonie, Dec 15), iPhone 15 with touch taps: Following -> Follow -> Following,
// Connect and Share open their sheets, and Marcus's Reposts open in the reader with the Reposts sequence. Marcus also
// gets reposts that must NOT show: a private Stack, one that went back to a draft (unavailable), and one by someone
// the viewer blocked. Picture: extras/phone-visitor-reposts.png.
if (process.env.LOOK === "plain") {
  const hidden = [
    write(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at)
      values ('${dee}', 'Hidden private', ${q(JSON.stringify([{ label: null, lines: [pick("Hidden pick", "")] }]))}, 'published', 'private', 1, now()) returning id`).split("\n")[0],
    write(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at)
      values ('${dee}', 'Hidden draft', ${q(JSON.stringify([{ label: null, lines: [pick("Hidden pick", "")] }]))}, 'published', 'public', 1, now()) returning id`).split("\n")[0],
    write(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at)
      values ('${renata}', 'Hidden blocked', ${q(JSON.stringify([{ label: null, lines: [pick("Hidden pick", "")] }]))}, 'published', 'public', 1, now()) returning id`).split("\n")[0],
  ];
  for (const id of hidden) write(`insert into public.reposts (user_id, stack_id) values ('${marcus}', '${id}')`);
  write(`update public.stacks set status = 'draft' where id = '${hidden[1]}'`);
  write(`update public.stacks set author_id = '${dee}' where id = '${hidden[2]}'`);
  write(`insert into public.blocks (blocker_id, blocked_id) values ('${me}', '${dee}')`);
  // Dee's Stacks the viewer can't see because of the block: make the private/draft ones someone else's.
  write(`update public.stacks set author_id = '${renata}' where id in ('${hidden[0]}', '${hidden[1]}')`);
  const vc = await browser.newContext({ ...devices["iPhone 15"], reducedMotion: "no-preference" });
  await vc.addCookies([sessionCookie(me)]);
  const vp = await vc.newPage();
  watch(vp, "phone visitor");
  const fail = (m) => barProblems.push(`phone visitor: ${m}`);
  try {
    await go(vp, `/${renHandle}`);
    const follow = vp.getByRole("button", { name: /^(Follow|Following)$/ }).filter({ visible: true }).first();
    const text = async () => (await follow.textContent()).trim();
    if ((await text()) !== "Following") fail(`starts as "${await text()}", want Following`);
    await follow.tap();
    await vp.waitForTimeout(600);
    if ((await text()) !== "Follow") fail("tapping Following didn't unfollow");
    await follow.tap();
    await vp.waitForTimeout(600);
    if ((await text()) !== "Following") fail("tapping Follow didn't follow again");
    await vp.getByRole("button", { name: /^Connect/ }).filter({ visible: true }).first().tap();
    await vp.getByRole("dialog", { name: "Connect" }).waitFor();
    await vp.keyboard.press("Escape");
    await vp.getByRole("dialog", { name: "Connect" }).waitFor({ state: "detached" });
    await vp.getByRole("button", { name: "Share profile" }).filter({ visible: true }).first().tap();
    await vp.getByRole("dialog", { name: "Share profile" }).waitFor();
    await vp.keyboard.press("Escape");
    await vp.getByRole("dialog", { name: "Share profile" }).waitFor({ state: "detached" });

    await go(vp, `/${handle(marcus)}`);
    await vp.getByRole("tab", { name: "Reposts" }).filter({ visible: true }).tap();
    await vp.getByText("Mexico City Bars", { exact: true }).filter({ visible: true }).first().waitFor();
    for (const t of ["Hidden private", "Hidden draft", "Hidden blocked"]) if (await vp.getByText(t).count()) fail(`"${t}" shows in Reposts`);
    await vp.screenshot({ path: `${SHOTS}/extras/phone-visitor-reposts.png` });
    await vp.getByText("Mexico City Bars", { exact: true }).filter({ visible: true }).first().tap();
    await vp.waitForURL((u) => u.pathname === BARS_URL, { timeout: 10000 });
    await vp.getByText("That's all of @" + handle(marcus) + "'s Reposts").waitFor({ state: "attached", timeout: 10000 });
  } catch (e) {
    fail(e.message.split("\n")[0]);
  }
  await vc.close();
  write(`delete from public.blocks where blocker_id = '${me}' and blocked_id = '${dee}'`);
  // The repost notices these made (the inserts above skip the app's rules), so no one's inbox shows them.
  write(`delete from public.notifications where stack_id in ('${hidden.join("','")}')`);
  write(`delete from public.stacks where id in ('${hidden.join("','")}')`);
}
// Phone check (Javonie, Dec 15), on an iPhone 15 profile with touch taps and motion on: the bucket row swipes
// sideways on its own, the sun/moon switch flips the look, ticking an item marks it done (and back), and Hide/Show
// sticks across a reload and a trip to home and back. Pictures: extras/phone-*.png.
if (process.env.LOOK === "plain") {
  const iphone = await browser.newContext({ ...devices["iPhone 15"], reducedMotion: "no-preference" });
  await iphone.addCookies([sessionCookie(me)]);
  const ph = await iphone.newPage();
  watch(ph, "iPhone");
  const fail = (m) => barProblems.push(`phone: ${m}`);
  try {
    await go(ph, "/");
    const row = ph.getByRole("list", { name: "Your buckets" });
    await row.waitFor();
    const fit = await row.evaluate((el) => ({ over: el.scrollWidth > el.clientWidth, page: document.documentElement.scrollWidth > innerWidth + 1, snap: getComputedStyle(el).overflowX }));
    if (fit.page) fail("home scrolls sideways");
    if (fit.over && fit.snap !== "auto" && fit.snap !== "scroll") fail(`bucket row cannot scroll (overflow-x ${fit.snap})`);
    await ph.screenshot({ path: `${SHOTS}/extras/phone-home.png` });
    const start = await ph.evaluate(() => document.documentElement.dataset.scheme);
    const other = start === "dark" ? "light" : "dark";
    await ph.getByRole("button", { name: `Switch to ${other}` }).tap();
    await ph.waitForTimeout(700);
    if ((await ph.evaluate(() => document.documentElement.dataset.scheme)) !== other) fail("switch tap did not flip the look");
    await ph.screenshot({ path: `${SHOTS}/extras/phone-home-switched.png` });
    await ph.reload();
    if ((await ph.evaluate(() => document.documentElement.dataset.scheme)) !== other) fail("switched look not kept after a reload");
    await ph.getByRole("button", { name: `Switch to ${start}` }).tap();
    await ph.waitForTimeout(700);
    if ((await ph.evaluate(() => document.documentElement.dataset.scheme)) !== start) fail("switch tap did not flip back");

    await row.locator("a").filter({ hasText: /done/ }).first().tap();
    await ph.waitForURL(/\/buckets\//);
    const doneCount = async () => Number((await ph.locator("#done-label").innerText()).match(/(\d+)/)[1]);
    const before = await doneCount();
    const tick = ph.getByRole("button", { name: /^Done: / }).and(ph.locator(":not([aria-pressed=true])")).first();
    const name = (await tick.getAttribute("aria-label")).replace(/^Done: /, "");
    await tick.tap();
    await ph.waitForFunction((n) => Number(document.querySelector("#done-label")?.textContent.match(/(\d+)/)[1]) === n, before + 1);
    await ph.reload();
    await ph.locator("#done-label").waitFor();
    if ((await doneCount()) !== before + 1) fail("ticked item not saved");
    await ph.screenshot({ path: `${SHOTS}/extras/phone-bucket-ticked.png`, fullPage: true });
    await ph.getByRole("button", { name: `Done: ${name}` }).tap();
    await ph.waitForFunction((n) => Number(document.querySelector("#done-label")?.textContent.match(/(\d+)/)[1]) === n, before);

    await ph.getByRole("button", { name: "Hide" }).tap();
    if (await ph.locator("#done-list").isVisible()) fail("Hide left the done list showing");
    await ph.reload();
    await ph.getByRole("button", { name: "Show" }).waitFor();
    if (await ph.locator("#done-list").isVisible()) fail("Hide not kept after a reload");
    const bucketUrl = ph.url();
    await go(ph, "/");
    await ph.goto(bucketUrl, { waitUntil: "networkidle" });
    await ph.getByRole("button", { name: "Show" }).waitFor();
    if (await ph.locator("#done-list").isVisible()) fail("Hide not kept after going home and back");
    await ph.screenshot({ path: `${SHOTS}/extras/phone-bucket-hidden.png`, fullPage: true });
    await ph.getByRole("button", { name: "Show" }).tap();
    await ph.locator("#done-list").waitFor();
    await ph.reload();
    await ph.locator("#done-list").waitFor();
    await ph.getByRole("button", { name: "Hide" }).waitFor();
  } catch (e) {
    fail(e.message.split("\n")[0]);
  } finally {
    await iphone.close();
  }
}
// The editor's toolbar (pack 08, plan PR 14) at 320, 375 and 390px: every tool, Undo and Done whole on one row, no
// sideways scrolling, the original's short labels (Javonie, Dec 15: Sec, Order). Pictures: extras/toolbar-<width>.png.
if (process.env.LOOK === "plain") {
  for (const width of [320, 375, 390]) {
    const c = await browser.newContext({ ...phone, viewport: { width, height: 760 } });
    await c.addCookies([sessionCookie(me)]);
    const pg = await c.newPage();
    watch(pg, `toolbar ${width}`);
    try {
      await go(pg, "/new");
      await pg.getByText("Empty line \u2014 tap to write").first().click();
      await pg.keyboard.type("Licorería Limantour");
      const bar = pg.getByRole("toolbar", { name: "Format" });
      await bar.waitFor();
      const got = await bar.evaluate((row) => {
        const box = row.parentElement.getBoundingClientRect();
        const parts = [...row.querySelectorAll("button"), row.parentElement.querySelector('[aria-label="Done editing"]')];
        const out = parts.filter((b) => { const r = b.getBoundingClientRect(); return r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.width < 12; }).map((b) => b.getAttribute("aria-label") || b.textContent.trim());
        return { scrolls: row.scrollWidth > row.clientWidth + 1, out, page: document.documentElement.scrollWidth > innerWidth + 1, text: row.innerText.replace(/\s+/g, " ") };
      });
      if (got.scrolls) barProblems.push(`toolbar ${width}: the tools scroll sideways`);
      if (got.out.length) barProblems.push(`toolbar ${width}: cut off: ${got.out.join(", ")}`);
      if (got.page) barProblems.push(`toolbar ${width}: the page scrolls sideways`);
      for (const word of ["Sec", "Order", "Link", "Date", "Tags"]) if (!got.text.includes(word)) barProblems.push(`toolbar ${width}: no "${word}" label`);
      // No item count after "1/2 · Build" in plain (Javonie, Dec 15).
      const stepShown = await pg.evaluate(() => document.querySelector("header")?.innerText ?? "");
      if (/Build · \d+ items?/.test(stepShown)) barProblems.push(`toolbar ${width}: the item count still shows`);
      if (!(await pg.getByText("1/2 · Build").first().isVisible())) barProblems.push(`toolbar ${width}: no "1/2 · Build"`);
      await pg.screenshot({ path: `${SHOTS}/extras/toolbar-${width}.png`, clip: { x: 0, y: 0, width, height: 260 } });
    } catch (e) {
      barProblems.push(`toolbar ${width}: ${e.message.split("\n")[0]}`);
    } finally {
      await c.close();
    }
  }
}
// The plain profile's pills with each private tile open, at 320, 375 and 390px (Javonie, Dec 15): every pill whole
// and inside the page's margins, the hint ("N to do", "Not published", "Only you") inside the page and clear of the
// pills (it may move below them), and no sideways scrolling. Pictures in <SHOTS>/extras/tabs-<width>-<view>.png.
if (process.env.LOOK === "plain") {
  const views = { buckets: "/profile?tab=buckets", saved: "/profile?tab=saved", drafts: "/profile?tab=drafts", private: "/profile?list=private" };
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [view, path] of Object.entries(views)) {
      try {
        await go(page, path);
        const tabs = page.locator('[role="tablist"][class*="plTabs"]');
        await tabs.locator('[role="tab"][aria-selected="true"]').waitFor();
        const m = await tabs.evaluate((el) => {
          const wrap = el.parentElement;
          const pills = [...el.querySelectorAll('[role="tab"]')].map((t) => ({ text: t.textContent, r: t.getBoundingClientRect(), clipped: t.scrollWidth > t.clientWidth + 0.5 }));
          const hint = wrap.querySelector('[class*="plTabsHint"]');
          const h = hint?.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return {
            pills: pills.map((p) => ({ text: p.text, left: p.r.left, right: p.r.right, top: p.r.top, bottom: p.r.bottom, clipped: p.clipped })),
            box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
            hint: h ? { text: hint.textContent, left: h.left, right: h.right, top: h.top, bottom: h.bottom, clipped: hint.scrollWidth > hint.clientWidth + 0.5 } : null,
            pageWidth: document.documentElement.scrollWidth,
            vw: window.innerWidth,
          };
        });
        const where = `tabs ${width}px ${view}`;
        const n = (x) => Math.round(x * 10) / 10;
        if (m.pageWidth > m.vw) barProblems.push(`${where}: page scrolls sideways (${m.pageWidth} > ${m.vw})`);
        if (Math.abs(m.box.bottom - m.box.top - 38) > 1) barProblems.push(`${where}: pill bar is ${n(m.box.bottom - m.box.top)}px tall, not 38`);
        if (m.box.left < 19.5 || m.box.right > m.vw - 19.5) barProblems.push(`${where}: pills run ${n(m.box.left)}–${n(m.box.right)}, outside the 20px margins`);
        for (const p of m.pills) {
          if (p.clipped) barProblems.push(`${where}: "${p.text}" is clipped`);
          if (p.left < m.box.left - 0.5 || p.right > m.box.right + 0.5) barProblems.push(`${where}: "${p.text}" sticks out of the pill bar`);
          if (Math.abs(p.top - m.pills[0].top) > 0.5) barProblems.push(`${where}: "${p.text}" wrapped to another line`);
        }
        if (view !== "saved" && !m.hint) barProblems.push(`${where}: no hint`);
        // The tiles for each view (pack 15–17, plan PR 12): buckets with their share done and a bar, drafts with
        // "Continue editing →", private Stacks with the 🔒 Private badge.
        const tileMark = { buckets: '[class*="plTileBar"]', drafts: 'text="Continue editing →"', private: '[data-kind="private"]' }[view];
        if (tileMark && !(await page.locator(tileMark).first().isVisible())) barProblems.push(`${where}: the ${view} tiles miss ${tileMark}`);
        // Pills that open a menu show ▾ (Javonie, Dec 15), and so does Connect.
        if ((view === "drafts" || view === "private") && !(await tabs.locator('[role="tab"][aria-selected="true"] svg').count())) barProblems.push(`${where}: the selected pill has no ▾`);
        if (!(await page.getByRole("button", { name: "Connect" }).locator("svg").count())) barProblems.push(`${where}: Connect has no ▾`);
        if (m.hint) {
          if (m.hint.clipped || m.hint.left < 19.5 || m.hint.right > m.vw - 19.5) barProblems.push(`${where}: hint "${m.hint.text}" at ${n(m.hint.left)}–${n(m.hint.right)} is clipped or outside the margins`);
          const overlaps = m.hint.left < m.box.right && m.hint.right > m.box.left && m.hint.top < m.box.bottom && m.hint.bottom > m.box.top;
          if (overlaps) barProblems.push(`${where}: hint "${m.hint.text}" overlaps the pills`);
          // At 375 and 390 the hint sits on the pills' line, as in the pack (Javonie, Dec 15).
          if (width >= 375 && (m.hint.top >= m.box.bottom || m.hint.bottom <= m.box.top)) barProblems.push(`${where}: hint "${m.hint.text}" isn't on the pills' line`);
        }
        await page.screenshot({ path: `${SHOTS}/extras/tabs-${width}-${view}.png` });
      } catch (e) {
        barProblems.push(`tabs ${width}px ${view}: ${e.message.split("\n")[0]}`);
      }
    }
  }
  // Search (Javonie, Dec 15): with 7+ Stacks, a magnifier on the pills' row, inside the margins and clear of the pills;
  // the search bar stays hidden until it's tapped, then opens focused and filters. Pictures: extras/search-<width>.png.
  const extra = [1, 2, 3, 4, 5].map((i) => stack(me, { title: `Search test ${i}`, emoji: "☕", ago: 900 + i, sections: [{ label: null, lines: [pick(`Spot ${i}`, "")] }] }));
  try {
    for (const width of [320, 375, 390]) {
      const where = `search ${width}px`;
      try {
        await page.setViewportSize({ width, height: 844 });
        await go(page, "/profile");
        const button = page.getByRole("button", { name: "Search", exact: true });
        await button.waitFor();
        if (await page.locator("[data-profile-search] input").isVisible()) barProblems.push(`${where}: the search bar shows before the magnifier is tapped`);
        const m = await button.evaluate((b) => {
          const pills = document.querySelector('[role="tablist"][class*="plTabs"]').getBoundingClientRect();
          const r = b.getBoundingClientRect();
          return { pills: { left: pills.left, right: pills.right, top: pills.top, bottom: pills.bottom }, b: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, page: document.documentElement.scrollWidth, vw: innerWidth };
        });
        if (m.b.right > m.vw - 19.5 || m.b.left < 19.5) barProblems.push(`${where}: magnifier outside the margins`);
        if (m.b.left < m.pills.right && m.b.top < m.pills.bottom && m.b.bottom > m.pills.top) barProblems.push(`${where}: magnifier overlaps the pills`);
        if (m.page > m.vw) barProblems.push(`${where}: page scrolls sideways`);
        await button.click();
        const input = page.locator("[data-profile-search] input");
        await input.waitFor({ state: "visible" });
        if (!(await input.evaluate((el) => el === document.activeElement))) barProblems.push(`${where}: the search bar isn't focused when it opens`);
        await input.fill("Search test 3");
        await page.waitForTimeout(200);
        const tiles = await page.locator('[class*="gridCard"]:visible').count();
        if (tiles !== 1) barProblems.push(`${where}: search shows ${tiles} tiles, expected 1`);
        await page.screenshot({ path: `${SHOTS}/extras/search-${width}.png` });
        await input.fill("");
        await button.click();
        if (await input.isVisible()) barProblems.push(`${where}: tapping the magnifier again doesn't close an empty search`);
      } catch (e) {
        barProblems.push(`${where}: ${e.message.split("\n")[0]}`);
      }
    }
  } finally {
    write(`delete from public.stacks where id in (${extra.map((id) => `'${id}'`).join(",")})`);
  }
  await page.setViewportSize({ width: phone.viewport.width, height: phone.viewport.height });
}
// Plan step 19 sweep (screens without a pack picture): pictures only, in extras/sweep-*.png, plus a check that each
// opens. The visitor's ⋯ menu and Block sheet, your profile's Share sheet, a Stack's visibility sheet, toasts, a
// missing profile and Stack, and the empty states of someone new (Following feed, inbox, Saved, Buckets, Reposts).
if (process.env.LOOK === "plain") {
  const shot = (pg, name) => pg.screenshot({ path: `${SHOTS}/extras/sweep-${name}.png` });
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      barProblems.push(`sweep ${name}: ${e.message.split("\n")[0]}`);
    }
  };
  await step("visitor-menu", async () => {
    await go(page, `/${renHandle}`);
    await page.getByRole("button", { name: "More options" }).filter({ visible: true }).first().click();
    await page.getByRole("dialog", { name: "More options" }).waitFor();
    await shot(page, "visitor-menu");
    await page.getByRole("dialog", { name: "More options" }).getByRole("button", { name: /Block/ }).click();
    await page.getByRole("alertdialog").first().waitFor();
    await page.waitForTimeout(400);
    await shot(page, "block-sheet");
    await page.keyboard.press("Escape");
  });
  await step("profile-share", async () => {
    await go(page, "/profile");
    await page.getByRole("button", { name: /^Share/ }).filter({ visible: true }).first().click();
    await page.getByRole("dialog").first().waitFor();
    await page.waitForTimeout(400);
    await shot(page, "profile-share");
    await page.keyboard.press("Escape");
  });
  await step("toast", async () => {
    // The toast after saving picks with Select (stack-page pack 04); Undo puts the buckets back as they were.
    await go(page, BARS_URL);
    await page.getByRole("button", { name: "Select", exact: true }).click();
    // Select starts with the saved picks ticked: clear them, then tick the first pick.
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByRole("button", { name: "Select none" }).click();
    await page.locator("main article [data-pick]").first().click();
    await page.getByRole("button", { name: "Save 1 to bucket…" }).click();
    const sheet = page.getByRole("dialog").first();
    await sheet.getByRole("checkbox", { name: /Tokyo eats/ }).click();
    await sheet.getByRole("button", { name: "Save to bucket" }).click();
    const toastEl = page.getByRole("status").filter({ hasText: /Saved/ }).first();
    await toastEl.waitFor();
    const tr = await toastEl.evaluate((el) => ({ r: parseFloat(getComputedStyle(el).borderTopLeftRadius), h: el.getBoundingClientRect().height }));
    if (tr.r < 20 || tr.h < 44) barProblems.push(`sweep toast: not a round pill 44+ tall ${JSON.stringify(tr)}`);
    await shot(page, "toast");
    // Back as it was.
    await toastEl.getByRole("button", { name: "Undo" }).click();
    await page.waitForTimeout(600);
  });
  // Links are blue in the plain look (Javonie, Dec 15: pink clashed with the dates), not the pink.
  await step("blue-links", async () => {
    await go(page, BARS_URL);
    const c = await page.evaluate(() => {
      const probe = (v) => {
        const d = document.createElement("i");
        d.style.color = v;
        document.body.append(d);
        const out = getComputedStyle(d).color;
        d.remove();
        return out;
      };
      return { link: probe("var(--link)"), blue: probe("var(--c-link)"), pink: probe("var(--c-pink)") };
    });
    if (c.link !== c.blue || c.link === c.pink) barProblems.push(`sweep links: --link is ${c.link}, want the blue ${c.blue}`);
  });
  await step("not-found", async () => {
    await page.goto(look(`/nobody-here-${Date.now()}`));
    await page.waitForTimeout(800);
    if ((await page.evaluate(() => document.documentElement.dataset.look)) !== "plain") barProblems.push("sweep not-found: the 404 page isn't in the plain look");
    await shot(page, "profile-not-found");
    await page.goto(look(`/${renHandle}/no-such-stack`));
    await page.waitForTimeout(800);
    await shot(page, "stack-not-found");
  });
  const nc = await browser.newContext({ viewport: page.viewportSize(), deviceScaleFactor: 2 });
  await nc.addInitScript(([l, sc]) => {
    try {
      localStorage.setItem("stack-look", l);
      localStorage.setItem("stack-scheme", sc);
    } catch {}
  }, [process.env.LOOK, process.env.SCHEME || "light"]);
  await nc.addCookies([sessionCookie(dee)]);
  const np = await nc.newPage();
  watch(np, "new person");
  await step("empty-following", async () => {
    await go(np, "/");
    await np.getByRole("tab", { name: "Following" }).filter({ visible: true }).first().click();
    await np.waitForTimeout(800);
    await shot(np, "empty-following");
  });
  for (const [name, path] of [["empty-inbox", "/notifications"], ["empty-saved", "/profile?tab=saved"], ["empty-buckets", "/profile?tab=buckets"], ["empty-reposts", "/profile?tab=reposts"], ["empty-profile", "/profile"]]) {
    await step(name, async () => {
      await go(np, path);
      await np.waitForTimeout(700);
      await shot(np, name);
    });
  }
  await nc.close();
}
// Bucket tools PR A (bucket tools pack § 1, 2, 9, 11; pictures 02 and plain-look pack 24), in every look, at the end of
// the run because it changes the test buckets: tapping a row opens the item sheet (not the Stack), the check marks
// done without opening it, Open goes to the Stack, Edit changes the bucket's copy only, Delete hides the item with a
// 5-second Undo (Undo brings it back; otherwise it's removed), Move puts it in another bucket, and saving a saved pick
// into a second bucket keeps it in both. Pictures: extras/bucket-item-sheet.png, bucket-item-edit.png,
// bucket-undo.png, bucket-move.png, bucket-save-multi.png.
{
  let at = "start";
  const fail = (m) => barProblems.push(`bucket tools: ${m}`);
  try {
    const MX = bucket("Mexico City trip"), TK = bucket("Tokyo eats");
    const bucketUrl = `/${meHandle}/buckets/${mxSlug}`;
    const rowOf = (h) => page.locator("[data-bucket-item]", { hasText: h }).first();
    const sheet = page.locator("[data-bucket-item-sheet]");
    const todoIds = JSON.parse(sql(`select json_agg(id order by position) from public.bucket_items where bucket_id = '${MX}' and done_at is null`));
    const headOf = (id) => sql(`select copy->>'heading' from public.bucket_items where id = '${id}'`);
    const [first, second, third] = todoIds;
    const h1 = headOf(first), h2 = headOf(second), h3 = headOf(third);
    await go(page, bucketUrl);
    at = "header";
    // The header says who can open it (Javonie, Dec 15): anyone with the link; "Only you" is Unsorted's.
    if (process.env.LOOK === "plain") {
      const info = await page.locator('[class*="plInfo"]').first().innerText();
      if (!/^🔗 Anyone with the link · /.test(info)) fail(`header says "${info}"`);
      // Share sits beside ⋯ (Javonie, Dec 15).
      const [sh, more] = [await page.getByRole("button", { name: "Share" }).boundingBox(), await page.getByRole("button", { name: "Bucket menu", exact: true }).first().boundingBox()];
      if (!sh || !more || sh.x + sh.width > more.x || Math.abs(sh.y - more.y) > 2) fail(`Share isn't beside ⋯ (${JSON.stringify([sh, more])})`);
    }
    at = "The check";
    // The check: done without the sheet, then back.
    await rowOf(h1).getByRole("button", { name: `Done: ${h1}` }).click();
    await page.waitForTimeout(400);
    if (await sheet.count()) fail("the check opened the item sheet");
    if (!sql(`select done_at from public.bucket_items where id = '${first}'`)) fail("the check did not mark it done");
    await rowOf(h1).getByRole("button", { name: `Done: ${h1}` }).click();
    await page.waitForTimeout(400);
    at = "The row";
    // The row: the sheet, on the same page.
    await rowOf(h1).locator("button[aria-haspopup=dialog]").click();
    await sheet.waitFor();
    if (!page.url().includes("/buckets/")) fail(`tapping the row left the bucket (${page.url()})`);
    const fromText = (await sheet.innerText()).replace(/\s+/g, " ");
    if (!/From Mexico City Bars/i.test(fromText)) fail(`From card says "${fromText}"`);
    for (const a of ["Mark done", "Edit", "Move", "Delete"]) if (!(await sheet.getByRole("button", { name: a }).count())) fail(`no ${a} in the sheet`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-item-sheet.png` });
    at = "Edit";
    // Edit: the copy changes, the Stack doesn't.
    const stackBefore = sql(`select sections::text from public.stacks where id = '${BARS}'`);
    await sheet.getByRole("button", { name: "Edit" }).click();
    await sheet.getByLabel("Heading").fill("Edited heading");
    await sheet.getByLabel("Note").fill("A note of my own");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-item-edit.png` });
    await sheet.getByRole("button", { name: "Save" }).click();
    await sheet.getByRole("heading", { name: "Edited heading" }).waitFor();
    if (headOf(first) !== "Edited heading") fail(`edit saved "${headOf(first)}"`);
    if (sql(`select sections::text from public.stacks where id = '${BARS}'`) !== stackBefore) fail("edit changed the Stack");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    if (!(await rowOf("Edited heading").innerText()).includes("A note of my own")) fail("the row does not show the edited note");
    at = "Open goes";
    // Open goes to the Stack.
    await rowOf("Edited heading").locator("button[aria-haspopup=dialog]").click();
    await sheet.getByRole("link", { name: "Open" }).click();
    await page.waitForURL((u) => u.pathname === `/${renHandle}/${slug(BARS)}`, { timeout: 10000 }).catch(() => fail(`Open went to ${page.url()}`));
    at = "Delete";
    // Delete with Undo.
    await go(page, bucketUrl);
    await rowOf(h2).locator("button[aria-haspopup=dialog]").click();
    await sheet.getByRole("button", { name: "Delete" }).click();
    const undo = page.getByRole("button", { name: "Undo" });
    await undo.waitFor();
    if (await rowOf(h2).count()) fail("Delete left the row showing");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-undo.png` });
    await undo.click();
    await rowOf(h2).waitFor();
    await page.waitForTimeout(5600);
    if (sql(`select count(*) from public.bucket_items where id = '${second}'`) !== "1") fail("Undo did not keep the item");
    await rowOf(h2).locator("button[aria-haspopup=dialog]").click();
    await sheet.getByRole("button", { name: "Delete" }).click();
    await page.waitForTimeout(5600);
    if (sql(`select count(*) from public.bucket_items where id = '${second}'`) !== "0") fail("Delete did not remove the item after 5 s");
    at = "Move to";
    // Move to Tokyo eats.
    await rowOf(h3).locator("button[aria-haspopup=dialog]").click();
    await sheet.getByRole("button", { name: "Move" }).click();
    const move = page.getByRole("dialog", { name: "Move to a bucket" });
    await move.waitFor();
    if (await move.getByRole("checkbox", { name: /Mexico City trip/ }).count()) fail("Move lists the bucket the item is in");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-move.png` });
    await move.getByRole("checkbox", { name: /Tokyo eats/ }).click();
    await page.getByText("Moved to Tokyo eats").waitFor();
    if (await rowOf(h3).count()) fail("the moved item still shows");
    if (sql(`select bucket_id from public.bucket_items where id = '${third}'`) !== TK) fail("Move did not put it in Tokyo eats");
    at = "A saved pick";
    // A saved pick into a second bucket (plain: the pick's bookmark).
    if (process.env.LOOK === "plain") {
      await go(page, BARS_URL);
      const saved = page.getByRole("button", { name: /: in your bucket list$/ }).filter({ visible: true }).first();
      await saved.click();
      // The pick's sheet is titled with its name (stack-page pack § 5).
      const save = page.getByRole("dialog").filter({ hasText: "Pick one or more buckets" });
      await save.waitFor();
      await save.getByRole("checkbox", { name: /Tokyo eats/ }).click();
      await save.getByRole("checkbox", { name: /Tokyo eats/, checked: true }).waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/extras/bucket-save-multi.png` });
      const n = await save.getByRole("checkbox", { checked: true }).count();
      if (n < 2) fail(`the save sheet ticks ${n} bucket(s), not 2`);
      await save.getByRole("button", { name: "Done" }).click();
      // Tokyo eats now holds two picks from Mexico City Bars: the one moved above and the one saved here.
      const inTokyo = sql(`select count(*) from public.bucket_items where bucket_id = '${TK}' and stack_id = '${BARS}'`);
      if (inTokyo !== "2") fail(`Tokyo eats has ${inTokyo} pick(s) from Mexico City Bars, not 2`);
      const multi = sql(`select count(*) from (select pick_id from public.bucket_items where owner_id = '${me}' and pick_id is not null group by pick_id having count(*) > 1) x`);
      if (multi !== "1") fail(`${multi} pick(s) are in two buckets, not 1`);
    }
  } catch (e) {
    fail(`${at}: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-tools-failed.png` }).catch(() => {});
  }
}
// Bucket tools PR B (pack § 3–6; pictures 01, 03, 04, 05), in every look, after PR A's checks: the bar (Reorder ·
// Select · ＋ Add), Add with Return (three lines; an empty Return closes and saves nothing; a typed item has no From
// card), Select (Delete 2 with Undo, Move 2, Mark done), and Reorder by dragging (saved after a reload; done items
// stay below). Pictures: extras/bucket-bar.png, bucket-add.png, bucket-select.png, bucket-reorder.png.
{
  let at = "start";
  const fail = (m) => barProblems.push(`bucket bar: ${m}`);
  try {
    const MX = bucket("Mexico City trip"), TK = bucket("Tokyo eats");
    const bucketUrl = `/${meHandle}/buckets/${mxSlug}`;
    const bar = page.locator("[data-bucket-bar]");
    const rowOf = (h) => page.locator("[data-bucket-item]", { hasText: h }).first();
    const todoHeads = () => page.locator('ul[class*="card"]').first().locator("[data-bucket-item] [class*='rowHead']").allInnerTexts();
    await go(page, bucketUrl);
    at = "bar";
    for (const n of ["Reorder", "Select", "Add"]) if (!(await bar.getByRole("button", { name: n }).count())) fail(`no ${n} on the bar`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-bar.png` });
    at = "add";
    await bar.getByRole("button", { name: "Add" }).click();
    const line = page.getByLabel("New item");
    await line.waitFor();
    if (await bar.count()) fail("the bar shows while adding");
    const noteField = page.locator("[data-bucket-add]").getByLabel("Note");
    await line.fill("Lucha libre at Arena México");
    await noteField.fill("Friday night, buy tickets at the door");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-add.png` });
    for (const h of ["Lucha libre at Arena México", "Buy mezcal to bring home", "Churros at El Moro"]) {
      await line.fill(h);
      // Return in the heading goes to the note; Return in the note adds it and opens the next line (Javonie, Dec 15).
      await line.press("Enter");
      if (!(await noteField.evaluate((el) => el === document.activeElement))) fail("Return in the heading didn't move to the note");
      if (h.startsWith("Lucha")) await noteField.fill("Friday night, buy tickets at the door");
      await noteField.press("Enter");
      await rowOf(h).waitFor();
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "New item");
    }
    await line.press("Enter");
    await line.waitFor({ state: "detached" });
    // Done (Javonie, Dec 15) adds a typed line and closes.
    await bar.getByRole("button", { name: "Add" }).click();
    await line.fill("Tacos al pastor");
    await page.locator("[data-bucket-add]").getByRole("button", { name: "Done" }).click();
    await line.waitFor({ state: "detached" });
    await rowOf("Tacos al pastor").waitFor();
    await rowOf("Tacos al pastor").locator("button[aria-haspopup=dialog]").click();
    await page.locator("[data-bucket-item-sheet]").getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Undo" }).waitFor();
    await page.waitForTimeout(5600);
    await bar.waitFor();
    const notes = sql(`select string_agg(copy->>'heading', '|' order by position) from public.bucket_items where bucket_id = '${MX}' and kind = 'note'`);
    if (notes !== "Lucha libre at Arena México|Buy mezcal to bring home|Churros at El Moro") fail(`notes saved: ${notes}`);
    const lucha = sql(`select copy->>'note' from public.bucket_items where bucket_id = '${MX}' and copy->>'heading' = 'Lucha libre at Arena México'`);
    if (lucha !== "Friday night, buy tickets at the door") fail(`the Add line's note saved as "${lucha}"`);
    if (!(await rowOf("Lucha libre").innerText()).includes("Friday night")) fail("the row doesn't show the note");
    const firstThree = (await todoHeads()).slice(0, 3).join("|");
    if (firstThree !== notes) fail(`To do starts ${firstThree}`);
    await page.reload({ waitUntil: "networkidle" });
    if ((await todoHeads()).slice(0, 3).join("|") !== notes) fail("the typed items' order changed after a reload");
    at = "typed item sheet";
    await rowOf("Churros at El Moro").locator("button[aria-haspopup=dialog]").click();
    const sheet = page.locator("[data-bucket-item-sheet]");
    await sheet.waitFor();
    if (/From/i.test(await sheet.innerText())) fail("a typed item's sheet has a From card");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    at = "select";
    await bar.getByRole("button", { name: "Select" }).click();
    await page.getByText("0 selected").waitFor();
    if (!(await bar.getByRole("button", { name: "Move to…" }).isDisabled())) fail("Move to… is on with nothing selected");
    await rowOf("Lucha libre").locator("button[aria-haspopup=dialog]").click();
    await rowOf("Buy mezcal").getByRole("button", { name: /^Select: / }).click();
    await page.getByText("2 selected").waitFor();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-select.png` });
    await bar.getByRole("button", { name: "Delete 2" }).click();
    await page.getByText("Removed 2").waitFor();
    if (await rowOf("Lucha libre").count()) fail("Delete 2 left a row");
    await page.getByRole("button", { name: "Undo" }).click();
    await rowOf("Lucha libre").waitFor();
    await rowOf("Buy mezcal").waitFor();
    await bar.getByRole("button", { name: "Select" }).click();
    await rowOf("Lucha libre").locator("button[aria-haspopup=dialog]").click();
    await rowOf("Buy mezcal").locator("button[aria-haspopup=dialog]").click();
    await bar.getByRole("button", { name: "Move to…" }).click();
    const move = page.getByRole("dialog", { name: "Move to a bucket" });
    await move.getByRole("checkbox", { name: /Tokyo eats/ }).click();
    await page.getByText("Moved 2 to Tokyo eats").waitFor();
    const inTk = sql(`select count(*) from public.bucket_items where bucket_id = '${TK}' and kind = 'note' and done_at is null`);
    if (inTk !== "2") fail(`${inTk} typed items in Tokyo eats, not 2`);
    if (await bar.getByRole("button", { name: "Reorder" }).count() !== 1) fail("Move did not leave Select");
    await bar.getByRole("button", { name: "Select" }).click();
    await rowOf("Churros").locator("button[aria-haspopup=dialog]").click();
    await bar.getByRole("button", { name: "Mark done" }).click();
    await page.waitForTimeout(600);
    if (!sql(`select done_at from public.bucket_items where bucket_id = '${MX}' and copy->>'heading' = 'Churros at El Moro'`)) fail("Mark done did not mark it");
    at = "reorder";
    const before = await todoHeads();
    if (before.length < 2) throw new Error(`only ${before.length} to do`);
    await bar.getByRole("button", { name: "Reorder" }).click();
    await page.getByText("Drag to reorder").waitFor();
    const last = await rowOf(before.at(-1)).boundingBox();
    const first = await rowOf(before[0]).boundingBox();
    await page.mouse.move(last.x + 120, last.y + last.height / 2);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(last.x + 120, last.y + last.height / 2 - ((last.y - first.y + 10) * k) / 8);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-reorder.png` });
    await page.mouse.up();
    await page.waitForTimeout(800);
    await bar.getByRole("button", { name: "Done" }).click();
    const want = [before.at(-1), ...before.slice(0, -1)].join("|");
    if ((await todoHeads()).join("|") !== want) fail(`after the drag: ${(await todoHeads()).join("|")}`);
    await page.reload({ waitUntil: "networkidle" });
    if ((await todoHeads()).join("|") !== want) fail(`after a reload: ${(await todoHeads()).join("|")}`);
    const doneLast = sql(`select bool_and(d.position > t.m) from public.bucket_items d, (select max(position) m from public.bucket_items where bucket_id = '${MX}' and done_at is null) t where d.bucket_id = '${MX}' and d.done_at is not null`);
    if (doneLast !== "t") fail("done items are not below to do after reordering");
  } catch (e) {
    fail(`${at}: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-bar-failed.png` }).catch(() => {});
  }
}
// Bucket tools PR C (pack § 7–8; pictures 06, 07, 08), in every look: the one-time swipe tip (Got it, remembered); swipe
// right marks done; swipe left shows Move and Delete (a tap elsewhere closes it; Delete has Undo; a full swipe deletes);
// the ⋯ menu (party: the visibility pill) with Edit bucket, the sources switch (off by default, shows the Stack under
// each pick, saved per bucket and after a reload), Share and Delete bucket, which asks first and then removes the bucket
// and its items; Unsorted's menu has only the switch. Pictures: extras/bucket-swipe.png, bucket-menu.png,
// bucket-sources.png, bucket-delete.png.
{
  let at = "start";
  const fail = (m) => barProblems.push(`bucket swipe/menu: ${m}`);
  try {
    const MX = bucket("Mexico City trip"),
      TK = bucket("Tokyo eats");
    const bucketUrl = `/${meHandle}/buckets/${mxSlug}`;
    const rowOf = (h) => page.locator("[data-bucket-item]", { hasText: h }).first();
    const todoHeads = () => page.locator('ul[class*="card"]').first().locator("[data-bucket-item] [class*='rowHead']").allInnerTexts();
    const drag = async (h, dx) => {
      const r = await rowOf(h).boundingBox();
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let k = 1; k <= 10; k++) {
        await page.mouse.move(x + (dx * k) / 10, y);
        await page.waitForTimeout(16);
      }
      return async () => {
        await page.mouse.up();
        await page.waitForTimeout(350);
      };
    };
    await go(page, bucketUrl);
    at = "tip";
    const tip = page.locator("[data-swipe-tip]");
    if (!(await tip.isVisible())) fail("no swipe tip on a first visit");
    else {
      if (!(await tip.getByText("Swipe right to mark done").count())) fail("the tip's words");
      await tip.getByRole("button", { name: "Got it" }).click();
      if (await tip.count()) fail("Got it didn't hide the tip");
      await page.reload({ waitUntil: "networkidle" });
      if (await page.locator("[data-swipe-tip]").count()) fail("the tip came back after Got it");
    }
    at = "swipe right";
    const before = await todoHeads();
    if (before.length < 2) throw new Error(`only ${before.length} to do`);
    const first = before[0];
    let up = await drag(first, 150);
    if (!(await page.locator("[data-swipe-back]").count())) fail("no check behind a row swiped right");
    await up();
    await page.waitForTimeout(500);
    const doneNow = sql(`select done_at is not null from public.bucket_items where bucket_id = '${MX}' and copy->>'heading' = ${q(first)}`);
    if (doneNow !== "t") fail(`swipe right didn't mark "${first}" done`);
    if ((await todoHeads()).includes(first)) fail("the item swiped done is still in To do");
    if (await page.locator("[data-bucket-item-sheet]").count()) fail("the swipe opened the item sheet");
    at = "swipe left";
    const target = (await todoHeads())[0];
    up = await drag(target, -110);
    await up();
    const actions = page.locator("[data-swipe-actions]");
    if (!(await actions.getByRole("button", { name: "Move" }).isVisible()) || !(await actions.getByRole("button", { name: "Delete" }).isVisible())) fail("swipe left didn't show Move and Delete");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-swipe.png` });
    // The tap that closes it does nothing else, wherever it lands (Javonie, Dec 15): the bar's Select, then ⋯.
    await page.locator("[data-bucket-bar]").getByRole("button", { name: "Select" }).click();
    await page.waitForTimeout(350);
    if (await actions.count()) fail("a tap on Select didn't close the swiped row");
    if ((await page.locator("[data-bucket-bar]").getAttribute("data-bucket-bar")) !== "normal") fail("the tap that closed the row also started Select");
    up = await drag(target, -110);
    await up();
    await page.getByRole("button", { name: /Bucket menu$/ }).first().click();
    await page.waitForTimeout(350);
    if (await actions.count()) fail("a tap on ⋯ didn't close the swiped row");
    if (await page.locator("[data-bucket-item-sheet], [data-bucket-menu]").count()) fail("the tap that closed the row also opened a sheet");
    up = await drag(target, -110);
    await up();
    await page.locator("[data-swipe-actions]").getByRole("button", { name: "Delete" }).click();
    await page.waitForTimeout(300);
    if ((await todoHeads()).includes(target)) fail("Delete didn't remove the row");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await page.waitForTimeout(400);
    if (!(await todoHeads()).includes(target)) fail("Undo didn't bring the row back");
    at = "full swipe";
    up = await drag(target, -360);
    await up();
    if ((await todoHeads()).includes(target)) fail("a full swipe left didn't delete");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await page.waitForTimeout(400);
    if (!(await todoHeads()).includes(target)) fail("Undo after a full swipe didn't bring it back");
    at = "menu";
    await page
      .getByRole("button", { name: /Bucket menu$/ })
      .first()
      .click();
    const menu = page.locator("[data-bucket-menu]");
    await menu.waitFor();
    for (const n of ["Edit bucket", "Show where picks came from", "Share", "Delete bucket"]) if (!(await menu.getByText(n, { exact: true }).count())) fail(`the menu has no "${n}"`);
    const sw = menu.getByRole("switch");
    if ((await sw.getAttribute("aria-checked")) !== "false") fail("sources aren't off by default");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-menu.png` });
    // Two quick taps: the second waits for the first to save, so the switch and what's saved agree (Javonie, Dec 15).
    await sw.click();
    await sw.click({ force: true, timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(800);
    const shownOn = (await sw.getAttribute("aria-checked")) === "true";
    if ((sql(`select show_sources from public.buckets where id = '${MX}'`) === "t") !== shownOn) fail("after two quick taps, the switch and the saved setting disagree");
    if (!shownOn) {
      await sw.click();
      await page.waitForTimeout(500);
    }
    if ((await sw.getAttribute("aria-checked")) !== "true") fail("the switch didn't turn on");
    if (sql(`select show_sources from public.buckets where id = '${MX}'`) !== "t") fail("the switch wasn't saved");
    if (sql(`select show_sources from public.buckets where id = '${TK}'`) !== "f") fail("the switch changed another bucket");
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    const sourceShown = async () =>
      (await page.locator("[data-bucket-item] [class*='plTag'][data-on]").filter({ visible: true }).count()) + (await page.locator("[data-bucket-item] [class*='rowMeta']").filter({ visible: true }).count());
    if (!(await sourceShown())) fail("sources on, but no Stack shows under the picks");
    await page.reload({ waitUntil: "networkidle" });
    if (!(await sourceShown())) fail("sources didn't stay on after a reload");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-sources.png` });
    await page
      .getByRole("button", { name: /Bucket menu$/ })
      .first()
      .click();
    await menu.getByRole("switch").click();
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    if (await sourceShown()) fail("sources off, but the Stack still shows");
    at = "unsorted";
    // Plain only: party's Unsorted has no ⋯ (party keeps its copy-link row; plain becomes the default look).
    if (process.env.LOOK === "plain") {
      await go(page, `/${meHandle}/buckets/unsorted`);
      await page
        .getByRole("button", { name: "Bucket menu" })
        .first()
        .click()
        .catch(() => fail("Unsorted has no ⋯ (plain)"));
      if (await menu.count()) {
        const rows = await menu.locator("button").allInnerTexts();
        if (rows.length !== 1 || !/Show where picks came from/.test(rows[0])) fail(`Unsorted's menu: ${rows.join(" | ")}`);
        await page.keyboard.press("Escape");
      }
    }
    at = "delete bucket";
    asMe(`select public.create_bucket('Delete me', '🧪', 'oklch(85% 0.1 160)')`);
    const DM = bucket("Delete me");
    add(DM, BARS, pickIds(BARS).slice(0, 2));
    await go(page, `/${meHandle}/buckets/${sql(`select slug from public.buckets where id = '${DM}'`)}`);
    await page
      .getByRole("button", { name: /Bucket menu$/ })
      .first()
      .click();
    await menu.getByText("Delete bucket", { exact: true }).click();
    await menu.getByText("Delete Delete me?").waitFor();
    if (!(await menu.getByText(/Its 2 items will be removed\. This can.t be undone\./).count())) fail("Delete's question doesn't say what goes");
    await page.screenshot({ path: `${SHOTS}/extras/bucket-delete.png` });
    await menu.getByRole("button", { name: "Delete bucket" }).click();
    await page.waitForURL(/\/profile/);
    if (sql(`select count(*) from public.buckets where id = '${DM}'`) !== "0" || sql(`select count(*) from public.bucket_items where bucket_id = '${DM}'`) !== "0") fail("the bucket or its items are still there");
  } catch (e) {
    fail(`${at}: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-swipe-failed.png` }).catch(() => {});
  }
}
// Bucket tools full set (spec "Tests"), in every look, after PR A–C's checks: a delete still waiting on Undo is removed
// when you leave the screen (Back, or a full page load); one pick in two buckets shows in both, its bookmark is filled,
// done in one leaves the other, and removing it from one leaves the other; a visitor with the link sees no bar, no ⋯,
// no swipe, and the item sheet with no actions. Picture: extras/bucket-visitor.png.
{
  let at = "start";
  const fail = (m) => barProblems.push(`bucket full set: ${m}`);
  try {
    const MX = bucket("Mexico City trip"), TK = bucket("Tokyo eats");
    const mxUrl = `/${meHandle}/buckets/${mxSlug}`;
    const tkUrl = `/${meHandle}/buckets/${sql(`select slug from public.buckets where id = '${TK}'`)}`;
    const rowId = (id) => page.locator(`[data-bucket-item="${id}"]`);
    const sheet = page.locator("[data-bucket-item-sheet]");
    const headOf = (id) => sql(`select copy->>'heading' from public.bucket_items where id = '${id}'`);
    const deleteFromSheet = async (id) => {
      await rowId(id).locator("button[aria-haspopup=dialog]").click();
      await sheet.getByRole("button", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Undo" }).first().waitFor();
    };
    // Two picks in Mexico City trip to delete and leave.
    const spare = sql(`select string_agg(p::text, ',') from (select p from unnest(array[${pickIds(BARS).map(q).join(",")}]::uuid[]) p where p not in (select pick_id from public.bucket_items where bucket_id = '${MX}' and pick_id is not null) limit 3) x`).split(",").filter(Boolean);
    if (spare.length < 3) throw new Error(`only ${spare.length} picks left to add`);
    add(MX, BARS, spare);
    // Removed within 3 s of leaving (well before the 5 s Undo would have ended on the old page).
    const gone = async (id) => {
      for (let k = 0; k < 15; k++) {
        if (sql(`select count(*) from public.bucket_items where id = '${id}'`) === "0") return true;
        await page.waitForTimeout(200);
      }
      return false;
    };
    const idOf = (b, pk) => sql(`select id from public.bucket_items where bucket_id = '${b}' and pick_id = '${pk}'`);
    // Leaving runs in a context of its own: a route on a context (the photo check's) swallows the request a page
    // sends as it goes away, which a real browser sends.
    const lc = await browser.newContext(phone);
    await lc.addCookies([sessionCookie(me)]);
    const lp = await lc.newPage();
    watch(lp, "bucket leave");
    const deleteOn = async (id) => {
      await lp.locator(`[data-bucket-item="${id}"]`).locator("button[aria-haspopup=dialog]").click();
      await lp.locator("[data-bucket-item-sheet]").getByRole("button", { name: "Delete" }).click();
      await lp.getByRole("button", { name: "Undo" }).first().waitFor();
    };
    try {
      at = "leave by Back";
      await go(lp, "/profile?tab=buckets");
      await go(lp, mxUrl);
      const a = idOf(MX, spare[0]);
      await deleteOn(a);
      await lp.getByRole("button", { name: "Back" }).first().click();
      await lp.waitForURL((u) => !u.pathname.includes(`/buckets/${mxSlug}`));
      if (!(await gone(a))) fail("a delete waiting on Undo wasn't removed after Back");
      at = "leave by loading a page";
      await go(lp, mxUrl);
      const c = idOf(MX, spare[1]);
      await deleteOn(c);
      await go(lp, "/profile");
      if (!(await gone(c))) fail("a delete waiting on Undo wasn't removed after loading another page");
    } finally {
      await lc.close();
    }
    at = "one pick in two buckets";
    const both = spare[2];
    add(TK, BARS, [both]);
    const inMx = idOf(MX, both), inTk = idOf(TK, both);
    const h = headOf(inMx);
    if (!inMx || !inTk) throw new Error("the pick isn't in both buckets");
    await go(page, tkUrl);
    if (!(await rowId(inTk).count())) fail("the pick doesn't show in Tokyo eats");
    await go(page, mxUrl);
    if (!(await rowId(inMx).count())) fail("the pick doesn't show in Mexico City trip");
    await rowId(inMx).getByRole("button", { name: `Done: ${h}` }).click();
    await page.waitForTimeout(600);
    if (sql(`select done_at is not null from public.bucket_items where id = '${inMx}'`) !== "t") fail("done didn't save");
    if (sql(`select done_at is null from public.bucket_items where id = '${inTk}'`) !== "t") fail("done in one bucket marked the other copy done");
    if (process.env.LOOK === "plain") {
      await go(page, BARS_URL);
      const mark = page.getByRole("button", { name: new RegExp(`^${h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: in your bucket list$`) }).filter({ visible: true });
      if (!(await mark.count())) fail("the pick's bookmark isn't filled");
      await go(page, mxUrl);
    }
    await deleteFromSheet(inMx);
    await page.waitForTimeout(5600);
    if (sql(`select count(*) from public.bucket_items where id = '${inMx}'`) !== "0") fail("removing from one bucket didn't remove it there");
    if (sql(`select count(*) from public.bucket_items where id = '${inTk}'`) !== "1") fail("removing from one bucket removed the other copy");
    at = "visitor";
    const vc = await browser.newContext(phone);
    await vc.addCookies([sessionCookie(renata)]);
    const vp = await vc.newPage();
    watch(vp, "bucket visitor");
    try {
      await go(vp, mxUrl);
      const first = vp.locator("[data-bucket-item]").first();
      await first.waitFor();
      if (await vp.locator("[data-bucket-bar]").count()) fail("a visitor sees the bar");
      if (await vp.getByRole("button", { name: /Bucket menu$/ }).count()) fail("a visitor sees the ⋯ menu");
      if (process.env.LOOK === "plain" && !(await vp.getByRole("button", { name: "Share" }).first().isVisible())) fail("a visitor has no Share");
      const r = await first.boundingBox();
      await vp.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await vp.mouse.down();
      for (let k = 1; k <= 8; k++) await vp.mouse.move(r.x + r.width / 2 - 15 * k, r.y + r.height / 2);
      if (await vp.locator("[data-swipe-back]").count()) fail("a visitor can swipe");
      await vp.mouse.up();
      await vp.waitForTimeout(300);
      if (await vp.locator("[data-bucket-item-sheet]").count()) await vp.keyboard.press("Escape");
      await vp.waitForTimeout(300);
      await first.locator("button[aria-haspopup=dialog]").click();
      const vs = vp.locator("[data-bucket-item-sheet]");
      await vs.waitFor();
      for (const n of ["Mark done", "Not done", "Edit", "Move", "Delete"]) if (await vs.getByRole("button", { name: n, exact: true }).count()) fail(`a visitor's item sheet has ${n}`);
      if (!(await vs.getByText("From", { exact: true }).count())) fail("a visitor's item sheet has no From card");
      await vp.waitForTimeout(300);
      await vp.screenshot({ path: `${SHOTS}/extras/bucket-visitor.png` });
    } finally {
      await vc.close();
    }
  } catch (e) {
    fail(`${at}: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${SHOTS}/extras/bucket-full-failed.png` }).catch(() => {});
  }
}
// The Stack editor's Order works like a bucket's Reorder (Javonie, Dec 15), in every look: in Order mode a press
// anywhere on a row lifts it at once (no hold) as a tilted card, the others slide aside and a dashed gap the row's size
// shows where it lands; letting go moves it. Once with a mouse, once with real touch on an iPhone 15 profile.
// Pictures: extras/editor-order.png, extras/editor-order-touch.png.
for (const how of ["mouse", "touch"]) {
  const fail = (m) => barProblems.push(`editor order (${how}): ${m}`);
  const ec = await browser.newContext(how === "touch" ? { ...devices["iPhone 15"], reducedMotion: "no-preference" } : phone);
  await ec.addCookies([sessionCookie(me)]);
  const ep = await ec.newPage();
  watch(ep, `editor order ${how}`);
  try {
    await go(ep, "/new");
    await ep.getByText("Empty line \u2014 tap to write").first().click();
    for (const [i, t] of ["Alpha", "Bravo", "Charlie"].entries()) {
      // Return goes from a pick's name to its note, and from the note to a new pick.
      if (i) for (let k = 0; k < 2; k++) await ep.keyboard.press("Enter");
      await ep.keyboard.type(t);
    }
    await ep.getByRole("button", { name: "Reorder" }).click();
    await ep.locator("[data-reorder]").waitFor();
    const heads = () => ep.locator("[data-reorder] [data-row-id]").allInnerTexts().then((xs) => xs.map((x) => x.match(/Alpha|Bravo|Charlie/)?.[0]).filter(Boolean));
    const before = await heads();
    if (before.join("|") !== "Alpha|Bravo|Charlie") throw new Error(`rows before: ${before.join("|")}`);
    // As on a bucket (Javonie, Dec 15): grip dots on every row, no arrows, "Drag to reorder" above one card.
    const look = await ep.evaluate(() => {
      const rows = [...document.querySelectorAll("[data-reorder] [data-row-id]")];
      return {
        grips: rows.filter((r) => r.querySelector('[class*="grip"] svg')).length,
        arrows: document.querySelectorAll('[data-reorder] button[aria-label^="Move "]').length,
        hint: [...document.querySelectorAll("span")].some((e) => e.textContent === "Drag to reorder" && e.getBoundingClientRect().width > 0),
        oneCard: getComputedStyle(document.querySelector("[data-reorder]")).borderTopLeftRadius === "22px",
      };
    });
    if (look.grips !== 3) fail(`${look.grips} of 3 rows have grip dots`);
    if (look.arrows) fail(`${look.arrows} arrow buttons still show`);
    if (!look.hint) fail('no "Drag to reorder"');
    if (!look.oneCard) fail("the rows aren't in one card");
    const row = (t) => ep.locator("[data-reorder] [data-row-id]", { hasText: t }).first();
    const a = await row("Alpha").boundingBox();
    const c = await row("Charlie").boundingBox();
    const x = c.x + 60, y0 = c.y + c.height / 2, y1 = a.y + 4;
    let cdp;
    const touch = (type, ty) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: ty }] });
    if (how === "touch") {
      cdp = await ec.newCDPSession(ep);
      await touch("touchStart", y0);
    } else {
      await ep.mouse.move(x, y0);
      await ep.mouse.down();
    }
    // Lifted at once: no hold.
    await ep.waitForTimeout(60);
    if (!(await ep.locator("[data-dragging]").count())) fail("the row didn't lift as soon as it was pressed");
    for (let k = 1; k <= 10; k++) {
      if (how === "touch") await touch("touchMove", y0 + ((y1 - y0) * k) / 10);
      else await ep.mouse.move(x, y0 + ((y1 - y0) * k) / 10);
      await ep.waitForTimeout(20);
    }
    await ep.waitForTimeout(250);
    const mid = await ep.evaluate(() => {
      const lifted = document.querySelector("[data-dragging]");
      const gap = document.querySelector("[data-drop-line]");
      const g = gap?.getBoundingClientRect();
      const l = lifted?.getBoundingClientRect();
      const first = [...document.querySelectorAll("[data-reorder] [data-row-id]:not([data-dragging])")][0]?.getBoundingClientRect();
      return {
        tilt: /rotate\(-1deg\)/.test(lifted?.style.transform ?? ""),
        dashed: gap ? getComputedStyle(gap).borderTopStyle : null,
        gapH: g?.height,
        rowH: lifted?.offsetHeight,
        gapAboveOthers: g && first ? g.bottom <= first.top + 1 : false,
        gapBottom: g?.bottom,
        firstTop: first?.top,
        scrolled: document.querySelector("[data-reorder]")?.closest("[class*=__scroll]")?.scrollTop ?? 0,
      };
    });
    if (!mid.tilt) fail("the lifted row isn't tilted");
    if (mid.dashed !== "dashed") fail(`no dashed gap (${mid.dashed})`);
    if (!mid.gapH || Math.abs(mid.gapH - mid.rowH) > 2) fail(`the gap isn't the row's size (${mid.gapH} vs ${mid.rowH})`);
    if (!mid.gapAboveOthers) fail(`the gap isn't at the top, above the other rows (gap bottom ${mid.gapBottom}, next row top ${mid.firstTop})`);
    await ep.screenshot({ path: `${SHOTS}/extras/editor-order${how === "touch" ? "-touch" : ""}.png` });
    if (how === "touch") await touch("touchEnd");
    else await ep.mouse.up();
    await ep.waitForTimeout(500);
    const after = await heads();
    if (after.join("|") !== "Charlie|Alpha|Bravo") fail(`after the drop: ${after.join("|")}`);
    if (await ep.locator("[data-dragging], [data-drop-line]").count()) fail("the lift or gap stayed after the drop");
  } catch (e) {
    fail(e.message.split("\n")[0]);
    await ep.screenshot({ path: `${SHOTS}/extras/editor-order-failed-${how}.png` }).catch(() => {});
  } finally {
    await ec.close();
  }
}
await browser.close();
cleanup();
const notTaken = SCREENS.filter((n) => !taken.includes(n));
const problems = [
  ...notTaken.map((n) => `missing ${n}${missed.includes(n) ? " (capture failed)" : " (never captured)"}`),
  ...missed.filter((n) => !SCREENS.includes(n) || taken.includes(n)).map((n) => `bad capture ${n}`),
  ...[...new Set(errors)].map((e) => `page error, ${e}`),
  ...exportProblems,
  ...remixProblems,
  ...barProblems,
];
console.log(`\n${taken.length} of ${SCREENS.length} screenshots in ${SHOTS}`);
if (problems.length) {
  console.log(`FAILED: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("OK: every screen taken, no page errors");
