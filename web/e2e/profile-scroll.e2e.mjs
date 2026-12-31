// Task 9b (docs/party-mode-build-plan.md): moving from Stack to Stack on a profile (PS-1 to PS-12, PS-14, PS-15). A
// Stack opened from a profile tab reads up and down as today; Next and Previous under the card ("‹ Previous · 4 of 12
// · Next ›"), a sideways swipe or ← → show the next Stack of that tab (or the one before) at once, at its top. The
// address follows, Back returns to the profile with the last Stack read in view, an end card closes the list, comments
// hold the page, one Stack is on the page at a time, and a failed read of the nearby Stacks has Try again. Opened any
// other way, or reloaded, it's the single Stack page.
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
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Scroll ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`ps${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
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
const PALETTE = ["#f6c45d", "#ffb199", "#a9c7ff", "#8fe0b8", "#ff9ecb", "#dde07c"];
const COLORS = { S1: PALETTE[0], S2: PALETTE[3], S3: PALETTE[4], S4: PALETTE[2], S5: PALETTE[1], S6: PALETTE[5], H1: PALETTE[4], H2: PALETTE[0] };
const addStack = (owner, n, vis, days, picks = 2, color = COLORS[n] ?? PALETTE[0]) => {
  // A long Stack (more than 5 picks): longer names and notes, so it's well over two screens tall and its bar slides away.
  const long = picks > 5;
  const lines = Array.from({ length: picks }, (_, i) =>
    line(long ? `${n} pick ${i + 1}, a place with a longer name that wraps onto two lines` : `${n} pick ${i + 1}`, long ? "Go early, sit by the window, and order whatever the person at the counter recommends today." : ""),
  ).join(",");
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_color, theme_emoji) values ('${owner}', '${n} ${RUN}', '[{"label":null,"lines":[${lines}]}]', 'published', '${vis}', ${picks}, now() - interval '${days} days', '${color}', '🍜')`,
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

const settle = (pg, ms = 500) => pg.waitForTimeout(ms);
const path = (pg) => new URL(pg.url()).pathname;
// What's shown: the Stack (its title), "4 of 6", the end card, the scroll.
const state = (pg) =>
  pg.evaluate((run) => ({
    reading: !!document.querySelector("[data-reading]"),
    stacks: [...document.querySelectorAll("[data-reader-stack] h1")].map((h) => h.textContent.replace(` ${run}`, "")),
    pos: document.querySelector("[class*=count]")?.textContent ?? null,
    end: document.querySelector("[class*=endText]")?.textContent ?? null,
    y: Math.round(window.scrollY),
    hist: history.length,
  }), RUN);
const toEnd = async (pg) => {
  await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(pg, 300);
};
// A finger: from (x, y), moved by (dx, dy) in small steps over `ms`, then lifted.
const cdps = new Map();
async function drag(pg, dx, dy = 0, { x = 195, y = 420, ms = 200 } = {}) {
  if (!cdps.has(pg)) cdps.set(pg, await pg.context().newCDPSession(pg));
  const cdp = cdps.get(pg);
  const steps = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let k = 1; k <= steps; k++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * k) / steps, y: y + (dy * k) / steps }] });
    await pg.waitForTimeout(ms / steps);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await settle(pg);
}
const swipeNext = (pg) => drag(pg, -200, 10, { x: 300 });
const swipePrev = (pg) => drag(pg, 200, 10, { x: 90 });
async function openTile(pg, from, n) {
  await pg.goto(APP + from);
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  await pg.locator("[data-tile-id]").first().waitFor();
  await pg.locator("[data-tile-id]", { hasText: `${n} ${RUN}` }).first().click();
  await pg.getByRole("heading", { level: 1, name: `${n} ${RUN}`, exact: true }).waitFor();
  await settle(pg, 900);
}
const titleIs = (pg, t) => pg.waitForFunction((x) => document.querySelector("[data-reader-stack] h1")?.textContent === x, `${t} ${RUN}`, { timeout: 4000 }).catch(() => {});
// Every Stack from here to the last, by swiping on: their titles, and the end card's words.
async function walk(pg, limit = 12) {
  const seen = [(await state(pg)).stacks[0]];
  for (let k = 0; k < limit; k++) {
    const st = await state(pg);
    const [a, b] = (st.pos ?? "1 of 1").split(" of ").map(Number);
    if (a === b) {
      await toEnd(pg);
      return { seen, end: (await state(pg)).end };
    }
    await swipeNext(pg);
    await pg.waitForFunction((t) => document.querySelector("[data-reader-stack] h1")?.textContent !== t, `${seen.at(-1)} ${RUN}`, { timeout: 4000 }).catch(() => {});
    seen.push((await state(pg)).stacks[0]);
  }
  return { seen, end: null };
}
const section = (pg) => pg.locator("[data-reader-stack]");

