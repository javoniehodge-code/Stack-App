// Page scrolling (docs/profile-v2-plan.md › Mobile space and scrolling, PS-1, PS-2, PS-4 and PS-5; PS-3 is in cards 13 and
// explore 17): the browse screens scroll as the page with their headers scrolling away, the bar, sheets and toasts
// stay on the screen, the editor keeps its full-screen layout (the Stack page: stack-page.e2e.mjs), cream to every edge.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (page.<run>.*@stack.test) and their data, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/page-scroll.e2e.mjs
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
  const email = `page.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Page ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`p${RUN}${tag}`.slice(0, 30));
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
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Page ${i} ${RUN}', '[{"label":null,"lines":[${line("One")},${line("Two")},${line("Three")}]}]', 'published', 'public', 3, now() - interval '${i} minutes')`,
    false,
  );
for (let i = 1; i <= 12; i++) psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":2,"title":"Draft ${i} ${RUN}","sections":[]}', 'build')`, false);
const uidB = crypto.randomUUID();
created.push(`page.${RUN}.b@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidB}', 'page.${RUN}.b@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidB}', 'p${RUN}b', 'Page B') on conflict (id) do update set handle = excluded.handle`, false);
psql(`insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uid}')`, false);
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id, created_at) select '${uid}', '${uidB}', t, s.id, now() - interval '1 minute' from public.stacks s, unnest(array['like', 'save']) t where s.author_id = '${uid}'`,
  false,
);

const handle = `p${RUN}a`;
const nav = (pg = page) => pg.getByRole("navigation", { name: "Main" });

// One screen: does the page scroll (and no box inside it), does the header scroll away, does the bar stay put?
async function layout(pg, path) {
  await pg.goto(APP + path);
  await pg.waitForTimeout(1500);
  return pg.evaluate(() => {
    const boxes = [...document.querySelectorAll("main *")].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 200);
    const bar = document.querySelector("nav[aria-label=Main]");
    const head = document.querySelector("main > header, main > div:first-child");
    const barBottom0 = bar && Math.round(innerHeight - bar.getBoundingClientRect().bottom);
    const headTop0 = Math.round(head.getBoundingClientRect().top);
    const pageScrolls = document.documentElement.scrollHeight > innerHeight + 100;
    window.scrollTo(0, 400);
    const r = {
      pageScrolls,
      scrolled: Math.round(window.scrollY),
      // As far as it can go: 400, or less on a tall screen when the page has less than that to scroll.
      most: Math.min(400, Math.round(document.scrollingElement.scrollHeight - window.innerHeight)),
      innerBoxes: boxes.length,
      headGone: Math.round(head.getBoundingClientRect().top) < headTop0 - 300,
      barSame: bar ? Math.round(innerHeight - bar.getBoundingClientRect().bottom) === barBottom0 : null,
    };
    window.scrollTo(0, 0);
    return r;
  });
}

// PS-1 on an iPhone and a Pixel size; someone's profile signed out.
const ps1 = {};
const pixel = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
const px = await pixel.newPage();
const visitor = await (await browser.newContext(phone)).newPage();
for (const p of ["/", "/explore", "/profile", "/notifications"]) {
  ps1[p] = await layout(page, p);
  ps1[`pixel ${p}`] = await layout(px, p);
}
ps1.visitor = await layout(visitor, `/${handle}`);
const scrollsOk = (r) => r.pageScrolls && r.scrolled === r.most && r.scrolled >= 300 && r.innerBoxes === 0 && r.headGone && r.barSame !== false;
// Settings and a follow list are short: the page is their only scroller, and nothing inside them scrolls.
ps1["/settings"] = await layout(page, "/settings");
ps1.followers = await layout(page, `/u/${handle}/followers`);
const shortOk = (r) => r.innerBoxes === 0 && r.barSame !== false;
await page.goto(APP + "/");
await page.waitForTimeout(1200);
await page.evaluate(() => window.scrollTo(0, 600));
await shot("ps-1-home-scrolled");
check(
  "PS-1. Home, Explore, Profile, Inbox and someone's profile (iPhone and Pixel sizes) scroll as the page with no box inside scrolling, the header scrolls away and the bar stays at the bottom; Settings and a follow list have no inner scroller either",
  ["/", "/explore", "/profile", "/notifications", "pixel /", "pixel /explore", "pixel /profile", "pixel /notifications", "visitor"].every((k) => scrollsOk(ps1[k])) && shortOk(ps1["/settings"]) && shortOk(ps1.followers),
  JSON.stringify(ps1),
);

// PS-2: scrolled down on Home, Share covers the screen and the page stays still; closing it leaves the place.
const ps2 = {};
await page.goto(APP + "/");
await page.getByRole("button", { name: "Share", exact: true }).first().waitFor();
await page.evaluate(() => window.scrollTo(0, 900));
await page.waitForTimeout(300);
const share = page.getByRole("button", { name: "Share", exact: true }).filter({ visible: true });
await share.nth(1).click().catch(() => share.first().click());
const dlg = page.getByRole("dialog", { name: "Share stack" });
await dlg.waitFor();
await page.waitForTimeout(400);
ps2.before = await page.evaluate(() => Math.round(window.scrollY));
ps2.cover = await page.evaluate(() => {
  const d = document.querySelector("[role=dialog][aria-modal=true]");
  let scrim = d;
  while (scrim && getComputedStyle(scrim).position !== "fixed") scrim = scrim.parentElement;
  const r = scrim?.getBoundingClientRect();
  return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom - innerHeight), w: Math.round(r.width) } : null;
});
await page.mouse.wheel(0, 600);
await page.waitForTimeout(400);
ps2.afterWheel = await page.evaluate(() => Math.round(window.scrollY));
await page.keyboard.press("Escape");
await dlg.waitFor({ state: "detached" });
await page.waitForTimeout(300);
ps2.afterClose = await page.evaluate(() => Math.round(window.scrollY));
ps2.locked = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
// The sign-in sheet, signed out, scrolled down on someone's profile: Follow opens it over the whole screen.
await visitor.goto(APP + `/${handle}`);
await visitor.waitForTimeout(1200);
await visitor.evaluate(() => window.scrollTo(0, 500));
await visitor.getByRole("button", { name: "Follow", exact: true }).first().click({ force: true }).catch(() => {});
ps2.signIn = await visitor.evaluate(() => {
  const d = document.querySelector("[role=dialog][aria-modal=true]");
  if (!d) return null;
  let scrim = d;
  while (scrim && getComputedStyle(scrim).position !== "fixed") scrim = scrim.parentElement;
  const r = scrim?.getBoundingClientRect();
  return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom - innerHeight) } : null;
});
// A toast, scrolled down: above the bar, on the screen.
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(800);
await page.evaluate(() => window.scrollTo(0, 700));
await page.waitForTimeout(200);
await page.getByRole("button", { name: "Select", exact: true }).click({ force: true });
await page.locator("[data-tile-id]").first().click();
const selectBar = page.getByRole("region", { name: /selected$/ });
await selectBar.waitFor();
await page.evaluate(() => window.scrollTo(0, 1200));
await page.waitForTimeout(300);
ps2.selectBarTop = await selectBar.evaluate((el) => Math.round(innerHeight - el.getBoundingClientRect().bottom));
ps2.selectScrolled = await page.evaluate(() => Math.round(window.scrollY));
await shot("ps-5-select-pinned");
await page.getByRole("button", { name: "Cancel", exact: true }).click();
check(
  "PS-2. Scrolled down, Share and the sign-in sheet cover the whole screen, the page behind doesn't scroll while Share is open, and closing it leaves the page where it was",
  ps2.before > 300 && ps2.cover && ps2.cover.top === 0 && ps2.cover.bottom === 0 && ps2.afterWheel === ps2.before && ps2.afterClose === ps2.before && ps2.locked !== "hidden" &&
    ps2.signIn && ps2.signIn.top === 0 && ps2.signIn.bottom === 0,
  JSON.stringify(ps2),
);

// PS-4: the editor and a Stack's page keep their full-screen layout.
const ps4 = {};
for (const [k, p] of [["editor", "/new"], ["stack", null]]) {
  if (p) await page.goto(APP + p);
  else {
    await page.goto(APP + "/");
    await page.locator("article [class*=pmTitle]").first().click();
    await page.waitForURL((u) => u.pathname !== "/", { timeout: 10000 });
  }
  await page.waitForTimeout(1500);
  ps4[k] = await page.evaluate(() => ({ page: !!document.querySelector("[data-page]"), docScrolls: document.documentElement.scrollHeight > innerHeight + 1, path: location.pathname }));
}
check(
  "PS-4. The editor keeps its full-screen layout (the page itself doesn't scroll); a Stack's page scrolls as the page since PR 3 (stack-page.e2e.mjs)",
  !ps4.editor.page && !ps4.editor.docScrolls && ps4.stack.page && ps4.stack.path !== "/",
  JSON.stringify(ps4),
);

// PS-5: cream to every edge, in landscape too; nothing sideways at 320 px; Select's bar pinned (measured above).
const land = await (await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })).newPage();
await land.goto(APP + `/${handle}`);
await land.waitForTimeout(1200);
const edges = await land.evaluate(() => ({ html: getComputedStyle(document.documentElement).backgroundColor, body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.querySelector("[data-page]")).backgroundColor }));
const narrow = await (await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })).newPage();
const wide = [];
for (const p of ["/", "/explore", "/profile", "/notifications", "/settings", `/${handle}`]) {
  await narrow.goto(APP + p);
  await narrow.waitForTimeout(1000);
  if (await narrow.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) wide.push(p);
}
check(
  "PS-5. Cream to every edge (no grey beside the column, landscape included); nothing scrolls sideways at 320 px; Select mode's dark bar stays pinned near the bottom while Profile scrolls",
  edges.html === edges.app && edges.body === edges.app && wide.length === 0 && ps2.selectScrolled > 800 && ps2.selectBarTop >= 0 && ps2.selectBarTop <= 40,
  JSON.stringify({ edges, wide, selectBarTop: ps2.selectBarTop, selectScrolled: ps2.selectScrolled }),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
