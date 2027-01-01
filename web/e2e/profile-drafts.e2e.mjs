// Profile v2, P8 (docs/profile-v2-plan.md), with the profile tabs pack's second row (Select is its round button): the Drafts tab (DR-1 to DR-7): tiles newest first, a tap opens Build (a
// refresh keeps the saved step), Exit returns to Drafts, edit drafts open in edit mode and return to Drafts, and the
// draft hold sheet (Edit, Delete draft).
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (drafts.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-drafts.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

/** Opens the toolbar from the top row when nothing is open (Dec 10: it's there only while something is open). */
async function showTools(pg) {
  if (await pg.locator("header [role=toolbar]").count()) return;
  await pg.getByRole("button", { name: "Show toolbar" }).click();
}
/** Exit, after closing what's open (Dec 10: the toolbar takes Exit's place while something is open). */
async function exitEditor(pg) {
  if (await pg.locator("header [role=toolbar]").count()) await pg.getByRole("button", { name: "Done", exact: true }).first().click();
  await pg.getByRole("button", { name: /Exit|Close/ }).first().click();
}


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
  const email = `drafts.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Drafts ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`d${RUN}${tag}`.slice(0, 30));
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


// The live Stack L (Public, 1 pick); drafts DF (saved at Finalize, 2 picks, a day old) and an untitled one (3 days old).
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Live ${RUN}', '[{"label":null,"lines":[${line("Live pick")}]}]', 'published', 'public', 1, now() - interval '5 days')`,
  false,
);
const L = sql(`select id from public.stacks where title = 'Live ${RUN}'`);
const DF = crypto.randomUUID(), DU = crypto.randomUUID();
psql(
  `insert into public.drafts (id, owner_id, content, step, updated_at) values
    ('${DF}', '${uid}', '{"v":2,"title":"Final ${RUN}","sections":[{"label":"","lines":[${line("First pick")},${line("Second pick")}]}]}', 'review', now() - interval '1 day'),
    ('${DU}', '${uid}', '{"v":2,"title":"","sections":[{"label":"","lines":[${line("Night market")}]}]}', 'build', now() - interval '3 days')`,
  false,
);
const draftRow = (id) => sql(`select step || '|' || (content->>'title') || '|' || updated_at from public.drafts where id = '${id}'`);
const liveTitle = () => sql(`select title || '|' || sections::text || '|' || coalesce(edited_at::text, '') from public.stacks where id = '${L}'`);

const tile = (n) => page.locator("[data-tile-id]", { hasText: n }).first();
const titles = () => page.locator("[data-tile-id]").evaluateAll((els) => els.map((el) => el.querySelector("[class*=gridTitle], [class*=tileRowTitle]")?.textContent?.trim() ?? el.textContent.trim().slice(0, 30)));
const toast = (text) => page.getByText(text).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
const index = () => page.evaluate(() => navigation.currentEntry.index);
const where = () => new URL(page.url()).pathname + new URL(page.url()).search;
// The editor's step (no step labels since the finalize pack): "build" or "review".
const stepText = () => page.locator("main[data-step]").first().getAttribute("data-step", { timeout: 5000 }).then((t) => t ?? "").catch(() => "");
async function openDrafts() {
  await page.goto(APP + "/profile?tab=drafts");
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
}
async function hold(n, ms = 650) {
  await tile(n).scrollIntoViewIfNeeded();
  const b = await tile(n).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
  await page.waitForTimeout(300);
}
const sheetOf = (n) => page.getByRole("dialog", { name: `Actions for ${n}` });
const rowsOf = async (n) => (await sheetOf(n).locator("button").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());

// An edit draft of L, made the usual way: Edit, change the title, Exit.
await page.goto(APP + `/s/${L}`);
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Edit stack" }).click();
await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
await page.getByLabel("Title", { exact: true }).waitFor();
await page.getByLabel("Title", { exact: true }).fill(`Live edit ${RUN}`);
await settle();
await page.getByRole("button", { name: "Exit" }).click();
await toast("Changes saved as a draft");
for (let i = 0; i < 20 && sql(`select count(*) from public.drafts where edit_of = '${L}'`) !== "1"; i++) await page.waitForTimeout(250);
const DE = sql(`select id from public.drafts where edit_of = '${L}'`);
const live0 = liveTitle();