// PS-1 (visitor). The 3rd of 6 (S2) opens at the top as today, alone, "3 of 6"; scrolling to its end stays on S2; a
// swipe left shows S3 at once at its top ("4 of 6", its address); a swipe right S2 again.
await openTile(page, `/${handleO}`, "S2");
const opened = await state(page);
await toEnd(page);
const atEnd = { ...(await state(page)), path: path(page) };
await swipeNext(page);
const swiped = { ...(await state(page)), path: path(page) };
if (SHOTS) await page.screenshot({ path: `${SHOTS}/ps-top-row.png` });
await swipePrev(page);
const swipedBack = { ...(await state(page)), path: path(page) };
check(
  "PS-1. Visitor: the 3rd of 6 (S2) opens at the top as today, alone (\"3 of 6\"); its end stays on S2; a swipe left shows S3 at its top (\"4 of 6\", its address); a swipe right S2",
  opened.reading && JSON.stringify(opened.stacks) === '["S2"]' && opened.pos === "3 of 6" && opened.y === 0 &&
    JSON.stringify(atEnd.stacks) === '["S2"]' && atEnd.path === pathOf("S2") &&
    JSON.stringify(swiped.stacks) === '["S3"]' && swiped.pos === "4 of 6" && swiped.y === 0 && swiped.path === pathOf("S3") &&
    JSON.stringify(swipedBack.stacks) === '["S2"]' && swipedBack.pos === "3 of 6" && swipedBack.y === 0 && swipedBack.path === pathOf("S2"),
  { opened, atEnd, swiped, swipedBack },
);

// PS-14 (owner, Dec 7): reading never changes Stack: scrolling (wheel, a finger up and down), a short sideways move, a
// mostly-up-and-down diagonal, and a swipe from the screen's edge (the browser's own Back) stay on S2. Next and Previous
// under the card, and ← →, change it; from the end of the long S3, the next opens at its top.
await openTile(page, `/${handleO}`, "S2");
await page.mouse.move(195, 420);
for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 150);
await settle(page);
await drag(page, 0, -300);
await drag(page, 0, 300);
await drag(page, -40, 0, { x: 300 });
await drag(page, -150, -320, { x: 300, y: 600 });
await drag(page, 200, 0, { x: 10 });
const stayed = await state(page);
await page.getByRole("button", { name: "Next Stack" }).click();
await settle(page);
const byArrow = await state(page);
await toEnd(page);
await page.keyboard.press("ArrowRight");
await settle(page);
const byKey = await state(page);
await page.keyboard.press("ArrowLeft");
await settle(page);
const byKeyBack = await state(page);
await page.getByRole("button", { name: "Previous Stack" }).click();
await settle(page);
const byArrowBack = await state(page);
check(
  "PS-14. Reading never changes Stack (the wheel, a finger up and down, a short sideways move, a diagonal, a swipe from the screen's edge); the arrows and ← → do, and from the end of the long S3 the next opens at its top",
  JSON.stringify(stayed.stacks) === '["S2"]' &&
    JSON.stringify(byArrow.stacks) === '["S3"]' && byArrow.y === 0 &&
    JSON.stringify(byKey.stacks) === '["S5"]' && byKey.y === 0 && byKey.pos === "5 of 6" &&
    JSON.stringify(byKeyBack.stacks) === '["S3"]' && JSON.stringify(byArrowBack.stacks) === '["S2"]',
  { stayed: stayed.stacks, byArrow, byKey, byKeyBack: byKeyBack.stacks, byArrowBack: byArrowBack.stacks },
);

