// Back closes Share and sign-in sheets (docs/profile-v2-plan.md, BK-1 to BK-7): on the feed and a Stack page the share
// sheet closes with Back, Escape and the blank space beside the pages, staying put; signed out, a sign-in sheet closes
// with Back and Escape on the profile; signing up from it completes the follow with no extra step, and Back while
// Create account is saving keeps the sheet.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (sheets.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/back-sheets.e2e.mjs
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
  const email = `sheets.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Sheets ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`k${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);




// The owner O, made directly, with one Public Stack (newest, so it leads the feed).
const uidO = crypto.randomUUID(), handleO = `k${RUN}o`.slice(0, 30);
created.push(`sheets.${RUN}.o@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidO}', 'sheets.${RUN}.o@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidO}', '${handleO}', 'Sheet Owner') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidO}', 'Sheets ${RUN}', '[{"label":null,"lines":[${line("One pick")}]}]', 'published', 'public', 1, now())`,
  false,
);
const where = () => new URL(page.url()).pathname;
const idx = () => page.evaluate(() => navigation.currentEntry?.index ?? -1).catch(() => -1);
const focusIs = (label) => page.evaluate((l) => document.activeElement?.getAttribute("aria-label") === l, label);
const shareDlg = () => page.getByRole("dialog", { name: "Share stack" });
const gone = (loc) => loc.waitFor({ state: "detached", timeout: 4000 }).then(() => true).catch(() => false);
async function blankBesidePages() {
  const box = await page.locator("[class*=pages]").first().boundingBox();
  await page.mouse.click(box.x + 6, box.y + box.height / 2);
}

// BK-1: the feed card's Share, then the Stack page's.
const b1 = {};
await page.goto(APP + "/");
const card = page.locator("[class*=FeedCard]", { hasText: `Sheets ${RUN}` }).first();
await card.waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
const feedShare = card.getByRole("button", { name: "Share", exact: true });
await feedShare.scrollIntoViewIfNeeded();
const i0 = await idx();
const y0 = await page.evaluate(() => document.querySelector("[class*=feedScroll]")?.scrollTop ?? window.scrollY);
const feedCase = async (how) => {
  await feedShare.click();
  await shareDlg().waitFor();
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else if (how === "escape") await page.keyboard.press("Escape");
  else await blankBesidePages();
  const shut = await gone(shareDlg());
  await page.waitForTimeout(400);
  const r = { how, shut, at: where(), steps: (await idx()) - i0, focus: await focusIs("Share").catch(() => false), y: await page.evaluate(() => document.querySelector("[class*=feedScroll]")?.scrollTop ?? window.scrollY).catch(() => -1) };
  if (r.at !== "/" || !r.shut) {
    await page.goto(APP + "/");
    await card.waitFor({ timeout: 15000 });
  }
  return r;
};
b1.feed = [await feedCase("back"), await feedCase("escape"), await feedCase("blank")];
await shot("bk-1-feed");
// Open the Stack from the feed, Share, Back: still on the Stack; one more Back: the feed.
await card.getByText(`Sheets ${RUN}`).first().click();
await page.waitForURL((u) => u.pathname !== "/", { timeout: 10000 });
await page.getByRole("button", { name: "Share", exact: true }).first().waitFor();
const stackPath = where();
const iS = await idx();
const stackCase = async (how) => {
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await shareDlg().waitFor();
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else if (how === "escape") await page.keyboard.press("Escape");
  else await blankBesidePages();
  const shut = await gone(shareDlg());
  await page.waitForTimeout(400);
  const r = { how, shut, at: where(), steps: (await idx()) - iS, focus: await focusIs("Share").catch(() => false) };
  if (r.at !== stackPath || !r.shut) {
    await page.goto(APP + stackPath);
    await page.getByRole("button", { name: "Share", exact: true }).first().waitFor();
  }
  return r;
};
b1.stack = [await stackCase("back"), await stackCase("escape"), await stackCase("blank")];
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.waitForTimeout(1200);
b1.leave = { at: where(), steps: (await idx()) - iS };
const stayed = (x, at, y) => x.shut && x.at === at && x.steps === 0 && x.focus && (y === undefined || Math.abs(x.y - y) <= 2);
check(
  "BK-1. The share sheet closes with Back, Escape and the blank space beside the pages: on the feed it stays on the same Stack (same scroll), on a Stack opened from the feed it stays on the Stack; no extra history step, focus back on Share; one more Back from the Stack returns to the feed",
  b1.feed.every((x) => stayed(x, "/", y0)) && b1.stack.every((x) => stayed(x, stackPath)) && b1.leave.at === "/" && b1.leave.steps === -1,
  JSON.stringify(b1),
);

