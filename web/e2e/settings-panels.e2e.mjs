// End-to-end checks for Finalize's options on a phone (finalize pack, Jan 1 2027; first written for create flow v4 V6):
// the panel fixed to the bottom (Theme, Privacy, Category, Location, then Edit and Publish), the sheet each option opens
// over it, values on the tabs, immediate changes on the card, closing a sheet (Done, a tap outside, Escape), keyboard
// focus, Reduce Motion, draft recovery, publishing, editing a published Stack and the Retry message. Runs only against the disposable test environment
// (web/e2e/README.md), after the same read-only target checks as the other runners. It writes only to the account it
// creates (panels.<run>.*@stack.test), its drafts and Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/settings-panels.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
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

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}

/** A new account (email code, then name and username), signed in on `page`. Returns its user id. */
async function signUp(page, label) {
  const email = `panels.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Panels ${label}`);
  await page.getByLabel("Username").fill(`s${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}


const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");

const content = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null");
const uuid = () => sql("select gen_random_uuid()");
const SHOTS = process.env.SHOTS || "";
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const pick = (text, extra = {}) => ({ id: uuid(), text, note: "", links: [], tags: [], format: "num", ...extra });
const BLUE = "#a9c7ff";
/** A draft made in the database and opened, on Finalize unless `step` says otherwise. */
async function openDraft(title, sections, extra = {}, step = "review") {
  const id = uuid();
  const c = { v: 2, title, description: "", visibility: "public", sections: sections.map(([label, lines]) => ({ label, lines })), ...extra };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', '${step}')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.locator(step === "build" ? "[data-row-id]" : "[data-fz-tab]").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  return id;
}
async function untilDraft(id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(content(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
const clean = (s) => s.replace(/\s+/g, " ").trim();
const tab = (k) => page.locator(`[data-fz-tab=${k}]`);
const tabValue = async (k) => clean(await tab(k).locator("[class*=fzTabValue]").innerText());
// The open option's sheet (finalize pack): only there while it's open.
const panel = () => page.locator("#fz-panel");
const isOpen = async () => (await panel().count()) === 1 && (await panel().isVisible());
const tray = () => page.locator("[class*=fzTray]:not([class*=fzTrayButtons])");
async function closeSheet() {
  if (await isOpen()) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
}
/** Opens an option's sheet (closing another one first: the panel under a sheet can't be tapped). */
async function openTab(k) {
  if ((await tab(k).getAttribute("aria-expanded")) === "true") return;
  await closeSheet();
  await tab(k).click();
  await page.waitForTimeout(350);
}
const rect = (loc) => loc.evaluate((el) => JSON.parse(JSON.stringify(el.getBoundingClientRect())));
const toastText = async () => (await page.locator("[role=status], [class*=toast]").allInnerTexts().catch(() => [])).join(" | ");
const bandColour = () => page.locator("[data-preview-card] [data-card-band]").first().evaluate((el) => { const c = getComputedStyle(el); return `${c.backgroundColor} ${c.boxShadow}`; });
const stackCount = () => Number(sql(`select count(*) from public.stacks where author_id = '${uid}'`));
const tacos = (n) => Array.from({ length: n }, (_, i) => pick(`Taco stand ${i + 1}`));

// V6-1: one panel fixed to the bottom with the four values and Publish (Edit at the top); the feed card and its caption above it.
let id = await openDraft(`Late-night tacos ${RUN}`, [["", tacos(2)]], { theme: { emoji: "🍜", color: "#f6c45d" } });
await shot("v6-bar");
{
  const values = [await tabValue("theme"), await tabValue("privacy"), await tabValue("category"), await tabValue("location")];
  const heights = await page.locator("[data-fz-tab]").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  const caption = await rect(page.getByText("This is how your Stack looks in feeds"));
  const t = await rect(tray());
  const vh = await page.evaluate(() => window.innerHeight);
  const inTray = (await tray().getByRole("button", { name: "Publish", exact: true }).count()) === 1 && (await tray().getByRole("button", { name: "Edit" }).count()) === 0 && (await page.locator("header").getByRole("button", { name: "Edit", exact: true }).count()) === 1;
  const labels = (await page.getByText(/[12]\/2 ·/).count()) === 0;
  check(
    "V6-1. Finalize has one panel fixed to the bottom: Theme 🍜 Sunflower, Privacy 🌐 Public, Category None, Location None (tabs at least 52px), then Publish (Edit is at the top); the feed card's caption sits above it; no step label",
    values.join("|") === "🍜 Sunflower|🌐 Public|None|None" && heights.every((h) => h >= 52) && Math.abs(t.bottom - vh) <= 1 && caption.bottom <= t.top && inTray && labels,
    JSON.stringify({ values, heights, tray: [t.top, t.bottom, vh], caption: caption.bottom, inTray, labels }),
  );
}

// V6-3: Theme opens as a sheet from the bottom, with no dark overlay, and the top of the card stays in view.
{
  await tab("theme").click();
  await page.waitForTimeout(400);
  await shot("v6-theme-open");
  const p = await rect(panel());
  const vh = await page.evaluate(() => window.innerHeight);
  const band = await rect(page.locator("[data-preview-card] [data-card-band]").first());
  const title = clean(await panel().locator("[class*=fzSheetTitle]").innerText());
  const colours = await panel().getByRole("radiogroup", { name: "Color" }).getByRole("radio").count();
  const emoji = await panel().getByRole("radiogroup", { name: "Emoji" }).getByRole("radio").count();
  const more = await panel().getByRole("button", { name: "More emoji" }).isVisible();
  const overlay = await page.locator("[class*=fzSheetScrim]").evaluate((el) => getComputedStyle(el).backgroundColor);
  check(
    "V6-3. Tapping Theme (expanded) opens the Theme sheet from the bottom (Done, 13 emoji and +, 8 colours) with no dark overlay, and the card's band still shows above it",
    (await tab("theme").getAttribute("aria-expanded")) === "true" && title === "Theme" && (await panel().getByRole("button", { name: "Done" }).isVisible()) &&
      colours === 8 && emoji === 13 && more && Math.abs(p.bottom - vh) <= 1 && overlay === "rgba(0, 0, 0, 0)" && band.bottom <= p.top && band.top >= 0,
    JSON.stringify({ title, colours, emoji, more, p: [p.top, p.bottom, vh], band: [band.top, band.bottom], overlay }),
  );
}

// V6-4: a colour and an emoji change only the card's band (and its badge) and the tab; the choice autosaves.
{
  const pageBg = () => page.locator("[data-finalize]").evaluate((el) => getComputedStyle(el).backgroundColor);
  const before = { band: await bandColour(), page: await pageBg() };
  await panel().getByRole("radio", { name: "Sky", exact: true }).click();
  await panel().getByRole("radio", { name: "Books & Writing emoji" }).click();
  const saved = await untilDraft(id, (c) => c?.theme?.color === BLUE && c.theme.emoji === "📚");
  const after = { band: await bandColour(), page: await pageBg() };
  const badge = clean(await page.locator("[data-preview-card] [class*=bandCount]").innerText());
  const selected = (await panel().getByRole("radio", { name: "Books & Writing emoji" }).getAttribute("aria-checked")) === "true" && (await panel().getByRole("radio", { name: "Sky", exact: true }).getAttribute("aria-checked")) === "true";
  await shot("v6-theme-changed");
  await closeSheet();
  check(
    "V6-4. Sky and 📚 change the card's band colour (its top strip in the plain look) and badge (📚 2 picks) at once, are marked selected, and the tab reads 📚 Sky; the page background doesn't change; the theme autosaves",
    before.band !== after.band && before.page === after.page && /^📚 ?2 picks$/.test(badge) && selected && (await tabValue("theme")) === "📚 Sky" && saved,
    JSON.stringify({ before, after, badge, selected, tab: await tabValue("theme"), saved }),
  );
}

// V6-5: Privacy opens its sheet (dimmed behind); Invite Only stays in the draft (nothing published).
{
  await openTab("privacy");
  const title = clean(await panel().locator("[class*=fzSheetTitle]").innerText());
  const overlay = await page.locator("[class*=fzSheetScrim]").evaluate((el) => getComputedStyle(el).backgroundColor);
  await shot("v6-privacy");
  await panel().getByRole("radio", { name: /^Invite Only/ }).click();
  const saved = await untilDraft(id, (c) => c?.visibility === "unlisted");
  await closeSheet();
  check(
    "V6-5. Privacy opens Who can see this over a dimmed page; Invite Only saves to the draft only (as unlisted) (no Stack written) and the tab reads 🔗 Invite Only",
    title === "Who can see this" && overlay !== "rgba(0, 0, 0, 0)" && saved && (await tabValue("privacy")) === "🔗 Invite Only" && stackCount() === 0,
    JSON.stringify({ title, overlay, saved, tab: await tabValue("privacy"), stacks: stackCount() }),
  );
}

// V6-6: categories (Javonie, Jan 1): a search field and one row per category (emoji, name), a check on the picked
// ones; a third toasts and changes nothing; search narrows the list; the tab reads 🍜 Food +1.
{
  await openTab("category");
  const rows = () => panel().locator("[class*=fzCatRow]");
  const names = (await panel().locator("[class*=fzCatName]").allInnerTexts()).map(clean);
  const sorted = names.length === 20 && names.every((n, i) => i === 0 || names[i - 1].localeCompare(n) <= 0);
  const chip = (n) => panel().getByRole("button", { name: n, exact: true });
  await chip("Food & Drink").click();
  await chip("Travel").click();
  await untilDraft(id, (c) => (c?.categories ?? []).length === 2);
  await page.waitForTimeout(200);
  await shot("v6-category");
  const checks = await rows().evaluateAll((els) => els.filter((el) => el.querySelector("svg")).map((el) => el.querySelector("[class*=fzCatName]").innerText.trim()));
  await chip("Education").click({ force: true });
  await page.waitForTimeout(300);
  const t = await toastText();
  const still = content(id).categories.join();
  const tab2 = await tabValue("category");
  await panel().getByRole("searchbox", { name: "Search categories" }).fill("tra");
  const found = (await panel().locator("[class*=fzCatName]").allInnerTexts()).map(clean);
  await panel().getByRole("searchbox", { name: "Search categories" }).fill("");
  await chip("Travel").click();
  await untilDraft(id, (c) => (c?.categories ?? []).join() === "Food & Drink");
  const tab1 = await tabValue("category");
  await chip("Travel").click();
  await untilDraft(id, (c) => (c?.categories ?? []).length === 2);
  await closeSheet();
  check(
    "V6-6. Category is a search field and 20 rows (emoji and name, A to Z); Food & Drink and Travel get a check, a third toasts Pick up to 2 categories. Remove one first. and changes nothing; searching tra leaves Travel; the tab reads 🍜 Food +1; tapping a picked one removes it",
    sorted && checks.join() === "Food & Drink,Travel" && t.includes("Pick up to 2 categories. Remove one first.") && still === "Food & Drink,Travel" &&
      found.join() === "Travel" && tab2 === "🍜 Food +1" && tab1 === "🍜 Food",
    JSON.stringify({ count: names.length, sorted, checks, t, still, found, tab2, tab1 }),
  );
}

// V6-7: closing with Done, a tap outside (on the card) and Escape; nothing taps through; choices kept.
{
  const url = page.url();
  const results = [];
  const kept = () => {
    const c = content(id);
    return c.visibility === "unlisted" && c.theme?.color === BLUE && c.categories.length === 2;
  };
  for (const how of ["Done", "outside", "Escape"]) {
    await openTab("theme");
    const opened = await isOpen();
    if (how === "Done") await panel().getByRole("button", { name: "Done" }).click();
    else if (how === "outside") {
      const title = await rect(page.locator("[data-preview-card] [class*=pmTitle]"));
      await page.mouse.click(title.left + 20, title.top + 10);
    } else await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const closed = !(await isOpen()) && (await tab("theme").getAttribute("aria-expanded")) === "false";
    const scrim = await page.locator("[class*=fzSheetScrim]").count();
    results.push({ how, opened, closed, scrim, url: page.url() === url, kept: kept() });
  }
  check(
    "V6-7. The sheet closes with Done, by tapping outside it (on the card) and with Escape; the overlay goes, the tap on the card doesn't go through, and the choices are kept",
    results.every((r) => r.opened && r.closed && r.scrim === 0 && r.url && r.kept),
    JSON.stringify(results),
  );
}

// V6-8: keyboard: the focus moves into the sheet, Tab moves through its choices, Shift+Tab reaches Done, and closing
// returns it to the tab.
{
  const active = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return { inPanel: !!el?.closest("#fz-panel"), label: el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "", done: el?.hasAttribute("data-done") ?? false, tab: el?.getAttribute("data-fz-tab") ?? "" };
    });
  await tab("privacy").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  const first = await active();
  await page.keyboard.press("Tab");
  const next = await active();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const back = await active();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  let done = await active();
  for (let i = 0; i < 6 && !done.done; i++) {
    await page.keyboard.press("Shift+Tab");
    done = await active();
  }
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  const after = await active();
  check(
    "V6-8. With the keyboard, opening Privacy puts the focus on its current choice (Invite Only), Tab moves to the next choice, Escape closes it and returns the focus to the tab, and Done (reached by Shift+Tab) does the same",
    first.inPanel && /^Invite Only/.test(first.label) && next.inPanel && /^Private/.test(next.label) && back.tab === "privacy" && done.done && after.tab === "privacy" && !(await isOpen()),
    JSON.stringify({ first, next, back, done, after }),
  );
}

// V6-9: Reduce Motion: the sheet doesn't slide; without it, it slides up in 260ms.
{
  const motion = () => panel().evaluate((el) => ({ name: getComputedStyle(el).animationName, duration: getComputedStyle(el).animationDuration }));
  await openTab("theme");
  const normal = await motion();
  await closeSheet();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openTab("theme");
  const reduced = await motion();
  const openNow = await isOpen();
  await closeSheet();
  const closedNow = !(await isOpen());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  check(
    "V6-9. With Reduce Motion the sheet has no slide (it still opens and closes); otherwise it slides up in 260ms",
    normal.name !== "none" && normal.duration === "0.26s" && reduced.name === "none" && openNow && closedNow,
    JSON.stringify({ normal, reduced, openNow, closedNow }),
  );
}

// V6-10: draft recovery: a refresh keeps the choices and reopens with no sheet; an older draft with a picked theme and
// cleared categories opens with them.
{
  await openTab("category");
  await page.reload();
  await tab("theme").waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  const values = [await tabValue("theme"), await tabValue("privacy"), await tabValue("category")];
  const closed = !(await isOpen()) && (await page.locator("[data-fz-tab][aria-expanded=true]").count()) === 0;
  const old = await openDraft(`Reading list ${RUN}`, [["", tacos(2)]], { theme: { emoji: "📚", color: BLUE }, categories: [], isPlace: false }, "review");
  const oldValues = [await tabValue("theme"), await tabValue("category")];
  check(
    "V6-10. A refresh on Finalize keeps 📚 Sky, 🔗 Invite Only and 🍜 Food +1 and opens with no sheet; an older draft with a picked theme and cleared categories opens with 📚 Sky and None",
    values.join("|") === "📚 Sky|🔗 Invite Only|🍜 Food +1" && closed && oldValues.join("|") === "📚 Sky|None",
    JSON.stringify({ values, closed, oldValues }),
  );
  globalThis.oldDraft = old;
}

// V6-13: a failed save from the Theme sheet shows Not saved · Retry at the top, in Save and exit's place; Retry saves it.
{
  await openTab("theme");
  let failed = 0;
  await page.route("**/rest/v1/drafts*", (r) => (r.request().method() !== "GET" ? (failed++, r.abort("internetdisconnected")) : r.fallback()), { times: 1 });
  await panel().getByRole("radio", { name: "Mint", exact: true }).click();
  const retry = page.getByRole("button", { name: /Not saved · Retry/ });
  const shown = await retry.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const where = shown && (await retry.evaluate((el) => !!el.closest("header"))) && !(await page.getByRole("button", { name: "Save and exit" }).count());
  await shot("v6-not-saved");
  await closeSheet();
  if (shown) await retry.click();
  const saved = await untilDraft(globalThis.oldDraft, (c) => c?.theme?.color === "#8fe0b8");
  await page.reload();
  await tab("theme").waitFor();
  check(
    "V6-13. One failed autosave from the Theme sheet shows Not saved · Retry at the top in Save and exit's place; Retry saves it, and after a refresh the tab reads 📚 Mint",
    failed === 1 && shown && where && saved && (await tabValue("theme")) === "📚 Mint",
    JSON.stringify({ failed, shown, where, saved, tab: await tabValue("theme") }),
  );
}

// V6-11: publishing with the settings untouched works; publishing with them set saves them on the Stack.
{
  const plain = await openDraft(`Untouched ${RUN}`, [["", tacos(2)]]);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const live1 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const row1 = JSON.parse(sql(`select row_to_json(x) from (select visibility, categories, theme_emoji from public.stacks where author_id = '${uid}' and title = 'Untouched ${RUN}') x`) || "null");
  await page.goto(APP + `/drafts/${id}`);
  await tab("theme").waitFor();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const live2 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const row2 = JSON.parse(sql(`select row_to_json(x) from (select id, visibility, categories, theme_emoji, theme_color from public.stacks where author_id = '${uid}' and title = 'Late-night tacos ${RUN}') x`) || "null");
  check(
    "V6-11. Publishing with theme, privacy and categories untouched works (Public, no categories, the default theme); publishing with them set saves 📚 Sky, Invite Only and Food & Drink, Travel on the Stack",
    live1 && row1?.visibility === "public" && (row1.categories ?? []).length === 0 && !!row1.theme_emoji &&
      live2 && row2?.visibility === "unlisted" && row2.theme_emoji === "📚" && row2.theme_color === BLUE && row2.categories.join() === "Food & Drink,Travel",
    JSON.stringify({ plain, live1, row1, live2, row2 }),
  );
  globalThis.stackId = row2?.id;
}

// V6-12: editing a published Stack: the four tabs, from the Stack's values; Publish saves them; and clearing the
// categories is kept on the edit draft after a refresh.
{
  await page.goto(APP + `/create?edit=${globalThis.stackId}`);
  await page.getByRole("button", { name: "Finalize" }).click();
  await tab("theme").waitFor();
  const tabs = await page.locator("[data-fz-tab]").evaluateAll((els) => els.map((el) => el.getAttribute("data-fz-tab")));
  const start = [await tabValue("theme"), await tabValue("privacy"), await tabValue("category")];
  await openTab("category");
  await panel().getByRole("button", { name: "Travel", exact: true }).click();
  await openTab("theme");
  await panel().getByRole("radio", { name: "Pink", exact: true }).click();
  await panel().getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  const row = JSON.parse(sql(`select row_to_json(x) from (select categories, theme_color, visibility from public.stacks where id = '${globalThis.stackId}') x`));
  // Clear the last category on a new edit, then refresh (saved as the edit's draft): still None.
  await page.goto(APP + `/create?edit=${globalThis.stackId}`);
  await page.getByRole("button", { name: "Finalize" }).click();
  await openTab("category");
  await panel().getByRole("button", { name: "Food & Drink", exact: true }).click();
  await page.waitForTimeout(1600);
  await page.reload();
  await page.getByRole("button", { name: "Finalize" }).click().catch(() => {});
  await tab("category").waitFor({ timeout: 10000 });
  const cleared = await tabValue("category");
  check(
    "V6-12. Editing a published Stack shows Theme, Privacy, Category and Location, starting from 📚 Sky, 🔗 Invite Only and 🍜 Food +1; Publish saves Pink and Food & Drink (privacy kept); clearing the categories is kept after a refresh (None)",
    tabs.join() === "theme,privacy,category,location" && start.join("|") === "📚 Sky|🔗 Invite Only|🍜 Food +1" && row.categories.join() === "Food & Drink" && row.theme_color === "#ff9ecb" && row.visibility === "unlisted" && cleared === "None",
    JSON.stringify({ tabs, start, row, cleared }),
  );
}

// V6-2: a long, expanded card scrolls behind the panel, which stays fixed to the bottom; its end can be scrolled clear.
{
  // 15 picks: taller than the feed card's height limit (Dec 4), so it opens cut, with All 15.
  await openDraft(`Long ${RUN}`, [["", tacos(15)]]);
  await page.locator("[data-preview-card] button[class*=showAll]").click();
  const scroller = page.locator("[class*=fzPhoneScroll]");
  const at = async () => Math.round((await rect(tray())).top);
  const a = await at();
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.waitForTimeout(200);
  const b = await at();
  const scrolled = await scroller.evaluate((el) => el.scrollTop > 0 && el.scrollHeight > el.clientHeight);
  const caption = await rect(page.getByText("This is how your Stack looks in feeds"));
  await shot("v6-long");
  await tab("category").click();
  await page.waitForTimeout(350);
  const works = await isOpen();
  await closeSheet();
  check(
    "V6-2. With a long card expanded, the card scrolls behind the panel, which stays in the same place; at the end the caption clears the panel; its tabs still open their sheets",
    scrolled && a === b && caption.bottom <= a && works,
    JSON.stringify({ a, b, scrolled, caption: caption.bottom, works }),
  );
}

// V6-14: 320 wide: the tabs fit, Film, TV +1 doesn't overflow, and the sheets' emoji and categories fit the width.
{
  await page.setViewportSize({ width: 320, height: 640 });
  await openDraft(`Narrow ${RUN}`, [["", tacos(3)]], { categories: ["Film, TV & Audio", "Games"], theme: { emoji: "🎧", color: "#dde07c" }, visibility: "unlisted" });
  const fit = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bar = document.querySelector("[class*=fzBar]").getBoundingClientRect();
    const tabs = [...document.querySelectorAll("[data-fz-tab]")].map((t) => {
      const r = t.getBoundingClientRect(), v = t.querySelector("[class*=fzTabValue]").getBoundingClientRect();
      return v.left >= r.left - 0.5 && v.right <= r.right + 0.5;
    });
    return { page: document.documentElement.scrollWidth <= vw, bar: bar.left >= 0 && bar.right <= vw, tabs };
  });
  const value = await tabValue("category");
  const privacy = await tabValue("privacy");
  const inside = (sel) => panel().evaluate((el, sel) => {
    const p = el.getBoundingClientRect();
    return [...el.querySelectorAll(sel)].every((c) => {
      const r = c.getBoundingClientRect();
      return r.left >= p.left - 0.5 && r.right <= p.right + 0.5;
    });
  }, sel);
  await openTab("category");
  const chips = await inside("[class*=fzCatRow]");
  await shot("v6-narrow-category");
  await openTab("theme");
  const emoji = await inside("[role=radio]");
  await shot("v6-narrow-theme");
  await closeSheet();
  await page.setViewportSize({ width: 390, height: 844 });
  check(
    "V6-14. At 320 wide the panel and its four tabs fit, 🎬 Film, TV +1 and 🔗 Invite Only stay inside their tabs, and the Category rows and the Theme's emoji and colours fit inside their sheets",
    fit.page && fit.bar && fit.tabs.every(Boolean) && value === "🎬 Film, TV +1" && privacy === "🔗 Invite Only" && chips && emoji,
    JSON.stringify({ fit, value, privacy, chips, emoji }),
  );
}

// V6-15: every option sheet keeps the keyboard inside it (the app's sheet focus): Tab forward and Shift+Tab back go all
// the way round the sheet and wrap, never reaching the top bar's Edit or Save and exit, the preview's controls or the
// bottom panel; those are inert while it's open; Escape puts the focus back on the option's tab.
{
  const res = {};
  for (const k of ["theme", "privacy", "category", "location"]) {
    await closeSheet();
    await tab(k).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const n = await panel().evaluate((el) => el.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])').length);
    const walk = async (key) => {
      const seen = new Set();
      let outside = 0;
      for (let i = 0; i < n + 3; i++) {
        await page.keyboard.press(key);
        const at = await page.evaluate(() => {
          const el = document.activeElement;
          return { inside: !!el?.closest("#fz-panel"), id: el ? [...el.parentElement.children].indexOf(el) + ":" + (el.getAttribute("aria-label") || el.textContent.trim()).slice(0, 30) : "" };
        });
        if (!at.inside) outside++;
        seen.add(at.id);
      }
      return { outside, seen: seen.size };
    };
    const fwd = await walk("Tab");
    const back = await walk("Shift+Tab");
    const inert = await page.evaluate(() => ({
      header: !!document.querySelector("main header")?.closest("[inert]"),
      preview: !!document.querySelector("[data-preview-card]")?.closest("[inert]"),
      tray: !!document.querySelector("[data-fz-tab]")?.closest("[inert]"),
    }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const returned = await page.evaluate((k) => document.activeElement?.getAttribute("data-fz-tab") === k, k);
    res[k] = { n, fwd, back, inert, returned };
  }
  check(
    "V6-15. Theme, Privacy, Category and Location each keep the focus inside the sheet: Tab and Shift+Tab go round every control and wrap, never reaching Edit, Save and exit, the preview or the bottom panel (all inert while it's open); Escape returns the focus to the tab",
    Object.values(res).every((r) => r.n > 1 && r.fwd.outside === 0 && r.back.outside === 0 && r.fwd.seen >= r.n && r.back.seen >= r.n && r.inert.header && r.inert.preview && r.inert.tray && r.returned),
    JSON.stringify(res),
  );
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