// DR-1: the tiles, newest edited first, and the hint.
await openDrafts();
const d1 = { titles: await titles() };
d1.badges = await page.locator("[data-tile-id]").getByText("Draft", { exact: true }).count();
d1.untitled = await tile("Night market").getByText("Untitled Stack").isVisible();
d1.metas = { DE: (await tile(`Live edit ${RUN}`).innerText()).includes("Edited just now"), DF: (await tile(`Final ${RUN}`).innerText()).includes("Edited 1d ago"), DU: (await tile("Night market").innerText()).includes("Edited 3d ago") };
d1.hint = await page.getByText("Tap a draft to keep editing · press and hold for options").isVisible();
await page.getByRole("button", { name: "Select", exact: true }).click();
await settle();
d1.hintSelecting = await page.getByText("Tap a draft to keep editing · press and hold for options").isVisible();
await page.getByRole("button", { name: "Cancel", exact: true }).click();
await settle();
await shot("dr-1");
check(
  "DR-1. Drafts: the edit draft (as an ordinary draft), the Finalize draft and the untitled one, newest edited first, each with the dashed Draft badge and Edited …; Untitled Stack; no hint under them (the plain look hides it), selecting or not",
  d1.titles.length === 3 && d1.titles[0].includes(`Live edit ${RUN}`) && d1.titles[1].includes(`Final ${RUN}`) && d1.titles[2].includes("Untitled Stack") &&
    d1.badges === 3 && d1.untitled && d1.metas.DE && d1.metas.DF && d1.metas.DU && !d1.hint && !d1.hintSelecting,
  JSON.stringify(d1),
);

// DR-2: a tap opens Build at the usual address, writing nothing; a refresh and the typed address reopen Finalize.
const d2 = { before: draftRow(DF) };
await tile(`Final ${RUN}`).click();
await page.waitForURL(`**/drafts/${DF}*`);
await page.locator('main[data-step="build"]').waitFor();
await settle();
d2.step = await stepText();
d2.at = where();
d2.title = await page.getByLabel("Title", { exact: true }).inputValue();
d2.picks = (await page.getByText("First pick").count()) + (await page.getByText("Second pick").count());
d2.after = draftRow(DF);
await page.reload();
await page.getByText(/^2\/2 · Finalize$/).waitFor({ timeout: 10000 }).catch(() => {});
d2.refresh = { step: await stepText(), at: where() };
await page.goto(APP + `/drafts/${DF}`);
await page.getByText(/^2\/2 · Finalize$/).waitFor({ timeout: 10000 }).catch(() => {});
d2.direct = await stepText();
d2.dbAfter = draftRow(DF);
{
  const ctx2 = await browser.newContext(phone);
  const p2 = await ctx2.newPage();
  // Another account (signed in through the same sign-up) gets no draft at that address.
  const email = `drafts.${RUN}.b@stack.test`;
  created.push(email);
  await p2.goto(APP + "/profile");
  await p2.getByRole("button", { name: "Sign in / Create account" }).click();
  await p2.getByRole("button", { name: "Continue with email" }).click();
  await p2.getByRole("button", { name: "Create account", exact: true }).click();
  await p2.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await p2.getByRole("button", { name: "Send code" }).click();
  await p2.getByLabel("6-digit code").fill(await latestCode(email, after));
  await p2.getByLabel("New password", { exact: true }).fill("test-password-1");
  await p2.getByRole("button", { name: "Continue", exact: true }).click();
  await p2.getByRole("heading", { name: "Make it yours" }).waitFor();
  await p2.getByLabel("Display name").fill("Drafts B");
  await p2.getByLabel("Username").fill(`d${RUN}b`.slice(0, 30));
  await p2.getByText("✓ Available").waitFor();
  await p2.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await p2.getByRole("button", { name: "Create account", exact: true }).click();
  await p2.getByRole("dialog").waitFor({ state: "detached" });
  const res = await p2.goto(APP + `/drafts/${DF}?from=drafts`);
  d2.other = { status: res.status(), leaked: (await p2.getByText(`Final ${RUN}`).count()) + (await p2.getByText("First pick").count()) };
  await ctx2.close();
}
check(
  "DR-2. A tap on a draft saved at Finalize opens Build with its title and picks at /drafts/{id} (nothing added) and writes nothing; a refresh and the typed address reopen it at Finalize; another account gets nothing there",
  d2.step === "build" && d2.at === `/drafts/${DF}` && d2.title === `Final ${RUN}` && d2.picks === 2 && d2.after === d2.before &&
    d2.refresh.step === "review" && d2.refresh.at === `/drafts/${DF}` && d2.direct === "review" && d2.dbAfter === d2.before && d2.other.status === 404 && d2.other.leaked === 0,
  JSON.stringify(d2),
);