// BK-2: signed out on O's profile, Follow's sign-in sheet closes with Back, Escape and Not now, on the profile.
const b2 = {};
const signInSheet = () => page.getByRole("button", { name: "Continue with email" });
await page.goto(APP + "/" + handleO);
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(500);
const iP = await idx();
const follow = () => page.locator("[class*=heroNameRow]").getByRole("button", { name: /^Follow(ing)?$/ });
for (const how of ["back", "escape", "notnow"]) {
  await follow().click();
  await signInSheet().waitFor();
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else if (how === "escape") await page.keyboard.press("Escape");
  else await page.getByRole("button", { name: "Not now" }).click();
  const shut = await gone(signInSheet());
  await page.waitForTimeout(400);
  b2[how] = { shut, at: where(), steps: (await idx()) - iP };
}
await shot("bk-2");
check(
  "BK-2. Signed out, Follow's sign-in sheet closes with Back, Escape and Not now, staying on the profile with no extra history step",
  ["back", "escape", "notnow"].every((k) => b2[k].shut && b2[k].at === "/" + handleO && b2[k].steps === 0),
  JSON.stringify(b2),
);

// BK-4: profiles whose handles start like the editor's routes (newyork, createlists) keep the sign-in sheet's Back.
const b4 = {};
for (const pre of ["new", "create"]) {
  const id = crypto.randomUUID(), handle = `${pre}${RUN}`.slice(0, 30);
  created.push(`sheets.${RUN}.${pre}@stack.test`);
  psql(`insert into auth.users (id, email) values ('${id}', 'sheets.${RUN}.${pre}@stack.test')`, false);
  psql(`insert into public.profiles (id, handle, name) values ('${id}', '${handle}', 'Edge ${pre}') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
  await page.goto(APP + "/" + handle);
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await page.waitForTimeout(500);
  const i = await idx();
  await follow().click();
  await signInSheet().waitFor();
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  const shut = await gone(signInSheet());
  await page.waitForTimeout(400);
  b4[pre] = { handle, shut, at: where(), steps: (await idx()) - i };
}
check(
  "BK-4. On profiles whose handles start like the editor's routes (new…, create…), Back closes the sign-in sheet and stays on the profile with no extra history step",
  ["new", "create"].every((k) => b4[k].shut && b4[k].at === "/" + b4[k].handle && b4[k].steps === 0),
  JSON.stringify(b4),
);
await page.goto(APP + "/" + handleO);
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(500);

// BK-3: sign up from that sheet; Back while Create account is saving keeps it; then the follow is done, no extra step.
const b3 = {};
{
  const email = `sheets.${RUN}.s@stack.test`;
  created.push(email);
  b3.i = await idx();
  await follow().click();
  await signInSheet().click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill("Sheets S");
  await page.getByLabel("Username").fill(`k${RUN}s`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route("**/rest/v1/rpc/create_profile", async (r) => {
    await gate;
    await r.continue();
  });
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.waitForTimeout(500);
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await page.waitForTimeout(800);
  b3.keptWhileSaving = { sheet: await page.getByRole("heading", { name: "Make it yours" }).isVisible(), at: where() };
  release();
  b3.closed = await gone(page.getByRole("heading", { name: "Make it yours" }));
  await page.unroute("**/rest/v1/rpc/create_profile");
  await page.waitForTimeout(2000);
  const uidS = sql(`select id from auth.users where email = '${email}'`);
  b3.after = { at: where(), steps: (await idx()) - b3.i, follows: sql(`select count(*) from public.follows where follower_id = '${uidS}' and followee_id = '${uidO}'`), button: await follow().innerText() };
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await page.waitForTimeout(1200);
  b3.leave = { at: where() };
}
check(
  "BK-3. Back while Create account is saving keeps the sheet; once saved the sheet closes, the follow is done (Following), no extra history step remains and one more Back leaves the profile",
  b3.keptWhileSaving.sheet && b3.keptWhileSaving.at === "/" + handleO && b3.closed && b3.after.at === "/" + handleO && b3.after.steps === 0 && b3.after.follows === "1" && b3.after.button === "Following" && b3.leave.at !== "/" + handleO,
  JSON.stringify(b3),
);

// BK-5 to BK-7, signed in as S (from BK-3) with one Public Stack: Profile › hold › Share, Manage stacks › Share and
// your profile's ⋯ › Share profile close with Back and Escape where they were opened, with no history step left and
// focus back on what opened them.
const uidS = sql(`select id from auth.users where email = 'sheets.${RUN}.s@stack.test'`);
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidS}', 'Mine ${RUN}', '[{"label":null,"lines":[${line("My pick")}]}]', 'published', 'public', 1, now())`,
  false,
);
const tileOf = () => page.locator("[data-tile-id]", { hasText: `Mine ${RUN}` }).first();
async function holdTile() {
  await tileOf().scrollIntoViewIfNeeded();
  const b = await tileOf().boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await page.waitForTimeout(300);
}
const focusTile = () => page.evaluate(() => !!document.activeElement?.closest("[data-tile-id]"));
const b5 = {};
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(600);
const i5 = await idx();
// Put things back where they were if a round left Profile (or left the sheet open), so the next round runs.
const back5 = async () => {
  await page.goto(APP + "/profile");
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await page.waitForTimeout(600);
};
for (const how of ["back", "escape", "blank"]) {
  await holdTile();
  await page.getByRole("dialog", { name: `Actions for Mine ${RUN}` }).getByRole("button", { name: /Share/ }).click();
  await shareDlg().waitFor();
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else if (how === "escape") await page.keyboard.press("Escape");
  else await blankBesidePages();
  const shut = await gone(shareDlg());
  await page.waitForTimeout(400);
  b5[how] = { shut, at: where(), steps: (await idx()) - i5, focus: await focusTile().catch(() => false) };
  if (b5[how].at !== "/profile" || !shut) await back5();
}
check(
  "BK-5. Profile › hold a Stack › Share: Back, Escape and the blank space close the share sheet on Profile, no extra history step, focus back on the tile",
  ["back", "escape", "blank"].every((k) => b5[k].shut && b5[k].at === "/profile" && b5[k].steps === 0 && b5[k].focus),
  JSON.stringify(b5),
);

const b6 = {};
await page.goto(APP + "/settings/stacks");
const manageShare = page.getByRole("button", { name: `Share Mine ${RUN}` });
await manageShare.waitFor({ timeout: 10000 });
await page.waitForTimeout(500);
const i6 = await idx();
for (const how of ["back", "escape"]) {
  await manageShare.click();
  await shareDlg().waitFor();
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else await page.keyboard.press("Escape");
  const shut = await gone(shareDlg());
  await page.waitForTimeout(400);
  b6[how] = { shut, at: where(), steps: (await idx()) - i6, focus: await focusIs(`Share Mine ${RUN}`).catch(() => false) };
  if (b6[how].at !== "/settings/stacks" || !shut) {
    await page.goto(APP + "/settings/stacks");
    await manageShare.waitFor();
  }
}
check(
  "BK-6. Manage stacks › Share: Back and Escape close the share sheet there, no extra history step, focus back on Share",
  ["back", "escape"].every((k) => b6[k].shut && b6[k].at === "/settings/stacks" && b6[k].steps === 0 && b6[k].focus),
  JSON.stringify(b6),
);

const b7 = {};
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(600);
const i7 = await idx();
const profileShare = () => page.getByRole("dialog", { name: "Share profile" });
for (const how of ["back", "escape"]) {
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("dialog", { name: "Profile menu" }).getByRole("button", { name: /Share profile/ }).click();
  await profileShare().waitFor();
  // Focus stays in the card once the menu has closed (the menu's own refocus doesn't take it back to ⋯).
  await page.waitForTimeout(300);
  const inside = await page.evaluate(() => !!document.activeElement?.closest("[tabindex='-1']")?.querySelector("[role=dialog][aria-labelledby=ps-title]"));
  if (how === "back") await page.goBack({ waitUntil: "commit" }).catch(() => {});
  else await page.keyboard.press("Escape");
  const shut = await gone(profileShare());
  await page.waitForTimeout(400);
  b7[how] = { inside, shut, at: where(), steps: (await idx()) - i7, focus: await focusIs("Profile menu").catch(() => false) };
  if (b7[how].at !== "/profile" || !shut) await back5();
}
check(
  "BK-7. Your profile's ⋯ › Share profile: focus stays in the share card; Back and Escape close it on Profile, no extra history step, focus back on ⋯",
  ["back", "escape"].every((k) => b7[k].inside && b7[k].shut && b7[k].at === "/profile" && b7[k].steps === 0 && b7[k].focus),
  JSON.stringify(b7),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
