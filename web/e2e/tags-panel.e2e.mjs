// The tag picker (docs/party-mode-build-plan.md › Edit screen, ED-E and The tag picker, Dec 11; checks TP-1, TP-3 and
// TG-1 to TG-4, TG-6, TG-7): it drops down from the toolbar and says whose tags they are; four screens of 7 rows × 3 swiped
// sideways with page dots; up to 3 tags across them, kept while swiping; prices in one green cell; old tags renamed or
// kept; no typed tags. Runs only against the disposable test environment (web/e2e/README.md), after the same read-only
// target checks as the other runners. It writes only to the account it creates (tp.<run>.*@stack.test) and its drafts
// and Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/tags-panel.e2e.mjs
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
  const email = `tp.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Tags ${label}`);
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
const bar = page.locator("header [role=toolbar]");
const settle = (ms = 350) => page.waitForTimeout(ms);
const panel = page.getByRole("menu", { name: "Tags" });
const tagsBtn = () => bar.getByRole("button", { name: /^Tags/ });
const tag = (name) => panel.getByRole("menuitemcheckbox", { name, exact: true });
const dot = (i) => panel.getByRole("button", { name: `Tag screen ${i} of 4` });
const draftId = () => (new URL(page.url()).pathname.match(/\/drafts\/([0-9a-f-]{36})/) || [])[1];
const lines = () => (JSON.parse(sql(`select content from public.drafts where id = '${draftId()}'`) || "null")?.sections ?? []).flatMap((x) => x.lines);
/** The screen showing: the one whose group is in view in the swiper. */
const shownScreen = () =>
  panel.evaluate((p) => {
    const box = p.querySelector("[class*=tagPages]").getBoundingClientRect();
    const g = [...p.querySelectorAll("[role=group]")].find((x) => Math.abs(x.getBoundingClientRect().left - box.left) < 4);
    return g?.getAttribute("aria-label") ?? "";
  });

const title = `Tags ${RUN}`;
await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(title);
await page.getByText("Empty line — tap to write").click();
const longName = "Fuunji, the tsukemen place by Shinjuku station";
await page.keyboard.type(longName);
await settle(1200);
await tagsBtn().click();
await settle();

// TP-1: it drops down from the toolbar, over the page; whose tags.
const tp1 = await panel.evaluate((p) => {
  const r = p.getBoundingClientRect(), tb = document.querySelector("header [role=toolbar]").getBoundingClientRect();
  return { first: p.querySelector("[class*=tagsFor]")?.textContent.trim(), count: p.innerText.includes("Pick up to 3 tags") && p.innerText.includes("0/3"), under: r.top >= tb.bottom - 4 && r.top <= tb.bottom + 30, outside: !document.querySelector("[data-pick-card]").contains(p) };
});
check("TP-1 (E-12). Tags drops down from the toolbar, over the page, outside the pick; its first line is 🏷️ Tags for “…” (cut after about 28 characters), then Pick up to 3 tags · 0/3", tp1.first === `🏷️ Tags for “${longName.slice(0, 27).trimEnd()}…”` && tp1.count && tp1.under && tp1.outside, JSON.stringify(tp1));

