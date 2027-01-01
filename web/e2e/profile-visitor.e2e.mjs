// Profile v2, P9 (docs/profile-v2-plan.md): someone else's profile as the owner's Dec 3 view (VP-1 to VP-9): Back and ⋯,
// the name with Follow, counts, Connect, the profile tabs pack's tabs (Stacks, Lists, Reposts), Public Stacks pinned first;
// Share profile, Report and Block; Follow (also from signed out); links or No links yet; the owner's own profile and old addresses unchanged.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (visit.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-visitor.e2e.mjs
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
  const email = `visit.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Visit ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`v${RUN}${tag}`.slice(0, 30));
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
const uidV = await signUp(page, "v");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);



// The owner O (signed in in its own window): 8 Public Stacks (P2 pinned first, P5 second, the rest newest first), one
// Private, one Invite Only and a draft, all with names that must never reach a visitor; an Instagram link. O2: one
// Public Stack and no links (made directly, never signed in).
const ctxO = await browser.newContext(phone);
const pageO = await ctxO.newPage();
const uidO = await signUp(pageO, "o");
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const addStack = (owner, n, vis, days) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${owner}', '${n} ${RUN}', '[{"label":null,"lines":[${line(n + " pick")}]}]', 'published', '${vis}', 1, now() - interval '${days} days')`,
    false,
  );
