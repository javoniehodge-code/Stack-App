// Task 9b (docs/party-mode-build-plan.md): moving from Stack to Stack on a profile (PS-1 to PS-12, PS-14). A Stack opened
// from a profile tab shows the edge of the next Stack of that tab past its end (and of the one before past its top);
// pulling past the edge and letting go moves on at once. The address follows, Back returns to the profile with the last
// Stack read in view, an end card closes the list, comments hold the page, and one Stack is on the page at a time.
// Opened any other way, or reloaded, it's the single Stack page.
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

const settle = (pg, ms = 600) => pg.waitForTimeout(ms);
const path = (pg) => new URL(pg.url()).pathname;
// What's shown: the Stack (its title), the edges before and after, the end card, the scroll.
const state = (pg) =>
  pg.evaluate((run) => {
    const strip = (t) => t?.replace(` ${run}`, "") ?? null;
    const prev = document.querySelector("[class*=peekPrev]");
    const next = document.querySelector("[data-reader-next]");
    return {
      reading: !!document.querySelector("[data-reading]"),
      stacks: [...document.querySelectorAll("[data-reader-stack] h1")].map((h) => strip(h.textContent)),
      titleTop: Math.round(document.querySelector("[data-reader-stack] h1")?.getBoundingClientRect().top ?? -1),
      prev: prev ? strip(prev.querySelector("[class*=peekTitle]")?.textContent) : null,
      prevH: prev ? Math.round(prev.getBoundingClientRect().height) : 0,
      next: next ? strip(next.querySelector("[class*=peekTitle]")?.textContent) : null,
      pill: next?.querySelector("[class*=pill]")?.textContent ?? null,
      end: document.querySelector("[class*=endText]")?.textContent ?? null,
      y: Math.round(window.scrollY),
      max: Math.round(document.documentElement.scrollHeight - window.innerHeight),
      hist: history.length,
    };
  }, RUN);
const toEnd = async (pg) => {
  await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(pg, 300);
};
const toTop = async (pg) => {
  await pg.evaluate(() => window.scrollTo(0, 0));
  await settle(pg, 300);
};
// A finger on the screen: from the middle, `dy` px (negative: up, pulling past the end), in small moves, then let go.
const cdps = new Map();
async function pull(pg, dy) {
  if (!cdps.has(pg)) cdps.set(pg, await pg.context().newCDPSession(pg));
  const cdp = cdps.get(pg);
  const x = 195, y0 = 420, steps = 12;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let k = 1; k <= steps; k++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (dy * k) / steps }] });
    await pg.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await settle(pg, 500);
}
const pullNext = async (pg, px = 140) => (await toEnd(pg), await pull(pg, -px));
const pullPrev = async (pg, px = 140) => (await toTop(pg), await pull(pg, px));
async function openTile(pg, from, n) {
  await pg.goto(APP + from);
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  await pg.locator("[data-tile-id]").first().waitFor();
  await pg.locator("[data-tile-id]", { hasText: `${n} ${RUN}` }).first().click();
  await pg.getByRole("heading", { level: 1, name: `${n} ${RUN}`, exact: true }).waitFor();
  await settle(pg, 900);
}
// Every Stack from here to the end card, by pulling on: their titles, and the end card's words.
async function walk(pg, limit = 12) {
  const seen = [(await state(pg)).stacks[0]];
  for (let k = 0; k < limit; k++) {
    await toEnd(pg);
    const st = await state(pg);
    if (st.end) return { seen, end: st.end };
    await pull(pg, -140);
    await pg.waitForFunction((t) => document.querySelector("[data-reader-stack] h1")?.textContent !== t, `${seen.at(-1)} ${RUN}`, { timeout: 4000 }).catch(() => {});
    seen.push((await state(pg)).stacks[0]);
  }
  return { seen, end: null };
}
const section = (pg) => pg.locator("[data-reader-stack]");

// PS-1 (visitor). The 3rd of 6 (S2) opens at the top as today, alone; past its end the edge of S3 under "Next from
// @{O} · 4 of 6", past its top the end of S1, and S2 stays (and the address).
await openTile(page, `/${handleO}`, "S2");
const opened = await state(page);
await toEnd(page);
const atEnd = { ...(await state(page)), path: path(page) };
await toTop(page);
const atTop = { ...(await state(page)), path: path(page) };
if (SHOTS) {
  await toEnd(page);
  await page.screenshot({ path: `${SHOTS}/ps-next-edge.png` });
}
check(
  "PS-1. Visitor: the 3rd of 6 (S2) opens at the top as today, alone; past its end the edge of S3 under \"Next from @{O} · 4 of 6\", past its top the end of S1; S2 and its address stay",
  opened.reading && JSON.stringify(opened.stacks) === '["S2"]' && opened.titleTop > 0 && opened.titleTop < 260 && opened.y === opened.prevH && opened.prevH > 100 &&
    atEnd.next === "S3" && atEnd.pill === `Next from @${handleO} · 4 of 6` && atTop.prev === "S1" &&
    JSON.stringify(atEnd.stacks) === '["S2"]' && JSON.stringify(atTop.stacks) === '["S2"]' && atEnd.path === pathOf("S2") && atTop.path === pathOf("S2"),
  { opened, atEnd, atTop },
);

