// End-to-end checks for the pick editor (Task 2b): picks with a heading, subheading, link and tags; the tags tray;
// counters that never cut text; the 15-item and 5-section limits; Undo on delete; older content converting; and
// publishing picks with stable ids and tags. Runs only against the disposable test environment (web/e2e/README.md),
// after the same read-only target checks as the other runners (test-target.mjs). It writes only to the account it
// creates (picks.<run>.*@stack.test) and removes it at the end, with its drafts and stacks.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/picks.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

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
if (sql("select to_regproc('public.one_line') is not null") !== "t") refuse("the pick_model migration isn't applied to the test database");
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

/** Picks Food & Drink when no category is picked, and answers No to the place question when the city is empty, so the
 *  Stacks below are published as they were when categories and the city were required (Task 3; optional since Nov 27). */
async function readyToPublish(page) {
  // Categories are in Finalize's Category panel since V6: open it, pick one, close it.
  const catTab = page.locator("[data-fz-tab=category]");
  await catTab.waitFor({ timeout: 5000 }).catch(() => {});
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
  const city = page.getByLabel("City");
  if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await page.getByRole("radio", { name: "No" }).click();
}

/** A published Stack's readable address, /{username}/{slug} (agreed Nov 27). */
const readableOf = (sid) => sql(`select '/' || p.handle || '/' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${sid}'`);
/** Waits for the address bar to show the Stack's address: its readable one (it starts as /s/{id} and moves). */
const atStack = async (pg, sid) => {
  await pg.waitForURL((u) => u.pathname === readableOf(sid), { timeout: 10000 }).catch(() => {});
  return new URL(pg.url()).pathname === readableOf(sid);
};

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