// DR-3: change it, Exit: back on Drafts with Draft saved, the tile updated and first; then Back (the phone's) from the
// untitled one.
await openDrafts();
const d3 = { i: await index() };
await tile(`Final ${RUN}`).click();
await page.locator('main[data-step="build"]').waitFor();
await page.getByLabel("Title", { exact: true }).fill(`Final two ${RUN}`);
await settle();
await exitEditor(page);
d3.toast = await toast("Draft saved");
await page.waitForURL("**/profile?tab=drafts");
await settle();
d3.at = where();
d3.first = (await titles())[0];
d3.edited = (await tile(`Final two ${RUN}`).innerText()).includes("Edited just now");
d3.i2 = await index();
d3.db = draftRow(DF).split("|").slice(0, 2).join("|");
await tile("Night market").click();
await page.locator('main[data-step="build"]').waitFor();
await settle();
await page.goBack({ waitUntil: "commit" }).catch(() => {});
d3.backToast = await toast("Draft saved");
await page.waitForURL("**/profile?tab=drafts").catch(() => {});
await settle();
d3.backAt = where();
d3.backI = await index();
await shot("dr-3");
check(
  "DR-3. Exit after a change returns to Drafts with Draft saved, the tile renamed, first and Edited just now (one Back step, the create flow's rules); Back from a tapped draft does the same",
  d3.toast && d3.at === "/profile?tab=drafts" && d3.first.includes(`Final two ${RUN}`) && d3.edited && d3.i2 === d3.i + 1 && d3.db === `build|Final two ${RUN}` &&
    d3.backToast && d3.backAt === "/profile?tab=drafts" && d3.backI === d3.i2 + 1,
  JSON.stringify(d3),
);

// DR-4: the edit draft opens in edit mode at Build; unchanged, Exit returns to Drafts; changed, Draft saved and Drafts
// shows the change; the live Stack stays as it was.
await openDrafts();
const d4 = { i: await index() };
await tile(`Live edit ${RUN}`).click();
await page.getByLabel("Title", { exact: true }).waitFor();
await settle();
d4.at = where();
d4.header = (await page.locator("header").first().innerText()).includes("Editing a published stack");
d4.step = await stepText();
d4.title = await page.getByLabel("Title", { exact: true }).inputValue();
await page.getByRole("button", { name: "Exit" }).click();
await page.waitForURL("**/profile?tab=drafts");
await settle();
d4.unchanged = { at: where(), i: await index(), tiles: (await titles()).length };
await tile(`Live edit ${RUN}`).click();
await page.getByLabel("Title", { exact: true }).waitFor();
await page.getByLabel("Title", { exact: true }).fill(`Live edit two ${RUN}`);
await settle();
await page.getByRole("button", { name: "Exit" }).click();
d4.toast = await toast("Draft saved");
await page.waitForURL("**/profile?tab=drafts");
await settle();
d4.changed = { at: where(), i: await index(), first: (await titles())[0] };
d4.live = liveTitle() === live0;
d4.db = sql(`select content->>'title' from public.drafts where id = '${DE}'`);
check(
  "DR-4. The edit draft opens in edit mode (Editing a published stack) at Build with its changed title; Exit unchanged returns to Drafts; changed, Draft saved and Drafts shows it first; no extra Back step; the live Stack is unchanged",
  d4.at === `/create?edit=${L}&from=drafts` && d4.header && d4.title === `Live edit ${RUN}` && d4.unchanged.at === "/profile?tab=drafts" && d4.unchanged.i === d4.i && d4.unchanged.tiles === 3 &&
    d4.toast && d4.changed.at === "/profile?tab=drafts" && d4.changed.i === d4.i && d4.changed.first.includes(`Live edit two ${RUN}`) && d4.live && d4.db === `Live edit two ${RUN}`,
  JSON.stringify(d4),
);

