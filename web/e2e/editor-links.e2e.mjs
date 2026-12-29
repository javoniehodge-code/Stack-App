// The link editor (docs/party-mode-build-plan.md › 10e, PR B; checks LB-1 to LB-10): Link on selected words, Link at
// the caret (a chip under the box), editing a link from the caret, typing around links, Undo/Redo, Duplicate, an
// older pick's links, typed web addresses, emoji, and the same links after a reload and published.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners. It writes only to the account it creates (elinks.<run>.*@stack.test) and removes it.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/editor-links.e2e.mjs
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
  // The panel can stay open (Escape after a toast): close it with its Done.
  const panelDone = page.locator("#fz-panel").getByRole("button", { name: "Done", exact: true });
  if (await panelDone.isVisible().catch(() => false)) await panelDone.click();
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
  const email = `elinks.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(tag === "a" ? "Links Editor" : "Links Visitor");
  await page.getByLabel("Username").fill(`el${RUN}${tag === "a" ? "" : tag}`.slice(0, 30));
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

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uid = await signUp(page);

const heading = () => page.getByRole("textbox", { name: "Item heading" });
const subheading = () => page.getByRole("textbox", { name: "Item subheading" });
const linkBtn = () => page.locator("[role=toolbar][aria-label=Format]").getByRole("button", { name: "Link" });
const sheet = () => page.getByRole("dialog");
/** Selects characters [a, b) of a text box with the keyboard, as a person would (Home, then Shift+→). */
async function selectRange(box, a, b) {
  await box.click();
  await page.keyboard.press("Home");
  for (let i = 0; i < a; i++) await page.keyboard.press("ArrowRight");
  for (let i = a; i < b; i++) await page.keyboard.press("Shift+ArrowRight");
}
async function caretAt(box, at) {
  await box.click();
  await page.keyboard.press("Home");
  for (let i = 0; i < at; i++) await page.keyboard.press("ArrowRight");
}
async function addLink(url, name) {
  await linkBtn().click();
  await sheet().waitFor();
  const title = (await sheet().locator("#link-title").innerText()).trim();
  const preview = async () => (await sheet().locator("[data-link-preview]").innerText()).replace(/\s+/g, " ").trim();
  await sheet().getByLabel("Link", { exact: true }).fill(url);
  if (name) await sheet().getByLabel(/Name/).fill(name);
  const shows = await preview();
  await sheet().getByRole("button", { name: "Add", exact: true }).click();
  await sheet().waitFor({ state: "detached" });
  return { title, shows };
}
const linksOf = (id, n) => lines(id)[n]?.textLinks ?? [];
/** The same link, whatever order the database keeps its keys in. */
const same = (a, b) => JSON.stringify(a, Object.keys(a ?? {}).sort()) === JSON.stringify(b, Object.keys(b ?? {}).sort());
const sameAll = (a, b) => a.length === b.length && a.every((x, i) => same(x, b[i]));
const closedRow = async (n) => (await page.locator("[data-row-id]").nth(n).innerText()).replace(/\s+/g, " ").trim();

// A new Stack, first pick.
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Run clubs ${RUN}`);
await openPick(page);
await heading().fill("PR Run Club");
const did = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));

// LB-1: select the words, Link.
await selectRange(heading(), 0, 11);
const lb1 = await addLink("prrunclub.com");
await until(page, did, (ls) => ls[0]?.textLinks?.length === 1);
check(
  "LB-1a. Selecting \"PR Run Club\" and tapping Link opens \"Link these words\" showing the words; Add saves a link on them",
  lb1.title === "Link these words" && lb1.shows === "Shows as PR Run Club" && sameAll(linksOf(did, 0), [{ in: "text", at: 0, words: "PR Run Club", url: "https://prrunclub.com" }]),
  JSON.stringify({ lb1, saved: linksOf(did, 0) }),
);

// LB-6: Undo removes the link (one step), Redo puts it back.
await page.getByRole("button", { name: "Undo", exact: true }).first().click();
const undone = await until(page, did, (ls) => !(ls[0]?.textLinks?.length) && ls[0]?.text === "PR Run Club");
// Redo is in Undo's ⌄ menu (Dec 13).
await page.getByRole("button", { name: "More: Redo" }).click();
await page.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
const redone = await until(page, did, (ls) => ls[0]?.textLinks?.length === 1);
check("LB-6a. Undo takes the new link away (the words stay); Redo brings it back", undone && redone, JSON.stringify(lines(did)[0]));

