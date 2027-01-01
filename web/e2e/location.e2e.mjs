// Location in Finalize (docs/party-mode-build-plan.md › Edit screen, Dec 10, ED-F; handoff project/party-mode/editor-dec10
// § 9; checks LF-1 to LF-5): the fourth tab and its panel, no Location on Build, the city at the bottom of Finalize's
// preview card, the published Stack's bottom row, publishing with and without a city, and an edit of a published
// Stack that keeps the city change in its draft until it's published. (Replaces create flow v4's V3 checks: Location
// on Build.) Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target
// checks as the other runners. It writes only to the account it creates (loc.<run>.*@stack.test) and its drafts and
// Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/location.e2e.mjs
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
  const email = `loc.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Loc ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}



const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const SHOTS = process.env.SHOTS || "";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (ms = 300) => page.waitForTimeout(ms);
const draftId = () => (new URL(page.url()).pathname.match(/\/drafts\/([0-9a-f-]{36})/) || [])[1];
const content = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null");
async function until(fn, ms = 10000) {
  for (let t = 0; t < ms; t += 250) {
    if (fn()) return true;
    await page.waitForTimeout(250);
  }
  return fn();
}
const tab = (k) => page.locator(`[data-fz-tab=${k}]`);
const panel = page.locator("#fz-panel");
const city = () => panel.getByRole("textbox", { name: "City" });
async function openTab(k) {
  if ((await tab(k).getAttribute("aria-expanded")) !== "true") {
    // An open option sheet covers the bottom panel (finalize pack): close it first.
    if (await page.locator("#fz-panel[role=dialog]").count()) {
      await page.keyboard.press("Escape");
      await page.locator("#fz-panel").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
    }
    await tab(k).click();
  }
  await settle();
}
const closeTab = () => page.keyboard.press("Escape");
async function category() {
  await openTab("category");
  await panel.getByRole("button", { name: "Food & Drink" }).click();
  await closeTab();
}
const stackOf = (title) => JSON.parse(sql(`select row_to_json(x) from (select id, is_place, location, slug from public.stacks where author_id = '${uid}' and title = '${title}') x`) || "null");

// A Stack with one pick.
const title = `Tacos ${RUN}`;
await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(title);
await page.getByText("Empty line — tap to write").click();
await page.keyboard.type("Orinoco");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await settle(1500);
const id = draftId();

// LF-3: Build has no Location: no chip, no sheet, nothing in the toolbar.
await page.getByRole("button", { name: "Show toolbar" }).click();
const lf3 = {
  chip: await page.getByRole("button", { name: /^Location: / }).count(),
  tool: await page.locator("header [role=toolbar]").getByRole("button", { name: /Location/ }).count(),
  sheet: await page.getByText("Where is this Stack?").count(),
  pin: await page.locator("main").getByText("📍").count(),
};
await page.getByRole("button", { name: "Done", exact: true }).first().click();
check("LF-3. Build has no Location: no 📍 chip under the description, no Location in the toolbar, no Location sheet", Object.values(lf3).every((n) => n === 0), JSON.stringify(lf3));

// LF-1 (E-13): four tabs that fit at 375 px; Location not cut; Location reads None.
await page.getByRole("button", { name: "Finalize" }).click();
await page.locator("[data-finalize]").waitFor();
const lf1 = await page.evaluate(() => {
  const bar = document.querySelector("[aria-label='Stack settings']");
  const tabs = [...bar.querySelectorAll("[data-fz-tab]")];
  const b = bar.getBoundingClientRect();
  return {
    tabs: tabs.map((t) => t.getAttribute("data-fz-tab")),
    labels: tabs.map((t) => {
      const l = t.querySelector("[class*=fzTabLabel]");
      const cs = getComputedStyle(l);
      return { text: l.innerText.replace(/[▴\s]+$/g, "").trim(), cut: l.scrollWidth > l.clientWidth + 1, oneLine: l.getBoundingClientRect().height < 18, font: `${cs.fontSize}/${cs.fontWeight}`, spacing: cs.letterSpacing };
    }),
    location: tabs.at(-1).innerText.replace(/\s+/g, " "),
    lastRight: Math.round(tabs.at(-1).getBoundingClientRect().right) === Math.round(b.right - 2),
    corner: getComputedStyle(bar).borderBottomRightRadius,
    fits: b.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth,
  };
});
await shot("lf1-tabs");
check(
  "LF-1 (E-13). Finalize has four tabs, Theme · Privacy · Category · Location, that fit at 375 px: labels 12px/500 in sentence case (finalize pack, Jan 1 2027), on one line, Location not cut; the bar is one rounded box (22px corners); Location reads None",
  lf1.tabs.join() === "theme,privacy,category,location" && lf1.labels.every((l) => !l.cut && l.oneLine && l.font === "12px/500" && ["normal", "0px"].includes(l.spacing)) && lf1.labels[3].text === "Location" &&
    /None/.test(lf1.location) && lf1.corner === "22px" && lf1.fits,
  JSON.stringify(lf1),
);

// LF-2: Location's panel; typing saves the city as a place; emptying leaves none.
await openTab("location");
const lf2 = await page.evaluate(() => {
  const p = document.querySelector("#fz-panel");
  const f = p.querySelector("input[aria-label=City]");
  return {
    title: p.querySelector("#fz-panel-title")?.textContent.trim(),
    note: p.innerText.includes("Optional · where this Stack is about, like a city or neighbourhood"),
    height: Math.round(f.closest("label").getBoundingClientRect().height),
    pin: !!f.closest("label").querySelector("svg"),
    placeholder: f.placeholder,
    max: f.maxLength,
  };
});
await shot("lf2-panel");
await city().fill("Mexico City");
lf2.saved = await until(() => content(id)?.location === "Mexico City" && content(id)?.isPlace === true);
await closeTab();
lf2.tab = (await tab("location").innerText()).replace(/\s+/g, " ");
await openTab("location");
await city().fill("");
lf2.cleared = await until(() => content(id)?.location === "");
lf2.tabNone = /None/.test(await tab("location").innerText());
await city().fill("Mexico City");
await until(() => content(id)?.location === "Mexico City");
await closeTab();
check(
  "LF-2. Location's panel: the title Location, the note, a 46px field with a pin and \"e.g. Mexico City\" (80 at most); typing Mexico City saves it as a place and the tab reads it; emptying it leaves no city (None)",
  lf2.title === "Location" && lf2.note && lf2.height === 46 && lf2.pin && lf2.placeholder === "e.g. Mexico City" && lf2.max === 80 && lf2.saved && /Mexico City/.test(lf2.tab) && lf2.cleared && lf2.tabNone,
  JSON.stringify(lf2),
);

// LF-4: the preview card's city at the very bottom, after the last pick and above the action row; nothing under the title.
const lf4 = await page.evaluate(() => {
  const card = document.querySelector("[data-preview-card]");
  const row = [...card.querySelectorAll("*")].find((e) => e.children.length === 2 && e.textContent.trim() === "📍Mexico City");
  if (!row) return { row: false };
  const r = row.getBoundingClientRect();
  const picks = [...card.querySelectorAll("[class*=pmHead]")];
  const actions = card.querySelector("[data-preview-actions]").getBoundingClientRect();
  const desc = card.querySelector("[class*=pmTitle]").getBoundingClientRect();
  const cs = getComputedStyle(row);
  return { row: true, afterPick: r.top >= picks.at(-1).getBoundingClientRect().bottom, aboveActions: r.bottom <= actions.top, notUnderTitle: r.top - desc.bottom > 40, font: `${cs.fontSize}/${cs.fontWeight}` };
});
await shot("lf4-preview");
check("LF-4. The preview card shows 📍 Mexico City at the very bottom, after the last pick and above the action row (12.5px/700), not under the title", lf4.row && lf4.afterPick && lf4.aboveActions && lf4.notUnderTitle && lf4.font === "12.5px/700", JSON.stringify(lf4));

// LF-4b: cut short (many picks): the city still shows, below the cut.
{
  const longId = sql("select gen_random_uuid()");
  const lines = Array.from({ length: 12 }, (_, i) => ({ id: sql("select gen_random_uuid()"), text: `Pick ${i + 1}`, note: "Something to say about it", links: [], tags: [], format: "num" }));
  const c = { v: 2, title: `Long ${RUN}`, description: "", location: "Oaxaca", isPlace: true, sections: [{ label: "", lines }] };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${longId}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'review')`, false);
  await page.goto(APP + `/drafts/${longId}`);
  await page.locator("[data-finalize]").waitFor();
  await settle(800);
  const cut = await page.evaluate(() => {
    const card = document.querySelector("[data-preview-card]");
    const row = [...card.querySelectorAll("*")].find((e) => e.children.length === 2 && e.textContent.trim() === "📍Oaxaca");
    const see = card.querySelector("button[class*=showAll]");
    const clip = card.querySelector("[class*=pmClip]").getBoundingClientRect();
    return { row: !!row && row.getBoundingClientRect().height > 0, seeAll: !!see && !!card.querySelector("[class*=moreDots]"), belowCut: !!row && row.getBoundingClientRect().top >= clip.bottom - 2 };
  });
  check("LF-4b. A card cut short (12 picks, … and Show all since Dec 12) still shows 📍 Oaxaca at its bottom, below the cut", cut.row && cut.seeAll && cut.belowCut, JSON.stringify(cut));
  psql(`delete from public.drafts where id = '${longId}'`, false);
}