// DR-5: the hold sheet: Edit and Delete draft only; Back, Escape and Cancel close it; right-click and Shift+F10 open
// it; Edit opens Build; Delete draft on the edit draft deletes it, the live Stack stays.
await openDrafts();
const d5 = { i: await index() };
await hold(`Final two ${RUN}`);
d5.at = where();
d5.rows = await rowsOf(`Final two ${RUN}`);
d5.meta = (await sheetOf(`Final two ${RUN}`).innerText()).includes("Draft · edited");
await shot("dr-5");
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await settle();
d5.back = { gone: (await page.getByRole("dialog").count()) === 0, at: where(), i: (await index()) === d5.i };
await tile(`Final two ${RUN}`).click({ button: "right" });
d5.right = await sheetOf(`Final two ${RUN}`).isVisible();
await page.keyboard.press("Escape");
await settle();
d5.escape = (await page.getByRole("dialog").count()) === 0;
await tile(`Final two ${RUN}`).focus();
await page.keyboard.press("Shift+F10");
d5.keys = await sheetOf(`Final two ${RUN}`).isVisible();
await sheetOf(`Final two ${RUN}`).getByRole("button", { name: "Cancel" }).click();
await settle();
d5.cancel = { gone: (await page.getByRole("dialog").count()) === 0, i: (await index()) === d5.i };
await hold(`Final two ${RUN}`);
await sheetOf(`Final two ${RUN}`).getByRole("button", { name: /Edit/ }).click();
await page.locator('main[data-step="build"]').waitFor();
d5.edit = where();
await openDrafts();
const iDel = await index();
await hold(`Live edit two ${RUN}`);
await sheetOf(`Live edit two ${RUN}`).getByRole("button", { name: /Delete draft/ }).click();
const confirm = page.getByRole("alertdialog");
await confirm.waitFor();
d5.confirm = (await confirm.innerText()).replace(/\s+/g, " ").trim();
await confirm.getByRole("button", { name: "Delete 1 draft" }).click();
d5.toast = await toast("Draft deleted");
await settle();
d5.after = { tiles: (await titles()).length, gone: (await tile(`Live edit two ${RUN}`).count()) === 0, db: sql(`select count(*) from public.drafts where id = '${DE}'`), live: liveTitle() === live0, i: (await index()) === iDel, dialogs: await page.getByRole("dialog").count() };
check(
  "DR-5. Holding a draft opens its sheet (Draft · edited …) with Edit and Delete draft only, and doesn't open it; Back, Escape and Cancel close it on Profile; right-click and Shift+F10 open it; Edit opens Build; Delete draft → Delete 1 draft? (Drafts can't be recovered after deleting.) → Draft deleted, the edit draft goes, its live Stack stays",
  d5.at === "/profile?tab=drafts" && JSON.stringify(d5.rows) === JSON.stringify(["✏️ Edit", "🗑️ Delete draft", "Cancel"]) && d5.meta && d5.back.gone && d5.back.at === "/profile?tab=drafts" && d5.back.i &&
    d5.right && d5.escape && d5.keys && d5.cancel.gone && d5.cancel.i && d5.edit === `/drafts/${DF}` &&
    d5.confirm.startsWith("Delete 1 draft? Drafts can’t be recovered after deleting. Delete 1 draft") && d5.toast && d5.after.tiles === 2 && d5.after.gone && d5.after.db === "0" && d5.after.live && d5.after.i && d5.after.dialogs === 0,
  JSON.stringify(d5),
);

// DR-6: Profile › the live Stack › Edit › change › Exit (back on the Stack page), then Back to Profile and the Drafts
// tab: the new edit draft is there without a refresh.
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
const d6 = {};
await page.locator("[data-tile-id]", { hasText: `Live ${RUN}` }).first().click();
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Edit stack" }).click();
await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
await page.getByLabel("Title", { exact: true }).fill(`Live edit three ${RUN}`);
await settle();
await page.getByRole("button", { name: "Exit" }).click();
d6.toast = await toast("Changes saved as a draft");
await page.waitForURL((u) => !u.pathname.startsWith("/create"), { timeout: 10000 });
await settle();
d6.onStack = !where().startsWith("/profile");
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
d6.back = where();
await page.getByRole("tab", { name: "Drafts" }).click();
d6.shown = await tile(`Live edit three ${RUN}`).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
d6.live = liveTitle() === live0;
check(
  "DR-6. Profile › a Stack › Edit › change › Exit (back on the Stack page), then Back to Profile and the Drafts tab: the new edit draft shows without a refresh; the live Stack is unchanged",
  d6.toast && d6.onStack && d6.back === "/profile" && d6.shown && d6.live,
  JSON.stringify(d6),
);

