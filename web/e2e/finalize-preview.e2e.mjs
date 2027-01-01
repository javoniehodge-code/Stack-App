// End-to-end checks for Finalize's feed card preview on a phone (finalize pack, Jan 1 2027; first written for create
// flow v4 slice V5, checks V5-1 to V5-11): Finalize opens on the Stack's feed card with the caption on soft grey, stops
// at the feed's height limit (Dec 4) and grows the same card with Show all (Dec 12), its actions aren't live, and the
// panel fixed to the bottom ends in ‹ Edit and Publish; Edit keeps everything, a refresh keeps Finalize, and publishing
// works.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (preview.<run>.*@stack.test), its drafts and Stacks, and
// removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/finalize-preview.e2e.mjs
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
  const email = `preview.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Preview ${label}`);
  await page.getByLabel("Username").fill(`p${RUN}${label}`.slice(0, 30));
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
/** A draft made in the database and opened, on Build or (step "review") on Finalize. */
async function openDraft(title, sections, extra = {}, step = "build") {
  const id = uuid();
  const c = { v: 2, title, description: "", visibility: "public", sections: sections.map(([label, lines]) => ({ label, lines })), ...extra };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', '${step}')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.locator(step === "build" ? "[data-row-id]" : "[data-preview-card]").first().waitFor({ timeout: 10000 });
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
const card = () => page.locator("[data-preview-card]");
/** Closes the open option's sheet (finalize pack: it covers the panel under it). */
async function closeSheet() {
  if (await page.locator("#fz-panel").count()) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
}
/** Opens one of Finalize's option sheets: theme, privacy, category or location. */
async function fin(k) {
  const t = page.locator(`[data-fz-tab=${k}]`);
  if ((await t.getAttribute("aria-expanded")) === "true") return;
  await closeSheet();
  await t.click();
  await page.waitForTimeout(350);
}
const tray = () => page.locator("[class*=fzTray]:not([class*=fzTrayButtons])");
// The picks the card shows: since the height limit (handoff, Dec 4) every pick is on the card, and the ones below the
// last line shown are cut off, so a heading counts when it's within what's shown.
const heads = () =>
  card().evaluate((c) => {
    const clip = c.querySelector("[class*=pmClip]").getBoundingClientRect();
    return [...c.querySelectorAll("[class*=pmHead]")].filter((h) => h.getBoundingClientRect().bottom <= clip.bottom + 0.5).map((h) => h.textContent.replace("↗", "").trim());
  });
/** Whether the card is cut off: its picks run past what it shows (the height limit). */
const cutOff = () => card().evaluate((c) => { const k = c.querySelector("[class*=pmClip]"); return k.scrollHeight > k.clientHeight + 1; });
// "All {n} →" on the right of the card's bottom row (plain look, pack picture 01; it was "Show all {n}"), "Show less ⌃"
// once grown (Dec 12; was "… See all").
const seeAll = () => card().locator("button[class*=showAll]");
const clean = (s) => s.replace(/\s+/g, " ").trim();
const box = async (loc) => {
  const b = await loc.boundingBox();
  return b ? { bottom: Math.round(b.y + b.height), height: Math.round(b.height) } : null;
};
/** Nothing sideways: the page doesn't scroll sideways and nothing in the card runs past its edges. */
const fits = () =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const c = document.querySelector("[data-preview-card]").getBoundingClientRect();
    const out = [...document.querySelectorAll("[data-preview-card] *")].filter((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || el.closest("[class*=pmWall]")) return false;
      return b.left < c.left - 0.5 || b.right > c.right + 0.5;
    });
    return { page: document.documentElement.scrollWidth <= vw, card: c.left >= 0 && c.right <= vw, out: out.map((el) => el.className).slice(0, 3) };
  });

