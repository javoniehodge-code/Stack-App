// Profile v2, P7 (docs/profile-v2-plan.md): Select and delete several Stacks or drafts (SEL-1 to SEL-5, SEL-7,
// SEL-8). The
// server's all-or-nothing rules are web/supabase/tests/bulk_delete*.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (select.<run>.*@stack.test) and its Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-select.e2e.mjs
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
  const email = `select.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Select ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`s${RUN}${tag}`.slice(0, 30));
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

// S1 … S12 Public (S1 newest; S1 and S12 have a "taco" line; S1 pinned), P1, P2 Private, IO Invite Only; drafts D1, D2
// and DE (an edit draft of S11).
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const stacks = [...Array.from({ length: 12 }, (_, i) => [`S${i + 1}`, "public", i + 1]), ["P1", "private", 20], ["P2", "private", 21], ["IO", "unlisted", 22]];
for (const [n, vis, days] of stacks)
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_emoji, theme_color) values ('${uid}', '${n} ${RUN}', '[{"label":null,"lines":[${line(n === "S1" || n === "S12" ? "Best taco" : n + " line")}]}]', 'published', '${vis}', 1, now() - interval '${days} days', '🍜', '#f6c45d')`,
    false,
  );
const idOf = (n) => sql(`select id from public.stacks where title = '${n} ${RUN}'`);
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${idOf("S1")}', 1)`, false);
psql(
  `insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"D1 ${RUN}","sections":[]}', 'build'), ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"D2 ${RUN}","sections":[]}', 'build')`,
  false,
);
psql(`insert into public.drafts (id, owner_id, content, step, edit_of) values ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"DE ${RUN}","sections":[]}', 'build', '${idOf("S11")}')`, false);
const left = () => sql(`select string_agg(replace(title, ' ${RUN}', ''), ',' order by title) from public.stacks where author_id = '${uid}'`);
const drafts = () => sql(`select string_agg(replace(content->>'title', ' ${RUN}', ''), ',' order by content->>'title') from public.drafts where owner_id = '${uid}'`);

const tile = (n) => page.locator("[data-tile-id]", { hasText: `${n} ${RUN}` }).first();
const nav = () => page.getByRole("navigation", { name: "Main" });
const deleteBar = () => page.getByRole("button", { name: /^Delete \d+ (stacks?|drafts?)$|^Select (stacks|drafts) to delete$/ });
const selectBar = () => page.getByRole("region", { name: /^Select (stacks|drafts)$/ });
const count = () => selectBar().locator("[aria-live]").innerText();
const checked = () => page.locator("[data-tile-id][aria-checked=true]").count();
const toast = (text) => page.getByText(text).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
const index = () => page.evaluate(() => navigation.currentEntry.index);
async function openProfile(q = "") {
  await page.goto(APP + "/profile" + q);
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
}
async function startSelect(tab = "Stacks") {
  await page.getByRole("tab", { name: tab === "Stacks" ? /Stacks|Private/ : tab, exact: tab !== "Stacks" }).click();
  await page.getByRole("menuitem", { name: tab === "Drafts" ? "Select drafts" : "Select stacks" }).click();
  await selectBar().waitFor();
}
const endChecks = async () => ({ bar: (await selectBar().count()) === 0, nav: await nav().isVisible(), deleteBar: (await deleteBar().count()) === 0 });

// SEL-1: entering Select mode.
await openProfile();
const s1 = { i0: await index() };
await startSelect();
s1.count = await count();
s1.cancel = await selectBar().getByRole("button", { name: "Cancel" }).isVisible();
s1.all = await selectBar().getByRole("button", { name: "Select all" }).isVisible();
s1.noNav = (await nav().count()) === 0;
s1.bar = { text: await deleteBar().innerText(), disabled: await deleteBar().isDisabled() };
s1.circles = await page.locator("[data-tile-id] [class*=tileCheck]").count();
s1.tiles = await page.locator("[data-tile-id]").count();
await tile("S2").click();
s1.picked = { checked: await tile("S2").getAttribute("aria-checked"), outline: await tile("S2").evaluate((el) => getComputedStyle(el).outlineWidth), at: new URL(page.url()).pathname, count: await count(), bar: await deleteBar().innerText() };
await tile("S2").click();
s1.unpicked = await tile("S2").getAttribute("aria-checked");
{
  const b = await tile("S3").boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await settle();
}
s1.noHold = (await page.getByRole("dialog").count()) === 0;
s1.hint = (await page.getByText("Press and hold a stack for").count()) === 0;
await shot("sel-1");
check(
  "SEL-1. Stacks ▾ › Select stacks: the bar (Cancel · Select stacks · Select all), a check circle on every tile, a disabled Select stacks to delete in place of the navigation; tapping a tile picks it (pink outline, 1 selected, Delete 1 stack) and again unpicks it; holding does nothing",
  s1.count === "Select stacks" && s1.cancel && s1.all && s1.noNav && s1.bar.text === "Select stacks to delete" && s1.bar.disabled && s1.circles === s1.tiles && s1.tiles === 12 &&
    s1.picked.checked === "true" && s1.picked.outline === "3px" && s1.picked.at === "/profile" && s1.picked.count === "1 selected" && s1.picked.bar === "Delete 1 stack" && s1.unpicked === "false" && s1.noHold && s1.hint,
  JSON.stringify(s1),
);