// PS-14 (owner, Dec 7): scrolling alone never moves on (a wheel run into S2's end, then a small pull, stay on S2);
// a pull past the edge, let go, shows S3 at once at its top (S2's end just above, out of sight); from S5, pulling down
// past its top shows S3 (long) at its end, its bar at the bottom of the screen (S5's edge just below, out of sight).
// The wheel, started at an edge and well past it, moves on too.
await openTile(page, `/${handleO}`, "S2");
await page.mouse.move(195, 420);
for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 120);
await settle(page);
const flung = await state(page);
await pullNext(page, 40);
const small = await state(page);
await pullNext(page, 140);
const movedOn = { ...(await state(page)), path: path(page) };
await pullNext(page, 140);
await pullPrev(page, 140);
const movedBack = { ...(await state(page)), path: path(page), nextH: await page.evaluate(() => document.querySelector("[data-reader-next]")?.offsetHeight ?? 0) };
const s3Bar = await section(page).getByRole("button", { name: "Like" }).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
await toEnd(page);
await page.mouse.move(195, 420);
for (let k = 0; k < 4; k++) await page.mouse.wheel(0, 100);
await settle(page);
const wheeled = await state(page);
check(
  "PS-14. Scrolling never moves on (a wheel run into S2's end, a small pull); a pull past the edge, let go, shows S3 at its top at once; from S5 pulling down past its top shows S3 at its end; the wheel from an edge, well past it, moves on",
  JSON.stringify(flung.stacks) === '["S2"]' && flung.next === "S3" && JSON.stringify(small.stacks) === '["S2"]' &&
    JSON.stringify(movedOn.stacks) === '["S3"]' && movedOn.y === movedOn.prevH && movedOn.prev === "S2" && movedOn.path === pathOf("S3") &&
    JSON.stringify(movedBack.stacks) === '["S3"]' && movedBack.path === pathOf("S3") && movedBack.y === movedBack.max - movedBack.nextH && movedBack.titleTop < 0 &&
    s3Bar > 700 && s3Bar <= 844 &&
    JSON.stringify(wheeled.stacks) === '["S5"]',
  { flung: flung.stacks, small: small.stacks, movedOn, movedBack, s3Bar, wheeled: wheeled.stacks },
);
if (SHOTS) {
  await toTop(page);
  await page.evaluate(() => window.scrollTo(0, 60));
  await page.screenshot({ path: `${SHOTS}/ps-prev-edge.png` });
}