// A Stack with 7 picks in two sections, a description, a city and a 🍜 theme.
const picks7 = [
  pick("Taquería Orinoco", { note: "Trompo al pastor", tags: ["Late night", "$"], links: [{ url: "https://orinoco.mx" }] }),
  pick("El Huequito"),
  pick("Los Cocuyos"),
  pick("El Vilsito"),
  pick("Tacos Los Alexis"),
  pick("Taquería El Greco"),
  pick("El Califa"),
];
const theme = { emoji: "🍜", color: "#ffb199" };
let id = await openDraft(
  `Tacos ${RUN}`,
  [["", picks7.slice(0, 4)], ["Centro", picks7.slice(4)]],
  { description: "Where to eat after midnight", location: "Mexico City", isPlace: true, theme },
);
const buildBtn = await box(page.getByRole("button", { name: "Finalize" }));
await page.getByRole("button", { name: "Finalize" }).click();
await card().waitFor();
await shot("v5-finalize");

// V5-1: the card on the soft grey page, with the caption; Exit and Save draft at the top, no step label.
{
  const band = clean(await card().locator("[data-card-band]").innerText());
  const text = clean(await card().innerText());
  const colours = await page.evaluate(() => {
    const band = document.querySelector("[data-preview-card] [data-card-band]");
    let el = document.querySelector("[data-preview-card]").parentElement, bg = "rgba(0, 0, 0, 0)";
    while (el && (bg === "rgba(0, 0, 0, 0)" || bg === "transparent")) {
      bg = getComputedStyle(el).backgroundColor;
      el = el.parentElement;
    }
    return { band: getComputedStyle(band).backgroundColor, strip: getComputedStyle(band).boxShadow, page: bg, wall: !!band.querySelector("[class*=pmWall]")?.textContent.includes("🍜") };
  });
  const header = clean(await page.locator("header").first().innerText());
  const top = {
    exit: await page.locator("header").first().getByRole("button", { name: "Exit" }).count(),
    saveDraft: await page.locator("header").first().getByRole("button", { name: /Save draft|Saved/ }).count(),
    previewPage: await page.getByRole("button", { name: /Preview your Stack/ }).count(),
  };
  check(
    "V5-1. Finalize opens on the feed card: the band with the theme colour as its top strip (plain look) and the 🍜 wallpaper, the author's pill and 🍜 7 (no time, no follow button: Dec 12), title, description and 📍 Mexico City, then This is how your Stack looks in feeds; the page is soft grey (not the theme colour); the top has Exit and Save draft and no step label; no Preview your Stack",
    /🍜 ?7/.test(band) && !band.includes("Just now") && colours.wall && band.includes("Preview a") && !band.includes("@") && /🍜 ?7 picks/.test(band) && (await card().locator("[data-card-band] button").count()) === 0 &&
      text.includes("Preview a") && text.includes(`Tacos ${RUN}`) && text.includes("Where to eat after midnight") &&
      (await card().locator("[class*=previewCityName]").innerText()).trim() === "Mexico City" &&
      (await page.getByText("This is how your Stack looks in feeds").isVisible()) &&
      /rgb\(255, 177, 153\) 0px 5px 0px 0px inset/.test(colours.strip) && colours.page === "rgb(240, 239, 242)" &&
      !/[12]\/2 ·/.test(header) && top.exit === 1 && top.saveDraft === 1 && top.previewPage === 0,
    JSON.stringify({ band, colours, header, top }),
  );
}