// DR-7: a single-draft delete whose answer comes late (held here) is ignored after leaving the tab (success, failure),
// a change of account (failure) and Log out (success): no toast, no refresh.
const X = ["X1", "X2", "X3"].map((n) => [n, crypto.randomUUID()]);
for (const [n, id] of X) psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '{"v":2,"title":"${n} ${RUN}","sections":[]}', 'build')`, false);
const late = ["Draft deleted", "Couldn't delete this draft. Try again."];
async function delayed(pg, name, outcome, during) {
  let release;
  const gate = new Promise((r) => (release = r));
  let sent = false;
  await pg.route("**/rest/v1/rpc/delete_drafts", async (r) => {
    sent = true;
    await gate;
    if (outcome === "ok") await r.continue();
    else await r.fulfill({ status: 500, contentType: "application/json", body: "{}" });
  });
  await pg.goto(APP + "/profile?tab=drafts");
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  await pg.waitForTimeout(600);
  const t = pg.locator("[data-tile-id]", { hasText: name }).first();
  const b = await t.boundingBox();
  await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await pg.mouse.down();
  await pg.waitForTimeout(650);
  await pg.mouse.up();
  await pg.getByRole("dialog", { name: `Actions for ${name}` }).getByRole("button", { name: /Delete draft/ }).click();
  await pg.getByRole("alertdialog").getByRole("button", { name: "Delete 1 draft" }).click();
  for (let i = 0; i < 40 && !sent; i++) await pg.waitForTimeout(100);
  await during();
  await pg.waitForTimeout(800);
  const refreshes = [];
  const onReq = (r) => r.headers()["rsc"] === "1" && refreshes.push(r.url());
  pg.on("request", onReq);
  release();
  // Watched for 2.5 s: a toast shown at any moment counts.
  const toasts = [];
  for (let i = 0; i < 25; i++) {
    for (const m of late) if (!toasts.includes(m) && (await pg.getByText(m).count())) toasts.push(m);
    await pg.waitForTimeout(100);
  }
  pg.off("request", onReq);
  await pg.unroute("**/rest/v1/rpc/delete_drafts");
  return { sent, toasts, refreshes: refreshes.length, at: new URL(pg.url()).pathname + new URL(pg.url()).search };
}
const draftLeft = (id) => sql(`select count(*) from public.drafts where id = '${id}'`);
const leaveTab = () => page.getByRole("tab", { name: "Saved" }).evaluate((el) => el.click());
const d7 = {};
d7.leaveOk = { ...(await delayed(page, `X1 ${RUN}`, "ok", leaveTab)), db: draftLeft(X[0][1]) };
d7.leaveFail = { ...(await delayed(page, `X2 ${RUN}`, "fail", leaveTab)), db: draftLeft(X[1][1]) };
// The session cookie is gone (Log out finished).
const loggedOut = async () => {
  for (let i = 0; i < 50 && (await ctx.cookies()).some((c) => /auth-token/.test(c.name)); i++) await page.waitForTimeout(200);
};
// A change of account in another tab: Log out there, then a new account signs in.
{
  const p2 = await ctx.newPage();
  d7.switchFail = await delayed(page, `X3 ${RUN}`, "fail", async () => {
    await p2.goto(APP + "/settings");
    await p2.getByRole("button", { name: "Log out" }).click();
    await loggedOut();
    d7.uidC = await signUp(p2, "c");
    await page.waitForTimeout(1500);
  });
  d7.switchFail.db = draftLeft(X[2][1]);
  // Then, as that account, Log out (in the other tab) while its own delete is held; it succeeds.
  const Y = crypto.randomUUID();
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${Y}', '${d7.uidC}', '{"v":2,"title":"Y1 ${RUN}","sections":[]}', 'build')`, false);
  d7.logoutOk = await delayed(page, `Y1 ${RUN}`, "ok", async () => {
    await p2.goto(APP + "/settings");
    await p2.getByRole("button", { name: "Log out" }).click();
    await loggedOut();
    await page.waitForTimeout(1500);
  });
  d7.logoutOk.db = draftLeft(Y);
  await p2.close();
}
const quiet = (x) => x.sent && x.toasts.length === 0 && x.refreshes === 0;
check(
  "DR-7. A late answer to Delete draft is ignored after leaving the tab (success: deleted, failure: kept), a change of account (failure) and Log out (success): no toast, no refresh",
  quiet(d7.leaveOk) && d7.leaveOk.at === "/profile?tab=saved" && d7.leaveOk.db === "0" && quiet(d7.leaveFail) && d7.leaveFail.db === "1" &&
    quiet(d7.switchFail) && d7.switchFail.db === "1" && quiet(d7.logoutOk) && d7.logoutOk.db === "0",
  JSON.stringify(d7),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
