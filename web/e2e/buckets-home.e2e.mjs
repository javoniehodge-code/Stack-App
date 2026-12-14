// Buckets, PR 4 (docs/party-mode-build-plan.md › Phase 4, checks HM-1 to HM-7): Home's bucket list. The usual
// wordmark and no done button (owner, Dec 5), no bucket list title, counts or overall bar (owner, Dec 14), one sideways row of
// tiles (emoji square, name, "N left", green bar) with New bucket last, the ＋ New bucket square with how it works when there are none, the counts after ticking on a bucket page, the
// For you | Following tabs, nothing of it signed out, and nothing of another account's after switching (HM-9).
// (HM-4, the done history, was dropped with the button.)
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (home.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/buckets-home.e2e.mjs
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
if (sql("select to_regprocedure('public.bucket_page(text,text)') is not null") !== "t") refuse("the buckets migration isn't applied");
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
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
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
async function signUp(page, tag, name) {
  const email = `home.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`h${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxO = await browser.newContext(phone);
const pageO = await ctxO.newPage();
const uidO = await signUp(pageO, "o", "Alex Rivera");
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const toast = (pg, text) => pg.getByText(text, { exact: true }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
const asO = (q) => psql(`begin; set local "request.jwt.claims" = '{"sub":"${uidO}","role":"authenticated"}'; set local role authenticated; ${q}; commit;`, false);

// A Stack with 5 picks; buckets Tokyo eats (older) and Mexico City trip; picks 1–3 in Mexico, 4–5 in Tokyo; then
// two done: pick 1 (Nov 2) and pick 4 (Oct 5).
const pid = (n) => `c0c0e700-0000-4000-8000-${RUN.padStart(9, "0").slice(-9)}${String(n).padStart(3, "0")}`.replace(/[^0-9a-f-]/g, "0");
const TITLE = `Home Bars ${RUN}`;
const SID = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_emoji) values ('${uidO}', '${TITLE}', '[{"label":null,"lines":[${["Mono", "Baltra Bar", "Hanky Panky", "Fuutou", "Ichiran"].map((t, i) => `{"id":"${pid(i + 1)}","text":"${t}","link":null,"format":"num"}`).join(",")}]}]', 'published', 'public', 5, now(), '🍸') returning id`,
  false,
).split("\n")[0];
asO(`select public.create_bucket('Tokyo eats', '🍜', 'oklch(84% 0.12 40)')`);
asO(`select public.create_bucket('Mexico City trip', '🌮', 'oklch(86% 0.13 85)')`);
const bid = (name) => sql(`select id from public.buckets where owner_id = '${uidO}' and name = '${name}'`);
const picks = (ns) => JSON.stringify(ns.map((n) => ({ stack: SID, pick: pid(n) })));
asO(`select public.add_bucket_picks('${bid("Mexico City trip")}', '${picks([1, 2, 3])}')`);
asO(`select public.add_bucket_picks('${bid("Tokyo eats")}', '${picks([4, 5])}')`);
psql(`update public.bucket_items set done_at = '2026-11-02T15:00:00Z' where owner_id = '${uidO}' and pick_id = '${pid(1)}'`, false);
psql(`update public.bucket_items set done_at = '2026-10-05T15:00:00Z' where owner_id = '${uidO}' and pick_id = '${pid(4)}'`, false);

const home = async (pg) => {
  await pg.goto(APP + "/");
  await pg.getByRole("tablist", { name: "Feed" }).waitFor();
  await pg.waitForTimeout(700);
};
const view = async (pg) => ({
  wordmark: (await pg.locator("header h1").innerText()).trim(),
  headerButtons: await pg.locator("header button").count(),
  title: await pg.getByRole("heading", { level: 2, name: /Bucket list/ }).count(),
  counts: (await pg.getByText(/^\d+ to do · \d+ done$/).allInnerTexts())[0] ?? null,
  ratio: (await pg.getByText(/^\d+ \/ \d+$/).allInnerTexts())[0] ?? null,
  bars: await pg.getByRole("list", { name: "Your buckets" }).locator("a [class*=homeFill]").evaluateAll((els) => els.map((el) => el.style.width)),
  tiles: await pg.getByRole("list", { name: "Your buckets" }).locator("a").evaluateAll((els) => els.map((el) => ({ label: el.getAttribute("aria-label"), top: Math.round(el.getBoundingClientRect().top), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))),
  newTile: await pg.getByRole("list", { name: "Your buckets" }).getByRole("button", { name: "New bucket" }).count(),
  howTo: await pg.getByText(/^Open a Stack and tap/).count(),
  feedTabs: await pg.getByRole("tablist", { name: "Feed" }).getByRole("tab").allInnerTexts(),
  oldMenu: await pg.locator("header [aria-haspopup=menu]").count(),
});

// ── HM-1: the header, the counts, one row of tiles. ──
await home(pageO);
const hm1 = await view(pageO);
const row = pageO.getByRole("list", { name: "Your buckets" });
hm1.scroll = await row.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right) }));
await shot(pageO, "hm-1-home");
await row.getByRole("link", { name: /^Mexico City trip/ }).click();
await pageO.getByRole("heading", { level: 1, name: "Mexico City trip" }).waitFor();
hm1.opened = new URL(pageO.url()).pathname;
check(
  "HM-1. Signed in with buckets: the usual \"stack.\" wordmark and no done button; no bucket list title, counts or overall bar; one row of 158×140 tiles each with a green bar in bucket order with New bucket last, scrolling sideways edge to edge; a tile opens its bucket page; no For you ▾ menu",
  hm1.wordmark === "stack." && hm1.headerButtons === 0 && hm1.title === 0 && hm1.counts === null && hm1.ratio === null && JSON.stringify(hm1.bars) === '["33.33333333333333%","50%"]' &&
    JSON.stringify(hm1.tiles.map((t) => t.label)) === '["Mexico City trip: 2 left, 1 done","Tokyo eats: 1 left, 1 done"]' && hm1.tiles.every((t) => t.w === 158 && t.h === 140) && new Set(hm1.tiles.map((t) => t.top)).size === 1 &&
    hm1.newTile === 1 && hm1.scroll.left === 0 && hm1.scroll.right === 390 && hm1.oldMenu === 0 && hm1.opened === `/${handleO}/buckets/mexico-city-trip`,
  JSON.stringify(hm1),
);

// ── HM-5: ticking on a bucket page, then Back: Home's counts and the tile follow. ──
await pageO.getByRole("button", { name: "Done: Baltra Bar" }).click();
await pageO.getByRole("button", { name: "Done: Baltra Bar" }).waitFor();
// The tick shows at once; Back once the server has it.
for (let i = 0; i < 50 && sql(`select done_at is not null from public.bucket_items where owner_id = '${uidO}' and pick_id = '${pid(2)}'`) !== "t"; i++) await pageO.waitForTimeout(100);
await pageO.goBack();
await pageO.getByRole("tablist", { name: "Feed" }).waitFor();
await pageO.getByRole("link", { name: "Mexico City trip: 1 left, 2 done" }).waitFor({ timeout: 6000 }).catch(() => {});
const hm5 = await view(pageO);
check(
  "HM-5. Ticking an item on a bucket page and coming Back: the tile says \"1 left, 2 done\" and its bar fills to 2/3",
  hm5.bars[0]?.startsWith("66.66") && hm5.tiles[0]?.label === "Mexico City trip: 1 left, 2 done",
  JSON.stringify(hm5),
);

// ── HM-2: New bucket from the row. ──
const hm2 = {};
await pageO.getByRole("list", { name: "Your buckets" }).getByRole("button", { name: "New bucket" }).click();
const dlg = pageO.getByRole("dialog", { name: "New bucket" });
await dlg.waitFor();
await dlg.getByLabel("Bucket name").fill("2026 Concerts");
await dlg.getByRole("button", { name: "Create bucket" }).click();
hm2.toast = await toast(pageO, "Bucket created");
await pageO.getByRole("list", { name: "Your buckets" }).getByRole("link", { name: /^2026 Concerts/ }).waitFor({ timeout: 6000 }).catch(() => {});
hm2.tiles = (await view(pageO)).tiles.map((t) => t.label);
check("HM-2. New bucket in the row opens the New bucket sheet; the new bucket shows first in the row", hm2.toast && hm2.tiles[0] === "2026 Concerts: 0 left, 0 done" && hm2.tiles.length === 3, JSON.stringify(hm2));

// ── HM-6: the For you | Following toggle. ──
const hm6 = {};
const feedTabs = pageO.getByRole("tablist", { name: "Feed" });
hm6.tabs = await feedTabs.getByRole("tab").allInnerTexts();
hm6.start = await feedTabs.getByRole("tab", { selected: true }).innerText();
await feedTabs.getByRole("tab", { name: "Following" }).click();
await pageO.getByText("Follow people whose taste you trust and their stacks land here.").waitFor({ timeout: 8000 }).catch(() => {});
hm6.following = { selected: await feedTabs.getByRole("tab", { selected: true }).innerText(), empty: await pageO.getByText("Follow people whose taste you trust and their stacks land here.").count() };
await feedTabs.getByRole("tab", { name: "For you" }).click();
await pageO.locator("article").first().waitFor({ timeout: 8000 }).catch(() => {});
hm6.forYou = { selected: await feedTabs.getByRole("tab", { selected: true }).innerText(), cards: await pageO.locator("article").count() };
check(
  "HM-6. \"Stacks\" with a For you | Following toggle: Following shows that feed (empty for someone who follows no one), For you comes back with cards",
  JSON.stringify(hm6.tabs) === '["For you","Following"]' && hm6.start === "For you" && hm6.following.selected === "Following" && hm6.following.empty === 1 && hm6.forYou.selected === "For you" && hm6.forYou.cards > 0,
  JSON.stringify(hm6),
);

// ── HM-3: no buckets and nothing done: the small ＋ New bucket square with how it works beside it (owner, Dec 6). ──
const ctxV = await browser.newContext(phone);
const pageV = await ctxV.newPage();
await signUp(pageV, "v", "Visit V");
await home(pageV);
const hm3 = await view(pageV);
await shot(pageV, "hm-3-empty");
{
  const newBtn = pageV.getByRole("list", { name: "Your buckets" }).getByRole("button", { name: "New bucket" });
  const tile = await newBtn.boundingBox();
  const text = await pageV.getByText(/^Open a Stack and tap/).boundingBox();
  hm3.square = tile && Math.round(tile.width) === 112 && Math.round(tile.height) === 112;
  hm3.beside = !!tile && !!text && text.x >= tile.x + tile.width && text.y < tile.y + tile.height && text.y + text.height > tile.y;
  hm3.dashedBox = await pageV.locator("[class*=howTo]").count();
  // RI-3 (10i, Dec 13): the how-to shows the bar's drawn bookmark, not 🔖.
  hm3.bookmark = await pageV.getByText(/^Open a Stack and tap/).evaluate((p) => !!p.querySelector("svg[data-bar-icon=save]") && !p.textContent.includes("🔖"));
  await newBtn.click();
  hm3.opens = await pageV.locator("[role=dialog][aria-labelledby=bucket-sheet-title]").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await pageV.keyboard.press("Escape");
  await pageV.locator("[role=dialog][aria-labelledby=bucket-sheet-title]").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
}
check(
  "HM-3. No buckets and nothing done: no title, counts or bar, no tiles and no dashed box; just the 112 px ＋ New bucket square with how it works beside it, and the square opens New bucket",
  hm3.title === 0 && hm3.counts === null && hm3.ratio === null && hm3.howTo === 1 && hm3.tiles.length === 0 && hm3.newTile === 1 && hm3.square && hm3.beside && hm3.dashedBox === 0 && hm3.opens && hm3.bookmark,
  JSON.stringify(hm3),
);

// ── HM-7: signed out, no bucket section. ──
const ctxS = await browser.newContext(phone);
const pageS = await ctxS.newPage();
await home(pageS);
const hm7 = await view(pageS);
await shot(pageS, "hm-7-signed-out");
check(
  "HM-7. Signed out: the usual wordmark and no bucket section; \"Stacks\" with For you | Following stays",
  hm7.wordmark === "stack." && hm7.headerButtons === 0 && hm7.title === 0 && hm7.counts === null && hm7.howTo === 0 && hm7.tiles.length === 0 && JSON.stringify(hm7.feedTabs) === '["For you","Following"]',
  JSON.stringify(hm7),
);

// ── HM-9: switching accounts on an open Home, with A's request held and B's first one failing: nothing of A's
// buckets or counts shows for B, and B's own bucket does. ──
const hm9 = {};
const uidV = sql(`select id from public.profiles where handle = '${`h${RUN}v`.slice(0, 30)}'`);
psql(`begin; set local "request.jwt.claims" = '{"sub":"${uidV}","role":"authenticated"}'; set local role authenticated; select public.create_bucket('Bravo ${RUN}', '⭐', 'oklch(84% 0.09 260)'); commit;`, false);
const aNames = ["Mexico City trip", "Tokyo eats", "2026 Concerts"];
await home(pageO);
hm9.aCounts = (await view(pageO)).counts;
let releaseA = () => {};
const seen = { aHeld: 0, bFailed: 0 };
let holdA = true;
let failB = 1;
await ctxO.route("**/rest/v1/rpc/bucket_tiles", async (route) => {
  const owner = JSON.parse(route.request().postData() || "{}").p_owner;
  if (owner === uidO && holdA) {
    holdA = false;
    seen.aHeld++;
    await new Promise((r) => (releaseA = r));
    return route.continue().catch(() => {});
  }
  if (owner === uidV && failB > 0) {
    failB--;
    seen.bFailed++;
    return route.fulfill({ status: 500, contentType: "application/json", body: '{"code":"XX000","message":"forced by the test"}' });
  }
  return route.continue();
});
try {
  // A's Home reads its tiles again (Explore, then Home): that request is held.
  const nav = pageO.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /^Explore/ }).click();
  await pageO.waitForURL("**/explore");
  await nav.getByRole("link", { name: /^Home/ }).click();
  await pageO.getByRole("tablist", { name: "Feed" }).waitFor();
  for (let i = 0; i < 50 && !seen.aHeld; i++) await pageO.waitForTimeout(100);
  // A logs out in another tab; this Home stays open and follows.
  const tab2 = await ctxO.newPage();
  await tab2.goto(APP + "/profile");
  await tab2.getByRole("button", { name: "Profile menu" }).click();
  await tab2.getByRole("button", { name: "Log out" }).click();
  await pageO.getByRole("region", { name: "Bucket list" }).waitFor({ state: "detached", timeout: 10000 });
  hm9.signedOutHere = true;
  // From here on, nothing of A's may show on this page.
  const sightings = [];
  let watching = true;
  const watch = (async () => {
    while (watching) {
      const text = await pageO.evaluate(() => document.body.innerText).catch(() => "");
      for (const x of [...aNames, hm9.aCounts]) if (text.includes(x)) sightings.push(x);
      await new Promise((r) => setTimeout(r, 40));
    }
  })();
  // B signs in on this same page (Save on a card asks first).
  await pageO.locator("article").first().getByRole("button", { name: "Save", exact: true }).click();
  await pageO.getByRole("button", { name: "Continue with email" }).click();
  const emailV = `home.${RUN}.v@stack.test`;
  await pageO.getByLabel("Email address").fill(emailV);
  const after = Date.now() - 1000;
  await pageO.getByRole("button", { name: "Send code" }).click();
  await pageO.getByLabel("6-digit code").fill(await latestCode(emailV, after));
  await pageO.getByRole("region", { name: "Bucket list" }).waitFor({ timeout: 10000 });
  await pageO.getByRole("list", { name: "Your buckets" }).getByRole("link", { name: new RegExp(`^Bravo ${RUN}`) }).waitFor({ timeout: 10000 }).catch(() => {});
  // A's held answer arrives now, late.
  const late = pageO.waitForResponse((r) => r.url().includes("/rest/v1/rpc/bucket_tiles") && JSON.parse(r.request().postData() || "{}").p_owner === uidO, { timeout: 10000 }).catch(() => null);
  releaseA();
  hm9.lateStatus = (await late)?.status() ?? null;
  await pageO.waitForTimeout(1500);
  watching = false;
  await watch;
  hm9.sightings = [...new Set(sightings)];
  hm9.after = await view(pageO);
  hm9.seen = seen;
  await shot(pageO, "hm-9-switched");
} catch (e) {
  hm9.error = String(e.message || e).split("\n")[0];
  releaseA();
}
await ctxO.unroute("**/rest/v1/rpc/bucket_tiles");
check(
  "HM-9. Switching accounts on an open Home (A logged out elsewhere, B signed in here) while A's request is held and B's first one fails: none of A's bucket names or counts ever show for B, A's late answer is dropped, and B sees only its own bucket",
  !hm9.error && hm9.signedOutHere && hm9.seen.aHeld === 1 && hm9.seen.bFailed === 1 && hm9.lateStatus === 200 && hm9.sightings.length === 0 &&
    JSON.stringify(hm9.after.tiles.map((t) => t.label)) === `["Bravo ${RUN}: 0 left, 0 done"]`,
  JSON.stringify(hm9),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