// PS-1 (owner) and PS-2 (the tab's order and filter).
await openTile(pageO, "/profile", "S2");
await toEnd(pageO);
const own = await state(pageO);
await openTile(pageO, "/profile?list=private", "H1");
const hidden = await walk(pageO);
await openTile(page, "/profile?tab=saved", "S2");
const saved = await walk(page);
await openTile(page, "/profile?tab=reposts", "S1");
const reposts = await walk(page);
await openTile(page, `/${handleO}`, "S4");
const all = await walk(page);
await pageO.goto(APP + "/profile?tab=drafts");
await pageO.locator("[data-tile-id]", { hasText: `Draftish ${RUN}` }).first().click();
await pageO.waitForURL(/\/drafts\//);
const draftOpens = path(pageO).startsWith("/drafts/");
check("PS-1. Owner: the same from your own Stacks tab, the edge under \"Next in your Stacks · 4 of 6\"", own.pill === "Next in your Stacks · 4 of 6" && own.next === "S3", own);
check(
  "PS-2. The tab's order and filter: all six pins first (S4 S1 S2 S3 S5 S6); Private & Invite Only only H1 and H2, then \"That's all your Stacks\"; Saved S2 then S5; Reposts S1 then S6; a draft opens the editor",
  JSON.stringify(all.seen) === '["S4","S1","S2","S3","S5","S6"]' && all.end === `That's everything from @${handleO}` &&
    JSON.stringify(hidden.seen) === '["H1","H2"]' && hidden.end === "That's all your Stacks" &&
    JSON.stringify(saved.seen) === '["S2","S5"]' && saved.end === "That's everything in Saved" &&
    JSON.stringify(reposts.seen) === '["S1","S6"]' && reposts.end === "That's all your Reposts" && draftOpens,
  { all, hidden, saved, reposts, draftOpens },
);

// PS-4, PS-5, PS-6 on S3 (moved on to from S2).
await openTile(page, `/${handleO}`, "S2");
const colorS2 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
await pullNext(page);
const colorS3 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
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
  "PS-6. The browser's theme colour and the page's background are the Stack's shown (S2's, then S3's)",
  metaS2 !== metaS3 && colorS2.meta === metaS2 && colorS3.meta === metaS3 && norm(colorS2.bg).includes(norm(COLORS.S2)) && norm(colorS3.bg).includes(norm(COLORS.S3)),
  { colorS2, colorS3, metaS2, metaS3 },
);
await section(page).getByRole("button", { name: "Like" }).click();
await page.waitForTimeout(800);
const likedS3 = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id = '${sidOf("S3")}'`) === "1";
const likedOthers = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id <> '${sidOf("S3")}'`) === "0";
await section(page).getByRole("button", { name: "Share" }).click();
await page.getByRole("tab", { name: /Link/ }).click();
const shareSrc = await page.getByTitle("Link page preview").getAttribute("src");
await page.keyboard.press("Escape");
await page.getByTitle("Link page preview").waitFor({ state: "detached" }).catch(() => {});
await settle(page, 400);
// S3 is long: scrolled into it, its bar has slid away to wait at its end (SP-5).
await page.evaluate(() => window.scrollBy(0, 500));
await settle(page);
const dockAttached = await section(page).locator("[class*=pmDock]").evaluate((el) => el.hasAttribute("data-attached"));
check(
  "PS-4. The bar is S3's: a like saves to S3 (nothing else), Share shows S3's address, and scrolled into S3 its bar slides away to wait at its end",
  likedS3 && likedOthers && shareSrc === `${pathOf("S3")}?preview=link` && dockAttached,
  { likedS3, likedOthers, shareSrc, dockAttached },
);
await toEnd(page);
await section(page).getByRole("button", { name: "2 comments" }).click();
await page.getByText(`Second tip ${RUN}`).waitFor({ timeout: 6000 });
const yOpen = await page.evaluate(() => window.scrollY);
await page.mouse.move(195, 120);
await page.mouse.wheel(0, -900);
await settle(page, 400);
const yHeld = await page.evaluate(() => window.scrollY);
await pull(page, -160);
const heldPull = (await state(page)).stacks;
const locked = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
await page.getByRole("button", { name: "Hide" }).click();
await page.mouse.move(195, 420);
await page.mouse.wheel(0, -600);
await settle(page, 400);
const yAfter = await page.evaluate(() => window.scrollY);
check(
  "PS-5. With S3's comments open (read when opened) the page doesn't scroll and a pull doesn't move on; after Hide it scrolls",
  yHeld === yOpen && locked === "hidden" && JSON.stringify(heldPull) === '["S3"]' && yAfter < yOpen - 300,
  { yOpen, yHeld, heldPull, locked, yAfter },
);

// PS-3 and PS-10 on O3's 30 Stacks: T01 to T12 by pulling on; the address is each one's own with no extra history
// entries; one Stack on the page at a time, the next ones read with comment counts only; Back returns to the profile
// with T12's tile in view.
const reads = [];
page.on("request", (q) => {
  const u = decodeURIComponent(q.url());
  if (u.includes("/rest/v1/stacks") && u.includes("select=")) reads.push(u);
});
await page.goto(APP + `/${handleO3}`);
await page.locator("[data-tile-id]").first().waitFor();
const histStart = await page.evaluate(() => history.length);
await page.locator("[data-tile-id]", { hasText: `T01 ${RUN}` }).first().click();
await page.getByRole("heading", { level: 1, name: `T01 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
reads.length = 0;
const visited = [];
let most = 0;
for (let k = 2; k <= 12; k++) {
  await pullNext(page);
  const st = await state(page);
  most = Math.max(most, st.stacks.length);
  visited.push({ t: st.stacks[0], path: path(page) });
}
const atT12 = await state(page);
const countOnly = reads.length > 0 && reads.every((u) => u.includes("comment_count:comments(count)") && !/comments\(\*/.test(u));
await page.goBack();
await page.locator("[data-tile-id]").first().waitFor();
await settle(page, 900);
const backAt = path(page);
const t12InView = await page.locator("[data-tile-id]", { hasText: `T12 ${RUN}` }).first().evaluate((el) => {
  const b = el.getBoundingClientRect();
  return b.top >= 0 && b.bottom <= window.innerHeight;
});
const slugOf = (t) => sql(`select slug from public.stacks where title = '${t} ${RUN}'`);
check(
  "PS-3. Pulling on from T01 to T12, the address is each Stack's own in turn with no extra history entries; Back returns to the profile with T12's tile in view",
  visited.every((v, k) => v.t === `T${String(k + 2).padStart(2, "0")}` && v.path === `/${handleO3}/${slugOf(v.t)}`) && atT12.hist === histStart + 1 && backAt === `/${handleO3}` && t12InView,
  { visited: visited.map((v) => v.t), histStart, atT12: atT12.hist, backAt, t12InView },
);
check("PS-10. One Stack on the page at a time; the next ones are read with comment counts only", most === 1 && countOnly, { most, reads: reads.length, countOnly });

// PS-7: after the last Stack, the end card and Back to profile; nothing before the first (no edge, a pull does nothing).
await openTile(page, `/${handleO}`, "S4");
const first = await state(page);
await pullPrev(page);
const pulledFirst = await state(page);
await openTile(page, `/${handleO}`, "S6");
await toEnd(page);
const last = await state(page);
await pull(page, -160);
const pulledLast = await state(page);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/ps-end.png` });
await page.getByRole("button", { name: "Back to profile" }).click();
await page.getByRole("tablist", { name: "Profile" }).waitFor();
check(
  "PS-7. After the last Stack: \"That's everything from @{O}\" and Back to profile; before the first there's no edge and a pull does nothing",
  last.end === `That's everything from @${handleO}` && !last.next && JSON.stringify(pulledLast.stacks) === '["S6"]' && path(page) === `/${handleO}` &&
    !first.prev && first.y === 0 && JSON.stringify(pulledFirst.stacks) === '["S4"]',
  { first, pulledFirst: pulledFirst.stacks, last, pulledLast: pulledLast.stacks },
);