// PS-15 (review, Dec 7): reading the nearby Stacks fails: the first request and the data library's own retries of it
// (three more, after 1, 2 and 4 s), until Try again is tapped. On the first Stack (S4, "1 of 6") the row says so with Try again and Next stays
// off; Try again reads them, Next comes on, and Next shows S1 ("2 of 6", its address), still in the reader.
const neighbourReads = [];
let failing = true;
await page.route(/\/rest\/v1\/stacks\?/, (route) => {
  const u = decodeURIComponent(route.request().url());
  if (!u.includes("comment_count:comments(count)") || !u.includes("id=in.")) return route.fallback();
  neighbourReads.push(failing ? "failed" : "ok");
  return failing ? route.abort("failed") : route.fallback();
});
await openTile(page, `/${handleO}`, "S4");
const alert = page.getByRole("alert").filter({ hasText: "Couldn't load the next Stack." });
const sawAlert = await alert.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const nextOffWhileFailed = await page.getByRole("button", { name: "Next Stack" }).isDisabled();
const failedState = await state(page);
if (SHOTS && sawAlert) {
  await toEnd(page);
  await page.screenshot({ path: `${SHOTS}/ps-retry.png` });
}
failing = false;
await page.getByRole("button", { name: "Try again" }).click({ timeout: 6000 }).catch(() => {});
const nextOn = await page.waitForFunction(() => !document.querySelector("[aria-label='Next Stack']")?.disabled, null, { timeout: 6000 }).then(() => true).catch(() => false);
const alertGone = (await alert.count()) === 0;
if (nextOn) await page.getByRole("button", { name: "Next Stack" }).click();
await titleIs(page, "S1");
const recovered = { ...(await state(page)), path: path(page) };
await page.unroute(/\/rest\/v1\/stacks\?/);
const failedTries = neighbourReads.filter((x) => x === "failed").length;
check(
  "PS-15. Reading the nearby Stacks fails: on the first Stack the row says \"Couldn't load the next Stack.\" with Try again and Next off; Try again reads them and Next shows the second Stack, still in the reader",
  failedTries === 4 && sawAlert && nextOffWhileFailed && failedState.reading && failedState.pos === "1 of 6" &&
    neighbourReads.includes("ok") && nextOn && alertGone &&
    recovered.reading && JSON.stringify(recovered.stacks) === '["S1"]' && recovered.pos === "2 of 6" && recovered.path === pathOf("S1"),
  { neighbourReads, failedTries, sawAlert, nextOffWhileFailed, failedPos: failedState.pos, nextOn, alertGone, recovered },
);

// PS-1 (owner) and PS-2 (the tab's order and filter).
await openTile(pageO, "/profile", "S2");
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
check("PS-1. Owner: the same from your own Stacks tab (\"3 of 6\")", own.pos === "3 of 6" && JSON.stringify(own.stacks) === '["S2"]', own);
check(
  "PS-2. The tab's order and filter: pins first (S4 S1 S2 S3 S5 S6); Private & Invite Only only H1 and H2, then \"That's all your Stacks\"; Saved S2 then S5; Reposts S1 then S6; a draft opens the editor",
  JSON.stringify(all.seen) === '["S4","S1","S2","S3","S5","S6"]' && all.end === `That's everything from @${handleO}` &&
    JSON.stringify(hidden.seen) === '["H1","H2"]' && hidden.end === "That's all your Stacks" &&
    JSON.stringify(saved.seen) === '["S2","S5"]' && saved.end === "That's everything in Saved" &&
    JSON.stringify(reposts.seen) === '["S1","S6"]' && reposts.end === "That's all your Reposts" && draftOpens,
  { all, hidden, saved, reposts, draftOpens },
);