// V5-2 (Q10; the height limit since Dec 4): the card stops on its last whole line with "… See all", which grows the same
// card in place; Show less shrinks it; a Stack that fits: no button.
{
  const url = page.url();
  const first = await heads();
  const firstCut = await cutOff();
  const label = clean(await seeAll().innerText());
  const handle = await card().elementHandle();
  await seeAll().click();
  const grown = await heads();
  const grownCut = await cutOff();
  const label2 = clean(await seeAll().innerText());
  const expanded = await seeAll().getAttribute("aria-expanded");
  await shot("v5-expanded");
  const same = await handle.evaluate((el) => el.isConnected);
  await seeAll().click();
  const shrunk = await heads();
  const shrunkCut = await cutOff();
  check(
    "V5-2. With 7 picks the card is cut off at its height limit, with All 7 in its bottom row (Dec 12; plain look's wording); tapping it shows all 7 in the same card without navigating and reads Show less, which cuts it back",
    first.length > 0 && firstCut && label === "All 7" && grown.length === 7 && !grownCut && shrunkCut && grown.join("|") === picks7.map((p) => p.text).join("|") &&
      label2.startsWith("Show less") && expanded === "true" && same && page.url() === url && shrunk.length === first.length,
    JSON.stringify({ first: first.length, firstCut, label, grown: grown.length, grownCut, label2, same, shrunk: shrunk.length, shrunkCut }),
  );
}

// V5-3: headings, running numbers, subheading, links and tags, in order.
{
  await seeAll().click();
  const nums = (await card().locator("[class*=pmNum]").allInnerTexts()).map((x) => Number(x.trim().replace(/\.$/, "")));
  const secs = await card().locator("[class*=pmSecLabel]").allInnerTexts();
  const sub = await card().locator("[class*=pmSub]").first().innerText().catch(() => "");
  // The pick's link sits at the end of its subheading since Dec 13 (no pill).
  const link = (await card().locator("[class*=pmSub] a.inline-link").first().getAttribute("href").catch(() => "")) ?? "";
  const tags = clean((await card().locator("[class*=pmTags]").first().innerText().catch(() => "")));
  check(
    "V5-3. The card shows the Centro heading, numbers 1–7 running across sections, the subheading, the link and the pick's first tag (no You say, Dec 4), in order",
    nums.join() === "1,2,3,4,5,6,7" && secs.join() === "Centro" && sub === "Trompo al pastor orinoco.mx" && link.includes("orinoco.mx") && !/say/i.test(tags) && tags === "$",
    JSON.stringify({ nums, secs, sub, link, tags }),
  );
  await seeAll().click();
}

// V5-4: the actions aren't live: no writes, nothing opens, no navigation.
{
  const writes = [];
  const onReq = (r) => {
    if (r.method() !== "GET" && /likes|saves|comments|reposts|rpc\/(like|save|toggle)/i.test(r.url())) writes.push(`${r.method()} ${r.url()}`);
  };
  page.on("request", onReq);
  const url = page.url();
  const pagesBefore = ctx.pages().length;
  const spots = await card().locator("[data-preview-actions] [class*=barGroup] > *").evaluateAll((els) =>
    els.map((el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }),
  );
  for (const p of spots) {
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(250);
  }
  page.off("request", onReq);
  const live = await card().locator("[data-preview-actions] [class*=barGroup]").evaluate((el) => getComputedStyle(el).pointerEvents);
  const likes = sql(`select count(*) from public.likes where user_id = '${uid}'`);
  const dialogs = await page.getByRole("dialog").count();
  check(
    "V5-4. Tapping the card's comment, heart, bookmark, repost and Share writes nothing (no like, save or comment), opens nothing and doesn't navigate",
    spots.length === 5 && live === "none" && writes.length === 0 && likes === "0" && dialogs === 0 && page.url() === url && ctx.pages().length === pagesBefore,
    JSON.stringify({ spots: spots.length, live, writes, likes, dialogs }),
  );
}