// SEL-4: Cancel, Back, a tab switch and a list switch end it with nothing deleted, no extra Back step.
const s4 = {};
await tile("S2").click();
await selectBar().getByRole("button", { name: "Cancel" }).click();
await settle();
s4.cancel = { ...(await endChecks()), i: (await index()) === s1.i0 };
await startSelect();
await tile("S2").click();
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await settle();
s4.back = { ...(await endChecks()), i: (await index()) === s1.i0, at: new URL(page.url()).pathname };
await startSelect();
await tile("S2").click();
await page.getByRole("tab", { name: "Saved" }).click();
await settle();
s4.tab = { ...(await endChecks()), i: (await index()) === s1.i0, q: new URL(page.url()).search };
await openProfile();
const i4 = await index();
await startSelect();
await page.getByRole("tab", { name: /Stacks|Private/ }).click();
await page.getByRole("menuitemradio", { name: /Private & Invite Only/ }).click();
await settle();
s4.list = { ...(await endChecks()), i: (await index()) === i4, q: new URL(page.url()).search };
s4.left = left();
const all15 = "IO,P1,P2,S1,S10,S11,S12,S2,S3,S4,S5,S6,S7,S8,S9";
const ended = (x) => x.bar && x.nav && x.deleteBar && x.i;
check(
  "SEL-4. Cancel, Back, switching tabs and switching lists each end Select mode: the navigation is back, nothing deleted, no extra Back step",
  ended(s4.cancel) && ended(s4.back) && s4.back.at === "/profile" && ended(s4.tab) && s4.tab.q === "?tab=saved" && ended(s4.list) && s4.list.q === "?list=private" && s4.left === all15,
  JSON.stringify(s4),
);

// SEL-3: Select all / Deselect all on the list on screen, and with a search, its matches only (all of them).
await openProfile();
const s3 = {};
await startSelect();
await selectBar().getByRole("button", { name: "Select all" }).click();
s3.all = { count: await count(), checked: await checked(), label: await selectBar().locator("button").last().innerText() };
await selectBar().getByRole("button", { name: "Deselect all" }).click();
s3.none = { count: await count(), checked: await checked() };
await page.getByRole("searchbox", { name: "Search your stacks" }).fill("taco");
await settle();
await selectBar().getByRole("button", { name: "Select all" }).click();
s3.search = await count();
await page.getByRole("searchbox", { name: "Search your stacks" }).fill("line");
await settle();
s3.lineMatches = await page.locator("[data-tile-id]").count();
await selectBar().getByRole("button", { name: "Select all" }).click();
s3.searchLine = await count();
await page.getByRole("searchbox", { name: "Search your stacks" }).fill("");
await settle();
s3.afterClear = { count: await count(), s1: await tile("S1").getAttribute("aria-checked"), s12: await tile("S12").getAttribute("aria-checked") };
await selectBar().getByRole("button", { name: "Cancel" }).click();
await openProfile("?list=private");
await startSelect();
await selectBar().getByRole("button", { name: "Select all" }).click();
s3.private = await count();
await selectBar().getByRole("button", { name: "Cancel" }).click();
check(
  "SEL-3. Select all picks the whole list on screen (12 Public; 3 Private & Invite Only) and becomes Deselect all; with a search, only its matches (taco: 2; line: all 10, below the fold too)",
  s3.all.count === "12 selected" && s3.all.checked === 12 && s3.all.label === "Deselect all" && s3.none.count === "Select stacks" && s3.none.checked === 0 &&
    s3.search === "2 selected" && s3.lineMatches === 10 && s3.searchLine === "12 selected" && s3.afterClear.count === "12 selected" && s3.private === "3 selected",
  JSON.stringify(s3),
);

