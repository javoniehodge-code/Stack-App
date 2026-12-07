// Task 9b (docs/party-mode-build-plan.md): scrolling from Stack to Stack on a profile (PS-1 to PS-12). A Stack opened
// from a profile tab goes on into the next Stack of that tab (and up into the one before), with a divider, the address
// following, Back to the profile with the last Stack read in view, an end card, comments that hold the page, and only a
// few Stacks on the page at once. Opened any other way, or reloaded, it's the single Stack page.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (pscroll.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-scroll.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
const SHOTS = process.env.SHOTS || "";
const RUN = Date.now().toString(36);

const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);

for (const u of [APP, API, MAIL]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (!(await fetch(`${MAIL}/api/v1/info`).then((r) => r.ok).catch(() => false))) refuse("MAILPIT_URL isn't a Mailpit inbox");
console.log(`target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`);

const created = [];
const cleanup = () => {
  if (created.length) psql(`delete from auth.users where email in (${created.map((e) => `'${e}'`).join(",")})`, false);
  console.log(`cleaned up ${created.length} accounts created by this run`);
};
process.on("uncaughtException", (e) => {
  console.error(e);
  try {
    cleanup();
  } finally {
    process.exit(1);
  }
});

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
};

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}
async function signUp(page, tag) {
  const email = `pscroll.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Scroll ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`ps${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

// The owner O: S1 to S6 Public (S1 newest; S4 pinned, so the tab shows S4 S1 S2 S3 S5 S6), S3 long (15 picks with notes)
// with two comments, each with its own colour; one Private and one Invite Only; a draft. The visitor V. O3: 30 Public
// Stacks, made directly.
const ctxO = await browser.newContext(phone);
const pageO = await ctxO.newPage();
const uidO = await signUp(pageO, "o");
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
const line = (t, note = "") => `{"id":"${crypto.randomUUID()}","text":"${t}","note":"${note}","link":null,"format":"num"}`;
const PALETTE = ["oklch(86% 0.13 85)", "oklch(84% 0.12 40)", "oklch(84% 0.09 260)", "oklch(85% 0.1 160)", "oklch(85% 0.1 340)", "oklch(88% 0.12 110)"];
const COLORS = { S1: PALETTE[0], S2: PALETTE[3], S3: PALETTE[4], S4: PALETTE[2], S5: PALETTE[1], S6: PALETTE[5], H1: PALETTE[4], H2: PALETTE[0] };
const addStack = (owner, n, vis, days, picks = 2, color = COLORS[n] ?? PALETTE[0]) => {
  // A long Stack (more than 5 picks): longer names and notes, so it's well over two screens tall and its bar slides away.
  const long = picks > 5;
  const lines = Array.from({ length: picks }, (_, i) =>
    line(long ? `${n} pick ${i + 1}, a place with a longer name that wraps onto two lines` : `${n} pick ${i + 1}`, long ? "Go early, sit by the window, and order whatever the person at the counter recommends today." : ""),
  ).join(",");
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_color, theme_emoji) values ('${owner}', '${n} ${RUN}', '[{"label":null,"lines":[${lines}]}]', 'published', '${vis}', ${picks}, now() - interval '${days} days', '${color}', '🌮')`,
    false,
  );
};
for (let i = 1; i <= 6; i++) addStack(uidO, `S${i}`, "public", i, i === 3 ? 15 : 2);
addStack(uidO, "H1", "private", 1);
addStack(uidO, "H2", "unlisted", 2);
psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uidO}', '{"v":2,"title":"Draftish ${RUN}","sections":[]}', 'build')`, false);
const sidOf = (n) => sql(`select id from public.stacks where title = '${n} ${RUN}'`);
const pathOf = (n) => `/${handleO}/${sql(`select slug from public.stacks where title = '${n} ${RUN}'`)}`;
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uidO}', '${sidOf("S4")}', 1)`, false);
psql(`insert into public.comments (stack_id, author_id, body) values ('${sidOf("S3")}', '${uidO}', 'First tip ${RUN}'), ('${sidOf("S3")}', '${uidO}', 'Second tip ${RUN}')`, false);

