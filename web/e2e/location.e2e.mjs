// End-to-end checks for create flow v4, slice V3 (docs/create-flow-v4-plan.md): Location on Build. The toolbar's
// Location and the "Where is this Stack?" sheet (title and one line, no place hint), the 📍 city chip, Cancel and Remove, an
// over-limit city, Finalize without the place question, publishing with and without a city, draft recovery, and an
// edit that keeps the city change in its draft until it's published. Storage as resolved for Q5 (Nov 30). Runs only
// against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the other
// runners. It writes only to the account it creates (location.<run>.*@stack.test) and removes it, with its drafts and
// Stacks, at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/location.e2e.mjs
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
  if (await pg.locator("header [role=toolbar]").count()) await pg.getByRole("button", { name: "Done editing" }).click();
  await pg.getByRole("button", { name: /Exit|Close/ }).first().click();
}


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
  const email = `location.${RUN}.${label}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Location ${label}`);
  await page.getByLabel("Username").fill(`l${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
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

const TODAY = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const draftId = () => (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
const content = (id) => (id ? JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null") : null);
const stamp = (id) => sql(`select updated_at from public.drafts where id = '${id}'`);
const stackRow = (id) => JSON.parse(sql(`select row_to_json(x) from (select is_place, location, status from public.stacks where id = '${id}') x`) || "null");
async function untilDraft(id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(content(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
const sheet = page.getByRole("dialog", { name: "Where is this Stack?" });
const cityField = sheet.getByRole("textbox", { name: "City" });
const toastText = () => page.locator("[role=status]").last().innerText().catch(() => "");
const chip = (city) => page.getByRole("button", { name: `Location: ${city}` });
const locationTool = () => page.locator("[role=toolbar]").getByRole("button", { name: "Location", exact: true });
const filled = () => locationTool().evaluate((el) => el.hasAttribute("data-filled") && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)").catch(() => false);
const metaText = async () => {
  await page.locator("[class*=pmMeta]").scrollIntoViewIfNeeded().catch(() => {});
  return (await page.locator("[class*=pmMeta]").innerText().catch(() => "")).trim();
};
const writes = [];
page.on("request", (r) => r.url().includes("/rest/v1/drafts") && !["GET", "HEAD"].includes(r.method()) && writes.push(r.method()));

// A taco Stack with one pick, saved.
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.keyboard.type(`Late-night tacos ${RUN}`);
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("El Vilsito");
await page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 });
const id = draftId();

// V3-1 (AC-4.1)
// Each button's label is its last line (Numbered and Tags also draw their icon as text).
// (Undo and Redo are icons: their names are their aria-labels.)
const tools = await page.locator("[role=toolbar]").getByRole("button").evaluateAll((bs) => bs.map((b) => b.innerText.trim().split("\n").at(-1).trim() || b.getAttribute("aria-label")));
const before1 = { stamp: stamp(id), writes: writes.length };
await locationTool().click();
await sheet.waitFor();
const open1 = {
  help: await sheet.getByText("Location shows under the title and helps people find it in search.").isVisible(),
  focused: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
  placeholder: await cityField.getAttribute("placeholder"),
  cancel: await sheet.getByRole("button", { name: "Cancel" }).isVisible(),
  save: await sheet.getByRole("button", { name: "Save" }).isVisible(),
  remove: await sheet.getByRole("button", { name: "Remove" }).count(),
};
await page.waitForTimeout(1500);
check(
  "V3-1. The toolbar reads Section, Numbered, Bulleted, Link, Tags, Location, Undo, Redo; Location opens Where is this Stack? with its help line, the focused City field and Cancel and Save, no Remove; opening writes nothing (AC-4.1)",
  tools.join(",") === "Section,Numbered,Bulleted,Link,Tags,Location,Undo,Redo" && open1.help && open1.focused === "City" && open1.placeholder === "City, e.g. Mexico City" && open1.cancel && open1.save && open1.remove === 0 && stamp(id) === before1.stamp && writes.length === before1.writes,
  JSON.stringify({ tools, open1 }),
);

// V3-2 (AC-4.2 as changed Nov 30): the sheet is just its title, one line and the city, even for a taco title: no place
// hint and no "It's not about a place".
const words2 = (await sheet.innerText()).replace(/\s+/g, " ").trim();
const noHint = !(await sheet.getByText("Looks like a place Stack", { exact: false }).count()) && !(await sheet.getByRole("button", { name: "It's not about a place" }).count());
await sheet.getByRole("button", { name: "Cancel" }).click();
check(
  "V3-2. Even for a taco title the sheet is only Where is this Stack?, Location shows under the title and helps people find it in search., the City field, Cancel and Save: no place hint, no It's not about a place (agreed Nov 30)",
  noHint && words2 === "Where is this Stack? Location shows under the title and helps people find it in search. 📍 Cancel Save",
  words2,
);

// V3-3 (AC-4.3)
await locationTool().click();
await cityField.fill("Mexico City");
await cityField.press("Enter");
const toast3 = await toastText();
const saved3 = await untilDraft(id, (c) => c?.location === "Mexico City" && c?.isPlace === true);
const chip3 = await chip("Mexico City").isVisible();
const chipBelowDesc = await page.evaluate(() => {
  const d = document.querySelector("[data-fid=desc]").getBoundingClientRect();
  const c = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Location: Mexico City").getBoundingClientRect();
  const firstPick = document.querySelector("[data-line-box], [class*=__line]")?.getBoundingClientRect();
  return c.top >= d.bottom - 1 && (!firstPick || c.bottom <= firstPick.top + 1);
});
const filled3 = await filled();
await chip("Mexico City").click();
const reopen3 = { value: await cityField.inputValue(), remove: await sheet.getByRole("button", { name: "Remove" }).isVisible() };
check(
  "V3-3. Mexico City, Save: toast Location set to Mexico City, a 📍 Mexico City chip under the description, Location filled dark; the draft has the city and is a place; the chip reopens the sheet with the city and Remove (AC-4.3)",
  /Location set to Mexico City/.test(toast3) && saved3 && chip3 && chipBelowDesc && filled3 && reopen3.value === "Mexico City" && reopen3.remove,
  JSON.stringify({ toast3, saved3, chip3, chipBelowDesc, filled3, reopen3 }),
);

// V3-4: Cancel, and a tap outside, change nothing.
await page.waitForTimeout(1500);
const before4 = { stamp: stamp(id), writes: writes.length };
await cityField.fill("Oaxaca");
await sheet.getByRole("button", { name: "Cancel" }).click();
await chip("Mexico City").click();
const reopened4 = await cityField.inputValue();
await cityField.fill("Oaxaca");
await page.mouse.click(195, 60);
await page.waitForTimeout(1500);
const after4 = { closed: !(await sheet.isVisible()), chip: await chip("Mexico City").isVisible(), loc: content(id)?.location, same: stamp(id) === before4.stamp && writes.length === before4.writes };
check(
  "V3-4. Typing Oaxaca then Cancel, or tapping outside the sheet, changes nothing: the chip still says Mexico City, the sheet reopens with Mexico City, and nothing is written",
  reopened4 === "Mexico City" && after4.closed && after4.chip && after4.loc === "Mexico City" && after4.same,
  JSON.stringify({ reopened4, after4 }),
);

// V3-5: Remove clears the city only.
await chip("Mexico City").click();
await sheet.getByRole("button", { name: "Remove" }).click();
const saved5 = await untilDraft(id, (c) => (c?.location ?? "") === "" && c?.isPlace === true);
const after5 = { chip: await page.getByRole("button", { name: /^Location: / }).count(), filled: await filled() };
check("V3-5. Remove clears the city only: no chip, Location not filled, and the draft is still marked a place", saved5 && after5.chip === 0 && !after5.filled, JSON.stringify(after5));

// V3-6: an 85-character city is kept in full, with a clear error, and blocks publishing until it's shortened.
const long = "Ciudad de México, Cuauhtémoc, Colonia Roma Norte, entre Álvaro Obregón y Durango, CDMX".padEnd(85, "x").slice(0, 85);
await locationTool().click();
await cityField.fill(long);
const counter6 = (await sheet.locator("[class*=fieldCount]").innerText().catch(() => "")).trim();
await sheet.getByRole("button", { name: "Save" }).click();
const saved6 = await untilDraft(id, (c) => c?.location === long);
const chip6 = await chip(long).isVisible();
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor({ timeout: 10000 }).catch(() => {});
// Since V7 Finalize lists nothing: the faded Publish says the problem when tapped.
await page.getByRole("button", { name: "Publish", exact: true }).click({ force: true });
await page.waitForTimeout(400);
const box6 = (await page.locator("[role=status], [class*=toast]").allInnerTexts().catch(() => [])).join(" | ");
const blocked6 = (await page.getByRole("button", { name: "Publish", exact: true }).getAttribute("aria-disabled")) === "true";
await page.reload();
await page.getByText("2/2 · Finalize").waitFor({ timeout: 10000 }).catch(() => {});
await page.getByRole("button", { name: "Edit", exact: true }).click();
const chipAfterReload = await chip(long).isVisible();
check(
  "V3-6. An 85-character city is kept in full with 85/80 · 5 over. Shorten it to publish.; the chip shows; Publish on Finalize says City is 5 over 80 characters. and won't publish; a refresh keeps it",
  counter6 === "85/80 · 5 over. Shorten it to publish." && saved6 && chip6 && box6.includes("City is 5 over 80 characters.") && blocked6 && chipAfterReload,
  JSON.stringify({ counter6, saved6, chip6, box6, blocked6, chipAfterReload }),
);
await chip(long).click();
await cityField.fill("Mexico City");
await sheet.getByRole("button", { name: "Save" }).click();
await untilDraft(id, (c) => c?.location === "Mexico City");

// V3-7 (AC-4.4): Finalize has no place question; its card shows the city.
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
const noQuestion = !(await page.getByText("Is this Stack about a place?").count()) && !(await page.getByLabel("City").count());
const city7 = (await page.locator("[data-preview-card] [class*=previewCityName]").innerText().catch(() => "")).trim();
check(
  "V3-7. Finalize has no Is this Stack about a place? and no City field; its card shows 📍 Mexico City (AC-4.4, V5)",
  noQuestion && city7 === "Mexico City",
  city7,
);

// V3-8 (AC-4.5): publish with the city, then a Stack with no city.
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const row8 = stackRow(id);
await page.goto(APP + `/s/${id}`);
const page8 = await metaText();
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.keyboard.type(`Books ${RUN}`);
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("The Dispossessed");
await page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 });
const noCityId = draftId();
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const row8b = stackRow(noCityId);
check(
  "V3-8. With a city it publishes as a place with Mexico City, and its page shows 📍 Mexico City; a Stack with no city publishes too, with no city (AC-4.5)",
  row8?.status === "published" && row8.is_place === true && row8.location === "Mexico City" && page8 === `📍 Mexico City · Published ${TODAY}` && row8b?.status === "published" && row8b.location === "",
  JSON.stringify({ row8, page8, row8b }),
);

// V3-9: draft recovery. A city set on Build survives a refresh; a draft saved before V3 with a city and no place
// answer shows its chip.
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.keyboard.type(`Ramen ${RUN}`);
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("Fuunji");
await locationTool().click();
await cityField.fill("Tokyo");
await sheet.getByRole("button", { name: "Save" }).click();
const ramen = await page.waitForURL(/\/drafts\//).then(draftId);
await untilDraft(ramen, (c) => c?.location === "Tokyo");
await page.reload();
await chip("Tokyo").waitFor({ timeout: 10000 }).catch(() => {});
const chip9 = await chip("Tokyo").isVisible();
await page.getByText("Fuunji").click();
const filled9 = await filled();
const oldId = sql("select gen_random_uuid()");
psql(
  `insert into public.drafts (id, owner_id, content, step) values ('${oldId}', '${uid}', '${JSON.stringify({ v: 2, title: `Lisbon cafés ${RUN}`, location: "Lisbon", sections: [{ label: "", lines: [{ id: "8f6f2a9e-1b1c-4c55-9f3e-0c1e2d3a4b5c", text: "A Brasileira", note: "", links: [], tags: [], format: "num" }] }] })}', 'build')`,
  false,
);
await page.goto(APP + `/drafts/${oldId}`);
await chip("Lisbon").waitFor({ timeout: 10000 }).catch(() => {});
const chipOld = await chip("Lisbon").isVisible();
check("V3-9. A city set on Build survives a refresh (chip, filled Location); a draft saved before V3 with a city and no place answer shows its chip", chip9 && filled9 && chipOld, JSON.stringify({ chip9, filled9, chipOld }));

// V3-10: editing the published Stack, a city change stays in the edits draft until it's published.
await page.goto(APP + `/create?edit=${id}`);
await chip("Mexico City").waitFor({ timeout: 10000 }).catch(() => {});
await chip("Mexico City").click();
await cityField.fill("Oaxaca");
await sheet.getByRole("button", { name: "Save" }).click();
let editDraft = null;
for (let i = 0; i < 40 && editDraft?.location !== "Oaxaca"; i++) {
  editDraft = JSON.parse(sql(`select content from public.drafts where edit_of = '${id}'`) || "null");
  await page.waitForTimeout(250);
}
const liveBefore = stackRow(id)?.location;
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByRole("button", { name: "Publish", exact: true }).click();
let liveAfter = "";
for (let i = 0; i < 40 && liveAfter !== "Oaxaca"; i++) {
  liveAfter = stackRow(id)?.location;
  await page.waitForTimeout(250);
}
check(
  "V3-10. Editing the published Stack: the city change is saved in its edits draft while the live Stack keeps Mexico City, and publishing the edit sets Oaxaca",
  editDraft?.location === "Oaxaca" && editDraft?.isPlace === true && liveBefore === "Mexico City" && liveAfter === "Oaxaca",
  JSON.stringify({ edit: editDraft?.location, liveBefore, liveAfter }),
);

// V3-11: a city is content on its own. An untouched editor still makes no draft; saving only Mexico City on a fresh
// Stack makes one (autosave), which a refresh, Exit and reopening all keep, and leaving asks first until it's saved.
const draftsOf = () => sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
const warns = () =>
  page.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
const n0 = draftsOf();
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.waitForTimeout(2500);
const emptyWarns = await warns();
await exitEditor(page);
await page.waitForURL((u) => !u.pathname.startsWith("/new"));
const emptyLeft = draftsOf();
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await showTools(page);
await locationTool().click();
await cityField.fill("Mexico City");
await sheet.getByRole("button", { name: "Save" }).click();
const warnsWhileSaving = await warns();
await page.waitForURL(/\/drafts\//, { timeout: 10000 }).catch(() => {});
const cityOnly = draftId();
await untilDraft(cityOnly, (c) => c?.location === "Mexico City");
await page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 }).catch(() => {});
const row11 = content(cityOnly);
const savedQuiet = !(await warns());
await page.reload();
await chip("Mexico City").waitFor({ timeout: 10000 }).catch(() => {});
const afterRefresh = { url: new URL(page.url()).pathname === `/drafts/${cityOnly}`, chip: await chip("Mexico City").isVisible() };
await exitEditor(page);
await page.waitForURL(/\/profile/, { timeout: 10000 }).catch(() => {});
const exitToast = await page.getByText("Draft saved").first().isVisible().catch(() => false);
const kept = cityOnly ? sql(`select count(*) from public.drafts where id = '${cityOnly}'`) : "0";
await page.goto(APP + `/drafts/${cityOnly}`);
await chip("Mexico City").waitFor({ timeout: 10000 }).catch(() => {});
const reopened11 = await chip("Mexico City").isVisible();
check(
  "V3-11. An untouched editor makes no draft and doesn't ask on leaving; saving only Mexico City on a fresh Stack makes a draft (asks before leaving until saved), and a refresh, Exit (Draft saved) and reopening all keep it",
  !emptyWarns && emptyLeft === n0 && warnsWhileSaving && !!cityOnly && row11?.location === "Mexico City" && row11?.isPlace === true && !(row11?.title ?? "").trim() && savedQuiet &&
    afterRefresh.url && afterRefresh.chip && exitToast && kept === "1" && reopened11,
  JSON.stringify({ emptyWarns, n0, emptyLeft, warnsWhileSaving, cityOnly, row11: { title: row11?.title, location: row11?.location, isPlace: row11?.isPlace }, savedQuiet, afterRefresh, exitToast, kept, reopened11 }),
);

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
