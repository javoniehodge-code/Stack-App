// Profile v2, P7, as the profile tabs pack (Dec 31) redid it: Select and delete several Stacks or drafts (SEL-1, SEL-2,
// SEL-4, SEL-5, SEL-7, SEL-8). Select is the round button on the tab's second row; Cancel takes the place of its
// buttons, and the dark bar (how many, the actions, Delete) replaces the bottom bar once something is picked. There's no
// Select all any more (SEL-3 is gone). The server's all-or-nothing rules are web/supabase/tests/bulk_delete*.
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
const dock = () => page.getByRole("region", { name: /selected$/ });
const deleteBar = () => dock().getByRole("button", { name: /^Delete \d+ (stacks?|drafts?)$/ });
const cancelButton = () => page.getByRole("button", { name: "Cancel", exact: true });
const count = async () => ((await dock().count()) ? (await dock().locator("[aria-live]").innerText()).trim() : "none");
const checked = () => page.locator("[data-tile-id][aria-checked=true]").count();
const toast = (text) => page.getByText(text).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
const index = () => page.evaluate(() => navigation.currentEntry.index);
async function openProfile(q = "") {
  await page.goto(APP + "/profile" + q);
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
}
async function startSelect(tab = "Stacks") {
  const t = page.getByRole("tablist", { name: "Profile" }).getByRole("tab", { name: tab, exact: true });
  if ((await t.getAttribute("aria-selected")) !== "true") {
    await t.click();
    await settle();
  }
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await cancelButton().waitFor();
}
const endChecks = async () => ({ bar: (await cancelButton().count()) === 0, nav: await nav().isVisible(), deleteBar: (await dock().count()) === 0 });

// SEL-1: entering Select mode.
await openProfile();
const s1 = { i0: await index() };
await startSelect();
s1.cancel = await cancelButton().isVisible();
s1.noButtons = (await page.getByRole("button", { name: "Show as list", exact: true }).count()) === 0;
s1.count = await count();
s1.navBefore = await nav().isVisible();
s1.circles = await page.locator("[data-tile-id] [class*=tileCheck]").count();
s1.tiles = await page.locator("[data-tile-id]").count();
await tile("S2").click();
s1.picked = { checked: await tile("S2").getAttribute("aria-checked"), outline: await tile("S2").evaluate((el) => getComputedStyle(el).outlineWidth), at: new URL(page.url()).pathname, count: await count(), del: await deleteBar().getAttribute("aria-label"), priv: await dock().getByRole("button", { name: "Make private" }).isVisible(), noNav: (await nav().count()) === 0 };
await tile("S2").click();
s1.unpicked = { checked: await tile("S2").getAttribute("aria-checked"), dock: await dock().count(), nav: await nav().isVisible() };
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
await tile("S3").click();
await shot("sel-1");
check(
  "SEL-1. Select: Cancel in place of the row's buttons, a check circle on every tile, the bottom bar still there; tapping a tile picks it (pink outline) and the dark bar (1 selected, Make private, Delete 1 stack) replaces the bottom bar; tapping again unpicks it and the bottom bar is back; holding does nothing",
  s1.cancel && s1.noButtons && s1.count === "none" && s1.navBefore && s1.circles === s1.tiles && s1.tiles === 12 &&
    s1.picked.checked === "true" && s1.picked.outline === "3px" && s1.picked.at === "/profile" && s1.picked.count === "1 selected" && s1.picked.del === "Delete 1 stack" && s1.picked.priv && s1.picked.noNav &&
    s1.unpicked.checked === "false" && s1.unpicked.dock === 0 && s1.unpicked.nav && s1.noHold && s1.hint,
  JSON.stringify(s1),
);
await tile("S3").click();

// SEL-4: Cancel, Back, a tab switch and a list switch end it with nothing deleted, no extra Back step.
const s4 = {};
await tile("S2").click();
await cancelButton().click();
await settle();
s4.cancel = { ...(await endChecks()), i: (await index()) === s1.i0 };
await startSelect();
await tile("S2").click();
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await settle();
s4.back = { ...(await endChecks()), i: (await index()) === s1.i0, at: new URL(page.url()).pathname };
await startSelect();
await tile("S2").click();
await page.getByRole("tab", { name: "Saved", exact: true }).click();
await settle();
// The tab is its own address now (profile tabs pack): one step forward, not Select's extra step.
s4.tab = { ...(await endChecks()), i: (await index()) === s1.i0 + 1, q: new URL(page.url()).search };
await openProfile();
const i4 = await index();
await startSelect();
await page.getByRole("button", { name: "Private", exact: true }).click();
await settle();
s4.list = { ...(await endChecks()), i: (await index()) === i4, q: new URL(page.url()).search };
s4.left = left();
const all15 = "IO,P1,P2,S1,S10,S11,S12,S2,S3,S4,S5,S6,S7,S8,S9";
const ended = (x) => x.bar && x.nav && x.deleteBar && x.i;
check(
  "SEL-4. Cancel, Back, switching tabs and switching to Private each end Select mode: the navigation is back, nothing deleted, no extra Back step",
  ended(s4.cancel) && ended(s4.back) && s4.back.at === "/profile" && ended(s4.tab) && s4.tab.q === "?tab=saved" && ended(s4.list) && s4.list.q === "?list=private" && s4.left === all15,
  JSON.stringify(s4),
);