const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uidV = await signUp(page, "v");
// V's Saved (S5 then S2, newest first: S2 saved last) and Reposts (S6, S1).
psql(`insert into public.saves (user_id, stack_id, created_at) values ('${uidV}', '${sidOf("S5")}', now() - interval '2 hours'), ('${uidV}', '${sidOf("S2")}', now() - interval '1 hour')`, false);
psql(`insert into public.reposts (user_id, stack_id, created_at) values ('${uidV}', '${sidOf("S6")}', now() - interval '2 hours'), ('${uidV}', '${sidOf("S1")}', now() - interval '1 hour')`, false);

const uidO3 = crypto.randomUUID(), handleO3 = `ps${RUN}o3`.slice(0, 30);
created.push(`pscroll.${RUN}.o3@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidO3}', 'pscroll.${RUN}.o3@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidO3}', '${handleO3}', 'Thirty') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
for (let i = 1; i <= 30; i++) addStack(uidO3, `T${String(i).padStart(2, "0")}`, "public", i, 3, PALETTE[i % 3]);

const settle = (pg, ms = 700) => pg.waitForTimeout(ms);
const path = (pg) => new URL(pg.url()).pathname;
const strip = (t) => t?.replace(` ${RUN}`, "");
// The reader's state: the Stacks on the page (titles), the dividers, the end card.
const state = (pg) =>
  pg.evaluate((run) => {
    const secs = [...document.querySelectorAll("[data-reader-stack]")];
    return {
      reading: !!document.querySelector("[data-reading]"),
      stacks: secs.map((s) => s.querySelector("h1")?.textContent?.replace(` ${run}`, "")),
      dividers: secs.map((s) => s.querySelector("[class*=pill]")?.textContent ?? null),
      end: document.querySelector("[class*=endText]")?.textContent ?? null,
      y: Math.round(window.scrollY),
      hist: history.length,
    };
  }, RUN);
// Where a Stack's title is on screen.
const titleTop = (pg, n) => pg.evaluate((t) => [...document.querySelectorAll("h1")].find((h) => h.textContent === t)?.getBoundingClientRect().top ?? null, `${n} ${RUN}`);
const section = (pg, n) => pg.locator("[data-reader-stack]", { has: pg.getByRole("heading", { level: 1, name: `${n} ${RUN}`, exact: true }) });
// Scrolls so the given Stack's divider (or its top) sits at the given point of the screen.
async function bringTo(pg, n, at = 0.3) {
  await pg.evaluate(
    ([t, at]) => {
      const h = [...document.querySelectorAll("h1")].find((x) => x.textContent === t);
      const sec = h?.closest("[data-reader-stack]");
      if (sec) window.scrollBy(0, sec.getBoundingClientRect().top - window.innerHeight * at);
    },
    [`${n} ${RUN}`, at],
  );
  await settle(pg);
}
// Scrolls by steps like a finger would (scroll events along the way).
async function scrollSteps(pg, dy, steps = 8) {
  for (let i = 0; i < steps; i++) {
    await pg.evaluate((d) => window.scrollBy(0, d), dy / steps);
    await pg.waitForTimeout(40);
  }
  await settle(pg);
}
async function openTile(pg, from, n) {
  await pg.goto(APP + from);
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  await pg.locator("[data-tile-id]").first().waitFor();
  await pg.locator("[data-tile-id]", { hasText: `${n} ${RUN}` }).first().click();
  await pg.getByRole("heading", { level: 1, name: `${n} ${RUN}`, exact: true }).waitFor();
  await settle(pg, 900);
}

// PS-1 (visitor). Opening the 3rd of 6 (S2): it shows as today, at the top; past its end, the divider "Next from
// @{O} · 4 of 6" and S3; up from its top, S1.
await openTile(page, `/${handleO}`, "S2");
const opened = await state(page);
const s2Top = await titleTop(page, "S2");
await bringTo(page, "S3", 0.3);
const down = await state(page);
const downPath = path(page);
await bringTo(page, "S2", 0.6);
const s2AtTop = await page.evaluate((t) => {
  const h = [...document.querySelectorAll("h1")].find((x) => x.textContent === t);
  window.scrollBy(0, h.closest("[data-reader-stack]").querySelector("[class*=body]").getBoundingClientRect().top);
}, `S2 ${RUN}`);
void s2AtTop;
await settle(page);
await scrollSteps(page, -700);
const up = await state(page);
check(
  "PS-1. Visitor: the 3rd of 6 (S2) opens at the top as today; past its end the divider reads \"Next from @{O} · 4 of 6\" before S3; up from S2's top is S1",
  opened.reading &&
    s2Top !== null && s2Top > 0 && s2Top < 260 &&
    down.stacks.includes("S3") &&
    down.dividers[down.stacks.indexOf("S3")] === `Next from @${handleO} · 4 of 6` &&
    downPath === pathOf("S3") &&
    up.stacks.indexOf("S1") === up.stacks.indexOf("S2") - 1 &&
    path(page) === pathOf("S1"),
  { opened, s2Top, down, downPath, up: { ...up, path: path(page) } },
);
if (SHOTS) {
  await bringTo(page, "S2", 0.55);
  await page.screenshot({ path: `${SHOTS}/ps-divider.png` });
}

// PS-1 (owner) and PS-2 (the tab's order and filter).
await openTile(pageO, "/profile", "S2");
await bringTo(pageO, "S3", 0.3);
const own = await state(pageO);
await openTile(pageO, "/profile?list=private", "H1");
await scrollSteps(pageO, 4000, 10);
await scrollSteps(pageO, 4000, 10);
const hidden = await state(pageO);
await openTile(page, "/profile?tab=saved", "S2");
await scrollSteps(page, 3000, 10);
await scrollSteps(page, 3000, 10);
const saved = await state(page);
await openTile(page, "/profile?tab=reposts", "S1");
await scrollSteps(page, 3000, 10);
await scrollSteps(page, 3000, 10);
const reposts = await state(page);
// A draft still opens the editor.
await pageO.goto(APP + "/profile?tab=drafts");
await pageO.locator("[data-tile-id]", { hasText: `Draftish ${RUN}` }).first().click();
await pageO.waitForURL(/\/drafts\//);
const draftOpens = path(pageO).startsWith("/drafts/");
check("PS-1. Owner: the same from your own Stacks tab, the divider reading \"Next in your Stacks · 4 of 6\"", own.dividers[own.stacks.indexOf("S3")] === "Next in your Stacks · 4 of 6", own);
check(
  "PS-2. The tab's order and filter: Private & Invite Only gives only H1 and H2 (\"2 of 2\", then \"That's all your Stacks\"); Saved gives S2 then S5 (\"Next in Saved\"); Reposts S1 then S6; a draft opens the editor",
  JSON.stringify(hidden.stacks) === '["H1","H2"]' && hidden.dividers[1] === "Next in your Stacks · 2 of 2" && hidden.end === "That's all your Stacks" &&
    JSON.stringify(saved.stacks) === '["S2","S5"]' && saved.dividers[1] === "Next in Saved · 2 of 2" && saved.end === "That's everything in Saved" &&
    JSON.stringify(reposts.stacks) === '["S1","S6"]' && reposts.dividers[1] === "Next in your Reposts · 2 of 2" &&
    draftOpens,
  { hidden, saved, reposts, draftOpens },
);

// PS-4: on S3 the bar is S3's: a like saves to S3, Share shows S3's address. PS-5: with S3's comments open the page
// doesn't scroll; after Hide it does. PS-6: the page's colour and the theme colour are the Stack's on screen.
await openTile(page, `/${handleO}`, "S2");
const colorS2 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
await bringTo(page, "S3", 0.6);
await page.evaluate(() => window.scrollBy(0, 300));
await settle(page);
const colorS3 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
// What each Stack's own page sets as the theme colour.
const ownMeta = async (n) => {
  const pg = await ctx.newPage();
  await pg.goto(APP + pathOf(n));
  const m = await pg.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content);
  await pg.close();
  return m;
};
const metaS2 = await ownMeta("S2"), metaS3 = await ownMeta("S3");
// The browser writes oklch(85% …) as oklch(0.85 …).
const norm = (c) => c.replace(/(\d+)%/g, (_, n) => String(n / 100));
check(
  "PS-6. The browser's theme colour and the page's background follow the Stack on screen (S2's, then S3's)",
  metaS2 !== metaS3 && colorS2.meta === metaS2 && colorS3.meta === metaS3 && norm(colorS2.bg).includes(norm(COLORS.S2)) && norm(colorS3.bg).includes(norm(COLORS.S3)),
  { colorS2, colorS3, metaS2, metaS3 },
);
const s3 = section(page, "S3");
await s3.getByRole("button", { name: "Like" }).click();
await page.waitForTimeout(800);
const likedS3 = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id = '${sidOf("S3")}'`) === "1";
const likedOthers = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id <> '${sidOf("S3")}'`) === "0";
await s3.getByRole("button", { name: "Share" }).click();
await page.getByRole("tab", { name: /Link/ }).click();
const shareSrc = await page.getByTitle("Link page preview").getAttribute("src");
await page.keyboard.press("Escape");
await page.getByTitle("Link page preview").waitFor({ state: "detached" }).catch(() => {});
await settle(page, 400);
// The dock: S3 is long, so scrolled past its top the bar has slid away and waits at S3's end.
await bringTo(page, "S3", -0.5);
const dockAttached = await s3.locator("[class*=pmDock]").evaluate((el) => el.hasAttribute("data-attached"));
check(
  "PS-4. The bar acts on the Stack on screen: a like on S3 saves to S3 (nothing else), Share there shows S3's address, and S3's bar has slid away to wait at its end",
  likedS3 && likedOthers && shareSrc === `${pathOf("S3")}?preview=link` && dockAttached,
  { likedS3, likedOthers, shareSrc, dockAttached },
);
await s3.getByRole("button", { name: "2 comments" }).click();
await page.getByText(`Second tip ${RUN}`).waitFor({ timeout: 6000 });
// Where S3 is on screen (the page's own scroll position moves when a Stack above leaves, while S3 stays put).
const s3At = () => page.evaluate((t) => [...document.querySelectorAll("h1")].find((h) => h.textContent === t)?.getBoundingClientRect().top, `S3 ${RUN}`);
const yOpen = await s3At();
await page.mouse.move(195, 120);
await page.mouse.wheel(0, 900);
await settle(page, 400);
const yHeld = await s3At();
const locked = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
await page.getByRole("button", { name: "Hide" }).click();
await page.mouse.move(195, 420);
await page.mouse.wheel(0, 900);
await settle(page, 400);
const yAfter = await s3At();
check(
  "PS-5. With S3's comments open (read when opened) the page doesn't scroll; after Hide it scrolls on",
  yHeld === yOpen && locked === "hidden" && yAfter < yOpen - 100,
  { yOpen, yHeld, locked, yAfter },
);

// PS-3: the address became each Stack's own without adding history entries; Back returns to the profile, with the last
// Stack read in view. PS-10: O3's 30 Stacks: never more than a few on the page, the next ones read with counts only.
const bodies = [];
page.on("request", (r) => {
  const u = decodeURIComponent(r.url());
  if (u.includes("/rest/v1/stacks") && u.includes("select=")) bodies.push(u);
});
await page.goto(APP + `/${handleO3}`);
await page.locator("[data-tile-id]").first().waitFor();
const histStart = await page.evaluate(() => history.length);
await page.locator("[data-tile-id]", { hasText: `T01 ${RUN}` }).first().click();
await page.getByRole("heading", { level: 1, name: `T01 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
bodies.length = 0;
let most = 0;
const visited = [];
for (let i = 2; i <= 12; i++) {
  const n = `T${String(i).padStart(2, "0")}`;
  await page.getByRole("heading", { level: 1, name: `${n} ${RUN}`, exact: true }).waitFor({ timeout: 6000 });
  await bringTo(page, n, 0.2);
  const st = await state(page);
  most = Math.max(most, st.stacks.length);
  visited.push(path(page));
}
const atT12 = await state(page);
const countOnly = bodies.length > 0 && bodies.every((u) => u.includes("comment_count:comments(count)") && !/comments\(\*/.test(u));
await page.goBack();
await page.locator("[data-tile-id]").first().waitFor();
await settle(page, 900);
const backAt = { path: path(page), hist: await page.evaluate(() => history.length) };
const t12InView = await page.locator("[data-tile-id]", { hasText: `T12 ${RUN}` }).first().evaluate((el) => {
  const b = el.getBoundingClientRect();
  return b.top >= 0 && b.bottom <= window.innerHeight;
});
check(
  "PS-3. Scrolling T01 to T12, the address is each Stack's own in turn with no extra history entries; Back returns to the profile with T12's tile in view",
  visited.every((p, k) => p.endsWith(sql(`select slug from public.stacks where title = 'T${String(k + 2).padStart(2, "0")} ${RUN}'`))) &&
    atT12.hist === histStart + 1 && backAt.path === `/${handleO3}` && t12InView,
  { visited: visited.length, histStart, atT12: atT12.hist, backAt, t12InView },
);
check(
  "PS-10. Of 30 Stacks, only those within about two screens of what's on screen are on the page (at most 9 of these short ones), and the next ones are read with comment counts only",
  most <= 9 && atT12.stacks.length <= 9 && countOnly,
  { most, still: atT12.stacks, requests: bodies.length, countOnly },
);

// PS-14 (owner, Dec 7: "it glitches", the page jumped): scrolling through short Stacks (several on screen at once) in
// steps, down then up, with pauses (the page still), what's on screen moves by exactly the scroll each time: never a
// jump from a Stack being added or taken away, and the page never cut short under you.
async function jumps(pg, dy, steps) {
  const out = [];
  for (let k = 0; k < steps; k++) {
    const before = await pg.evaluate(() => {
      const h = [...document.querySelectorAll("[data-reader-stack] h1")].find((x) => {
        const b = x.getBoundingClientRect();
        return b.top > 40 && b.bottom < window.innerHeight - 40;
      });
      return h ? { t: h.textContent, top: h.getBoundingClientRect().top, y: window.scrollY } : null;
    });
    await pg.mouse.wheel(0, dy);
    await settle(pg, 450);
    const after = await pg.evaluate((t) => {
      const h = [...document.querySelectorAll("[data-reader-stack] h1")].find((x) => x.textContent === t);
      return h ? h.getBoundingClientRect().top : null;
    }, before?.t);
    const moved = before && after !== null ? Math.round(before.top - after) : null;
    // Moved by the scroll, or less only where the page truly ends (the first Stack's top, or the end card's bottom).
    const atEdge = await pg.evaluate(() => window.scrollY <= 0 || window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1);
    if (before && (after === null || (Math.abs(moved - dy) > 2 && !atEdge))) out.push({ k, t: before.t?.replace(/ \S+$/, ""), moved, dy });
  }
  return out;
}
await openTile(page, `/${handleO3}`, "T10");
await page.mouse.move(195, 420);
const downJumps = await jumps(page, 300, 30);
const upJumps = await jumps(page, -300, 30);
check(
  "PS-14. Through short Stacks, down then up in steps with pauses, what's on screen moves by exactly the scroll every time (no jump)",
  downJumps.length === 0 && upJumps.length === 0,
  { downJumps, upJumps },
);

// PS-7: after the last Stack, the end card and Back to profile; nothing above the first.
await openTile(page, `/${handleO}`, "S4");
const first = await state(page);
await scrollSteps(page, -600);
const aboveFirst = await state(page);
await openTile(page, `/${handleO}`, "S5");
await scrollSteps(page, 2500, 10);
await scrollSteps(page, 2500, 10);
const atEnd = await state(page);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/ps-end.png` });
await page.getByRole("button", { name: "Back to profile" }).click();
await page.getByRole("tablist", { name: "Profile" }).waitFor();
check(
  "PS-7. After the last Stack: \"That's everything from @{O}\" and Back to profile (to the profile); there's nothing above the first Stack",
  atEnd.end === `That's everything from @${handleO}` && path(page) === `/${handleO}` && first.stacks[0] === "S4" && aboveFirst.stacks[0] === "S4" && aboveFirst.y === 0,
  { atEnd, first, aboveFirst },
);