for (let i = 1; i <= 8; i++) addStack(uidO, `P${i}`, "public", 20 - i);
addStack(uidO, "Secret", "private", 1);
addStack(uidO, "Hidden", "unlisted", 1);
psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uidO}', '{"v":2,"title":"Draftish ${RUN}","sections":[]}', 'build')`, false);
const sidOf = (n) => sql(`select id from public.stacks where title = '${n} ${RUN}'`);
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uidO}', '${sidOf("P2")}', 1), ('${uidO}', '${sidOf("P5")}', 2)`, false);
psql(`update public.profiles set socials = '{"instagram":"visit${RUN}"}' where id = '${uidO}'`, false);
const uidO2 = crypto.randomUUID(), handleO2 = `v${RUN}o2`.slice(0, 30);
created.push(`visit.${RUN}.o2@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidO2}', 'visit.${RUN}.o2@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidO2}', '${handleO2}', 'Solo Two') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
addStack(uidO2, "Only", "public", 2);

const ctxS = await browser.newContext(phone);
const pageS = await ctxS.newPage();
const toast = (pg, text) => pg.getByText(text).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
const where = (pg) => new URL(pg.url()).pathname + new URL(pg.url()).search;
async function visit(pg, handle) {
  await pg.goto(APP + "/" + handle);
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  await pg.waitForTimeout(500);
}
const tileTitles = (pg) => pg.locator("[data-tile-id]").evaluateAll((els) => els.map((el) => el.querySelector("[class*=gridTitle]")?.textContent?.trim()));
const view = async (pg) => ({
  back: await pg.getByRole("button", { name: "Back", exact: true }).isVisible(),
  more: await pg.getByRole("button", { name: "More options" }).isVisible(),
  name: await pg.getByRole("heading", { level: 1 }).innerText(),
  follow: await pg.getByRole("button", { name: /^Follow(ing)?$/ }).count(),
  tabs: (await pg.getByRole("tablist", { name: "Profile" }).getByRole("tab").allInnerTexts()).map((t) => t.trim()),
  halves: await pg.getByRole("tablist", { name: "Profile" }).getByRole("tab").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width))),
  titles: (await tileTitles(pg)).map((t) => t?.replace(` ${RUN}`, "")),
  pinned: await pg.locator("[data-tile-id]").getByText("📌 Pinned").count(),
  search: await pg.getByRole("searchbox").count(),
  menus: await pg.locator("[aria-haspopup=menu]").count(),
  tileMore: await pg.getByRole("button", { name: /^More actions for/ }).count(),
  hint: await pg.getByText(/Press and hold/).count(),
  counts: await pg.getByText(/\b\d+ Followers?\b/).count(),
});
const order = ["P2", "P5", "P8", "P7", "P6", "P4", "P3", "P1"];
// Signed in: Back and More options. Signed out: neither (the logo, Share and Sign in instead). The ▾ menu is Connect;
// counts show by default (Dec 29).
const visitorOk = (v, signedIn = true) =>
  v.back === signedIn && v.more === signedIn && v.name === "Visit O" && v.follow === 1 && JSON.stringify(v.tabs) === '["Stacks","Lists","Reposts"]' && Math.max(...v.halves) - Math.min(...v.halves) <= 2 &&
  JSON.stringify(v.titles) === JSON.stringify(order) && v.pinned === 2 && v.search === 0 && v.menus === 1 && v.tileMore === 0 && v.hint === 0 && v.counts === 1;

// VP-1: as another account and signed out; a tile opens its Stack and Back returns.
const vp1 = {};
await visit(page, handleO);
vp1.signedIn = await view(page);
await shot("vp-1");
await visit(pageS, handleO);
vp1.signedOut = await view(pageS);
await page.locator("[data-tile-id]", { hasText: `P2 ${RUN}` }).first().click();
await page.waitForURL((u) => u.pathname !== "/" + handleO, { timeout: 10000 });
vp1.opened = (await page.getByText(`P2 ${RUN}`).count()) > 0;
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.getByRole("tablist", { name: "Profile" }).waitFor();
vp1.backAt = where(page);
check(
  "VP-1. Another account sees Back and More options (a signed-out visitor neither); both see the name with Follow, tabs Stacks, Lists and Reposts in equal thirds, only the 8 Public Stacks with P2 and P5 pinned first then newest, the counts, Connect's ▾ menu and no search, hold ⋯ or hint; a tile opens its Stack and Back returns",
  visitorOk(vp1.signedIn) && visitorOk(vp1.signedOut, false) && vp1.opened && vp1.backAt === "/" + handleO,
  JSON.stringify(vp1),
);

// VP-2: counts only when shown ("8 Stacks", "1 Stack"); nothing private in the page or its data.
const vp2 = {};
const raw = async (handle) => (await (await ctxS.request.get(APP + "/" + handle)).text());
const leaks = (html) => ["Secret", "Hidden", "Draftish"].filter((n) => html.includes(`${n} ${RUN}`)).concat([sidOf("Secret"), sidOf("Hidden")].filter((id) => html.includes(id)));
psql(`update public.profiles set show_follow_counts = false where id in ('${uidO}', '${uidO2}')`, false);
vp2.leaksOff = leaks(await raw(handleO));
psql(`update public.profiles set show_follow_counts = true where id in ('${uidO}', '${uidO2}')`, false);
await visit(pageS, handleO);
vp2.counts = (await pageS.getByText(/Stacks?\b.*Followers/).first().innerText().catch(() => "")).replace(/\s+/g, " ");
vp2.stat = await pageS.locator("strong", { hasText: /^8$/ }).first().evaluate((el) => el.parentElement.textContent.trim()).catch(() => "");
await visit(pageS, handleO2);
vp2.one = await pageS.locator("strong", { hasText: /^1$/ }).first().evaluate((el) => el.parentElement.textContent.trim()).catch(() => "");
vp2.leaksOn = leaks(await raw(handleO));
await visit(pageS, handleO);
await pageS.getByRole("button", { name: "Share profile" }).first().click();
await pageS.waitForTimeout(800);
vp2.card = await pageS.getByRole("dialog", { name: "Share profile" }).isVisible();
await pageS.keyboard.press("Escape");
await pageS.goto(APP + "/");
check(
  "VP-2. Counts show only when the person turns them on (8 Stacks; 1 Stack for one); no Private, Invite Only or draft title or id reaches the page or its data; Share profile opens signed out (its image is checked by profile-share)",
  vp2.leaksOff.length === 0 && vp2.leaksOn.length === 0 && vp2.stat === "8 Stacks" && vp2.one === "1 Stack" && vp2.card,
  JSON.stringify(vp2),
);

// VP-7: an old featured Stack (P5a retired it) since made Private (O) or Invite Only (O2), and its caption, never reach
// a signed-out visitor or another account: not its id, title or caption.
const vp7 = {};
addStack(uidO, "Featured", "public", 30);
addStack(uidO2, "Featured2", "public", 30);
const F = sidOf("Featured"), F2 = sidOf("Featured2");
psql(`update public.profiles set pinned_stack_id = '${F}', pin_note = 'Caption ${RUN}' where id = '${uidO}'`, false);
psql(`update public.profiles set pinned_stack_id = '${F2}', pin_note = 'Caption2 ${RUN}' where id = '${uidO2}'`, false);
psql(`update public.stacks set visibility = 'private' where id = '${F}'; update public.stacks set visibility = 'unlisted' where id = '${F2}'`, false);
const ctxAnon = await browser.newContext(phone);
const found = (html, items) => items.filter((x) => html.includes(x));
const secrets = [F, F2, `Featured ${RUN}`, `Featured2 ${RUN}`, `Caption ${RUN}`, `Caption2 ${RUN}`, "pin_note", "pinned_stack_id"];
for (const [who, req] of [["signedOut", ctxAnon.request], ["secondAccount", page.context().request]])
  vp7[who] = { O: found(await (await req.get(APP + "/" + handleO)).text(), secrets), O2: found(await (await req.get(APP + "/" + handleO2)).text(), secrets) };
await ctxAnon.close();
check(
  "VP-7. An old featured Stack since made Private or Invite Only, and its caption, never reach a signed-out visitor or another account: no id, title, caption or featured fields in the page or its data",
  [vp7.signedOut, vp7.secondAccount].every((x) => x.O.length === 0 && x.O2.length === 0),
  JSON.stringify(vp7),
);

// VP-8: Share profile and Block close with Back, Escape, the X and Cancel, staying on the profile with no extra
// history step, and focus goes back to ⋯.
const vp8 = {};
await visit(page, handleO);
const idx = () => page.evaluate(() => navigation.currentEntry.index);
const i8 = await idx();
const focusOnMore = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "More options");
async function openFrom(row) {
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("dialog", { name: "More options" }).getByRole("button", { name: row }).click();
}
const shareDlg = () => page.getByRole("dialog", { name: "Share profile" });
const blockDlg = () => page.getByRole("alertdialog");
async function closed(dlg, how) {
  const shut = await dlg().waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(300);
  return { how, shut, at: where(page), steps: (await idx()) - i8, focus: await focusOnMore() };
}
await openFrom(/Share profile/);
vp8.shareOpen = await shareDlg().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
await page.goBack({ waitUntil: "commit" }).catch(() => {});
vp8.shareBack = await closed(shareDlg, "back");
await openFrom(/Share profile/);
await shareDlg().waitFor();
await page.keyboard.press("Escape");
vp8.shareEscape = await closed(shareDlg, "escape");
await openFrom(/Share profile/);
await shareDlg().waitFor();
await shareDlg().getByRole("button", { name: "Close", exact: true }).click();
vp8.shareBackdrop = await closed(shareDlg, "close");
await openFrom(/Block/);
vp8.blockOpen = await blockDlg().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
await page.goBack({ waitUntil: "commit" }).catch(() => {});
vp8.blockBack = await closed(blockDlg, "back");
await openFrom(/Block/);
await blockDlg().waitFor();
await page.keyboard.press("Escape");
vp8.blockEscape = await closed(blockDlg, "escape");
await openFrom(/Block/);
await blockDlg().getByRole("button", { name: "Cancel" }).click();
vp8.blockCancel = await closed(blockDlg, "cancel");
// Signed out too (Share profile needs no sign-in).
await visit(pageS, handleO);
const iS = await pageS.evaluate(() => navigation.currentEntry.index);
await pageS.getByRole("button", { name: "Share profile" }).first().click();
await pageS.getByRole("dialog", { name: "Share profile" }).waitFor();
await pageS.goBack({ waitUntil: "commit" }).catch(() => {});
vp8.signedOut = {
  shut: await pageS.getByRole("dialog", { name: "Share profile" }).waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false),
  at: where(pageS),
  steps: (await pageS.evaluate(() => navigation.currentEntry.index)) - iS,
};
const fine = (x) => x.shut && x.at === "/" + handleO && x.steps === 0 && x.focus;
check(
  "VP-8. Share profile and Block close with Back, Escape, the X (Share) and Cancel (Block), staying on the profile with no extra history step and focus back on ⋯ (signed out too)",
  vp8.shareOpen && vp8.blockOpen && [vp8.shareBack, vp8.shareEscape, vp8.shareBackdrop, vp8.blockBack, vp8.blockEscape, vp8.blockCancel].every(fine) &&
    vp8.signedOut.shut && vp8.signedOut.at === "/" + handleO && vp8.signedOut.steps === 0,
  JSON.stringify(vp8),
);

// VP-3: Follow → Following (as on the feed) and back, kept after a reload; signed out, Follow asks to sign in, then follows.
const vp3 = {};
await visit(page, handleO);
const followBtn = () => page.getByRole("button", { name: /^Follow(ing)?$/ });
const followers = async () => (await page.locator("a", { hasText: /Followers?$/ }).innerText().catch(() => "")).replace(/\s+/g, " ");
vp3.before = { text: await followBtn().innerText(), bg: await followBtn().evaluate((el) => getComputedStyle(el).backgroundColor), followers: await followers() };
await followBtn().click();
await page.waitForTimeout(1200);
vp3.after = { text: await followBtn().innerText(), pressed: await followBtn().getAttribute("aria-pressed"), bg: await followBtn().evaluate((el) => getComputedStyle(el).backgroundColor), followers: await followers(), db: sql(`select count(*) from public.follows where follower_id = '${uidV}' and followee_id = '${uidO}'`) };
await page.reload();
await page.getByRole("tablist", { name: "Profile" }).waitFor();
vp3.reload = await followBtn().innerText();
await followBtn().click();
await page.waitForTimeout(1200);
vp3.unfollow = { text: await followBtn().innerText(), db: sql(`select count(*) from public.follows where follower_id = '${uidV}' and followee_id = '${uidO}'`) };
await visit(pageS, handleO);
await pageS.getByRole("button", { name: /^Follow$/ }).click();
vp3.asked = await pageS.getByRole("button", { name: "Continue with email" }).isVisible({ timeout: 5000 }).catch(() => false);
{
  const email = `visit.${RUN}.s@stack.test`;
  created.push(email);
  await pageS.getByRole("button", { name: "Continue with email" }).click();
  await pageS.getByRole("button", { name: "Create account", exact: true }).click();
  await pageS.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await pageS.getByRole("button", { name: "Send code" }).click();
  await pageS.getByLabel("6-digit code").fill(await latestCode(email, after));
  await pageS.getByLabel("New password", { exact: true }).fill("test-password-1");
  await pageS.getByRole("button", { name: "Continue", exact: true }).click();
  await pageS.getByRole("heading", { name: "Make it yours" }).waitFor();
  await pageS.getByLabel("Display name").fill("Visit S");
  await pageS.getByLabel("Username").fill(`v${RUN}s`.slice(0, 30));
  await pageS.getByText("✓ Available").waitFor();
  await pageS.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await pageS.getByRole("button", { name: "Create account", exact: true }).click();
  await pageS.getByRole("dialog").waitFor({ state: "detached" });
  await pageS.waitForTimeout(2000);
  const uidS = sql(`select id from auth.users where email = '${email}'`);
  vp3.resumed = { db: sql(`select count(*) from public.follows where follower_id = '${uidS}' and followee_id = '${uidO}'`), text: await pageS.getByRole("button", { name: /^Follow(ing)?$/ }).innerText().catch(() => "") };
}
check(
  "VP-3. Follow is solid; tapping it shows a soft grey Following and adds a follower, kept after a reload; tapping again unfollows; signed out, Follow asks to sign in and then follows",
  vp3.before.text === "Follow" && vp3.before.bg !== "rgba(0, 0, 0, 0)" && vp3.after.text === "Following" && vp3.after.pressed === "true" && vp3.after.bg !== vp3.before.bg && vp3.after.bg !== "rgba(0, 0, 0, 0)" &&
    vp3.before.followers.startsWith("0") && vp3.after.followers.startsWith("1") && vp3.after.db === "1" && vp3.reload === "Following" &&
    vp3.unfollow.text === "Follow" && vp3.unfollow.db === "0" && vp3.asked && vp3.resumed.db === "1" && vp3.resumed.text === "Following",
  JSON.stringify(vp3),
);

// VP-4: ⋯: Share profile and Block only; Back, Escape and the backdrop close it; Block confirms and blocks.
const vp4 = {};
await visit(page, handleO);
const menu = () => page.getByRole("dialog", { name: "More options" });
await page.getByRole("button", { name: "More options" }).click();
vp4.rows = (await menu().locator("button").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
await shot("vp-4");
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.waitForTimeout(500);
vp4.back = { gone: (await menu().count()) === 0, at: where(page) };
await page.getByRole("button", { name: "More options" }).click();
await page.keyboard.press("Escape");
vp4.escape = await menu().waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
await page.getByRole("button", { name: "More options" }).click();
await page.mouse.click(195, 80);
vp4.backdrop = await menu().waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
const iBlock = await page.evaluate(() => navigation.currentEntry.index);
await page.getByRole("button", { name: "More options" }).click();
await menu().getByRole("button", { name: /Block/ }).click();
const confirm = page.getByRole("alertdialog");
vp4.confirm = (await confirm.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 40);
await confirm.getByRole("button", { name: "Block", exact: true }).click();
vp4.toast = await toast(page, `@${handleO} blocked`);
await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
vp4.home = { at: where(page), steps: (await page.evaluate(() => navigation.currentEntry.index)) - iBlock };
vp4.db = sql(`select count(*) from public.blocks where blocker_id = '${uidV}' and blocked_id = '${uidO}'`);
check(
  "VP-4. More options shows Share profile, Report and Block; Back, Escape and the backdrop close it on the profile; Block asks Block @handle?, blocks and goes Home in place of the profile (no extra history step)",
  JSON.stringify(vp4.rows) === JSON.stringify(["Share profile ›", "Report", "🚫 Block"]) && vp4.back.gone && vp4.back.at === "/" + handleO && vp4.escape && vp4.backdrop &&
    vp4.confirm.startsWith(`Block @${handleO}?`) && vp4.toast && vp4.db === "1" && vp4.home.at === "/" && vp4.home.steps === 0,
  JSON.stringify(vp4),
);

// VP-5: Connect (a button under Follow now; its sheet) lists the links (a new tab); with none, No links yet and no Edit links.
const vp5 = {};
await visit(pageS, handleO);
await pageS.getByRole("button", { name: /^Connect/ }).click();
vp5.link = await pageS.getByRole("link", { name: /Instagram/ }).evaluate((a) => ({ href: a.href, target: a.target })).catch(() => null);
await visit(pageS, handleO2);
await pageS.getByRole("button", { name: /^Connect/ }).click();
vp5.none = await pageS.getByText("No links yet").isVisible();
vp5.edit = await pageS.getByRole("button", { name: "Edit links" }).count();
check(
  "VP-5. Connect opens the person's links, opening in a new tab; with no links it says No links yet, without Edit links",
  vp5.link?.href.includes(`visit${RUN}`) && vp5.link?.target === "_blank" && vp5.none && vp5.edit === 0,
  JSON.stringify(vp5),
);

// VP-9: a Block whose answer comes late (held here), after the dialog was dismissed with Back: the answer changes
// nothing on screen (no Home, no toast, a newer ⋯ menu stays open; a Stack opened meanwhile stays), and the block is
// kept. O3 and O4 are made directly, each with one Public Stack.
const vp9 = {};
const owners = {};
for (const k of ["o3", "o4"]) {
  const id = crypto.randomUUID(), handle = `v${RUN}${k}`.slice(0, 30);
  created.push(`visit.${RUN}.${k}@stack.test`);
  psql(`insert into auth.users (id, email) values ('${id}', 'visit.${RUN}.${k}@stack.test')`, false);
  psql(`insert into public.profiles (id, handle, name) values ('${id}', '${handle}', 'Late ${k}') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
  addStack(id, `Late ${k}`, "public", 3);
  owners[k] = { id, handle };
}
async function lateBlock(k, meanwhile) {
  const { id, handle } = owners[k];
  let release;
  const gate = new Promise((r) => (release = r));
  let sent = false;
  await page.route("**/rest/v1/blocks*", async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    sent = true;
    await gate;
    await r.continue();
  });
  await visit(page, handle);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("dialog", { name: "More options" }).getByRole("button", { name: /Block/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Block", exact: true }).click();
  for (let i = 0; i < 40 && !sent; i++) await page.waitForTimeout(100);
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  const dismissed = await page.getByRole("alertdialog").waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
  await meanwhile();
  const before = where(page);
  release();
  const toasts = [];
  for (let i = 0; i < 25; i++) {
    if (!toasts.length && (await page.getByText(`@${handle} blocked`).count())) toasts.push("blocked");
    await page.waitForTimeout(100);
  }
  await page.unroute("**/rest/v1/blocks*");
  return { sent, dismissed, before, after: where(page), toasts, db: sql(`select count(*) from public.blocks where blocker_id = '${uidV}' and blocked_id = '${id}'`) };
}
vp9.menu = await lateBlock("o3", async () => {
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("dialog", { name: "More options" }).waitFor();
});
vp9.menu.menuOpen = await page.getByRole("dialog", { name: "More options" }).isVisible();
await page.keyboard.press("Escape");
vp9.stack = await lateBlock("o4", async () => {
  await page.locator("[data-tile-id]", { hasText: `Late o4 ${RUN}` }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith(`/${owners.o4.handle}`) || u.pathname.split("/").length > 2, { timeout: 10000 });
  await page.getByText(`Late o4 ${RUN}`).first().waitFor();
});
vp9.stack.onStack = (await page.getByText(`Late o4 ${RUN}`).count()) > 0;
const kept = (x) => x.sent && x.dismissed && x.after === x.before && x.toasts.length === 0 && x.db === "1";
check(
  "VP-9. A Block answer that arrives after the dialog was dismissed with Back changes nothing on screen: a newer ⋯ menu stays open on the profile, a Stack opened meanwhile stays, no Home and no toast; the block is kept",
  kept(vp9.menu) && vp9.menu.before === "/" + owners.o3.handle && vp9.menu.menuOpen && kept(vp9.stack) && vp9.stack.before !== "/" && vp9.stack.onStack,
  JSON.stringify(vp9),
);

// VP-6: the owner's own address goes to their profile; /u/{handle} forwards; an unknown handle is not found; after
// the block, neither sees the other's profile.
const vp6 = {};
await pageO.goto(APP + "/" + handleO);
await pageO.waitForURL("**/profile**").catch(() => {});
vp6.own = new URL(pageO.url()).pathname;
await pageS.goto(APP + "/u/" + handleO2);
vp6.old = new URL(pageS.url()).pathname;
vp6.unknown = (await pageS.goto(APP + `/nobody${RUN}x`)).status();
vp6.blockedV = (await page.goto(APP + "/" + handleO)).status();
vp6.blockedO = (await pageO.goto(APP + "/" + sql(`select handle from public.profiles where id = '${uidV}'`))).status();
check(
  "VP-6. The owner's own address opens their profile; /u/{handle} forwards to /{handle}; an unknown handle is not found; after a block neither sees the other's profile",
  vp6.own === "/profile" && vp6.old === "/" + handleO2 && vp6.unknown === 404 && vp6.blockedV === 404 && vp6.blockedO === 404,
  JSON.stringify(vp6),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