// PS-4, PS-5, PS-6 on S3 (swiped to from S2).
await openTile(page, `/${handleO}`, "S2");
const colorS2 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
await swipeNext(page);
await titleIs(page, "S3");
const colorS3 = await page.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]')?.content, bg: document.documentElement.style.background }));
const ownMeta = async (n) => {
  const pg = await ctx.newPage();
  await pg.goto(APP + pathOf(n));
  const m = await pg.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content);
  await pg.close();
  return m;
};
const metaS2 = await ownMeta("S2"), metaS3 = await ownMeta("S3");
check(
  "PS-6. The browser's theme colour matches the Stack shown, as when it's opened on its own (the plain look keeps the page white, so no Stack colour behind it)",
  colorS2.meta === metaS2 && colorS3.meta === metaS3 && !colorS2.bg && !colorS3.bg,
  { colorS2, colorS3, metaS2, metaS3 },
);
await section(page).getByRole("button", { name: "Like" }).click();
await page.waitForTimeout(800);
const likedS3 = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id = '${sidOf("S3")}'`) === "1";
const likedOthers = sql(`select count(*) from public.likes where user_id = '${uidV}' and stack_id <> '${sidOf("S3")}'`) === "0";
await section(page).getByRole("button", { name: "Share" }).click();
// The share sheet's image is S3's (the Link tab and its preview went in the profile share pack, Dec 22).
const shareDlg = page.getByRole("dialog").last();
await shareDlg.getByRole("img").first().waitFor({ timeout: 15000 }).catch(() => {});
const shareSrc = (await shareDlg.getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "").join(" | ")).catch(() => "")) ?? "";
await shareDlg.getByRole("button", { name: "Close", exact: true }).click();
await page.locator("[data-share-close]").waitFor({ state: "detached" }).catch(() => {});
await settle(page, 400);
// S3 is long: scrolled into it, its bar slides away to wait at its end (SP-5).
await page.evaluate(() => window.scrollBy(0, 500));
await settle(page);
const dockAttached = await section(page).locator("[class*=pmDock]").evaluate((el) => el.hasAttribute("data-attached"));
check(
  "PS-4. The bar is S3's: a like saves to S3 (nothing else), Share shows S3's image, and scrolled into S3 its bar slides away to wait at its end",
  likedS3 && likedOthers && shareSrc.includes(`S3 ${RUN}`) && dockAttached,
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
await drag(page, -220, 0, { x: 320, y: 300 });
const heldSwipe = (await state(page)).stacks;
const locked = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
await page.getByRole("button", { name: "Hide" }).click();
await page.mouse.move(195, 420);
await page.mouse.wheel(0, -600);
await settle(page, 400);
const yAfter = await page.evaluate(() => window.scrollY);
check(
  "PS-5. With S3's comments open (read when opened) the page doesn't scroll and a swipe doesn't change Stack; after Hide it scrolls",
  yHeld === yOpen && locked === "hidden" && JSON.stringify(heldSwipe) === '["S3"]' && yAfter < yOpen - 300,
  { yOpen, yHeld, heldSwipe, locked, yAfter },
);

// PS-3 and PS-10 on O3's 30 Stacks: T01 to T12 by swiping; the address is each one's own with no extra history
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
  await swipeNext(page);
  await titleIs(page, `T${String(k).padStart(2, "0")}`);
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
  "PS-3. Swiping from T01 to T12, the address is each Stack's own in turn with no extra history entries; Back returns to the profile with T12's tile in view",
  visited.every((v, k) => v.t === `T${String(k + 2).padStart(2, "0")}` && v.path === `/${handleO3}/${slugOf(v.t)}`) && atT12.hist === histStart + 1 && backAt === `/${handleO3}` && t12InView,
  { visited: visited.map((v) => v.t), histStart, atT12: atT12.hist, backAt, t12InView },
);
check("PS-10. One Stack on the page at a time; the next ones are read with comment counts only", most === 1 && countOnly, { most, reads: reads.length, countOnly });

// PS-7: after the last Stack, the end card and Back to profile; before the first and after the last, a swipe does
// nothing and the arrow is off.
await openTile(page, `/${handleO}`, "S4");
await swipePrev(page);
const first = { ...(await state(page)), prevOff: await page.getByRole("button", { name: "Previous Stack" }).isDisabled() };
await openTile(page, `/${handleO}`, "S6");
await swipeNext(page);
await toEnd(page);
const last = { ...(await state(page)), nextOff: await page.getByRole("button", { name: "Next Stack" }).isDisabled() };
if (SHOTS) await page.screenshot({ path: `${SHOTS}/ps-end.png` });
await page.getByRole("button", { name: "Back to profile" }).click();
await page.getByRole("tablist", { name: "Profile" }).waitFor();
check(
  "PS-7. After the last Stack: \"That's everything from @{O}\" and Back to profile; at the first and the last a swipe does nothing and the arrow is off",
  last.end === `That's everything from @${handleO}` && JSON.stringify(last.stacks) === '["S6"]' && last.nextOff && path(page) === `/${handleO}` &&
    JSON.stringify(first.stacks) === '["S4"]' && first.pos === "1 of 6" && first.prevOff,
  { first, last },
);