// PS-8: a Stack opened from a link (or the feed, Explore, a notification) is the single page. PS-9: a reload on a later
// Stack opens it alone.
await page.goto(APP + pathOf("S2"));
await page.getByRole("heading", { level: 1, name: `S2 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await scrollSteps(page, 3000, 10);
const single = await state(page);
await openTile(page, `/${handleO}`, "S2");
await bringTo(page, "S3", 0.3);
await page.reload();
await page.getByRole("heading", { level: 1, name: `S3 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await scrollSteps(page, 6000, 10);
const reloaded = await state(page);
check("PS-8. Opened from a link, the Stack page is single: no next, no previous", !single.reading && single.stacks.length === 1 && !single.end, single);
check("PS-9. A reload on a later Stack (S3) opens it alone", path(page) === pathOf("S3") && !reloaded.reading && reloaded.stacks.length === 1 && JSON.stringify(reloaded.stacks) === '["S3"]', reloaded);

// PS-11: the owner's ⋯ on a later Stack works; deleting it takes it out and the next one follows.
await openTile(pageO, "/profile", "S2");
await bringTo(pageO, "S3", 0.6);
await pageO.evaluate(() => window.scrollBy(0, 200));
await settle(pageO);
await bringTo(pageO, "S3", 0.0);
await section(pageO, "S3").getByRole("button", { name: "Edit, visibility and delete" }).click();
await pageO.getByRole("button", { name: "Delete stack" }).click();
await pageO.getByRole("button", { name: "Tap again to delete" }).click();
await pageO.getByText("Stack deleted").waitFor({ timeout: 6000 });
await settle(pageO, 900);
const afterDelete = await state(pageO);
const gone = sql(`select count(*) from public.stacks where title = 'S3 ${RUN}'`) === "0";
check(
  "PS-11. The owner's ⋯ on a later Stack (S3) deletes it: it leaves the sequence and S5 follows (\"4 of 5\")",
  gone && !afterDelete.stacks.includes("S3") && afterDelete.stacks.includes("S5") && afterDelete.dividers[afterDelete.stacks.indexOf("S5")] === "Next in your Stacks · 4 of 5",
  { gone, afterDelete },
);

// PS-12: at 320 px nothing scrolls sideways, and the bar still slides away and docks on each Stack (SP-5, SP-9).
const ctxN = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, storageState: await ctx.storageState() });
const pageN = await ctxN.newPage();
await openTile(pageN, `/${handleO3}`, "T05");
const narrowTop = await pageN.evaluate(() => ({ wide: document.documentElement.scrollWidth, dock: !!document.querySelector("[data-reader-stack] [class*=pmDock][data-attached]") }));
await bringTo(pageN, "T06", 0.3);
const narrow = await pageN.evaluate(() => ({ wide: document.documentElement.scrollWidth, pill: [...document.querySelectorAll("[class*=pill]")].map((p) => p.getBoundingClientRect().right) }));
if (SHOTS) await pageN.screenshot({ path: `${SHOTS}/ps-320.png` });
check(
  "PS-12. At 320 px nothing scrolls sideways (the divider fits), and the bar is pinned at a Stack's top",
  narrowTop.wide <= 320 && narrow.wide <= 320 && narrow.pill.every((r) => r <= 320) && !narrowTop.dock,
  { narrowTop, narrow },
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