// LB-4: the caret in the words lights Link, which edits the link.
await caretAt(heading(), 4);
const lit = await linkBtn().getAttribute("aria-pressed");
await linkBtn().click();
await sheet().waitFor();
const editTitle = (await sheet().locator("#link-title").innerText()).trim();
const editUrl = await sheet().getByLabel("Link", { exact: true }).inputValue();
await sheet().getByLabel("Link", { exact: true }).fill("https://prrunclub.com/join");
await sheet().getByRole("button", { name: "Save", exact: true }).click();
await until(page, did, (ls) => ls[0]?.textLinks?.[0]?.url === "https://prrunclub.com/join");
await caretAt(heading(), 11);
const litEnd = await linkBtn().getAttribute("aria-pressed");
check(
  "LB-4. With the caret in the linked words Link is lit and opens Edit link with the address; saving changes it; at the end of the words it's lit too",
  lit === "true" && editTitle === "Edit link" && editUrl === "https://prrunclub.com" && linksOf(did, 0)[0]?.url === "https://prrunclub.com/join" && litEnd === "true",
  JSON.stringify({ lit, editTitle, editUrl, litEnd, saved: linksOf(did, 0) }),
);

// LB-5: typing around linked words.
await caretAt(heading(), 0);
await page.keyboard.type("The ");
await page.keyboard.press("End");
await page.keyboard.type(" 5K");
await until(page, did, (ls) => ls[0]?.text === "The PR Run Club 5K");
const moved = linksOf(did, 0)[0];
await caretAt(heading(), 8);
await page.keyboard.type("u");
await until(page, did, (ls) => ls[0]?.text === "The PR Ruun Club 5K");
const stretched = linksOf(did, 0)[0];
await selectRange(heading(), 4, 16);
await page.keyboard.press("Backspace");
await until(page, did, (ls) => ls[0]?.text === "The  5K");
const gone = linksOf(did, 0);
await page.getByRole("button", { name: "Undo", exact: true }).first().click();
await until(page, did, (ls) => ls[0]?.text === "The PR Ruun Club 5K");
const back = linksOf(did, 0)[0];
check(
  "LB-5a. Typing before linked words moves them; typing right after isn't linked; a letter typed inside stretches them; deleting all their words removes the link; one Undo brings back the words and the link",
  moved?.at === 4 && moved.words === "PR Run Club" && stretched?.words === "PR Ruun Club" && stretched.at === 4 && gone.length === 0 && back?.words === "PR Ruun Club" && back.at === 4,
  JSON.stringify({ moved, stretched, gone, back }),
);
await shot(page, "lb1-open");

// LB-2: a second pick; the caret after "PR Run Club", nothing selected: a link in the text, as a chip under the heading.
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByRole("button", { name: "Add item" }).click();
await heading().fill("PR Run Club");
await caretAt(heading(), 11);
const lb2 = await addLink("https://www.prrunclub.com/join");
await until(page, did, (ls) => ls[1]?.textLinks?.length === 1);
const chip2 = (await page.locator("[data-link-chips=text]").innerText().catch(() => "")).trim();
// Typing at its place goes after it: the link stays after "Club".
await heading().press("End");
await page.keyboard.type(" today");
await until(page, did, (ls) => ls[1]?.text === "PR Run Club today");
const stays = linksOf(did, 1)[0];
check(
  "LB-2a. With only a caret, Link opens Add link (Name optional) showing the site and path (Dec 29); Add puts a link in the text there, shown as a chip under the heading; typing at its place goes after it",
  lb2.title === "Add link" && lb2.shows === "Shows as prrunclub.com/join" && chip2 === "prrunclub.com/join" && stays?.at === 11 && !stays.words && stays.url === "https://www.prrunclub.com/join",
  JSON.stringify({ lb2, chip2, stays }),
);

// LB-3: the subheading, a link with a name at the end.
await subheading().fill("Join us next Monday, registration link is here");
await caretAt(subheading(), 46);
const lb3 = await addLink("prrunclub.com/register", "Registration");
await until(page, did, (ls) => ls[1]?.textLinks?.length === 2);
const chip3 = (await page.locator("[data-link-chips=sub]").innerText().catch(() => "")).trim();
check(
  "LB-3. In the subheading, Link at the end with the name Registration: a chip \"Registration\" under the subheading, saved after \"here\"",
  lb3.shows === "Shows as Registration" && chip3 === "Registration" && same(linksOf(did, 1)[1], { in: "note", at: 46, url: "https://prrunclub.com/register", name: "Registration" }),
  JSON.stringify({ lb3, chip3, saved: linksOf(did, 1) }),
);

// (LB-7, Duplicate copies the links, went with Duplicate on Dec 28: the open item's + adds a blank item instead.)
await page.getByRole("button", { name: "Done", exact: true }).first().click();