// V5-5: the bottom panel (finalize pack): a soft grey ‹ Edit and the gradient Publish, as tall as Build's Finalize.
{
  const edit = page.getByRole("button", { name: "Edit", exact: true });
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  const look = await page.evaluate(() => {
    const [e, p] = ["Edit", "Publish"].map((n) => [...document.querySelectorAll("[class*=fzTrayButtons] button")].find((b) => b.textContent.trim() === n));
    const ce = getComputedStyle(e), cp = getComputedStyle(p);
    return { border: ce.borderTopWidth, editBg: ce.backgroundColor, arrow: !!e.querySelector("svg"), publishBg: cp.backgroundImage, publishColor: cp.color };
  });
  const pb = await box(publish);
  const vh = await page.evaluate(() => innerHeight);
  const t = await box(tray());
  check(
    "V5-5. The panel fixed to the bottom has a soft grey ‹ Edit and the gradient Publish, as tall as Build's Finalize",
    (await edit.isVisible()) && look.border === "0px" && look.editBg === "rgba(27, 22, 38, 0.05)" && look.arrow && /^linear-gradient/.test(look.publishBg) &&
      !!buildBtn && !!pb && Math.abs(pb.height - buildBtn.height) <= 1 && !!t && Math.abs(t.bottom - vh) <= 1 && pb.bottom <= t.bottom,
    JSON.stringify({ look, buildBtn, pb, t, vh }),
  );
}

// V5-6: ‹ Edit back to Build keeps everything; Finalize again shows the same card.
{
  const before = content(id);
  const cardBefore = clean(await card().innerText());
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.locator("[data-row-id]").first().waitFor();
  const onBuild = {
    title: await page.getByLabel("Title", { exact: true }).inputValue(),
    desc: await page.getByLabel("Description").inputValue(),
    // (No Location on Build since Dec 10: the city is on Finalize, ED-F.)
    chip: await page.getByRole("button", { name: /^Location: / }).count(),
    rows: await page.evaluate(() =>
      [...document.querySelectorAll("[data-row-id]")].map((el) => el.querySelector("textarea[aria-label='Section title']")?.value ?? el.querySelector("[class*=__head]")?.textContent?.trim() ?? el.querySelector("textarea[aria-label='Item heading']")?.value),
    ),
  };
  await page.waitForTimeout(800);
  const after = content(id);
  const ids = (c) => c.sections.flatMap((s) => s.lines.map((l) => l.id)).join();
  await page.getByRole("button", { name: "Finalize" }).click();
  await card().waitFor();
  const cardAgain = clean(await card().innerText());
  check(
    "V5-6. ‹ Edit returns to Build with the title, description (no city chip: it's on Finalize), the Centro section and all 7 picks (same ids) kept; Finalize again shows the same card",
    onBuild.title === `Tacos ${RUN}` && onBuild.desc === "Where to eat after midnight" && onBuild.chip === 0 &&
      onBuild.rows.join("|") === [...picks7.slice(0, 4).map((p) => p.text), "Centro", ...picks7.slice(4).map((p) => p.text)].join("|") &&
      ids(after) === ids(before) && ids(after) === picks7.map((p) => p.id).join() && after.location === "Mexico City" && cardAgain === cardBefore,
    JSON.stringify({ onBuild, sameIds: ids(after) === ids(before) }),
  );
}