// SEL-5: a failed delete, tried again and failing again, keeps everything (Select closed by itself on the second try
// until Dec 31); after a lost answer (the server deleted, the reply never came) the list refreshes, the two deleted drop
// out of the selection, Select stays on, nothing more is deleted, and Cancel leaves no extra Back step.
await openProfile();
const s5 = { i0: await index() };
await startSelect();
await tile("S9").click();
await tile("S10").click();
const tryDelete = async () => {
  await deleteBar().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 stacks" }).click();
  const said = await toast("Couldn't delete. Try again.");
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  // The refresh after the attempt lands, and the toast goes before the next one.
  await page.waitForTimeout(2500);
  return { said, left: left(), count: await count(), cancel: await cancelButton().count() };
};
await page.route("**/rest/v1/rpc/delete_stacks", (r) => r.fulfill({ status: 500, body: "{}" }));
s5.first = await tryDelete();
s5.again = await tryDelete();
await page.unroute("**/rest/v1/rpc/delete_stacks");
await page.route("**/rest/v1/rpc/delete_stacks", async (r) => {
  await r.fetch();
  await r.abort("connectionreset");
});
s5.lost = await tryDelete();
await shot("sel-5-lost");
await page.unroute("**/rest/v1/rpc/delete_stacks");
if (s5.lost.cancel) await cancelButton().click();
await settle();
s5.after = { left: left(), ...(await endChecks()), i: await index() };
const kept5 = (x) => x.said && x.left === all15 && x.count === "2 selected" && x.cancel === 1;
check(
  "SEL-5. A failed delete deletes nothing, says Couldn't delete. Try again. and keeps 2 selected, also when it's tried again and fails again; after a lost answer (deleted on the server) the two drop out of the list, Select stays on with none selected, nothing more is deleted, and Cancel ends Select with no extra Back step",
  kept5(s5.first) && kept5(s5.again) && s5.lost.said && s5.lost.left === "IO,P1,P2,S1,S11,S12,S2,S3,S4,S5,S6,S7,S8" && s5.lost.count === "none" && s5.lost.cancel === 1 &&
    s5.after.left === s5.lost.left && ended({ ...s5.after, i: s5.after.i === s5.i0 }),
  JSON.stringify(s5),
);

// SEL-2: delete two (one pinned) with the confirm; drafts: delete the edit draft, its live Stack stays.
await openProfile();
const s2 = { i: await index() };
await startSelect();
await tile("S1").click();
await tile("S2").click();
s2.bar = await deleteBar().getAttribute("aria-label");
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
s2.draftsBar = await count();
await tile("DE").click();
s2.draftActions = (await dock().getByRole("button").count()) === 1;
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
  "SEL-2. Delete 2 stacks → Delete 2 stacks? (removes them from your profile, feeds and search…) → both gone (a pinned one's pin too), 2 stacks deleted, Select ends; Drafts › Select (only Delete in the bar) → Delete 1 draft? (Drafts can't be recovered after deleting.) → Draft deleted, and the edit draft's live Stack stays",
  s2.bar === "Delete 2 stacks" && s2.confirm.startsWith("Delete 2 stacks? This removes them from your profile, feeds and search, and shared links stop working. This can’t be undone. Delete 2 stacks") &&
    s2.toast && s2.after.left === "IO,P1,P2,S11,S12,S3,S4,S5,S6,S7,S8" && ended(s2.after) && s2.after.gone === 0 && s2.after.pins === "0" &&
    s2.draftsBar === "none" && s2.draftActions && s2.draftConfirm.startsWith("Delete 1 draft? Drafts can’t be recovered after deleting. Delete 1 draft") && s2.draftToast &&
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
const emptyDrafts = () => page.getByText("No Drafts Yet", { exact: true }).isVisible();
const s8 = {};
await openProfile("?tab=drafts");
s8.i = await index();
await startSelect("Drafts");
await tile("D1").click();
await tile("D2").click();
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
  "SEL-8. Deleting all drafts (2 drafts deleted) and then the last one (Draft deleted): the confirm and Select mode close, the navigation is back, no overlay entry is left in history (no extra Back step), No Drafts Yet shows; a later draft opens in the editor and Back returns to Drafts in one step",
  s8.allToast && clean(s8.all, s8.i) && s8.lastToast && clean(s8.last, s8.i2) && s8.opened && s8.back.at === "/profile?tab=drafts" && s8.back.i === s8.iReload + 1 && s8.back.d4 && s8.back.overlays.length === 0,
  JSON.stringify(s8),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