// LB-10: emoji: a link after "🎉 Go". (Done closed the item: nothing is open.)
await page.getByRole("button", { name: "Add item" }).click();
await heading().click();
await page.keyboard.insertText("🎉 Go");
await heading().press("End");
await addLink("prrunclub.com/go");
await until(page, did, (ls) => ls[2]?.textLinks?.length === 1);
const emoji = linksOf(did, 2)[0];

// LB-9: a typed web address stays in the words as typed, in the editor (owner, Dec 13: it never disappears while
// typing); closed and published it shows as a link on its domain where it is. "www.goog" isn't finished: no link.
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByRole("button", { name: "Add item" }).click();
await heading().click();
await page.keyboard.type("Menu at https://fuunji.jp/menu today");
await subheading().click();
await page.keyboard.type("Search www.goog then go");
const inBox = { head: await heading().inputValue(), sub: await subheading().inputValue() };
await until(page, did, (ls) => ls[3]?.note === "Search www.goog then go");
const typed = lines(did)[3];
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const closed9 = await closedRow(3);
const goog9 = await page.locator("[data-row-id]").nth(3).locator("a").allInnerTexts();
check(
  "LB-9. A typed address stays in the box as typed (heading and subheading), saved in the words with no separate link; closed, the pick reads \"Menu at fuunji.jp/menu today\" (site and path, no ↗; Dec 29), and the unfinished \"www.goog\" stays plain",
  inBox.head === "Menu at https://fuunji.jp/menu today" && inBox.sub === "Search www.goog then go" && typed.text === "Menu at https://fuunji.jp/menu today" && !typed.textLinks &&
    closed9.includes("Menu at fuunji.jp/menu today") && closed9.includes("Search www.goog then go") && JSON.stringify(goog9) === JSON.stringify(["fuunji.jp/menu"]),
  JSON.stringify({ inBox, typed, closed9, goog9 }),
);

// LB-1b/2b: closed, after a reload.
await page.reload();
await page.getByText("Menu at").first().waitFor({ timeout: 15000 });
const rows = [await closedRow(0), await closedRow(1), await closedRow(2), await closedRow(3)];
await shot(page, "lb-closed");
check(
  "LB-1b. After a reload, closed picks show their links as on the Stack page (no ↗, site and path; Dec 29): the linked words; \"PR Run Club prrunclub.com/join today\" with \"Join us … here Registration\"; \"🎉 Go prrunclub.com/go\" (LB-10); \"Menu at fuunji.jp/menu today\"",
  rows[0].includes("The PR Ruun Club 5K") && rows[1].includes("PR Run Club prrunclub.com/join today") && rows[1].includes("registration link is here Registration") &&
    rows[2].includes("🎉 Go prrunclub.com/go") && rows[3].includes("Menu at fuunji.jp/menu today") && !rows.join(" ").includes("↗") && emoji?.at === 5,
  JSON.stringify({ rows, emoji }),
);
// Closed items' links are real links that open (Javonie, Dec 29): one per link above.
const editorLinks = await page.locator("[data-row-id] a").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")]));