// V5-11: a failed autosave on Finalize shows Not saved · Retry at the top, in Save draft's place (finalize pack); Retry
// saves it without leaving Finalize or publishing, and a refresh has the setting.
{
  const before = content(id)?.theme?.color ?? null;
  const writes = [];
  const onReq = (r) => /\/rest\/v1\/(rpc\/publish|stacks)/.test(r.url()) && r.method() !== "GET" && writes.push(r.url());
  page.on("request", onReq);
  let failed = 0;
  await fin("theme");
  await page.route("**/rest/v1/drafts*", (r) => (r.request().method() !== "GET" ? (failed++, r.abort("internetdisconnected")) : r.fallback()), { times: 1 });
  await page.getByRole("radio", { name: "Mint", exact: true }).click();
  const retry = page.getByRole("button", { name: /Not saved · Retry/ });
  const shown = await retry.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const notSaved = (content(id)?.theme?.color ?? null) === before;
  const where = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Not saved · Retry"));
    const rb = b?.getBoundingClientRect();
    return { top: !!b?.closest("header"), inView: !!rb && rb.top >= 0 && rb.bottom <= innerHeight };
  });
  const header = clean(await page.locator("header").first().innerText());
  await shot("v5-not-saved");
  await closeSheet();
  if (shown) await retry.click();
  const savedNow = await untilDraft(id, (c) => c?.theme?.color && c.theme.color !== before);
  const gone = await retry.waitFor({ state: "detached", timeout: 10000 }).then(() => true).catch(() => false);
  const stillFinalize = (await card().count()) === 1 && page.url().includes(`/drafts/${id}`);
  page.off("request", onReq);
  const pressedColour = async () => page.getByRole("radio", { name: "Mint", exact: true }).getAttribute("aria-checked");
  const bandBefore = await card().locator("[data-card-band]").evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.reload();
  await card().waitFor({ timeout: 10000 });
  await fin("theme");
  const afterReload = (await pressedColour()) === "true" && (await card().locator("[data-card-band]").evaluate((el) => getComputedStyle(el).backgroundColor)) === bandBefore;
  check(
    "V5-11. One failed autosave after a theme change on Finalize: Not saved · Retry shows at the top in Save draft's place (no step label) and the draft isn't changed; Retry saves it without Edit or Publish; after a refresh Finalize has Mint on the card",
    failed === 1 && shown && notSaved && where.top && where.inView && !/Save draft|[12]\/2 ·/.test(header) && savedNow && gone && stillFinalize && writes.length === 0 && afterReload,
    JSON.stringify({ before, failed, shown, notSaved, where, header, savedNow, gone, stillFinalize, writes, afterReload }),
  );
}

// V5-9: the theme, privacy and category controls are reachable on Finalize (from the settings bar since V6); a new
// colour recolours only the band's top strip.
{
  const bg = () =>
    page.evaluate(() => ({
      band: getComputedStyle(document.querySelector("[data-preview-card] [data-card-band]")).boxShadow,
      page: getComputedStyle(document.querySelector("[data-finalize]")).backgroundColor,
    }));
  const a = await bg();
  await fin("theme");
  await page.getByRole("radio", { name: "Sky", exact: true }).click();
  await page.waitForTimeout(300);
  const b = await bg();
  let controls = (await page.getByRole("radio", { name: "Food & Drink emoji" }).count()) > 0;
  await fin("privacy");
  controls &&= (await page.getByRole("radio", { name: /^Invite Only/ }).count()) > 0;
  await fin("category");
  controls &&= (await page.getByRole("button", { name: "Food & Drink" }).count()) > 0;
  check(
    "V5-9. Theme, privacy and category controls are reachable on Finalize (the bottom panel's sheets); picking another colour changes the band's top strip, not the page",
    controls && a.band !== b.band && a.page === b.page,
    JSON.stringify({ a, b, controls }),
  );
}

// V5-8: a refresh on Finalize reopens it with the card; Publish from it publishes with the choices.
{
  await fin("privacy");
  await page.getByRole("radio", { name: /^Invite Only/ }).click();
  await fin("category");
  await page.getByRole("button", { name: "Food & Drink" }).click();
  await untilDraft(id, (c) => c.visibility === "unlisted" && (c.categories ?? []).length === 1);
  await page.reload();
  const back = await card().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const headsAfter = await heads();
  const cutAfter = await cutOff();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const row = JSON.parse(
    sql(`select row_to_json(x) from (select id, theme_emoji, theme_color, visibility, categories, location from public.stacks where author_id = '${uid}' and title = 'Tacos ${RUN}') x`) || "null",
  );
  check(
    "V5-8. A refresh on Finalize reopens Finalize with the card (cut before the last picks); Publish publishes it (Your Stack is live) with the 🍜 theme, colour 3, Invite Only, Food & Drink and Mexico City",
    back && headsAfter.length > 0 && cutAfter && live && row?.theme_emoji === "🍜" && row.theme_color === "#a9c7ff" && row.visibility === "unlisted" && row.categories?.join() === "Food & Drink" && row.location === "Mexico City",
    JSON.stringify({ back, heads: headsAfter.length, cutAfter, live, row }),
  );
  globalThis.stackId = row?.id;
}