// SEL-5: a failed delete keeps everything; a lost answer (the server deleted, the reply never came) then a retry of the
// same set reports success without deleting more.
await openProfile();
const s5 = {};
await startSelect();
await tile("S9").click();
await tile("S10").click();
await page.route("**/rest/v1/rpc/delete_stacks", (r) => r.fulfill({ status: 500, body: "{}" }));
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 stacks" }).click();
s5.failToast = await toast("Couldn't delete. Try again.");
await settle();
s5.kept = { left: left() === all15, count: await count(), bar: await selectBar().count() };
await page.unroute("**/rest/v1/rpc/delete_stacks");
await page.route("**/rest/v1/rpc/delete_stacks", async (r) => {
  await r.fetch();
  await r.abort("connectionreset");
});
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 stacks" }).click();
s5.lostToast = await toast("Couldn't delete. Try again.");
await settle();
s5.lost = { left: left(), count: await count() };
await page.unroute("**/rest/v1/rpc/delete_stacks");
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 stacks" }).click();
s5.retryToast = await toast("2 stacks deleted");
await settle();
s5.after = { left: left(), ...(await endChecks()) };
check(
  "SEL-5. A failed delete deletes nothing, says Couldn't delete. Try again. and keeps 2 selected; after a lost answer (deleted on the server), retrying the same selection reports 2 stacks deleted without deleting more, and Select ends",
  s5.failToast && s5.kept.left && s5.kept.count === "2 selected" && s5.kept.bar === 1 && s5.lostToast && s5.lost.left === "IO,P1,P2,S1,S11,S12,S2,S3,S4,S5,S6,S7,S8" && s5.lost.count === "2 selected" &&
    s5.retryToast && s5.after.left === "IO,P1,P2,S1,S11,S12,S2,S3,S4,S5,S6,S7,S8" && ended({ ...s5.after, i: true }),
  JSON.stringify(s5),
);

// SEL-2: delete two (one pinned) with the confirm; drafts: delete the edit draft, its live Stack stays.
await openProfile();
const s2 = { i: await index() };
await startSelect();
await tile("S1").click();
await tile("S2").click();
s2.bar = await deleteBar().innerText();
await deleteBar().click();
const confirm = page.getByRole("alertdialog");
await confirm.waitFor();
s2.confirm = (await confirm.innerText()).replace(/\s+/g, " ").trim();
await shot("sel-2-confirm");
await confirm.getByRole("button", { name: "Delete 2 stacks" }).click();
s2.toast = await toast("2 stacks deleted");
await settle();
s2.after = { left: left(), ...(await endChecks()), i: (await index()) === s2.i, gone: (await tile("S1").count()) + (await tile("S2").count()), pins: sql(`select count(*) from public.profile_pins where owner_id = '${uid}'`) };
await openProfile("?tab=drafts");
await startSelect("Drafts");
s2.draftsBar = await deleteBar().innerText();
await tile("DE").click();
await deleteBar().click();
s2.draftConfirm = (await page.getByRole("alertdialog").innerText()).replace(/\s+/g, " ").trim();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 draft" }).click();
s2.draftToast = await toast("Draft deleted");
await settle();
s2.drafts = drafts();
s2.liveStays = sql(`select count(*) from public.stacks where id = '${idOf("S11")}'`) === "1";
s2.draftsEnded = await endChecks();
await shot("sel-2-drafts");
check(
  "SEL-2. Delete 2 stacks → Delete 2 stacks? (removes them from your profile, feeds and search…) → both gone (a pinned one's pin too), 2 stacks deleted, Select ends; Drafts ▾ › Select drafts → Delete 1 draft? (Drafts can't be recovered after deleting.) → Draft deleted, and the edit draft's live Stack stays",
  s2.bar === "Delete 2 stacks" && s2.confirm.startsWith("Delete 2 stacks? This removes them from your profile, feeds and search, and shared links stop working. This can’t be undone. Delete 2 stacks") &&
    s2.toast && s2.after.left === "IO,P1,P2,S11,S12,S3,S4,S5,S6,S7,S8" && ended(s2.after) && s2.after.gone === 0 && s2.after.pins === "0" &&
    s2.draftsBar === "Select drafts to delete" && s2.draftConfirm.startsWith("Delete 1 draft? Drafts can’t be recovered after deleting. Delete 1 draft") && s2.draftToast &&
    s2.drafts === "D1,D2" && s2.liveStays && ended({ ...s2.draftsEnded, i: true }),
  JSON.stringify(s2),
);

