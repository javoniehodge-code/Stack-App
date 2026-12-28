// Tap-to-top (docs/profile-v2-plan.md › Mobile space and scrolling, TT-1 and TT-2): tapping the bottom-bar tab you're
// on scrolls its screen to the top (smoothly, or at once with Reduce Motion), without a reload or a history step;
// Profile keeps its tab; at the top it changes nothing; other tabs and Explore's search results navigate as before.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (top.<run>.*@stack.test) and their data, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/tap-to-top.e2e.mjs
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
if (sql("select to_regprocedure('public.delete_stacks(uuid[],text,uuid)') is not null") !== "t") refuse("the bulk_delete migration isn't applied");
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
async function signUp(page, tag) {
  const email = `top.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Top ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`t${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);




// Enough to scroll everywhere: 14 Public Stacks (the feed and Profile), 12 drafts, a follow and 28 likes and saves in the Inbox.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (let i = 1; i <= 14; i++)
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Top ${i} ${RUN}', '[{"label":null,"lines":[${line("One")},${line("Two")},${line("Three")}]}]', 'published', 'public', 3, now() - interval '${i} minutes')`,
    false,
  );
for (let i = 1; i <= 12; i++) psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":2,"title":"Draft ${i} ${RUN}","sections":[]}', 'build')`, false);
const uidB = crypto.randomUUID();
created.push(`top.${RUN}.b@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidB}', 'top.${RUN}.b@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidB}', 't${RUN}b', 'Top B') on conflict (id) do update set handle = excluded.handle`, false);
psql(`insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uid}')`, false);
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id, created_at) select '${uid}', '${uidB}', t, s.id, now() - interval '1 minute' from public.stacks s, unnest(array['like', 'save']) t where s.author_id = '${uid}'`,
  false,
);

const nav = () => page.getByRole("navigation", { name: "Main" });
const where = () => new URL(page.url()).pathname + new URL(page.url()).search;
const idx = () => page.evaluate(() => navigation.currentEntry?.index ?? -1);
// The screen's scroll position: the page, or its tallest box that scrolls up and down.
const scrollOf = () =>
  page.evaluate(() => {
    const doc = document.scrollingElement.scrollTop;
    const boxes = [...document.querySelectorAll("main *")].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 40);
    const box = boxes.sort((a, b) => b.clientHeight - a.clientHeight)[0];
    return Math.round(doc + (box ? box.scrollTop : 0));
  });
const scrollDown = () =>
  page.evaluate(() => {
    window.scrollTo(0, 2000);
    for (const el of document.querySelectorAll("main *")) if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 40) el.scrollTop = 1500;
  });
const mark = () => page.evaluate(() => (window.__tapTop = 1));
const marked = () => page.evaluate(() => window.__tapTop === 1);

async function tapTop(path, label, after = 1500) {
  await page.goto(APP + path);
  await page.waitForTimeout(1500);
  await scrollDown();
  await page.waitForTimeout(400);
  const down = await scrollOf();
  const i = await idx();
  await mark();
  await nav().getByRole("link", { name: label, exact: true }).click();
  await page.waitForTimeout(after);
  return { down, top: await scrollOf(), at: where(), steps: (await idx()) - i, same: await marked() };
}

// TT-1
const tt1 = {};
tt1.home = await tapTop("/", "Home");
tt1.explore = await tapTop("/explore", "Explore");
tt1.profile = await tapTop("/profile", "Profile");
tt1.drafts = await tapTop("/profile?tab=drafts", "Profile");
tt1.drafts.selected = (await page.getByRole("tab", { selected: true }).innerText()).trim();
tt1.inbox = await tapTop("/notifications", /^Inbox/);
// Reduce Motion: at once.
{
  await page.emulateMedia({ reducedMotion: "reduce" });
  tt1.reduced = await tapTop("/", "Home", 120);
  await page.emulateMedia({ reducedMotion: "no-preference" });
}
await shot("tt-1-home-top");
const atTop = (x, path) => x.down > 300 && x.top === 0 && x.at === path && x.steps === 0 && x.same;
check(
  "TT-1. Scrolled down, tapping the tab you're on goes to the top without a reload or history step: Home, Explore, Profile (Stacks, and Drafts, which stays selected) and Inbox; with Reduce Motion it's there at once",
  atTop(tt1.home, "/") && atTop(tt1.explore, "/explore") && atTop(tt1.profile, "/profile") && atTop(tt1.drafts, "/profile?tab=drafts") && /^Drafts/.test(tt1.drafts.selected) &&
    atTop(tt1.inbox, "/notifications") && atTop(tt1.reduced, "/"),
  JSON.stringify(tt1),
);

// TT-2
const tt2 = {};
await page.goto(APP + "/");
await page.waitForTimeout(1500);
let i = await idx();
await mark();
await nav().getByRole("link", { name: "Home", exact: true }).click();
await page.waitForTimeout(1000);
tt2.atTop = { top: await scrollOf(), at: where(), steps: (await idx()) - i, same: await marked() };
await nav().getByRole("link", { name: "Explore", exact: true }).click();
await page.waitForURL("**/explore", { timeout: 10000 }).catch(() => {});
tt2.otherTab = where();
await page.goto(APP + "/explore?q=Top");
await page.waitForTimeout(1500);
await nav().getByRole("link", { name: "Explore", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/explore" && !u.search, { timeout: 10000 }).catch(() => {});
tt2.searchResults = where();
check(
  "TT-2. At the top, tapping Home changes nothing (no reload, no history step); another tab still navigates; Explore with search results open still goes back to Explore's start",
  tt2.atTop.top === 0 && tt2.atTop.at === "/" && tt2.atTop.steps === 0 && tt2.atTop.same && tt2.otherTab === "/explore" && tt2.searchResults === "/explore",
  JSON.stringify(tt2),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