// LF-5: published, the Stack page's line above the title has the category, the picks and the city with its pin (plain
// look, pack 04: "CATEGORY · N PICKS · 📍 CITY"; the bottom row with the date is hidden there).
await page.goto(APP + `/drafts/${id}`);
await page.locator("[data-finalize]").waitFor();
await category();
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
const row5 = stackOf(title);
await page.goto(APP + `/s/${row5.id}`);
await page.locator("[class*=plKicker]").waitFor({ timeout: 10000 });
// textContent: the line is upper case by CSS only.
const meta5 = (await page.locator("[class*=plKicker]").textContent()).trim();
await shot("lf5-page");
check(
  "LF-5. Published with Mexico City: saved as a place, and the Stack page's line above the title reads Food & Drink · N picks · 📍 Mexico City",
  row5.is_place === true && row5.location === "Mexico City" && /^Food & Drink · \d+ picks? · 📍 Mexico City$/.test(meta5),
  JSON.stringify({ row5, meta5 }),
);

// LF-6: a Stack with no city publishes, with no city on its page.
{
  const t6 = `Books ${RUN}`;
  await page.goto(APP + "/new");
  await page.getByLabel("Title", { exact: true }).fill(t6);
  await page.getByText("Empty line — tap to write").click();
  await page.keyboard.type("The Dispossessed");
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await settle(1500);
  await page.getByRole("button", { name: "Finalize" }).click();
  await category();
  const none = /None/.test(await tab("location").innerText());
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
  const r6 = stackOf(t6);
  await page.goto(APP + `/s/${r6.id}`);
  await page.locator("[class*=plKicker]").waitFor({ timeout: 10000 });
  const meta6 = (await page.locator("[class*=plKicker]").textContent()).trim();
  check("LF-6. With no city (Location: None) it publishes with no city, and the page's line above the title has no 📍", none && r6.location === "" && !meta6.includes("📍"), JSON.stringify({ none, r6, meta6 }));
}

// LF-7: editing the published Stack: Oaxaca on Finalize stays in its edit draft while the live Stack keeps Mexico City;
// publishing the edit sets Oaxaca.
{
  await page.goto(APP + `/create?edit=${row5.id}`);
  await page.getByText("Orinoco", { exact: true }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Finalize" }).click();
  await openTab("location");
  const was = await city().inputValue();
  await city().fill("Oaxaca");
  await closeTab();
  await page.waitForTimeout(2500);
  const live = stackOf(title).location;
  const editDraft = sql(`select count(*) from public.drafts where owner_id = '${uid}' and content->>'location' = 'Oaxaca'`);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText(/is live|updated|Updated/).first().waitFor({ timeout: 15000 }).catch(() => {});
  await until(() => stackOf(title).location === "Oaxaca");
  check(
    "LF-7. Editing the published Stack: Location shows Mexico City; Oaxaca stays in the edit draft while the live Stack keeps Mexico City; publishing the edit sets Oaxaca",
    was === "Mexico City" && live === "Mexico City" && editDraft === "1" && stackOf(title).location === "Oaxaca",
    JSON.stringify({ was, live, editDraft, after: stackOf(title).location }),
  );
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