// TG-1: four screens of 7 rows × 3, readable at 375 and 320 wide; dots; swiping, the dots and the arrow keys.
const layout = () =>
  panel.evaluate((p) => {
    const groups = [...p.querySelectorAll("[role=group]")];
    return {
      screens: groups.length,
      cells: groups.map((g) => g.children.length),
      cols: groups.map((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length),
      cut: [...p.querySelectorAll("[class*=tagCellName]")].filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
      dots: p.querySelectorAll("[aria-label^='Tag screen']").length,
      sideways: document.documentElement.scrollWidth > innerWidth,
    };
  });
const tg1 = { w375: await layout() };
await shot("tg-375");
await page.setViewportSize({ width: 320, height: 640 });
await settle();
tg1.w320 = await layout();
await shot("tg-320");
await page.setViewportSize({ width: 375, height: 812 });
await settle();
tg1.start = await shownScreen();
await dot(3).click();
await settle(600);
tg1.byDot = await shownScreen();
// The arrow keys, with a tag focused from the keyboard.
await tag("Cozy").focus();
await page.keyboard.press("ArrowLeft");
await settle(600);
tg1.byKey = await shownScreen();
// A swipe: scroll the strip one screen to the right, as a finger does.
await panel.locator("[class*=tagPages]").evaluate((el) => el.scrollTo({ left: el.clientWidth * 3 }));
await settle(600);
tg1.bySwipe = await shownScreen();
tg1.dotOn = await dot(4).getAttribute("aria-current");
const okLayout = (l) => l.screens === 4 && l.cells.every((n) => n === 21) && l.cols.every((n) => n === 3) && l.cut.length === 0 && l.dots === 4 && !l.sideways;
check(
  "TG-1. Four screens of 7 rows × 3 pills (emoji then words), every tag readable at 375 and 320 wide (none cut), four page dots; the dots, the arrow keys and a swipe change screen (the dot follows)",
  okLayout(tg1.w375) && okLayout(tg1.w320) && /^What to know/.test(tg1.start) && /^How it feels/.test(tg1.byDot) && /^What you'll get/.test(tg1.byKey) && /^What it takes/.test(tg1.bySwipe) && tg1.dotOn === "true",
  JSON.stringify(tg1),
);

// TG-2 (the spec's acceptance): Sunset (1), Intense (3), No gear (4); back to 1: Sunset still on; the limit; swap one;
// save, reopen, publish: the three emoji-label pairs on the pick, in picker order.
const tg2 = {};
await dot(1).click();
await settle(500);
await tag("Sunset").click();
await dot(3).click();
await settle(500);
await tag("Intense").click();
await dot(4).click();
await settle(500);
await tag("No gear").click();
await dot(1).click();
await settle(500);
tg2.sunsetKept = await tag("Sunset").getAttribute("aria-checked");
tg2.full = { count: (await panel.locator("[class*=tagsCount]").innerText()).trim(), off: await tag("Must do").getAttribute("aria-disabled") };
await tag("Must do").click({ force: true });
tg2.stillThree = (await panel.locator("[class*=tagsCount]").innerText()).trim() === "3/3" && (await tag("Must do").getAttribute("aria-checked")) === "false";
await dot(3).click();
await settle(500);
await tag("Intense").click();
await tag("Cozy").click();
await settle(1500);
tg2.saved = lines()[0]?.tags;
await shot("tg-chosen");
await page.getByRole("button", { name: "Done", exact: true }).first().click().catch(() => {});
await page.reload();
await page.getByText(longName, { exact: true }).waitFor({ timeout: 10000 });
tg2.reopened = (await page.locator("[class*=__line] [class*=tagChip]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
await page.getByRole("button", { name: "Finalize" }).click();
const cat = page.locator("[data-fz-tab=category]");
await cat.click();
await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
const sid = sql(`select id from public.stacks where author_id = '${uid}' and title = '${title}'`);
await page.goto(APP + `/s/${sid}`);
const pills = page.locator("span[class*=pmTag]:not([class*=pmTags])");
await pills.first().waitFor({ timeout: 10000 });
tg2.published = (await pills.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
await shot("tg-published");
check(
  "TG-2. Sunset (screen 1), Intense (3) and No gear (4); back on screen 1 Sunset is still chosen; at 3/3 the rest are off and a 4th isn't added; Intense swapped for Cozy; saved, reopened and published, the pick shows 🌅 Sunset, 🛋️ Cozy and 🎒 No gear, in picker order",
  tg2.sunsetKept === "true" && tg2.full.count === "3/3" && tg2.full.off === "true" && tg2.stillThree &&
    tg2.saved?.join() === "Sunset,Cozy,No gear" && tg2.reopened.join("|") === "🌅 Sunset|🛋️ Cozy|🎒 No gear" &&
    tg2.published.join("|") === "🌅 Sunset|🛋️ Cozy|🎒 No gear",
  JSON.stringify(tg2),
);

// TG-3: the prices: pills in one cell (grey in the plain look; they were green); another price swaps in (one tag). TG-4: no typed tags; old tags renamed
// or kept. A draft with old tags, opened in the editor.
{
  const id = sql("select gen_random_uuid()");
  const pid = sql("select gen_random_uuid()");
  const c = { v: 2, title: `Old tags ${RUN}`, description: "", sections: [{ label: "", lines: [{ id: pid, text: "Orinoco", note: "", links: [], tags: ["Must-do", "Walk-in", "$"], format: "num" }] }] };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.getByText("Orinoco", { exact: true }).click();
  const chips = (await page.locator("[data-line-box] [class*=tagChip]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  await tagsBtn().click();
  await settle();
  const price = await panel.locator("[class*=tagPriceCell]").evaluate((cell) => {
    const b = [...cell.querySelectorAll("button")];
    const cs = getComputedStyle(b[0]);
    return { pills: b.map((x) => x.textContent.trim()), radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, sameRow: new Set(b.map((x) => Math.round(x.getBoundingClientRect().top))).size === 1 };
  });
  await tag("$$").click();
  await settle(1500);
  const afterSwap = JSON.parse(sql(`select content from public.drafts where id = '${id}'`)).sections[0].lines[0].tags;
  const own = await panel.getByRole("textbox").count();
  check(
    "TG-3. $ · $$ · $$$ are pills side by side in one cell, in the plain look's one grey fill for every group (--c-soft); choosing $$ swaps it in for $ (still one tag)",
    price.pills.join() === "$,$$,$$$" && price.radius === "999px" && price.bg === "rgba(27, 22, 38, 0.05)" && price.sameRow && afterSwap.includes("$$") && !afterSwap.includes("$") && afterSwap.length === 3,
    JSON.stringify({ price, afterSwap }),
  );
  check(
    "TG-4. No typed tags (no field in the picker); an old pick's Must-do shows as ❗ Must do (and is saved so), and Walk-in, no longer offered, still shows with its emoji",
    own === 0 && chips.includes("❗ Must do") && chips.includes("🚶 Walk-in") && afterSwap.includes("Must do") && !afterSwap.includes("Must-do"),
    JSON.stringify({ own, chips, afterSwap }),
  );

  // TG-6 (owner, Dec 11): tapping the open pick's tags opens the tag menu (keeping its caret); on a closed pick it
  // doesn't.
  await panel.getByRole("button", { name: "Done", exact: true }).click();
  await settle();
  const closed1 = !(await panel.isVisible());
  await page.locator("[data-line-box] [class*=tagChip]").first().click();
  await settle();
  const open1 = (await panel.isVisible()) && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Item heading";
  await panel.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await settle();
  const closed2 = !(await page.locator("[data-line-box]").count()) && !(await panel.isVisible());
  await page.locator("[class*=__line] [class*=tagChip]").first().click();
  await settle();
  // Not on a closed pick: the tap only opens the pick (so taps while scrolling don't open the menu).
  const open2 = !(await panel.isVisible()) && (await page.locator("[data-line-box]").count()) === 1;
  check(
    "TG-6. Tapping a tag on the open pick opens the tag menu and keeps the caret; tapping a tag on a closed pick only opens the pick, with no tag menu",
    closed1 && open1 && closed2 && open2,
    JSON.stringify({ closed1, open1, closed2, open2 }),
  );
}

// TG-7 (review, Dec 11): a pick's tags are any saved text. A pick tagged "constructor" (a name on Object.prototype)
// renders and reopens as a plain tag; "Veg options" keeps its name and meaning (not turned into Vegan-friendly) through
// an edit and save.
{
  const id = sql("select gen_random_uuid()");
  const [p1, p2] = [sql("select gen_random_uuid()"), sql("select gen_random_uuid()")];
  const c = {
    v: 2,
    title: `Saved text ${RUN}`,
    description: "",
    sections: [{ label: "", lines: [
      { id: p1, text: "Builder", note: "", links: [], tags: ["constructor"], format: "num" },
      { id: p2, text: "Greens", note: "", links: [], tags: ["Veg options"], format: "num" },
    ] }],
  };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'build')`, false);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const chipsOf = (name) => page.locator("[data-row-id]").filter({ has: page.getByText(name, { exact: true }) }).locator("[class*=tagChip]").allInnerTexts().then((a) => a.map((t) => t.replace(/\s+/g, " ").trim()));
  await page.goto(APP + `/drafts/${id}`);
  await page.getByText("Builder", { exact: true }).waitFor({ timeout: 10000 });
  const first = { builder: await chipsOf("Builder"), greens: await chipsOf("Greens") };
  // Edit the Veg options pick and let it save.
  await page.getByText("Greens", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" bar");
  await settle(1500);
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await settle(1200);
  const saved = JSON.parse(sql(`select content from public.drafts where id = '${id}'`)).sections[0].lines.map((l) => [l.text, l.tags]);
  await page.reload();
  await page.getByText("Builder", { exact: true }).waitFor({ timeout: 10000 });
  const again = { builder: await chipsOf("Builder"), greens: await chipsOf("Greens bar") };
  check(
    'TG-7. A saved tag "constructor" renders and reopens as a plain tag; "Veg options" shows as 🥗 Veg options and is still saved as Veg options after an edit and save; no page errors',
    first.builder.join() === "constructor" && again.builder.join() === "constructor" &&
      first.greens.join() === "🥗 Veg options" && again.greens.join() === "🥗 Veg options" &&
      JSON.stringify(saved) === JSON.stringify([["Builder", ["constructor"]], ["Greens bar", ["Veg options"]]]) && errors.length === 0,
    JSON.stringify({ first, saved, again, errors }),
  );
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
