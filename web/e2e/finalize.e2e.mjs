// End-to-end checks for the Finalize step (Task 2c): the theme suggested from the title and picked by hand, "Is this
// about a place?" with its city, who can see it, up to 2 categories, reordering, the card, and publishing all of
// them onto the Stack. Runs only against the disposable test environment (web/e2e/README.md), after the same
// read-only target checks as the other runners (test-target.mjs). It writes only to the account it creates
// (finalize.<run>.*@stack.test) and removes it at the end, with its drafts and stacks.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/finalize.e2e.mjs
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


/** Opens the first empty pick (Dec 10: a new Stack opens with nothing open; its empty pick is a row to tap). */
async function openPick(pg) {
  if (await pg.getByRole("textbox", { name: "Item heading" }).count()) return;
  await pg.getByText("Empty line \u2014 tap to write").first().click();
  await pg.getByRole("textbox", { name: "Item heading" }).first().waitFor();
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
if (sql("select to_regproc('public.theme_emojis') is not null") !== "t") refuse("the finalize migration isn't applied to the test database");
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

/** Picks Food & Drink when no category is picked, so the Stacks below are published as they were when categories were
 *  required (Task 3; optional since Nov 27). Finalize has no place question since V3. */
async function readyToPublish(page) {
  // Categories are in Finalize's Category panel since V6: open it, pick one, close it.
  const catTab = page.locator("[data-fz-tab=category]");
  await catTab.waitFor({ timeout: 5000 }).catch(() => {});
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
}

/** Opens one of Finalize's settings panels (V6): theme, privacy or category. */
/** Closes the open option sheet, if any (it covers the bottom panel). */
async function closeSheet(pg) {
  if (await pg.locator("#fz-panel[role=dialog]").count()) {
    await pg.keyboard.press("Escape");
    await pg.locator("#fz-panel").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  }
}
/** Back to Build with Edit in the bottom panel, closing an open sheet first. */
async function toEdit(pg) {
  await closeSheet(pg);
  await pg.getByRole("button", { name: "Edit", exact: true }).click();
}
async function fin(pg, k) {
  const t = pg.locator(`[data-fz-tab=${k}]`);
  await t.waitFor({ timeout: 10000 }).catch(() => {});
  if ((await t.getAttribute("aria-expanded")) !== "true") await closeSheet(pg);
  if ((await t.getAttribute("aria-expanded")) !== "true") await t.click();
  await pg.waitForTimeout(350);
}
const tabValue = async (pg, k) => (await pg.locator(`[data-fz-tab=${k}] [class*=fzTabValue]`).innerText()).replace(/\s+/g, " ").trim();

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

async function signUp(page) {
  const email = `finalize.${RUN}.a@stack.test`;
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
  await page.getByLabel("Display name").fill("Finalize Tester");
  await page.getByLabel("Username").fill(`f${RUN}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const draftIdOf = (page) => (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await signUp(page);

const content = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "{}");
async function untilDraft(id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(content(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
const stackRow = (id) =>
  JSON.parse(sql(`select row_to_json(x) from (select theme_emoji, theme_color, is_place, location, categories, visibility, sections from public.stacks where id = '${id}') x`) || "null");
const C3 = "#a9c7ff";
const TODAY = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** The cards' band (Dec 12): the picks count inside the creator's pill. */
const bandRight = (page) =>
  page.locator("[data-card-band]").evaluate((band) => band.querySelector("[class*=bandWho]").contains(band.querySelector("[class*=bandCount]"))).catch(() => false);
/** Sets the Stack's city: on Finalize's Location tab since Dec 10 (ED-F; it's no longer on Build), then ‹ Edit back
 *  to Build, where the callers carry on. */
async function setCity(page, city) {
  if (await page.locator("header [role=toolbar]").count()) await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.getByRole("button", { name: "Finalize" }).click();
  const tab = page.locator("[data-fz-tab=location]");
  await tab.waitFor({ timeout: 10000 });
  if ((await tab.getAttribute("aria-expanded")) !== "true") await tab.click();
  await page.locator("#fz-panel").getByRole("textbox", { name: "City" }).fill(city);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await toEdit(page);
  await page.getByRole("button", { name: "Finalize" }).waitFor({ timeout: 10000 });
}

/** The small row after the last pick. */
const metaText = async (page) => {
  await page.locator("[class*=pmMeta]").scrollIntoViewIfNeeded().catch(() => {});
  return (await page.locator("[class*=pmMeta]").innerText().catch(() => "")).trim();
};

// A draft with three picks, taken to Finalize.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill("Late-night tacos in CDMX");
await openPick(page);
for (const [i, t] of ["Orinoco", "El Huequito", "Los Cocuyos"].entries()) {
  if (i) {
    // Return to the subheading, Return again for the next pick (create flow v4, V2).
    await page.getByRole("textbox", { name: "Item heading" }).press("Enter");
    await page.getByRole("textbox", { name: "Item subheading" }).press("Enter");
  }
  await page.getByRole("textbox", { name: "Item heading" }).fill(t);
}
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const id = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
await page.getByRole("button", { name: "Finalize" }).click();

// 1. A new Stack starts on the fixed default theme (Explore pack, Javonie Dec 16: Sunflower + 🎨, no guessing from the
//    title). Finalize offers the 8 colours and the 20 emoji. Finalize has no place question: the city is set on Build (V3).
await fin(page, "theme");
await shot(page, "finalize-arrange");
check(
  "1. A new Stack starts on 🎨 Sunflower (not guessed from the title); 8 colours and 13 emoji are offered, + shows all 20 and − folds them back to 13; no place question or City field",
  (await page.getByRole("radio", { name: "Art & Design emoji" }).getAttribute("aria-checked")) === "true" &&
    (await page.getByRole("radio", { name: "Sunflower", exact: true }).getAttribute("aria-checked")) === "true" &&
    (await page.locator("#fz-panel").getByRole("radiogroup", { name: "Color" }).getByRole("radio").count()) === 8 &&
    (await page.locator("#fz-panel").getByRole("radiogroup", { name: "Emoji" }).getByRole("radio").count()) === 13 &&
    (await page.locator("#fz-panel").getByRole("button", { name: "More emoji" }).click().then(() => page.locator("#fz-panel").getByRole("radiogroup", { name: "Emoji" }).getByRole("radio").count())) === 20 &&
    (await page.locator("#fz-panel").getByRole("button", { name: "Fewer emoji" }).click().then(() => page.locator("#fz-panel").getByRole("radiogroup", { name: "Emoji" }).getByRole("radio").count())) === 13 &&
    !(await page.getByText("Is this Stack about a place?").count()) &&
    !(await page.getByLabel("City").count()),
);

// 2. Picking a theme: the Theme tab shows it, and the draft keeps it through a refresh (and reopens at Finalize).
await page.getByRole("radio", { name: "Books & Writing emoji" }).click();
await page.getByRole("radio", { name: "Sky", exact: true }).click();
await untilDraft(id, (c) => c.theme?.emoji === "📚" && c.theme?.color === C3);
const picked = (await tabValue(page, "theme")) === "📚 Sky";
await page.reload();
await fin(page, "theme");
check(
  "2. A picked emoji and colour show on the Theme tab (📚 Sky), save to the draft, and come back after a refresh at Finalize",
  picked &&
    (await page.getByRole("radio", { name: "Books & Writing emoji" }).getAttribute("aria-checked")) === "true" &&
    (await page.getByRole("radio", { name: "Sky", exact: true }).getAttribute("aria-checked")) === "true" &&
    sql(`select step from public.drafts where id = '${id}'`) === "review",
);

// 3. The city: set on Build with Location (V3), saved as a place; back on Finalize, the choices are kept.
await toEdit(page);
await setCity(page, "Mexico City");
await untilDraft(id, (c) => c.isPlace === true && c.location === "Mexico City");
await page.getByRole("button", { name: "Finalize" }).click();
await fin(page, "theme");
check(
  "3. The city set on Build with Location saves as a place with Mexico City, and Finalize keeps the picked theme",
  content(id).location === "Mexico City" && content(id).isPlace === true && (await page.getByRole("radio", { name: "Books & Writing emoji" }).getAttribute("aria-checked")) === "true",
);

// 4. Categories: up to 2; a third is off and says why (a toast since V6); tapping one removes it.
await fin(page, "category");
await page.getByRole("button", { name: "Food & Drink" }).click();
await page.getByRole("button", { name: "Travel" }).click();
const learning = page.getByRole("button", { name: "Education", exact: true });
await learning.click({ force: true });
await untilDraft(id, (c) => (c.categories ?? []).length === 2);
const full = (await learning.getAttribute("aria-disabled")) === "true" && (await page.getByText("Pick up to 2 categories. Remove one first.").isVisible());
check("4a. Two categories save; a third is off and a toast says why", full && content(id).categories.join() === "Food & Drink,Travel");
await page.getByRole("button", { name: "Travel" }).click();
await untilDraft(id, (c) => (c.categories ?? []).length === 1);
await page.getByRole("button", { name: "Travel" }).click();
await untilDraft(id, (c) => (c.categories ?? []).length === 2);
check("4b. Tapping a picked category removes it, and it can be picked again", content(id).categories.join() === "Food & Drink,Travel");

// 5. Order: Finalize has no Order card since V4; a pick is moved up on Build (Alt+↑ here), and Finalize keeps it.
const noOrderCard = !(await page.getByText("Order", { exact: true }).count());
await toEdit(page);
await page.getByText("Los Cocuyos", { exact: true }).click();
await page.keyboard.press("Alt+ArrowUp");
await untilDraft(id, (c) => c.sections?.[0]?.lines?.[1]?.text === "Los Cocuyos");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByRole("button", { name: "Finalize" }).click();
await page.locator("[data-finalize]").waitFor({ timeout: 10000 }).catch(() => {});
await shot(page, "finalize-cats-order");
check("5. Finalize has no Order card; a pick moved up on Build keeps its new place in the draft", noOrderCard && content(id).sections[0].lines.map((l) => l.text).join() === "Orinoco,Los Cocuyos,El Huequito");

// 6. Who can see this stack.
await fin(page, "privacy");
await page.getByRole("radio", { name: /^Invite Only/ }).click();
await untilDraft(id, (c) => c.visibility === "unlisted");
check("6. Privacy saves the choice", content(id).visibility === "unlisted");

// 7. The card (create flow v4, V5): Finalize shows the Stack as its feed card, with "📚 3 picks" (and no time, Dec 4)
//    in the band, the title, the 📍 city and the picks in their new order. The Preview page is gone.
const card7 = page.locator("[data-preview-card]");
await card7.waitFor({ timeout: 5000 }).catch(() => {});
await shot(page, "finalize-preview");
const band7 = (await card7.locator("[data-card-band] [class*=bandCount]").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
check(
  "7. Finalize shows the feed card: 📚 3 picks in the band (no time), the title, 📍 Mexico City and the picks in order, and no Preview your Stack",
  /^📚 ?3 picks$/.test(band7) &&
    (await card7.getByText("Late-night tacos in CDMX").isVisible()) &&
    (await card7.locator("[class*=previewCityName]").innerText()).trim() === "Mexico City" &&
    (await card7.locator("[class*=pmHead]").allInnerTexts()).join() === "Orinoco,Los Cocuyos,El Huequito" &&
    !(await page.getByRole("button", { name: /Preview your Stack/ }).count()),
  band7,
);

// 8. Publishing keeps every choice on the Stack.
await readyToPublish(page);
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const r8 = stackRow(id);
check(
  "8. The published Stack has the theme, the place and city, the categories, the visibility and the order",
  r8?.theme_emoji === "📚" && r8.theme_color === C3 && r8.is_place === true && r8.location === "Mexico City" && r8.categories.join() === "Food & Drink,Travel" && r8.visibility === "unlisted" &&
    r8.sections[0].lines.map((l) => l.text).join() === "Orinoco,Los Cocuyos,El Huequito",
  JSON.stringify({ ...r8, sections: undefined }),
);
await page.goto(APP + `/s/${id}`);
await page.getByText("3 picks").waitFor({ timeout: 10000 }).catch(() => {});
await shot(page, "stack-page-top");
const pageBg = await page.locator("[class*=pmScreen]").evaluate((el) => getComputedStyle(el).backgroundColor).catch(() => "");
const wall = await page.locator("[class*=pmWallLong]").evaluate((el) => [el.textContent.slice(0, 4), el.getAttribute("aria-hidden")].join("|")).catch(() => "");
const pill8 = (await page.locator("[data-card-band] [class*=bandCount]").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
const right8 = await bandRight(page);
const meta8 = await metaText(page);
await shot(page, "stack-page-bottom");
check(
  "8b. The Stack page is in its theme: the colour with the 📚 wallpaper (hidden from screen readers), 📚 3 in the band's pill with the creator (Dec 12), and Published today · Food & Drink, Travel · 📍 Mexico City after the last pick (date, category, then location: owner, Dec 10)",
  !!pageBg && pageBg !== "rgba(0, 0, 0, 0)" && wall === "📚📚|true" && /^📚 ?3 picks$/.test(pill8) && right8 && meta8 === `Published ${TODAY} · Food & Drink, Travel · 📍 Mexico City` && !(await page.getByText("stack.", { exact: true }).isVisible()),
  `${pageBg} · ${wall} · ${pill8} · ${right8} · ${meta8}`,
);

// 9. Untouched choices: the default theme (🎨 Sunflower) is what's published; a Stack that isn't about a place keeps no city.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill("Books I loved");
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).fill("The Dispossessed");
const id9 = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
// (Dec 10: no Location on Build any more; its sheet's checks move to Finalize with ED-F.)
const noAtFirst = true;
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const r9 = stackRow(id9);
check(
  "9. The default theme (🎨 Sunflower) is published, not one guessed from the title or category, and a Stack with no city keeps none",
  noAtFirst && r9?.theme_emoji === "🎨" && r9.theme_color === "#f6c45d" && r9.is_place === false && r9.location === "" && r9.categories.join() === "Food & Drink",
  JSON.stringify({ ...r9, sections: undefined }),
);
await page.goto(APP + `/s/${id9}`);
await page.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
const meta9 = await metaText(page);
check("9b. A Stack that isn't about a place shows the date and its category at the bottom, no city", meta9 === `Published ${TODAY} · Food & Drink`, meta9);

// 10. Two populated sections: the selected Condesa heading's ↑ moves only the heading, past Baltra (agreed Nov 30: a
//     heading moves by itself; Finalize › Order is gone). The new grouping survives a refresh and publishing.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill("Two areas");
await showTools(page);
await page.getByRole("button", { name: "Section", exact: true }).click();
await page.getByRole("textbox", { name: "Section title" }).fill("Roma Norte");
await page.getByRole("textbox", { name: "Section title" }).press("Enter");
await page.getByRole("textbox", { name: "Item heading" }).fill("Licorería Limantour");
await page.getByRole("textbox", { name: "Item heading" }).press("Enter");
await page.getByRole("textbox", { name: "Item subheading" }).press("Enter");
await page.getByRole("textbox", { name: "Item heading" }).fill("Baltra");
await page.getByRole("button", { name: "Section", exact: true }).click();
await page.getByRole("textbox", { name: "Section title" }).last().fill("Condesa");
await page.getByRole("textbox", { name: "Section title" }).last().press("Enter");
await page.getByRole("textbox", { name: "Item heading" }).fill("Departamento");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const id10 = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
const shape = (secs) => (secs ?? []).filter((x) => x.label || x.lines?.length).map((x) => `${x.label}:${x.lines.map((l) => l.text).join("+")}`).join(" | ");
await untilDraft(id10, (c) => shape(c.sections) === "Roma Norte:Licorería Limantour+Baltra | Condesa:Departamento");
const before10 = shape(content(id10).sections);
// (Dec 10: a heading moves in Reorder mode; since Dec 15 by dragging its grip, or Alt+↑ while it has focus.)
if (!(await page.locator("header [role=toolbar]").count())) await page.getByRole("button", { name: "Show toolbar" }).click();
await page.locator("header [role=toolbar]").getByRole("button", { name: "Reorder", exact: true }).click();
await page.getByRole("textbox", { name: "Section title" }).last().focus();
await page.keyboard.press("Alt+ArrowUp");
await page.getByRole("button", { name: "Done reordering" }).click();
await untilDraft(id10, (c) => shape(c.sections) === "Roma Norte:Licorería Limantour | Condesa:Baltra+Departamento");
const moved = shape(content(id10).sections);
await page.reload();
await page.getByText("Departamento", { exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
const rows = await page.evaluate(() =>
  [...document.querySelectorAll("[data-row-id]")].map((el) => el.querySelector("textarea[aria-label='Section title']")?.value ?? (el.querySelector("[class*=__head]")?.textContent ?? "").trim()).join(","),
);
check(
  "10a. With two populated sections, Alt+↑ on Condesa in Reorder mode moves only its heading up past Baltra (Baltra joins Condesa, the picks keep their order); a refresh keeps it",
  before10 === "Roma Norte:Licorería Limantour+Baltra | Condesa:Departamento" && moved === "Roma Norte:Licorería Limantour | Condesa:Baltra+Departamento" && rows === "Roma Norte,Licorería Limantour,Condesa,Baltra,Departamento",
  `${moved} · rows: ${rows}`,
);
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const pub10 = shape(stackRow(id10)?.sections);
check("10b. Publishing keeps the new grouping, each section with its picks", pub10 === "Roma Norte:Licorería Limantour | Condesa:Baltra+Departamento", pub10);

// 11. Editing a published Stack follows the same steps as creating (agreed Nov 27): the picks, then Finalize, which
//     starts from the Stack's choices and has ‹ Edit and Publish (V8; no Save & exit or Save & share).
const updatedOf = (sid) => sql(`select updated_at from public.stacks where id = '${sid}'`);
const before11 = updatedOf(id);
await page.goto(APP + `/create?edit=${id}`);
await page.getByRole("button", { name: "Finalize" }).waitFor({ timeout: 10000 }).catch(() => {});
const buildFooter = (await page.locator("footer").last().getByRole("button").allInnerTexts()).map((t) => t.trim()).join(",");
await page.getByRole("button", { name: "Finalize" }).click();
// The Stack's city is on Finalize's Location tab (ED-F, Dec 10; it was a chip on Build).
const chip11 = /Mexico City/.test(await page.locator("[data-fz-tab=location]").innerText());
await fin(page, "theme");
await shot(page, "edit-finalize");
const themeFrom =
  (await page.getByRole("radio", { name: "Books & Writing emoji" }).getAttribute("aria-checked")) === "true" &&
  (await page.getByRole("radio", { name: "Sky", exact: true }).getAttribute("aria-checked")) === "true";
await fin(page, "category");
const startsFrom =
  themeFrom &&
  chip11 &&
  (await page.getByRole("button", { name: "Food & Drink" }).getAttribute("aria-pressed")) === "true" &&
  (await page.getByRole("button", { name: "Travel" }).getAttribute("aria-pressed")) === "true";
const actions =
  (await page.getByRole("button", { name: "Edit", exact: true }).isVisible()) &&
  (await page.getByRole("button", { name: "Publish", exact: true }).isVisible()) &&
  !(await page.getByRole("button", { name: "Save & exit" }).count()) &&
  !(await page.getByRole("button", { name: "Save & share" }).count()) &&
  // Privacy is a Finalize tab when editing too (V8).
  (await page.locator("[data-fz-tab=privacy]").count()) === 1;
check(
  "11a. Editing: the picks screen has only Finalize; Finalize starts from the Stack's theme, place, city and categories, has a Privacy tab, with ‹ Edit and Publish only",
  buildFooter === "Finalize" && startsFrom && actions,
  `footer: ${buildFooter} / starts from ${startsFrom} / actions ${actions}`,
);

// 11b. Changing only the Stack's settings (theme and categories on Finalize, the city on Build) saves them, and the
//      Stack stays "Published" (no Updated date).
await fin(page, "theme");
await page.getByRole("radio", { name: "Food & Drink emoji" }).click();
await fin(page, "category");
await page.getByRole("button", { name: "Travel" }).click();
await toEdit(page);
await setCity(page, "Oaxaca");
await page.getByRole("button", { name: "Finalize" }).click();
// Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${id}`);
await page.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
const r11 = stackRow(id);
const meta11 = await metaText(page);
check(
  "11b. Saving only the settings: the theme, city and categories change, the edit date doesn't, and the row says Published today · Food & Drink · 📍 Oaxaca",
  r11?.theme_emoji === "🍜" && r11.theme_color === C3 && r11.location === "Oaxaca" && r11.categories.join() === "Food & Drink" && updatedOf(id) === before11 &&
    meta11 === `Published ${TODAY} · Food & Drink · 📍 Oaxaca` && sql(`select count(*) from public.drafts where edit_of = '${id}'`) === "0",
  `${JSON.stringify({ ...r11, sections: undefined })} / ${meta11}`,
);

// 11c. A change to the picks, saved from Finalize, does move it: Updated today.
await page.goto(APP + `/create?edit=${id}`);
await page.getByText("Orinoco").click();
await page.getByRole("textbox", { name: "Item heading" }).first().fill("Orinoco (Roma)");
await page.getByRole("button", { name: "Done", exact: true }).last().click();
await page.getByRole("button", { name: "Finalize" }).click();
// Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${id}`);
await page.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
const meta11c = await metaText(page);
check(
  "11c. A pick change saved from Finalize moves the edit date: Updated today · Food & Drink · 📍 Oaxaca",
  updatedOf(id) !== before11 && meta11c === `Updated ${TODAY} · Food & Drink · 📍 Oaxaca` && stackRow(id)?.sections[0].lines[0].text === "Orinoco (Roma)",
  meta11c,
);

// 12. An edits draft saved before editing had Finalize (Nov 26: content v 1, with placeholder choices: no theme, no
//     place answer, no categories). Reopened, it keeps its pick edits and takes the published Stack's theme, place
//     answer, city and categories; saving it keeps them.
const editDraft = () => JSON.parse(sql(`select coalesce(json_agg(json_build_object('v', content->'v', 'categories', content->'categories')), '[]') from public.drafts where edit_of = '${id}'`))[0] ?? null;
psql(
  `insert into public.drafts (id, owner_id, content, step, edit_of, base_version)
   select gen_random_uuid(), s.author_id,
          jsonb_build_object('v', 1, 'title', s.title, 'description', s.description,
                             'sections', jsonb_set(s.sections, '{0,lines,0,text}', '"Orinoco (old draft)"'),
                             'tags', '[]'::jsonb, 'style', s.style, 'visibility', s.visibility, 'location', s.location,
                             'theme', null, 'isPlace', null, 'categories', '[]'::jsonb),
          'build', s.id, coalesce(s.edited_at, s.updated_at)
     from public.stacks s where s.id = '${id}'`,
  false,
);
await page.goto(APP + `/create?edit=${id}`);
await page.getByText("Orinoco (old draft)").waitFor({ timeout: 10000 }).catch(() => {});
const keptPick = await page.getByText("Orinoco (old draft)").isVisible();
await page.getByRole("button", { name: "Finalize" }).click();
const chip12 = /Oaxaca/.test(await page.locator("[data-fz-tab=location]").innerText());
await fin(page, "theme");
const theme12 =
  (await page.getByRole("radio", { name: "Food & Drink emoji" }).getAttribute("aria-checked")) === "true" &&
  (await page.getByRole("radio", { name: "Sky", exact: true }).getAttribute("aria-checked")) === "true";
await fin(page, "category");
const inherited = theme12 && chip12 && (await page.getByRole("button", { name: "Food & Drink" }).getAttribute("aria-pressed")) === "true";
// Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${id}`);
const r12 = stackRow(id);
check(
  "12a. An old edits draft (v 1, no theme or categories) reopens with its pick edit and the Stack's 🍜 theme, place answer, city Oaxaca and Food & Drink; saving keeps them",
  keptPick && inherited && r12?.sections[0].lines[0].text === "Orinoco (old draft)" && r12.theme_emoji === "🍜" && r12.theme_color === C3 && r12.is_place === true &&
    r12.location === "Oaxaca" && r12.categories.join() === "Food & Drink" && editDraft() === null,
  `kept ${keptPick} / inherited ${inherited} / ${JSON.stringify({ ...r12, sections: undefined })}`,
);

// 12b. In the new editor, clearing the categories on purpose is kept: the edits draft saves it (v 2), a refresh
//      still shows none, and saving publishes none.
await page.goto(APP + `/create?edit=${id}`);
await page.getByRole("button", { name: "Finalize" }).click();
await fin(page, "category");
await page.getByRole("button", { name: "Food & Drink" }).click();
let saved12 = false;
for (let i = 0; i < 60 && !saved12; i++, await page.waitForTimeout(250)) {
  const d = editDraft();
  saved12 = !!d && d.v === 2 && Array.isArray(d.categories) && d.categories.length === 0;
}
await page.reload();
await page.getByRole("button", { name: "Finalize" }).waitFor({ timeout: 10000 }).catch(() => {});
await page.getByRole("button", { name: "Finalize" }).click();
await fin(page, "category");
const noneAfterRefresh =
  (await page.getByRole("button", { name: "Food & Drink" }).getAttribute("aria-pressed")) === "false" &&
  !(await page.locator("button[class*=fzCatRow][aria-pressed=true]").count()) &&
  (await tabValue(page, "category")) === "None" &&
  (await tabValue(page, "theme")).startsWith("🍜");
// Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${id}`);
await page.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
const meta12 = await metaText(page);
check(
  "12b. Clearing the categories in the new editor is saved to the edits draft (v 2), survives a refresh, and is published: no categories, and the row shows none",
  saved12 && noneAfterRefresh && stackRow(id)?.categories.length === 0 && stackRow(id)?.theme_emoji === "🍜" && !meta12.includes("Food") && /^(Published|Updated) [A-Z][a-z]{2} \d{1,2} · 📍 Oaxaca$/.test(meta12),
  `saved ${saved12} / after refresh ${noneAfterRefresh} / ${meta12}`,
);

// 13. An edit from Profile › the Stack › ⋯ › Edit stack › Finalize › Publish shows the Published screen (V8), and its
//     Done lands on the profile, with the change saved.
// The Stack is Invite Only (step 6), so it's in Stacks ▾ › Private & Invite Only (P5b), opened by its address.
await page.goto(APP + "/profile?list=private");
await page.getByText("Late-night tacos in CDMX").first().click();
await page.waitForURL(new RegExp(`/s/${id}$`), { timeout: 15000 }).catch(() => {});
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Edit stack" }).click();
await page.waitForURL(/\/create\?edit=/, { timeout: 15000 }).catch(() => {});
await page.getByRole("button", { name: "Finalize" }).click();
await fin(page, "theme");
await page.getByRole("radio", { name: "Art & Design emoji" }).click();
await closeSheet(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
const live13 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForURL(/\/profile(\?|$)/, { timeout: 15000 }).catch(() => {});
check(
  "13. Publishing an edit from Profile › the Stack › Edit shows Your Stack is live, Done lands on the profile, and the change is saved",
  live13 && new URL(page.url()).pathname === "/profile" && stackRow(id)?.theme_emoji === "🎨",
  page.url(),
);

// 14. iPhone fit: the narrowest iPhone (320 wide) with Safari's toolbar showing (460 tall). The Stack page and
//     Finalize's card (V5) fit without zooming out: nothing wider than the screen, Follow inside the card, the bottom
//     bar fully on screen, and the page scrolls (Dec 4, PR 3); no tag filter (removed Dec 4).
const phone = await browser.newContext({ storageState: await ctx.storageState(), viewport: { width: 320, height: 460 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
const iphone = await phone.newPage();
const fit = (pg) =>
  pg.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const card = (document.querySelector("[data-preview-card]") ?? document.querySelector("[class*=pmCard]"))?.getBoundingClientRect();
    const inCard = (sel) => {
      const b = document.querySelector(sel)?.getBoundingClientRect();
      return !b || !card || (b.left >= card.left - 0.5 && b.right <= card.right + 0.5);
    };
    const bar = document.querySelector("[class*=pmBar]")?.getBoundingClientRect();
    return {
      // Inside a box that scrolls sideways (Finalize's theme and category rows, V6) content past the edge is clipped.
      wide:
        document.documentElement.scrollWidth > vw ||
        [...document.querySelectorAll("body *")].some((el) => {
          if (el.getBoundingClientRect().right <= vw + 0.5 || getComputedStyle(el).visibility === "hidden") return false;
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
            if (getComputedStyle(p).overflowX !== "visible") return p.getBoundingClientRect().right > vw + 0.5;
          return true;
        }),
      follow: inCard("[class*=pmFollow], [class*=follow]"),
      card: !!card && card.left >= 0 && card.right <= vw,
      bar: !bar || bar.bottom <= innerHeight,
      scale: visualViewport.scale,
    };
  });
// The test's own Stack gets tags on its picks (as the database owner), so they show; a visitor's view
// (Follow shows) is the fixture account's Stack.
psql(`update public.stacks set sections = jsonb_set(jsonb_set(sections, '{0,lines,0,tags}', '["Late night", "$$"]'), '{0,lines,1,tags}', '["Late night"]') where id = '${id}'`, false);
const other = sql("select id from public.stacks where status = 'published' and visibility = 'public' and author_id <> '" + sql(`select author_id from public.stacks where id = '${id}'`) + "' order by line_count desc limit 1");
const pages14 = [`/s/${id}`, ...(other ? [`/s/${other}`] : [])];
let ok14 = true;
const notes14 = [];
for (const path of pages14) {
  await iphone.goto(APP + path);
  await iphone.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
  const f = await fit(iphone);
  // The Stack page scrolls as the page (Dec 4, PR 3); the tag filter went (Dec 4), so none shows.
  const scrolls = await iphone.evaluate(() => {
    const before = window.scrollY;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return document.documentElement.scrollHeight > innerHeight && window.scrollY > before;
  });
  await iphone.waitForTimeout(400);
  const pinned = await iphone.evaluate(() => !document.querySelector("[class*=pmFilter]"));
  // No tag filter on either (`pinned` now means none shows).
  const own = path === `/s/${id}`;
  // The own Stack is long enough to scroll on this screen; the fixture's short one isn't.
  const ok = !f.wide && f.follow && f.card && f.bar && f.scale === 1 && (own ? scrolls && pinned === true : pinned !== false);
  ok14 &&= ok;
  notes14.push(`${path.slice(0, 10)}: ${JSON.stringify({ ...f, scrolls, pinned })}`);
  await shot(iphone, `iphone-320-${own ? "own" : "visitor"}`);
}
await iphone.goto(APP + `/create?edit=${id}`);
await iphone.getByRole("button", { name: "Finalize" }).click();
await iphone.locator("[data-preview-card] [data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
const fp = await fit(iphone);
const saveShown = await iphone.getByRole("button", { name: "Publish", exact: true }).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight).catch(() => false);
await shot(iphone, "iphone-320-preview");
check(
  "14. On a 320-wide iPhone with Safari's toolbar showing, the Stack page (own and a visitor's) and Finalize's card fit at default zoom: nothing wider than the screen, Follow inside the card, the bottom bar and Publish on screen, the page scrolls and no tag filter shows",
  ok14 && !fp.wide && fp.follow && fp.card && fp.scale === 1 && saveShown,
  `${notes14.join(" | ")} | preview ${JSON.stringify(fp)} save ${saveShown}`,
);
await phone.close();

// 15. iPhone Safari's tap-to-zoom: on an iPhone (and iPad) the viewport tag gets maximum-scale=1, on first load and
//     after moving between screens in the app, so tapping a text box under 16px doesn't zoom the page (and leave the
//     Stack page running off the screen). Not on Android, where it would block pinch-zoom. Only Chrome's engine runs
//     here, so this checks the tag; Safari's zoom itself can only be seen on a phone.
const { devices } = createRequire(import.meta.url)("playwright");
const viewportTag = (pg) => pg.evaluate(() => document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "");
const notes15 = {};
for (const [name, dev] of [["iPhone 15 Pro", devices["iPhone 15 Pro"]], ["Pixel 7", devices["Pixel 7"]]]) {
  const c = await browser.newContext({ ...dev, storageState: await ctx.storageState() });
  const pg = await c.newPage();
  await pg.goto(APP + `/s/${id}`);
  await pg.locator("[data-card-band]").waitFor({ timeout: 10000 }).catch(() => {});
  const first = await viewportTag(pg);
  // In-app: back to the profile and into the editor (no page load).
  await pg.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await pg.getByRole("button", { name: "Edit stack" }).click();
  await pg.waitForURL(/\/create\?edit=/, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(300);
  notes15[name] = [first, await viewportTag(pg)];
  await c.close();
}
const iosTag = notes15["iPhone 15 Pro"], androidTag = notes15["Pixel 7"];
check(
  "15. On an iPhone the viewport tag has maximum-scale=1 (no tap-to-zoom), on first load and after moving in the app; on Android it doesn't, so pinch-zoom isn't blocked; width=device-width and no user-scalable=no either way",
  iosTag.every((t) => /maximum-scale=1/.test(t) && /width=device-width/.test(t) && !/user-scalable/.test(t)) &&
    androidTag.every((t) => !/maximum-scale/.test(t) && /width=device-width/.test(t)),
  JSON.stringify(notes15),
);

// 16. Edit trips (V8): three trips Profile › the Stack › ⋯ › Edit stack › Finalize › Publish › Done each land on the
//     profile with the change saved, and the Stack page's own Back then returns to the profile. Opening the editor
//     directly (its address, nothing before it) and publishing lands on the profile too. With the browser's history
//     list (Navigation API) and without it (the app's own list).
const pathOf = (pg) => new URL(pg.url()).pathname;
// The Stack is Invite Only (step 6): on the profile it's under the Private tile in "Only you see this" (plain profile,
// pack 03; it was Stacks ▾ › Private & Invite Only). Choosing it replaces the history entry, so it adds no Back step.
async function showPrivateList(pg) {
  const tiles = pg.getByRole("region", { name: "Only you see this" });
  await tiles.waitFor({ timeout: 15000 });
  if (await pg.getByText("Late-night tacos in CDMX").first().isVisible().catch(() => false)) return;
  await tiles.getByRole("button", { name: /Private/ }).click();
  await pg.getByText("Late-night tacos in CDMX").first().waitFor({ timeout: 10000 });
}
async function editTrip(pg, emoji) {
  await showPrivateList(pg);
  await pg.getByText("Late-night tacos in CDMX").first().click();
  await pg.waitForURL(new RegExp(`/s/${id}$`), { timeout: 15000 }).catch(() => {});
  await pg.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await pg.getByRole("button", { name: "Edit stack" }).click();
  await pg.waitForURL(/\/create\?edit=/, { timeout: 15000 }).catch(() => {});
  await pg.getByRole("button", { name: "Finalize" }).click();
  await fin(pg, "theme");
  // 13 emoji show first; + (More emoji) shows all 20 (finalize pack).
  if (await pg.getByRole("button", { name: "More emoji" }).isVisible().catch(() => false)) await pg.getByRole("button", { name: "More emoji" }).click();
  await pg.getByRole("radio", { name: `${{ "🎧": "Music", "🌿": "Nature", "✈️": "Travel" }[emoji]} emoji` }).click();
  await closeSheet(pg);
  await pg.getByRole("button", { name: "Publish", exact: true }).click();
  await pg.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  await pg.getByRole("button", { name: "Done", exact: true }).click();
  await pg.waitForURL(/\/profile(\?|$)/, { timeout: 15000 }).catch(() => {});
  return pathOf(pg) === "/profile" && stackRow(id)?.theme_emoji === emoji;
}
const notes16 = [];
let ok16 = true;
for (const mode of ["Navigation API", "no Navigation API"]) {
  const c = await browser.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  if (mode === "no Navigation API") await c.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined, configurable: true }));
  const pg = await c.newPage();
  const hasNav = async () => pg.evaluate(() => !!window.navigation);
  await pg.goto(APP + "/");
  await pg.getByRole("link", { name: "Profile" }).click();
  await pg.waitForURL(/\/profile(\?|$)/, { timeout: 15000 }).catch(() => {});
  const trips = [];
  for (const emoji of ["🎧", "🌿", "✈️"]) trips.push(await editTrip(pg, emoji));
  // The Stack page's own Back, after the trips.
  await showPrivateList(pg);
  await pg.getByText("Late-night tacos in CDMX").first().click();
  await pg.waitForURL(new RegExp(`/s/${id}$`), { timeout: 15000 }).catch(() => {});
  await pg.getByRole("button", { name: "Back", exact: true }).click();
  await pg.waitForURL(/\/profile(\?|$)/, { timeout: 10000 }).catch(() => {});
  const appBack = pathOf(pg);
  // The editor opened directly: Publish, then Done lands on the profile.
  const direct = await c.newPage();
  await direct.goto(APP + `/create?edit=${id}`);
  await direct.getByRole("button", { name: "Finalize" }).click();
  await fin(direct, "theme");
  await direct.getByRole("radio", { name: "Art & Design emoji" }).click();
  await closeSheet(direct);
  await direct.getByRole("button", { name: "Publish", exact: true }).click();
  await direct.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  await direct.getByRole("button", { name: "Done", exact: true }).click();
  await direct.waitForURL(/\/profile(\?|$)/, { timeout: 15000 }).catch(() => {});
  const directTo = pathOf(direct);
  const nav = await hasNav();
  const ok = trips.every(Boolean) && appBack === "/profile" && directTo === "/profile" && stackRow(id)?.theme_emoji === "🎨" && nav === (mode === "Navigation API");
  ok16 &&= ok;
  notes16.push(`${mode}: trips ${trips.join(",")} app Back ${appBack} direct ${directTo} (navigation ${nav})`);
  await c.close();
}
check(
  "16. Edit trips: three Publish › Done trips from the profile each land on it with the change saved, the Stack page's Back returns to the profile, and the editor opened directly lands on the profile; with and without the Navigation API",
  ok16,
  notes16.join(" | "),
);

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} of ${results.length} checks failed` : `\n${results.length}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