// PS-8: from a link it's the single page (no edges, a pull does nothing). PS-9: a reload on a later Stack opens it alone.
await page.goto(APP + pathOf("S2"));
await page.getByRole("heading", { level: 1, name: `S2 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await toEnd(page);
const single = await state(page);
await pull(page, -160);
const singlePulled = await state(page);
await openTile(page, `/${handleO}`, "S2");
await pullNext(page);
await page.reload();
await page.getByRole("heading", { level: 1, name: `S3 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await toEnd(page);
const reloaded = await state(page);
check("PS-8. Opened from a link, the Stack page is single: no edges, and a pull does nothing", !single.reading && !single.next && !single.end && JSON.stringify(singlePulled.stacks) === '["S2"]', { single, singlePulled: singlePulled.stacks });
check("PS-9. A reload on a later Stack (S3) opens it alone", path(page) === pathOf("S3") && !reloaded.reading && !reloaded.next && JSON.stringify(reloaded.stacks) === '["S3"]', reloaded);

// PS-11: the owner's ⋯ on a later Stack (S3) deletes it: it leaves, S5 opens in its place ("5 of 5" next).
await openTile(pageO, "/profile", "S2");
await pullNext(pageO);
await section(pageO).getByRole("button", { name: "Edit, visibility and delete" }).click();
await pageO.getByRole("button", { name: "Delete stack" }).click();
await pageO.getByRole("button", { name: "Tap again to delete" }).click();
await pageO.getByText("Stack deleted").waitFor({ timeout: 6000 });
await settle(pageO, 900);
const afterDelete = { ...(await state(pageO)), path: path(pageO) };
await toEnd(pageO);
const afterDeleteEnd = await state(pageO);
const gone = sql(`select count(*) from public.stacks where title = 'S3 ${RUN}'`) === "0";
check(
  "PS-11. The owner's ⋯ on a later Stack (S3) deletes it: it leaves the sequence and S5 opens in its place (S2 before it, \"5 of 5\" next)",
  gone && JSON.stringify(afterDelete.stacks) === '["S5"]' && afterDelete.prev === "S2" && afterDeleteEnd.pill === "Next in your Stacks · 5 of 5" && afterDelete.path === pathOf("S5"),
  { gone, afterDelete, pill: afterDeleteEnd.pill },
);

// PS-12: at 320 px nothing scrolls sideways (the edges and the pill fit), and the bar is pinned at a Stack's top.
const ctxN = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, storageState: await ctx.storageState() });
const pageN = await ctxN.newPage();
await openTile(pageN, `/${handleO3}`, "T05");
const narrowTop = await pageN.evaluate(() => ({ wide: document.documentElement.scrollWidth, dock: !!document.querySelector("[data-reader-stack] [class*=pmDock][data-attached]") }));
await toEnd(pageN);
const narrow = await pageN.evaluate(() => ({ wide: document.documentElement.scrollWidth, pill: document.querySelector("[class*=pill]")?.getBoundingClientRect().right }));
if (SHOTS) await pageN.screenshot({ path: `${SHOTS}/ps-320.png` });
check("PS-12. At 320 px nothing scrolls sideways (the edge and its pill fit), and the bar is pinned at a Stack's top", narrowTop.wide <= 320 && narrow.wide <= 320 && narrow.pill <= 320 && !narrowTop.dock, { narrowTop, narrow });

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