// SEL-7: a selected Stack made Private elsewhere: the delete is refused (nothing deleted), the list refreshes, it drops
// out of the selection with a message, and the rest stay selected.
await openProfile();
const s7 = {};
await startSelect();
await tile("S3").click();
await tile("S4").click();
psql(`update public.stacks set visibility = 'private' where id = '${idOf("S3")}'`, false);
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 stacks" }).click();
s7.toast = await toast("Some of these stacks changed or were deleted. Check your selection and try again.");
await page.waitForTimeout(1500);
s7.left = left();
s7.count = await count();
s7.s3Gone = (await tile("S3").count()) === 0;
s7.s4 = await tile("S4").getAttribute("aria-checked");
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 stack" }).click();
s7.then = { toast: await toast("Stack deleted"), left: (await settle(), left()) };
check(
  "SEL-7. A selected Stack moved to Private elsewhere: the delete is refused with a message and nothing is deleted; it drops out (1 selected), and deleting the rest then works",
  s7.toast && s7.left === "IO,P1,P2,S11,S12,S3,S4,S5,S6,S7,S8" && s7.count === "1 selected" && s7.s3Gone && s7.s4 === "true" && s7.then.toast && s7.then.left === "IO,P1,P2,S11,S12,S3,S5,S6,S7,S8",
  JSON.stringify(s7),
);

// SEL-8: deleting all drafts, then the last one, leaves an empty Drafts tab: Select mode and the confirm still close
// themselves (both history entries gone, the navigation back, no extra Back step), and a later draft opens normally.
const overlays = () => page.evaluate(() => Object.keys(history.state ?? {}).filter((k) => k === "selectMode" || k === "deleteConfirm"));
const emptyDrafts = () => page.getByText("No drafts. Anything you start and leave lands here.").isVisible();
const s8 = {};
await openProfile("?tab=drafts");
s8.i = await index();
await startSelect("Drafts");
await selectBar().getByRole("button", { name: "Select all" }).click();
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 drafts" }).click();
s8.allToast = await toast("2 drafts deleted");
await settle();
s8.all = { ...(await endChecks()), i: await index(), overlays: await overlays(), confirm: await page.getByRole("alertdialog").count(), empty: await emptyDrafts(), drafts: drafts() };
await shot("sel-8-empty");
const d3 = crypto.randomUUID();
psql(`insert into public.drafts (id, owner_id, content, step) values ('${d3}', '${uid}', '{"v":1,"title":"D3 ${RUN}","sections":[]}', 'build')`, false);
await openProfile("?tab=drafts");
s8.i2 = await index();
await startSelect("Drafts");
await tile("D3").click();
await deleteBar().click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 draft" }).click();
s8.lastToast = await toast("Draft deleted");
await settle();
s8.last = { ...(await endChecks()), i: await index(), overlays: await overlays(), confirm: await page.getByRole("alertdialog").count(), empty: await emptyDrafts(), drafts: drafts() };
// A later draft: it shows up and opens in the editor; Back (the editor's Exit) saves it and returns to Drafts in one
// step, in place of the editor's entry (create flow's Back rules), with no overlay entry left.
const d4 = crypto.randomUUID();
psql(`insert into public.drafts (id, owner_id, content, step) values ('${d4}', '${uid}', '{"v":1,"title":"D4 ${RUN}","sections":[]}', 'build')`, false);
await page.reload();
await tile("D4").waitFor();
s8.iReload = await index();
await tile("D4").click();
await page.waitForURL(`**/drafts/${d4}`);
await page.waitForFunction((t) => [...document.querySelectorAll("input, textarea")].some((el) => el.value === t) || document.body.innerText.includes(t), `D4 ${RUN}`);
s8.opened = new URL(page.url()).pathname === `/drafts/${d4}`;
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
s8.back = { at: new URL(page.url()).pathname + new URL(page.url()).search, i: await index(), d4: await tile("D4").isVisible(), overlays: await overlays() };
const clean = (x, i) => x.bar && x.nav && x.deleteBar && x.i === i && x.overlays.length === 0 && x.confirm === 0 && x.empty && x.drafts === "";
check(
  "SEL-8. Deleting all drafts (2 drafts deleted) and then the last one (Draft deleted): the confirm and Select mode close, the navigation is back, no overlay entry is left in history (no extra Back step), No drafts shows; a later draft opens in the editor and Back returns to Drafts in one step",
  s8.allToast && clean(s8.all, s8.i) && s8.lastToast && clean(s8.last, s8.i2) && s8.opened && s8.back.at === "/profile?tab=drafts" && s8.back.i === s8.iReload + 1 && s8.back.d4 && s8.back.overlays.length === 0,
  JSON.stringify(s8),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