// Published: the same, and the positions kept (LB-10).
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const pub = JSON.parse(sql(`select sections from public.stacks where id = '${did}'`) || "[]").flatMap((x) => x.lines);
await page.goto(APP + `/s/${did}`);
await page.getByText("Menu at").first().waitFor({ timeout: 15000 });
const heads = await page.locator("[class*=pmCard] [class*=pmLineBody]").evaluateAll((rs) => rs.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
await shot(page, "lb-published");
check(
  "LB-1c. Published, the links are where they were: positions unchanged (🎉 Go at 5), the links shown in place; the editor's closed picks had them as real links opening in a new tab (Dec 29)",
  JSON.stringify(editorLinks) ===
    JSON.stringify([
      ["PR Ruun Club", "https://prrunclub.com/join", "_blank"],
      ["prrunclub.com/join", "https://www.prrunclub.com/join", "_blank"],
      ["Registration", "https://prrunclub.com/register", "_blank"],
      ["prrunclub.com/go", "https://prrunclub.com/go", "_blank"],
      ["fuunji.jp/menu", "https://fuunji.jp/menu", "_blank"],
    ]) &&
    pub[2]?.textLinks?.[0]?.at === 5 && pub[0]?.textLinks?.[0]?.words === "PR Ruun Club" &&
    heads[0]?.includes("The PR Ruun Club 5K") && heads[1]?.includes("PR Run Club prrunclub.com/join today") && heads[2]?.includes("🎉 Go prrunclub.com/go") && heads[3]?.includes("Menu at fuunji.jp/menu today"),
  JSON.stringify({ editorLinks, pub: pub.map((l) => [l.text, l.textLinks]), heads }),
);

// LB-11: linked words stretched past the database's 80 characters while typing: the text and the link are kept, the
// pick and Publish say exactly what to fix, and once shortened it publishes. Characters count as the database counts
// them (one per character: an emoji is 1, though JavaScript's length counts it 2).
await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Long link ${RUN}`);
await openPick(page);
await heading().fill("Long link");
await subheading().fill("Join the club");
const did11 = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));
await selectRange(subheading(), 0, 13);
await addLink("prrunclub.com/join");
await until(page, did11, (ls) => ls[0]?.textLinks?.length === 1);
await caretAt(subheading(), 5);
await page.keyboard.type("x".repeat(70));
await until(page, did11, (ls) => (ls[0]?.note ?? "").length === 83);
const long11 = lines(did11)[0];
const note11 = "Linked words “Join xxxxxxxxxxxxxxxxxxx…” are 83/80 characters · 3 over. Shorten them or remove the link.";
const noteShown = await page.getByText(note11).isVisible();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const noteClosed = await page.getByText(note11).isVisible();
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
// Faded while something needs fixing, but still tappable (V7): a tap says what.
await page.getByRole("button", { name: "Publish", exact: true }).click({ force: true });
const blocked = await page.getByText("Item 1 linked words are 3 over 80 characters. Shorten them or remove the link.").first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
const notPublished = sql(`select count(*) from public.stacks where id = '${did11}'`) === "0";
check(
  "LB-11a. Typing inside linked words in a subheading past 80 characters (subheading 83, under 150) keeps the text and the link, the pick says what to fix, and Publish refuses with the reason (nothing published)",
  long11.note === `Join ${"x".repeat(70)}the club` && long11.textLinks?.[0]?.words === long11.note && long11.textLinks[0].url === "https://prrunclub.com/join" && noteShown && noteClosed && blocked && notPublished,
  JSON.stringify({ long11, noteShown, noteClosed, blocked, notPublished }),
);
// Shortened to exactly 80 characters as the database counts them, one an emoji (81 in JavaScript's count).
await page.getByRole("button", { name: "Edit", exact: true }).click();
// Its heading (the subheading is all linked words, and a closed item's link opens instead; Dec 29).
await page.locator("[data-row-id]").first().getByText("Long link").click();
await caretAt(subheading(), 9);
for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
await page.keyboard.insertText("🎉");
await until(page, did11, (ls) => [...(ls[0]?.textLinks?.[0]?.words ?? "")].length === 80);
const short11 = lines(did11)[0];
const noteGone = !(await page.getByText(/Linked words .* over\. Shorten them or remove the link\./).count());
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
const live11 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const pub11 = JSON.parse(sql(`select sections from public.stacks where id = '${did11}'`) || "[]").flatMap((x) => x.lines)[0];
check(
  "LB-11b. Shortened to 80 characters (an emoji counting 1, as the database counts; 81 in JavaScript), the message goes and it publishes with the link on the whole words",
  short11.textLinks[0].words.length === 81 && [...short11.textLinks[0].words].length === 80 && noteGone && live11 &&
    pub11?.textLinks?.[0]?.words === short11.textLinks[0].words && pub11.note === short11.note,
  JSON.stringify({ short11, noteGone, live11, pub11 }),
);

// LB-8: an older pick with two separate links opens with them as chips under the subheading, and saves them as links
// in the text at its end.
const old = await seed(page, uid, {
  title: `Older ${RUN}`,
  sections: [{ label: "", lines: [{ id: sql("select gen_random_uuid()"), text: "Old two links", note: "From before", link: "https://old.example/menu", linkName: "Menu", links: [{ url: "https://old.example/menu", name: "Menu" }, { url: "https://maps.example/old", name: "Map" }], format: "num" }] }],
});
await page.getByText("Old two links").first().click();
await heading().waitFor();
const oldChips = (await page.locator("[data-link-chips=sub]").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
await heading().press("End");
await page.keyboard.type("!");
await until(page, old, (ls) => ls[0]?.text === "Old two links!");
const conv = lines(old)[0];
check(
  "LB-8. An older pick's two links open as chips Menu and Map under the subheading, and save as links in the text at its end (no separate links)",
  oldChips === "Menu Map" && !conv.links && !conv.link &&
    sameAll(conv.textLinks ?? [], [{ in: "note", at: 11, url: "https://old.example/menu", name: "Menu" }, { in: "note", at: 11, url: "https://maps.example/old", name: "Map" }]),
  JSON.stringify({ oldChips, conv }),
);

check("LB-0. No page errors", errors.length === 0, errors.join(" | "));
await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