async function signUp(page, tag = "a") {
  const email = `picks.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(tag === "a" ? "Picks Tester" : "Picks Visitor");
  await page.getByLabel("Username").fill(`p${RUN}${tag === "a" ? "" : tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const lines = (id) => JSON.parse(sql(`select coalesce(content->'sections', '[]') from public.drafts where id = '${id}'`) || "[]").flatMap((s) => s.lines);
/** Waits until the draft's saved content passes `ok`. */
async function until(page, id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(lines(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
const draftIdOf = (page) => (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Puts a draft for this account straight into the drafts table (it's this run's own account) and opens it. */
async function seed(page, uid, content) {
  const id = sql("select gen_random_uuid()");
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify({ v: 1, ...content }).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${id}`);
  return id;
}
const pick = (i, extra = {}) => ({ text: `Pick ${i}`, link: null, format: "num", ...extra });

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const uid = await signUp(page);

// 1. The save status shows from the first page.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Late-night tacos ${RUN}`);
await page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 }).catch(() => {});
check("1. On Build, after typing the title, Save draft reads Saved just now (Dec 10: for 5 s after a save)", await page.getByRole("button", { name: "Saved just now" }).isVisible());

// 2. A pick: heading and subheading, saved with a stable id. Line breaks become spaces.
await openPick(page);
const heading = page.getByRole("textbox", { name: "Item heading" });
await heading.fill("Taquería\nOrinoco");
await page.getByRole("textbox", { name: "Item subheading" }).fill("Trompo tacos until 3am.");
const id = draftIdOf(page) ?? (await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page)));
await until(page, id, (ls) => ls[0]?.note === "Trompo tacos until 3am.");
const first = lines(id)[0];
check("2. A pick saves its heading and subheading (line breaks become spaces) with a stable id", first?.text === "Taquería Orinoco" && first.note === "Trompo tacos until 3am." && UUID.test(first.id ?? ""), JSON.stringify(first));
const pickId = first?.id;

// No per-item note (over a limit, missing a heading, an older web address) shows anywhere.
const noNotes = async () => !(await page.getByText(/^(heading|subheading) \d+\/\d+ · \d+ over$|^Needs a (heading|title)\.$|^Still has /).first().isVisible());

// 3. The tag picker (Dec 11): picker tags, one price at a time, kept in picker order, at most 3; no typed tags.
await page.getByRole("button", { name: "Tags", exact: true }).click();
const tray = page.getByRole("menu", { name: "Tags" });
await tray.getByRole("menuitemcheckbox", { name: "Late night", exact: true }).click();
await tray.getByRole("menuitemcheckbox", { name: "$", exact: true }).click();
await tray.getByRole("menuitemcheckbox", { name: "$$", exact: true }).click();
await until(page, id, (ls) => (ls[0]?.tags ?? []).join() === "$$,Late night");
check("3a. Choosing a second price swaps it in: $$ and Late night, in picker order", (lines(id)[0]?.tags ?? []).join() === "$$,Late night", JSON.stringify(lines(id)[0]?.tags));
check("3b. There's no typed tag (no Your own field, Dec 11)", (await tray.getByRole("textbox").count()) === 0);
await tray.getByRole("menuitemcheckbox", { name: "Must do", exact: true }).click();
await until(page, id, (ls) => (ls[0]?.tags ?? []).length === 3);
await shot(page, "tags-tray-full");
const brunch = tray.getByRole("menuitemcheckbox", { name: "Brunch", exact: true });
await brunch.click({ force: true });
await page.waitForTimeout(1500);
check(
  "3c. At 3 tags the others are off (3/3) and a 4th can't be added",
  (lines(id)[0]?.tags ?? []).join() === "Must do,$$,Late night" && (await brunch.getAttribute("aria-disabled")) === "true" && (await tray.getByText("3/3").isVisible()),
  JSON.stringify(lines(id)[0]?.tags),
);
await tray.getByRole("button", { name: "Remove tag $$" }).click();
await until(page, id, (ls) => (ls[0]?.tags ?? []).length === 2);
check("3d. Tapping a chosen tag removes it", (lines(id)[0]?.tags ?? []).join() === "Must do,Late night");
await tray.getByRole("menuitemcheckbox", { name: "$", exact: true }).click();
await tray.getByRole("button", { name: "Done", exact: true }).click();
await until(page, id, (ls) => (ls[0]?.tags ?? []).length === 3);

// 4. Counters: shown near a limit, explained past it; text is never cut.
const long = "Tacos al pastor, suadero and campechano at the stand by the metro, open very late on Fridays";
await heading.fill(long);
await until(page, id, (ls) => ls[0]?.text === long);
await shot(page, "heading-over");
const overText = `heading ${long.length}/80 · ${long.length - 80} over`;
check(
  "4a. A long heading isn't cut: the counter says how far over, and there's no warning box above the picks",
  (await heading.inputValue()) === long && (await page.getByText(overText).isVisible()) && !(await page.getByText("Fix these before publishing").isVisible()),
  `${long.length} characters saved`,
);
await heading.fill("Taquería Orinoco");
await until(page, id, (ls) => ls[0]?.text === "Taquería Orinoco");
check("4b. Once it fits, the counter goes and the pick keeps its id", !(await page.getByText(/^heading \d+\/80 · \d+ over$/).isVisible()) && lines(id)[0]?.id === pickId);

// 5. Return goes to the subheading, and Return there adds the next pick in the same format (create flow v4, V2);
//    a link shows its domain.
await heading.press("Enter");
await page.getByRole("textbox", { name: "Item subheading" }).press("Enter");
await page.getByRole("textbox", { name: "Item heading" }).fill("El Huequito");
await page.getByRole("button", { name: "Link", exact: true }).click();
await page.getByLabel("Link", { exact: true }).fill("elhuequito.com.mx/menu");
await page.getByRole("button", { name: "Add", exact: true }).click();
await until(page, id, (ls) => ls.length === 2 && ls[1].textLinks?.[0]?.url === "https://elhuequito.com.mx/menu");
check(
  "5. Enter adds a numbered pick; Link at the caret stores https:// and its chip under the heading shows the site and path (Dec 13: links sit in the text; path since Dec 29)",
  lines(id)[1]?.format === "num" && (await page.locator("[data-link-chips=text]").innerText()).trim() === "elhuequito.com.mx/menu",
);

// 5b. A second link with a name, and a third; a fourth is refused with the reason; a link can be removed from its chip.
const addAt = async (url, name) => {
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("Link", { exact: true }).fill(url);
  if (name) await page.getByLabel("Name (optional)").fill(name);
  await page.getByRole("button", { name: "Add", exact: true }).click();
};
await addAt("https://maps.example.com/huequito", "Map");
await addAt("https://elhuequito.example/reservas");
await until(page, id, (ls) => (ls[1]?.textLinks ?? []).length === 3);
const three5 = lines(id)[1];
await page.getByRole("button", { name: "Link", exact: true }).click();
const fullMsg = await page.getByText("A pick can have up to 3 links. Remove one to add another.").isVisible();
check(
  "5b. A pick takes more links in the text (one with a name) up to 3; a fourth says why and opens nothing; nothing goes in the old separate links",
  three5.textLinks.map((k) => k.name ?? k.url).join() === "https://elhuequito.com.mx/menu,Map,https://elhuequito.example/reservas" && !three5.links && fullMsg && !(await page.getByRole("dialog").isVisible()),
  JSON.stringify(three5.textLinks),
);
await page.getByRole("button", { name: "Edit link Map" }).click();
await page.getByRole("button", { name: "Remove link" }).click();
await until(page, id, (ls) => (ls[1]?.textLinks ?? []).length === 2);
await addAt("https://maps.example.com/huequito", "Map");
await until(page, id, (ls) => (ls[1]?.textLinks ?? []).length === 3);
check("5c. Removing a link from its chip leaves the others; it can be added back", (lines(id)[1]?.textLinks ?? []).map((k) => k.name ?? k.url).join() === "https://elhuequito.com.mx/menu,https://elhuequito.example/reservas,Map");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await shot(page, "build");

// 6. Reordering (V4: the Edit menu's Reorder and Delete modes are gone): Alt+↓ on the first pick moves it down, and it
//    keeps its id, subheading and tags. (Removing a pick, with Undo, is in build-typing.e2e.mjs and reorder.e2e.mjs.)
await page.getByText("Taquería Orinoco", { exact: true }).click();
await page.keyboard.press("Alt+ArrowDown");
await until(page, id, (ls) => ls[1]?.id === pickId);
await page.getByRole("button", { name: "Done", exact: true }).first().click();
check(
  "6. Alt+↓ moves the pick down and it keeps its id, subheading and tags; there's no Edit button",
  lines(id)[1]?.id === pickId && lines(id)[0]?.text === "El Huequito" && lines(id)[1]?.note === "Trompo tacos until 3am." && lines(id)[1]?.tags?.length === 3 &&
    !(await page.getByRole("button", { name: "Edit", exact: true }).count()),
);

// 7. Publishing: the stack keeps each pick's id, subheading and tags, and its page shows them.
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const pub = JSON.parse(sql(`select sections from public.stacks where id = '${id}'`) || "[]").flatMap((s) => s.lines);
check(
  "7a. The published stack has the same pick ids, the subheading and the tags",
  pub.length === 2 && pub[1].id === pickId && pub[1].note === "Trompo tacos until 3am." && (pub[1].tags ?? []).join() === "Must do,$,Late night",
  JSON.stringify(pub[1]),
);
await page.goto(APP + `/s/${id}`);
await page.getByText("Trompo tacos until 3am.").waitFor({ timeout: 10000 }).catch(() => {});
await shot(page, "stack-page");
check(
  "7b. The stack page shows the subheading, the tag chips and the pick's three links in order",
  (await page.getByText("Trompo tacos until 3am.").isVisible()) &&
    (await page.getByText("Must do").first().isVisible()) &&
    (await page.getByText("Late night").first().isVisible()) &&
    (await page.locator("a[href^='https://']").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).join() === "https://elhuequito.com.mx/menu,https://elhuequito.example/reservas,https://maps.example.com/huequito",
);

// 7c. As in the design: the pick's tags are grey pills (plain look, pack 04/05: one fill for every group, no outline;
//     they were 22 px bordered pills in group colours, Dec 4), in the picker's order, with no "You say" before them; no tag filter (removed
//     Dec 4, owner), so the tags are plain labels; no Send or Pin buttons on picks; your own Stack has ⋯ and no Remix.
const tagLabels = page.locator("[class*=pmTags]").first().locator("span[class*=pmTag]:not([class*=pmTags])");
const chip7 = page.locator("span[class*=pmTag]:not([class*=pmTags])", { hasText: "Late night" }).last();
const chipStyle = await chip7.evaluate((el) => { const c = getComputedStyle(el); return [c.borderRadius, c.borderTopColor, c.backgroundColor].join("|"); }).catch(() => "");
const order7 = await tagLabels.allInnerTexts();
const say7 = (await page.locator("[class*=pmYouSay]").count()) + (await page.getByText(/^(you say|\w+ says)$/i).count());
const noFilter7 = (await page.locator("[class*=pmFilter]").count()) === 0 && (await page.getByRole("button", { name: /^Filter by/ }).count()) === 0 && (await page.locator("[class*=pmTags] button").count()) === 0;
// Buckets are removed (Nov 30): no "Add to your bucket list" on a pick; Send went too (owner, Dec 4).
check(
  "7c. Design details: tags as grey pills with no outline, in picker order, no You say, no tag filter (Dec 4), no Send per pick (Dec 4) and no bucket-list Pin (buckets removed, R-1), ⋯ for your own Stack, no Remix",
  chipStyle === "999px|rgba(0, 0, 0, 0)|rgba(27, 22, 38, 0.05)" &&
    order7.join() === "❗ Must do,$,🌙 Late night" &&
    say7 === 0 &&
    noFilter7 &&
    (await page.getByRole("button", { name: "Add to your bucket list" }).count()) === 0 &&
    !(await page.getByText(/bucket/i).count()) &&
    (await page.getByRole("button", { name: "Send this pick" }).count()) === 0 &&
    (await page.getByRole("button", { name: "Edit, visibility and delete" }).isVisible()) &&
    !(await page.getByRole("button", { name: /^Remix/ }).isVisible()),
  `${chipStyle} · ${order7.join()} · ${say7} · no filter ${noFilter7}`,
);
// A visitor sees no Remix (replaced by Duplicate, Dec 5), a pink Follow, and ⋯ with Report Stack (reports, Dec 17).
// Signed in: someone signed out gets the link page instead since Dec 6 (share-link-page.e2e.mjs).
const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const gp = await guest.newPage();
await signUp(gp, "v");
await gp.goto(APP + `/s/${id}`);
await gp.getByText("Trompo tacos until 3am.").waitFor({ timeout: 10000 }).catch(() => {});
// Plain Stack page: a small round pink "+" on the author's photo (white on pink), not on the cards' band (Dec 12).
const followBg = await gp.locator("[class*=plFollow]").first().evaluate((el) => {
  const c = getComputedStyle(el);
  return c.opacity === "1" && /^Follow /.test(el.getAttribute("aria-label") ?? "") && c.backgroundColor === "rgb(224, 37, 127)" ? "pink" : `${c.opacity} ${c.backgroundColor} ${el.getAttribute("aria-label")}`;
}).catch((e) => String(e).slice(0, 80));
await gp.getByRole("button", { name: "More options" }).click().catch(() => {});
check(
  "7d. A visitor sees no Remix (Dec 5), the pink + (Follow) on the author's photo, no tag filter (Dec 4), and ⋯ offers Report Stack",
  !(await gp.getByRole("button", { name: /^Remix/ }).isVisible()) &&
    followBg === "pink" &&
    (await gp.locator("[class*=pmFilter]").count()) === 0 &&
    (await gp.getByRole("button", { name: "Report Stack" }).isVisible()),
  followBg,
);
await gp.keyboard.press("Escape");
// 7e. On a short phone screen, scrolled to the end, the last pick's tags sit above the floating action bar, 20 px from
//     the bottom (plain look; the date line under the picks is hidden on the Stack page there).
await gp.setViewportSize({ width: 390, height: 380 });
await gp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await gp.waitForTimeout(500);
const stuck = await gp.evaluate(() => {
  const bar = document.querySelector("[class*=pmBar]").getBoundingClientRect();
  const tags = [...document.querySelectorAll("[class*=pmTags]")].pop().getBoundingClientRect();
  return { scrolled: scrollY > 0, barBottom: Math.round(innerHeight - bar.bottom), tags: Math.round(tags.bottom), barTop: Math.round(bar.top) };
});
check(
  "7e. On a short screen, scrolled to the end, the last pick's tags sit above the floating action bar, 20 px from the bottom",
  stuck.scrolled && stuck.barBottom === 20 && stuck.tags <= stuck.barTop,
  JSON.stringify(stuck),
);
await guest.close();

// 7f. Finalize's card (V5) shows the Stack as the author's feed card: each tagged pick's first tag, no "You say"
//     (handoff, Dec 4).
await page.goto(APP + `/create?edit=${id}`);
await page.getByRole("button", { name: "Finalize" }).click();
await page.locator("[data-preview-card] [class*=pmTags]").first().waitFor({ timeout: 10000 }).catch(() => {});
const tags7f = await page.locator("[data-preview-card] [class*=pmTags]").allInnerTexts();
check(
  "7f. Finalize's card shows each tagged pick's first tag, with no \"You say\", as the feed card does",
  tags7f.length > 0 && tags7f.every((x) => !/say/i.test(x) && x.trim().split("\n").length === 1) && (await page.locator("[data-preview-card] [class*=pmYouSay]").count()) === 0,
  tags7f.join("|"),
);

// 8. Editing the published stack keeps pick ids too. Before it, the Stack page says Published; right after the edit
//    is saved (seconds after publishing), it says Updated.
const TODAY = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const metaOf = async () => {
  await page.locator("[class*=pmMeta]").waitFor({ timeout: 10000 }).catch(() => {});
  return (await page.locator("[class*=pmMeta]").innerText().catch(() => "")).trim();
};
await page.goto(APP + `/s/${id}`);
const before8 = await metaOf();
await page.goto(APP + `/create?edit=${id}`);
await page.getByText("Trompo tacos until 3am.").click();
await page.getByRole("textbox", { name: "Item subheading" }).fill("Trompo tacos until 4am.");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
// Editing publishes from Finalize (V8).
await page.getByRole("button", { name: "Finalize" }).click();
// Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${id}`);
const edited = JSON.parse(sql(`select sections from public.stacks where id = '${id}'`) || "[]").flatMap((s) => s.lines);
check("8. Publishing an edit updates the pick and keeps its id", edited[1]?.id === pickId && edited[1]?.note === "Trompo tacos until 4am.", JSON.stringify(edited[1]));
await page.goto(APP + `/s/${id}`);
await page.getByText("Trompo tacos until 4am.").waitFor({ timeout: 10000 }).catch(() => {});
const after8 = await metaOf();
const secs8 = sql(`select round(extract(epoch from updated_at - published_at)) from public.stacks where id = '${id}'`);
check(
  "8b. A fresh publish says Published; an edit saved right after (under a minute) says Updated",
  before8.includes(`Published ${TODAY}`) && after8.includes(`Updated ${TODAY}`) && Number(secs8) < 60,
  `${before8} → ${after8} (${secs8}s after publishing)`,
);
// (8c, Manage stacks' row matching the Stack page, was retired with Manage stacks in P10; 8b checks the Stack page.)

// 9. The item limit: at 20 picks (15 until Dec 12), Add item says why and adds nothing.
const full = await seed(page, uid, { title: "Twenty", sections: [{ label: "", lines: Array.from({ length: 20 }, (_, i) => pick(i + 1)) }] });
await page.getByText("20 of 20 items · remove one to add another").waitFor({ timeout: 10000 }).catch(() => {});
const addItem = page.getByRole("button", { name: "20 of 20 items · remove one to add another" });
await addItem.click({ force: true });
await page.waitForTimeout(1500);
check("9. At 20 items Add item reads 20 of 20 items, looks off, and adds nothing (PL-3)", (await addItem.getAttribute("aria-disabled")) === "true" && lines(full).length === 20 && !(await page.getByRole("textbox", { name: "Item heading" }).isVisible()));
// 9b (PL-3). The subheading is up to 350 characters (150, then 500 on Dec 27): its counter shows from 280 and says how far over past 350.
await page.getByText("Pick 1", { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).press("Enter");
const subField = page.getByRole("textbox", { name: "Item subheading" });
await subField.fill("s".repeat(279));
const at279 = await page.getByText(/^subheading 279\/350/).isVisible();
await subField.fill("s".repeat(280));
const at280 = await page.getByText(/^subheading 280\/350/).isVisible();
await subField.fill("s".repeat(351));
const at351 = await page.getByText("subheading 351/350 · 1 over").isVisible();
await subField.fill("s".repeat(350));
await until(page, full, (ls) => ls[0]?.note === "s".repeat(350));
const kept350 = lines(full)[0]?.note === "s".repeat(350) && (await subField.inputValue()).length === 350;
check("9b. The subheading counter appears at 280/350, says 351/350 · 1 over, and 350 characters are kept (PL-3)", !at279 && at280 && at351 && kept350, JSON.stringify({ at279, at280, at351, kept350 }));
await page.getByRole("button", { name: "Done", exact: true }).first().click();

// 10. The section limit: with 5 sections, Section in the toolbar says why and adds none.
const five = await seed(page, uid, { title: "Five", sections: Array.from({ length: 5 }, (_, i) => ({ label: `Area ${i + 1}`, lines: [pick(i + 1)] })) });
await page.getByText("Pick 5").click();
await page.getByRole("button", { name: "Section", exact: true }).click({ force: true });
await page.waitForTimeout(1500);
const secs = JSON.parse(sql(`select content->'sections' from public.drafts where id = '${five}'`));
check(
  "10. With 5 sections, Section looks off, says A Stack can have up to 5 sections., and adds none",
  (await page.getByRole("button", { name: "Section", exact: true }).getAttribute("aria-disabled")) === "true" && (await page.getByText("A Stack can have up to 5 sections.").isVisible()) && secs.filter((s) => s.label).length === 5,
);

// 11. Older content: paragraphs and bold lines open as bulleted picks, ** marks go, an old detail becomes the
//     subheading, and anything over the new limits is listed (not cut).
const old = await seed(page, uid, {
  title: "Older stack",
  sections: [
    {
      label: "",
      lines: [
        { text: "A **great** paragraph", link: null, format: "text" },
        { text: "Bold line", link: null, format: "bold" },
        { text: "Numbered", link: null, format: "num", note: "Its older detail" },
        { text: "x".repeat(120), link: null, format: "num" },
      ],
    },
  ],
});
await page.getByText("A great paragraph").waitFor({ timeout: 10000 }).catch(() => {});
await shot(page, "older-content");
check(
  "11a. Older lines show as picks: plain headings, the old detail as a subheading, and the over-limit one says how far over",
  (await page.getByText("A great paragraph").isVisible()) && (await page.getByText("Its older detail").isVisible()) && (await page.getByText("heading 120/80 · 40 over").isVisible()),
);
await page.getByText("Bold line").click();
await page.getByRole("textbox", { name: "Item heading" }).press("End");
await page.keyboard.type("!");
await until(page, old, (ls) => ls[1]?.text === "Bold line!");
const conv = lines(old);
check(
  "11b. Once edited, they save as bulleted (or numbered) picks with ids, nothing cut",
  conv.map((l) => l.format).join() === "bullet,bullet,num,num" && conv[0].text === "A great paragraph" && conv[2].note === "Its older detail" && conv[3].text.length === 120 && conv.every((l) => UUID.test(l.id)),
  JSON.stringify(conv.map((l) => [l.format, l.text.slice(0, 20)])),
);

// 12. A new pick whose heading names a website keeps its heading and link through save, refresh and another save.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Ramen ${RUN}`);
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).fill("Ramen at fuunji.jp");
await page.getByRole("textbox", { name: "Item heading" }).press("Enter");
await page.getByRole("textbox", { name: "Item subheading" }).press("Enter");
await page.getByRole("textbox", { name: "Item heading" }).fill("Tsuta, see tsuta.jp");
await page.getByRole("button", { name: "Link", exact: true }).click();
await page.getByLabel("Link", { exact: true }).fill("https://example.com/tsuta-menu");
await page.getByRole("button", { name: "Add", exact: true }).click();
const ramen = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
const asTyped = (ls) => ls.length === 2 && ls[0].text === "Ramen at fuunji.jp" && !ls[0].textLinks && ls[1].text === "Tsuta, see tsuta.jp" && ls[1].textLinks?.[0]?.url === "https://example.com/tsuta-menu";
await until(page, ramen, asTyped);
await page.reload();
await page.getByText("Ramen at fuunji.jp").waitFor({ timeout: 10000 }).catch(() => {});
const shown = (await page.getByText("Ramen at fuunji.jp").isVisible()) && (await page.getByText("Tsuta, see tsuta.jp").isVisible()) && (await page.getByText("example.com").isVisible());
await page.getByLabel("Title").fill(`Ramen ${RUN}!`);
await page.getByLabel("Title").blur();
await until(page, ramen, () => sql(`select content->>'title' from public.drafts where id = '${ramen}'`) === `Ramen ${RUN}!`);
const draft12 = asTyped(lines(ramen)) && (await noNotes());
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.goto(APP + `/s/${ramen}`);
await page.getByText("Ramen at fuunji.jp").waitFor({ timeout: 10000 }).catch(() => {});
check(
  "12. New headings with a domain keep their heading and link through save, refresh, another save and publishing, with nothing to fix",
  shown && draft12 && (await page.getByText("Ramen at fuunji.jp", { exact: true }).isVisible()) && (await page.getByText("Tsuta, see tsuta.jp").isVisible()) && (await page.locator("a.inline-link", { hasText: "example.com" }).getAttribute("href")) === "https://example.com/tsuta-menu" && !(await page.getByRole("link", { name: "fuunji.jp" }).isVisible()),
  JSON.stringify(lines(ramen).map((l) => [l.text, l.textLinks])),
);

// 13. Older lines with web addresses in their text: the first three (with their names) become links in the text at the
//     end of the subheading (Dec 13; were 2 separate links); a fourth stays in the heading and is listed for the owner,
//     through save and refresh, until they remove it.
await seed(page, uid, {
  title: "Two older links",
  sections: [{ label: "", lines: [{ text: "Menus: fuunji.jp and tsuta.jp/menu", link: null, format: "num", linkNames: { "https://fuunji.jp": "Fuunji menu" } }] }],
});
await page.getByText("Fuunji menu").waitFor({ timeout: 10000 }).catch(() => {});
check(
  "13. A legacy line with two addresses opens with both as links (the first keeps its name) and nothing to fix",
  (await page.getByText("Fuunji menu").isVisible()) && (await page.getByText("tsuta.jp").first().isVisible()) && (await page.getByText("Menus: and", { exact: true }).isVisible()) && (await noNotes()),
);
const twoUrls = await seed(page, uid, {
  title: "Older links",
  sections: [{ label: "", lines: [{ text: "Menus: fuunji.jp, ichiran.com, afuri.com and tsuta.jp/menu", link: null, format: "num", linkNames: { "https://fuunji.jp": "Fuunji menu" } }] }],
});
const leftover = "Still has a web address from an older version (tsuta.jp). Make it a link or remove it (up to 3 links per item).";
await page.getByText(leftover).waitFor({ timeout: 10000 }).catch(() => {});
const before13 = (await page.getByText("Fuunji menu").isVisible()) && (await page.getByText("ichiran.com").first().isVisible()) && (await page.getByText("Menus:,, and tsuta.jp/menu").isVisible()) && (await page.getByText(leftover).isVisible());
await page.getByLabel("Title").fill("Older links!");
await page.getByLabel("Title").blur();
await until(page, twoUrls, (ls) => ls[0]?.textLinks?.[0]?.url === "https://fuunji.jp");
const saved13 = lines(twoUrls)[0];
await page.reload();
await page.getByText(leftover).waitFor({ timeout: 10000 }).catch(() => {});
check(
  "13a. A legacy line with four addresses: the first three become links in the text (the first keeps its name), the fourth stays in the heading and is listed, after save and refresh",
  before13 &&
    (saved13?.textLinks ?? []).map((k) => [k.in, k.at, k.url, k.name ?? ""].join(" ")).join("|") === "note 0 https://fuunji.jp Fuunji menu|note 0 https://ichiran.com |note 0 https://afuri.com " &&
    !saved13?.links &&
    saved13?.text === "Menus:,, and tsuta.jp/menu" &&
    (saved13?.legacyUrls ?? []).join() === "https://tsuta.jp/menu" &&
    (await page.getByText(leftover).isVisible()),
  JSON.stringify(saved13),
);
await page.getByText("Menus:,, and tsuta.jp/menu").click();
await page.getByRole("textbox", { name: "Item heading" }).fill("Menus");
await until(page, twoUrls, (ls) => ls[0]?.text === "Menus");
check("13b. Once the owner removes it, it's no longer listed", !(await page.getByText(leftover).isVisible()) && !lines(twoUrls)[0]?.legacyUrls);

// 14. Remove a pick (cleared, then Backspace), edit another, then the toolbar's Undo (Dec 10: one history, newest step
//     first): the first Undo takes back the edit, the second brings the removed pick back, in its place, with its id
//     and its words; Redo twice puts both changes back.
const three = await seed(page, uid, {
  title: "Undo",
  sections: [{ label: "", lines: ["A", "B", "C"].map((t) => ({ id: sql("select gen_random_uuid()"), text: t, link: null, format: "num" })) }],
});
const ids14 = lines(three).map((l) => l.id);
await page.getByText("C", { exact: true }).waitFor({ timeout: 10000 });
await page.getByText("B", { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).fill("");
await page.keyboard.press("Backspace");
await until(page, three, (ls) => ls.length === 2);
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.getByText("C", { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).fill("C edited");
await page.getByRole("button", { name: "Undo", exact: true }).click();
await page.getByRole("button", { name: "Undo", exact: true }).click();
await until(page, three, (ls) => ls.length === 3 && ls[2].text === "C");
const after14 = lines(three);
// Redo is in Undo's ⌄ menu (Dec 13).
// (The menu can stay open after a Redo: open it only when it's closed.)
for (let i = 0; i < 2; i++) {
  const more = page.getByRole("button", { name: "More: Redo" });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await page.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
}
await until(page, three, (ls) => ls.length === 2 && ls[1].text === "C edited");
const redone14 = lines(three);
check(
  "14a. Remove a pick → edit another pick → Undo twice: the edit is taken back, then the removed pick is back in its place with its id and its words; Redo twice puts both back",
  after14.map((l) => l.text).join() === "A,B,C" && after14.map((l) => l.id).join() === ids14.join() && redone14.map((l) => l.text).join() === "A,C edited",
  JSON.stringify({ after: after14.map((l) => l.text), redone: redone14.map((l) => l.text) }),
);

// 14b. The same for a removed section title (cleared, then Backspace).
const headed = await seed(page, uid, {
  title: "Undo title",
  sections: [
    { label: "", lines: [{ id: sql("select gen_random_uuid()"), text: "First", link: null, format: "num" }] },
    { label: "Area 2", lines: [{ id: sql("select gen_random_uuid()"), text: "Second", link: null, format: "num" }] },
  ],
});
await page.getByText("Second", { exact: true }).waitFor({ timeout: 10000 });
await page.getByRole("textbox", { name: "Section title" }).click();
await page.getByRole("textbox", { name: "Section title" }).fill("");
await page.keyboard.press("Backspace");
await page.getByRole("button", { name: "Done", exact: true }).first().click().catch(() => {});
await page.getByText("First", { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).fill("First edited");
await page.getByRole("button", { name: "Undo", exact: true }).click();
await page.getByRole("button", { name: "Undo", exact: true }).click();
const secsOf = () => JSON.parse(sql(`select content->'sections' from public.drafts where id = '${headed}'`) || "[]").map((x) => `${x.label}:${x.lines.map((l) => l.text).join("+")}`).join(" | ");
for (let i = 0; i < 60 && secsOf() !== ":First | Area 2:Second"; i++) await page.waitForTimeout(250);
check("14b. Remove a section title → edit a pick → Undo twice: the edit is taken back, then the title is back over its pick", secsOf() === ":First | Area 2:Second", secsOf());

// 15. A full web address written into a pick's text stays in the words as typed (owner, Dec 13: it never disappears
//     while typing) and shows as a link on its domain once the pick is closed. A plain name like "fuunji.jp" stays
//     text (check 12). It doesn't count as one of the pick's 3 links.
const typed = await seed(page, uid, { title: "Typed links", sections: [{ label: "", lines: [{ id: sql("select gen_random_uuid()"), text: "Noodles", link: null, format: "num" }] }] });
await page.getByText("Noodles", { exact: true }).click();
const h15 = page.getByRole("textbox", { name: "Item heading" });
await h15.press("End");
await page.keyboard.type(" menu https://fuunji.jp/menu and more");
const midway = (await h15.inputValue()) === "Noodles menu https://fuunji.jp/menu and more" && !(await page.locator("[data-link-chips]").count());
await page.getByRole("textbox", { name: "Item subheading" }).click();
await page.keyboard.type("Map www.example.com/map");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await until(page, typed, (ls) => ls[0]?.note === "Map www.example.com/map");
const t15 = lines(typed)[0];
await page.reload();
await page.getByText("Noodles menu").first().waitFor({ timeout: 10000 }).catch(() => {});
const closed15 = (await page.locator("[data-row-id]").first().innerText()).replace(/\s+/g, " ").trim();
check(
  "15. Writing https://… mid-heading and www.… in the subheading leaves both in the words as typed (no chips, no separate links); after a reload the closed pick shows them as links on their site and path where they are (Dec 29)",
  midway && t15.text === "Noodles menu https://fuunji.jp/menu and more" && t15.note === "Map www.example.com/map" && !t15.textLinks &&
    closed15.includes("Noodles menu fuunji.jp/menu and more") && closed15.includes("Map example.com/map"),
  JSON.stringify({ t15, closed15 }),
);

// 16. A written address ending in a bracket that belongs to it keeps it; a sentence's period after it, or a bracket
//     opened before it, stays in the text. The exact address survives save, refresh and publishing.
const WIKI = "https://example.com/wiki/It_(novel)";
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Books ${RUN}`);
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).click();
await page.keyboard.type(`Read ${WIKI}. Great book`);
await page.getByRole("textbox", { name: "Item subheading" }).click();
await page.keyboard.type("(see https://example.com/notes)");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const books = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
// Typed addresses stay in the words (Dec 13); the display finds where each ends.
const want16 = (l) => l?.text === `Read ${WIKI}. Great book` && l?.note === "(see https://example.com/notes)" && !l?.textLinks;
await until(page, books, (ls) => want16(ls[0]));
const saved16 = lines(books)[0];
await page.reload();
await page.getByText("Read. Great book").waitFor({ timeout: 10000 }).catch(() => {});
// Closed, the pick shows them in place; opened, a chip under each box.
const closed16 = (await page.locator("[data-row-id]").first().innerText()).replace(/\s+/g, " ").trim();
await page.getByText("Read").first().click();
const pills16 = await page.locator("[data-link-chips]").count();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByLabel("Title").fill(`Books ${RUN}!`);
await page.getByLabel("Title").blur();
await until(page, books, () => sql(`select content->>'title' from public.drafts where id = '${books}'`) === `Books ${RUN}!`);
const refreshed16 = lines(books)[0];
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const pub16 = JSON.parse(sql(`select sections from public.stacks where id = '${books}'`) || "[]").flatMap((x) => x.lines)[0];
await page.goto(APP + `/s/${books}`);
await page.getByText("Read. Great book").waitFor({ timeout: 10000 }).catch(() => {});
await shot(page, "written-link");
const anchors = await page.locator("a[href^='https://example.com']").evaluateAll((as) =>
  as.map((a) => ({ href: a.getAttribute("href"), text: a.textContent.trim(), color: getComputedStyle(a).color })),
);
const blue = (c) => {
  // The browser reports the colour as lab(L a b) (blue: b well below 0), oklch(L C h) or rgb(r, g, b).
  const lab = c.match(/^lab\(([-\d.]+) ([-\d.]+) ([-\d.]+)/);
  if (lab) return Number(lab[3]) < -20;
  const ok = c.match(/^oklch\(([\d.]+%?) ([\d.]+) ([\d.]+)/);
  if (ok) return Number(ok[3]) > 200 && Number(ok[3]) < 290;
  const rgb = c.match(/^rgb\((\d+), (\d+), (\d+)/);
  return !!rgb && Number(rgb[3]) > Number(rgb[1]) + 40;
};
check(
  "16a. Written as text, https://example.com/wiki/It_(novel) stays in the words as typed (Dec 13)",
  want16(saved16),
  JSON.stringify(saved16),
);
check(
  "16b. After a refresh (and another save) the words are unchanged; closed, the pick reads \"Read example.com/wiki/It_(novel). Great book\" and \"(see example.com/notes)\" (Dec 29); opened, the addresses are in the boxes (no chips)",
  want16(refreshed16) && pills16 === 0 && closed16.includes("Read example.com/wiki/It_(novel). Great book") && closed16.includes("(see example.com/notes)"),
  JSON.stringify({ pills16, closed16 }),
);
check(
  "16c. Published: the exact destinations, both in blue where they were typed (Dec 13); the closing bracket that belongs to the address is in it, the period and the outer bracket are not",
  want16(pub16) &&
    anchors.map((a) => a.href).join() === `${WIKI},https://example.com/notes` &&
    anchors.map((a) => a.text).join() === "example.com/wiki/It_(novel),example.com/notes" &&
    anchors.every((a) => blue(a.color) && !a.href.endsWith(".")) &&
    (await page.getByText("Read example.com/wiki/It_(novel). Great book").isVisible()),
  JSON.stringify(anchors),
);

// 17. After publishing a draft that was reopened from its own address (a refresh), "Your Stack is live" stays up,
//     the address stays the Stack's, and coming back to the page (a reload) opens the Stack, not "Nothing here".
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Stays ${RUN}`);
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).fill("Stays up");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const stays = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
await until(page, stays, (ls) => ls[0]?.text === "Stays up");
await page.reload();
await page.getByText("Stays up").waitFor({ timeout: 10000 });
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await page.waitForTimeout(4000);
const live17 = (await page.getByText("Your Stack is live").isVisible()) && (await atStack(page, stays));
await page.reload();
await page.getByText("Stays up").waitFor({ timeout: 10000 }).catch(() => {});
check(
  "17. After publishing, Your Stack is live stays up at the Stack's address, and a reload opens the Stack (not Nothing here)",
  live17 && (await page.getByText("Stays up").isVisible()) && !(await page.getByText("Nothing here").isVisible()),
  page.url(),
);

// 18. The create flow's small details (2d): the step label (no item count since the plain look), the heading placeholder, Shift+Enter,
//     a note on a pick that needs a heading, and the published screen's three buttons.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Details ${RUN}`);
await openPick(page);
const h18 = page.getByRole("textbox", { name: "Item heading" });
const placeholder18 = await h18.getAttribute("placeholder");
// No contact autofill: every field on the page says autocomplete="off".
const autofill18 = await page.locator("main input:not([type=checkbox]):not([type=radio]), main textarea").evaluateAll((els) => els.filter((e) => e.getAttribute("autocomplete") !== "off").map((e) => e.getAttribute("aria-label") || e.id));
// No step label at all (finalize pack, Jan 1 2027: the "1/2" and "2/2" labels went).
const step18 = async () => ((await page.locator("[class*=stepLabel]").count()) || (await page.getByText(/[12]\/2 ·/).count()) ? "label" : "none");
const empty18 = (await step18()) === "none";
await h18.fill("First pick");
await h18.press("Shift+Enter");
await page.waitForTimeout(300);
const one18 = (await page.getByRole("textbox", { name: "Item heading" }).count()) === 1 && (await h18.inputValue()) === "First pick";
await page.getByRole("button", { name: "Done", exact: true }).first().click();
check(
  "18a. No step label (finalize pack), the heading says it's required (without the word \"name\", which makes iPhones offer contacts), autofill is off, and Shift+Enter adds nothing",
  empty18 && placeholder18 === "Item (required)" && autofill18.length === 0 && one18 && (await step18()) === "none",
  `${placeholder18} · autofill on: ${autofill18.join()} · ${one18}`,
);
await page.getByRole("button", { name: "Add item" }).click();
await page.getByRole("textbox", { name: "Item subheading" }).fill("Only a reason");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
check("18b. A pick with only a subheading says it needs a heading, with no warning box", (await page.getByText("Needs a heading.").isVisible()) && !(await page.getByText("Fix these before publishing").isVisible()));
await page.getByText("Only a reason").click();
await page.getByRole("textbox", { name: "Item heading" }).fill("Second pick");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
check("18c. Once it has a heading, the note goes", !(await page.getByText("Needs a heading.").isVisible()) && (await step18()) === "none");
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
await shot(page, "published");
check(
  "18d. The published screen offers Share your Stack, Start another stack and Done",
  (await page.getByRole("button", { name: "Share your Stack" }).isVisible()) && (await page.getByRole("button", { name: "Start another stack" }).isVisible()) && (await page.getByRole("button", { name: "Done", exact: true }).isVisible()),
);
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForURL(/\/profile/, { timeout: 10000 }).catch(() => {});
await page.getByText(`Details ${RUN}`).first().waitFor({ timeout: 10000 }).catch(() => {});
const text18 = await page.locator("main").innerText().catch(() => "");
const [at18, before18] = [text18.indexOf(`Details ${RUN}`), text18.indexOf(`Stays ${RUN}`)];
check("18e. Done goes to Profile › Stacks, with the new Stack before the earlier ones", new URL(page.url()).pathname === "/profile" && at18 >= 0 && before18 > at18, `${page.url()} · ${at18} ${before18}`);

// 19. Choosing a tag keeps the pick's heading focused, and the heading unchanged (no typed tags since Dec 11).
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Own tag ${RUN}`);
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).fill("Heading stays");
const own19 = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
await until(page, own19, (ls) => ls[0]?.text === "Heading stays");
await page.getByRole("button", { name: "Tags", exact: true }).click();
const tray19 = page.getByRole("menu", { name: "Tags" });
const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("aria-label") || "");
await page.getByRole("textbox", { name: "Item heading" }).focus();
await tray19.getByRole("menuitemcheckbox", { name: "Brunch", exact: true }).click();
await until(page, own19, (ls) => (ls[0]?.tags ?? []).join() === "Brunch");
check("19. Choosing a tag keeps the heading focused and unchanged, and saves the tag", (await focused()) === "Item heading" && lines(own19)[0]?.text === "Heading stays" && lines(own19)[0]?.tags.join() === "Brunch");

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} of ${results.length} checks failed` : `\n${results.length}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