// PS-8: from a link it's the single page (no "of", a swipe does nothing). PS-9: a reload on a later Stack opens it alone.
await page.goto(APP + pathOf("S2"));
await page.getByRole("heading", { level: 1, name: `S2 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await swipeNext(page);
const single = await state(page);
await openTile(page, `/${handleO}`, "S2");
await swipeNext(page);
await titleIs(page, "S3");
await page.reload();
await page.getByRole("heading", { level: 1, name: `S3 ${RUN}`, exact: true }).waitFor();
await settle(page, 900);
await swipeNext(page);
const reloaded = await state(page);
check("PS-8. Opened from a link, the Stack page is single: no \"of\", and a swipe does nothing", !single.reading && !single.pos && !single.end && JSON.stringify(single.stacks) === '["S2"]', single);
check("PS-9. A reload on a later Stack (S3) opens it alone", path(page) === pathOf("S3") && !reloaded.reading && !reloaded.pos && JSON.stringify(reloaded.stacks) === '["S3"]', reloaded);

// PS-11: the owner's ⋯ on a later Stack (S3) deletes it: it leaves, and S5 is shown in its place ("4 of 5").
await openTile(pageO, "/profile", "S2");
await swipeNext(pageO);
await titleIs(pageO, "S3");
await section(pageO).getByRole("button", { name: "Edit, visibility and delete" }).click();
await pageO.getByRole("button", { name: "Delete stack" }).click();
await pageO.getByRole("button", { name: "Tap again to delete" }).click();
await pageO.getByText("Stack deleted").waitFor({ timeout: 6000 });
await settle(pageO, 900);
const afterDelete = { ...(await state(pageO)), path: path(pageO) };
await swipePrev(pageO);
const beforeIt = await state(pageO);
const gone = sql(`select count(*) from public.stacks where title = 'S3 ${RUN}'`) === "0";
check(
  "PS-11. The owner's ⋯ on a later Stack (S3) deletes it: it leaves the sequence and S5 is shown in its place (\"4 of 5\", S2 before it)",
  gone && JSON.stringify(afterDelete.stacks) === '["S5"]' && afterDelete.pos === "4 of 5" && afterDelete.path === pathOf("S5") && JSON.stringify(beforeIt.stacks) === '["S2"]',
  { gone, afterDelete, beforeIt: beforeIt.stacks },
);

// PS-12: at 320 px nothing scrolls sideways (the row under the card, "‹ Previous · 5 of 30 · Next ›", fits), and the
// bar is pinned at the top.
const ctxN = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, storageState: await ctx.storageState() });
const pageN = await ctxN.newPage();
await openTile(pageN, `/${handleO3}`, "T05");
const dockTop = await pageN.evaluate(() => !!document.querySelector("[data-reader-stack] [class*=pmDock][data-attached]"));
await toEnd(pageN);
const narrow = await pageN.evaluate(() => {
  const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
  const prev = box("[aria-label='Previous Stack']"), count = box("[class*=count]"), next = box("[aria-label='Next Stack']");
  const card = box("[class*=pmBar]");
  return {
    wide: document.documentElement.scrollWidth,
    fits: !!prev && !!count && !!next && prev.left >= 0 && prev.right <= count.left && count.right <= next.left && next.right <= 320,
    underCard: !!card && !!next && next.top >= card.bottom,
    onScreen: !!next && next.bottom <= window.innerHeight,
    // Drawn, not covered: what's on top at the middle of each button is that button.
    shown: [prev, next].every((r) => {
      const el = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!el?.closest("[aria-label='Previous Stack'], [aria-label='Next Stack']");
    }),
  };
});
if (SHOTS) await pageN.screenshot({ path: `${SHOTS}/ps-320.png` });
check(
  "PS-12. At 320 px nothing scrolls sideways (\"‹ Previous · 5 of 30 · Next ›\" fits under the card), and the bar is pinned at the top",
  narrow.wide <= 320 && narrow.fits && narrow.underCard && narrow.onScreen && narrow.shown && !dockTop,
  { ...narrow, dockTop },
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