// V5-10: editing the published Stack: the same card, its edit actions, and ‹ Edit back to Build.
{
  await page.goto(APP + `/create?edit=${globalThis.stackId}`);
  await page.getByRole("button", { name: "Finalize" }).click();
  const shown = await card().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const band = clean(await card().locator("[data-card-band]").innerText().catch(() => ""));
  // Since V8 an edit publishes like a new Stack: ‹ Edit and Publish, no Save & exit.
  const actions = (await page.getByRole("button", { name: "Publish", exact: true }).isVisible()) && !(await page.getByRole("button", { name: "Save & exit" }).count());
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const build = await page.getByRole("button", { name: "Finalize" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check(
    "V5-10. Editing a published Stack, Finalize shows the same card (🍜 7 picks) with Publish (V8), and ‹ Edit returns to Build",
    shown && /🍜 ?7/.test(band) && actions && build,
    JSON.stringify({ shown, band, actions, build }),
  );
}

// V5-7: long content: a 60-character title, 15 picks in 5 sections, a pick with 3 tags and 2 links; no sideways
// overflow at 320 and 390 wide, all 15 when expanded, and the bottom bar keeps the safe area.
{
  const long = [];
  for (let s = 0; s < 5; s++)
    long.push([
      s ? `Section ${s + 1} with a fairly long heading` : "",
      [0, 1, 2].map((i) =>
        pick(`Pick ${s * 3 + i + 1} with a long heading that has to wrap onto lines`, s === 0 && i === 0 ? {
          note: "A subheading long enough to wrap on the narrowest phone screen",
          tags: ["Late night", "Hidden gem", "$$"],
          links: [{ url: "https://www.a-very-long-domain-name-for-testing.example.com/path" }, { url: "https://second.example.org", name: "A second link with a long name" }],
        } : {}),
      ),
    ]);
  const title60 = "A".repeat(20) + " " + "B".repeat(19) + " " + "C".repeat(19);
  id = await openDraft(title60, long, { location: "Ciudad de México" }, "review");
  const results7 = [];
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.waitForTimeout(300);
    const short = await fits();
    await seeAll().click();
    const n = (await heads()).length;
    const grown = await fits();
    await shot(`v5-long-${width}`);
    await seeAll().click();
    results7.push({ width, short, grown, n });
  }
  await page.evaluate(() => document.documentElement.style.setProperty("--safe-bottom", "34px"));
  const pad = await tray().evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  const footBottom = await tray().evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 0.5);
  await page.evaluate(() => document.documentElement.style.removeProperty("--safe-bottom"));
  await page.setViewportSize({ width: 390, height: 844 });
  const title = (await card().locator("[class*=pmTitle]").innerText()).trim();
  check(
    "V5-7. A 60-character title, 15 picks in 5 sections and a pick with 3 tags and 2 links fit with no sideways overflow at 320 and 390 wide, list all 15 expanded, and the bottom panel keeps the safe area under it",
    title === title60 && results7.every((r) => r.short.page && r.short.card && !r.short.out.length && r.grown.page && r.grown.card && !r.grown.out.length && r.n === 15) && pad >= 34 + 10 && footBottom,
    JSON.stringify({ results7, pad, footBottom }),
  );
}

// No Stack row for the long draft, and a 5-pick Stack has no See all.
{
  id = await openDraft(`Five ${RUN}`, [["", [1, 2, 3, 4, 5].map((i) => pick(`Five ${i}`))]], {}, "review");
  check("V5-2b. With 5 picks the card shows all 5 and no See all button", (await heads()).length === 5 && !(await seeAll().count()));
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
