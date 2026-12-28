// Remix from the repost button and the remix button (docs/party-mode-build-plan.md › 10i, PR 2; checks R-1 to R-9):
// the repost button on someone else's Stack opens Repost or Remix; Remix opens the editor on a copy (or your remix draft
// of it); a published remix shows the remix button in its band, with a "Remixed from" card and Open.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (rmx.<run>.*@stack.test) and their data, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/remix.e2e.mjs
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
async function signUp(page, tag, name) {
  const email = `rmx.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`r${RUN}${tag}`.slice(0, 30));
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
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uidA = await signUp(page, "a", "Ari Remixer");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const where = () => new URL(page.url()).pathname + new URL(page.url()).search;

// Other people, made directly: Bea (allows remixes), Cam (doesn't), Dee (reposted one of Bea's; Ari follows Dee).
const person = (tag, name, allow = true) => {
  const id = crypto.randomUUID();
  created.push(`rmx.${RUN}.${tag}@stack.test`);
  psql(`insert into auth.users (id, email) values ('${id}', 'rmx.${RUN}.${tag}@stack.test')`, false);
  psql(`insert into public.profiles (id, handle, name, allow_remix) values ('${id}', 'r${RUN}${tag}', '${name}', ${allow}) on conflict (id) do update set handle = excluded.handle, name = excluded.name, allow_remix = excluded.allow_remix`, false);
  return id;
};
const uidB = person("b", "Bea Author");
const uidC = person("c", "Cam Closed", false);
const uidD = person("d", "Dee Reposter");
const pick = (text, extra = "") => `{"id":"${crypto.randomUUID()}","text":"${text}","link":null,"format":"num"${extra}}`;
const stack = (author, title, lines, mins, extra = { cols: "", vals: "" }) =>
  psql(
    `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at${extra.cols}) values ('${author}', '${title}', 'Where I drink after three trips', '[{"label":"Roma Norte","lines":[${lines.join(",")}]}]', 'published', 'public', ${lines.length}, now() + interval '${mins} minutes'${extra.vals}) returning id`,
    false,
  ).split("\n")[0];
const TITLE = `Bars ${RUN}`;
const ORIG = stack(
  uidB,
  TITLE,
  [
    pick("Licoreria Limantour", `,"note":"No menu, ask them","tags":["Must-do"],"textLinks":[{"in":"note","at":17,"url":"https://limantour.tech"}],"when":{"date":"2027-01-09","start":"19:00"}`),
    pick("Departamento", `,"note":"Rooftop"`),
  ],
  4,
  { cols: ", theme_emoji, theme_color, location", vals: ", '🍜', '#f6c45d', 'Mexico City'" },
);
const CLOSED = stack(uidC, `Closed ${RUN}`, [pick("Only Cam")], 3);
const NOTED = stack(uidB, `Noted ${RUN}`, [pick("One")], -30);
const OWN = stack(uidA, `Mine ${RUN}`, [pick("My pick")], 2);
psql(`insert into public.reposts (user_id, stack_id) values ('${uidD}', '${NOTED}')`, false);
psql(`insert into public.follows (follower_id, followee_id) values ('${uidA}', '${uidD}')`, false);
const handleOf = (id) => sql(`select p.handle || '/' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${id}'`);
const feedCard = (title) => page.locator("article").filter({ has: page.getByText(title, { exact: true }) }).first();
const reposts = (id) => sql(`select count(*) from public.reposts where user_id = '${uidA}' and stack_id = '${id}'`);
const sheet = page.getByRole("dialog", { name: "Repost or remix" });

// ── R-1: Repost or Remix; Repost reposts; reopening shows Reposted, which removes it. ──
const r1 = {};
await page.goto(APP + "/");
const card = feedCard(TITLE);
await card.waitFor({ timeout: 15000 });
await card.scrollIntoViewIfNeeded();
await card.getByRole("button", { name: "Repost", exact: true }).click();
await sheet.waitFor({ timeout: 5000 });
r1.sheet = (await sheet.innerText()).replace(/\s+/g, " ").trim();
r1.cards = await sheet.getByRole("button").evaluateAll((bs) => bs.map((b) => b.innerText.split("\n")[0].trim()));
await shot("r-1-sheet");
await sheet.getByRole("button", { name: /^Repost Share it/ }).click();
await sheet.waitFor({ state: "detached", timeout: 5000 });
r1.toast = await page.getByText("Reposted to your profile").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
r1.undo = await page.getByRole("button", { name: "Undo" }).isVisible().catch(() => false);
await page.waitForTimeout(600);
r1.saved = reposts(ORIG);
r1.pressed = await card.getByRole("button", { name: "Reposted", exact: true }).getAttribute("aria-pressed");
r1.count = (await card.getByRole("button", { name: "Reposted", exact: true }).innerText()).trim();
await card.getByRole("button", { name: "Reposted", exact: true }).click();
await sheet.waitFor({ timeout: 5000 });
const done = sheet.getByRole("button", { name: /^Reposted/ });
r1.done = (await done.innerText()).replace(/\s+/g, " ").trim();
r1.doneLook = await done.evaluate((b) => ({ border: getComputedStyle(b).borderColor, shadow: getComputedStyle(b).boxShadow }));
await shot("r-1-reposted");
await done.click();
await sheet.waitFor({ state: "detached", timeout: 5000 });
await page.waitForTimeout(600);
r1.removed = reposts(ORIG);
r1.after = await card.getByRole("button", { name: "Repost", exact: true }).getAttribute("aria-pressed");
check(
  "R-1. Someone else's Stack → repost → a sheet with the title, \"by Bea Author\", Repost and Remix, Cancel; Repost reposts at once (toast with Undo, count 1); reopening shows \"Reposted · On your profile. Tap to remove it.\" in pink (no shadow), and tapping it removes the repost",
  r1.sheet.startsWith(`${TITLE} by Bea Author`) && r1.cards.join("|") === "Repost|Remix|Cancel" && /It stays Bea's\./.test(r1.sheet) && /It links back to Bea's\./.test(r1.sheet) &&
    r1.toast && r1.undo && r1.saved === "1" && r1.pressed === "true" && r1.count === "1" &&
    r1.done === "Reposted On your profile. Tap to remove it." && r1.doneLook.shadow === "none" && r1.removed === "0" && r1.after === "false",
  JSON.stringify(r1),
);

// ── R-2: no notes: none in the sheet, and a repost in the Following feed is "Dee reposted" over the card alone. ──
const r2 = { noteOption: /with a note/i.test(r1.sheet) };
await page.getByRole("tab", { name: "Following" }).click();
const noted = feedCard(`Noted ${RUN}`);
r2.repost = await page.getByText(/Dee .*reposted/).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
r2.noteBox = await noted.locator("[class*=repostNote]").count();
r2.column = sql(`select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'reposts' and column_name = 'note'`);
await shot("r-2-repost-no-note");
await page.getByRole("tab", { name: /For you|Everyone|All/ }).first().click().catch(() => page.goto(APP + "/"));
check("R-2. No \"Repost with a note\" (no note box); a repost in the Following feed shows \"reposted\" with no note, and reposts have no note column", !r2.noteOption && r2.repost && r2.noteBox === 0 && r2.column === "0", JSON.stringify(r2));

// ── R-4: remixing off; your own Stack. ──
const r4 = {};
await page.goto(APP + "/" + handleOf(CLOSED));
await page.getByRole("heading", { level: 1, name: `Closed ${RUN}` }).waitFor();
await page.getByRole("button", { name: "Repost", exact: true }).first().click();
await sheet.waitFor({ timeout: 5000 });
const off = sheet.getByRole("button", { name: /^Remix/ });
r4.offText = (await off.innerText()).replace(/\s+/g, " ").trim();
r4.offLook = await off.evaluate((b) => ({ opacity: getComputedStyle(b).opacity, disabled: b.getAttribute("aria-disabled") }));
await shot("r-4-closed");
await off.click({ force: true }); // aria-disabled, but still tappable on a phone
await page.waitForTimeout(800);
r4.stayed = where() === "/" + handleOf(CLOSED) && (await sheet.isVisible());
await page.getByRole("button", { name: "Cancel" }).click();
await page.goto(APP + "/" + handleOf(OWN));
await page.getByRole("heading", { level: 1, name: `Mine ${RUN}` }).waitFor();
await page.getByRole("button", { name: "Repost", exact: true }).first().click();
r4.ownToast = await page.getByText("You can't repost your own stack.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
r4.ownSheet = await sheet.count();
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
r4.duplicate = await page.getByRole("button", { name: "Duplicate" }).isVisible();
await page.keyboard.press("Escape");
check(
  "R-4. The author has remixing off → the Remix card is faded (45%) with \"Cam doesn't allow remixes.\" and does nothing; your own Stack → no sheet (count only) and Duplicate is still in ⋯",
  r4.offText === "Remix Cam doesn't allow remixes." && r4.offLook.opacity === "0.45" && r4.offLook.disabled === "true" && r4.stayed && r4.ownToast && r4.ownSheet === 0 && r4.duplicate,
  JSON.stringify(r4),
);

// ── R-3 / R-9: Remix opens the editor on a copy; changed, it's a draft remixing the original; R-3b: again → that draft. ──
const r3 = {};
await page.goto(APP + "/" + handleOf(ORIG));
await page.getByRole("heading", { level: 1, name: TITLE }).waitFor();
await page.getByRole("button", { name: "Repost", exact: true }).first().click();
await sheet.getByRole("button", { name: /^Remix/ }).click();
await page.waitForURL(`**/new?remix=${ORIG}`, { timeout: 10000 });
await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
r3.title = await page.getByLabel("Title", { exact: true }).inputValue();
const body = (await page.locator("body").innerText()) + "\n" + (await page.locator("input, textarea").evaluateAll((els) => els.map((e) => e.value).join("\n")));
r3.missing = ["Licoreria Limantour", "Departamento", "No menu, ask them", "Rooftop", "Roma Norte", "Where I drink after three trips"].filter((t) => !body.includes(t));
r3.remixWords = /remix/i.test(await page.locator("body").innerText());
r3.unsaved = sql(`select count(*) from public.drafts where owner_id = '${uidA}'`);
await shot("r-3-editor");
await page.getByLabel("Description").fill(`My version ${RUN}`);
await page.waitForURL("**/drafts/**", { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1000);
const draftPath = where();
r3.draft = sql(`select count(*) || '|' || coalesce(max(remixed_from::text), 'none') from public.drafts where owner_id = '${uidA}'`);
check(
  "R-3a / R-9a. Remix opens the editor on a full copy with the same title (no \"(copy)\") and no remix tag or credit; nothing is saved until a change, then it's a draft remixing the original",
  r3.title === TITLE && r3.missing.length === 0 && !r3.remixWords && r3.unsaved === "0" && /^\/drafts\//.test(draftPath) && r3.draft === `1|${ORIG}`,
  JSON.stringify({ ...r3, draftPath }),
);
const r3b = {};
await page.goto(APP + `/new?remix=${ORIG}`);
await page.waitForURL("**/drafts/**", { timeout: 10000 }).catch(() => {});
r3b.at = where();
r3b.drafts = sql(`select count(*) from public.drafts where owner_id = '${uidA}'`);
r3b.description = await page.getByLabel("Description").inputValue().catch(() => null);
check("R-3b. Remix again with an unpublished remix draft → that draft opens (no second one)", r3b.at === draftPath && r3b.drafts === "1" && r3b.description === `My version ${RUN}`, JSON.stringify(r3b));
// Publishing.
const forksBefore = sql(`select forks_count from public.stacks where id = '${ORIG}'`);
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
await page.getByRole("button", { name: "Publish", exact: true }).click();
r3.live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const REMIX = sql(`select id from public.stacks where author_id = '${uidA}' and title = '${TITLE}' and status = 'published'`);
r3.row = sql(`select coalesce(forked_from_id::text, 'none') || '|' || description from public.stacks where id = '${REMIX}'`);
r3.picks = sql(`select string_agg(l->>'text' || ':' || coalesce(l->'textLinks'->0->>'url', '') || ':' || coalesce(l->'when'->>'date', ''), ' | ') from public.stacks s, jsonb_array_elements(s.sections) sec, jsonb_array_elements(sec->'lines') l where s.id = '${REMIX}'`);
r3.newIds = sql(`select count(*) from public.stacks s, jsonb_array_elements(s.sections) sec, jsonb_array_elements(sec->'lines') l where s.id = '${REMIX}' and l->>'id' in (select l2->>'id' from public.stacks o, jsonb_array_elements(o.sections) sec2, jsonb_array_elements(sec2->'lines') l2 where o.id = '${ORIG}')`);
r3.forks = `${forksBefore}→${sql(`select forks_count from public.stacks where id = '${ORIG}'`)}`;
check(
  "R-3. Publishing the remix: forked_from_id is the original, picks keep their links and dates under new ids, the original's forks_count goes up by one",
  r3.live && r3.row === `${ORIG}|My version ${RUN}` && r3.picks === "Licoreria Limantour:https://limantour.tech:2027-01-09 | Departamento::" && r3.newIds === "0" && r3.forks === "0→1",
  JSON.stringify(r3),
);

// ── R-6 / R-9b: the remix's Stack page: [remix] [＋/✓]... it's Ari's own, so just [remix]; Bea's view below. ──
const r6 = {};
await page.goto(APP + "/" + handleOf(REMIX));
await page.getByRole("heading", { level: 1, name: TITLE }).waitFor();
const mark = page.locator("[data-card-band] [data-remix-mark]");
r6.own = await mark.count();
r6.look = await mark.evaluate((b) => ({ size: `${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`, radius: getComputedStyle(b).borderRadius, label: b.getAttribute("aria-label"), icon: !!b.querySelector("svg[data-remix-icon]") }));
await mark.click();
const pop = page.locator("[data-remix-card]");
await pop.waitFor({ timeout: 5000 });
await page.getByText(`Remixed from ${TITLE}`).waitFor({ timeout: 5000 }).catch(() => {});
r6.text = (await pop.innerText()).replace(/\s+/g, " ").trim();
r6.on = await mark.getAttribute("data-on");
r6.place = await page.evaluate(() => {
  const b = document.querySelector("[data-card-band]").getBoundingClientRect(), c = document.querySelector("[data-remix-card]").getBoundingClientRect();
  return { below: c.top >= b.bottom && c.top - b.bottom < 16, rightIn: Math.round(b.right - c.right), width: Math.round(c.width) };
});
await shot("r-6-own-card");
await page.keyboard.press("Escape");
r6.escClosed = (await pop.count()) === 0;
await mark.click();
await pop.waitFor();
await page.mouse.click(200, 700); // a tap well below the card
r6.awayClosed = (await pop.count()) === 0;
await mark.click();
await pop.getByRole("link", { name: "Open" }).click();
await page.waitForURL("**/" + handleOf(ORIG), { timeout: 10000 }).catch(() => {});
r6.opened = where() === "/" + handleOf(ORIG);
check(
  "R-9b / R-6. The published remix's page shows the 24px round remix button (\"Remixed. See the original\"); tapping it turns it on and drops \"Remixed from {title} · by Bea Author · @handle\" with Open just under the band, right-aligned; Escape and a tap elsewhere close it; Open goes to the original",
  r6.own === 1 && r6.look.size === "24x24" && r6.look.radius === "50%" && r6.look.label === "Remixed. See the original" && r6.look.icon &&
    r6.text === `🍜 Remixed from ${TITLE} by Bea Author · @r${RUN}b Open` && r6.on !== null && r6.place.below && r6.place.rightIn === 8 && r6.place.width === 340 - 0 &&
    r6.escClosed && r6.awayClosed && r6.opened,
  JSON.stringify(r6),
);

// R-6 for someone else's remix: Bea sees [remix] [＋] in the band.
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage();
const order = async (pg) =>
  pg.locator("[data-card-band]").evaluate((band) => [...band.querySelectorAll(":scope > button")].map((b) => b.getAttribute("aria-label")).join("|"));
// Signed out (Bea isn't signed in here): the Stack page has no follow button, so sign-out shows [remix] only; the
// band order with a follow button is checked on the feed's Stack page through Ari's view of Cam's remix below.
const CAMREMIX = stack(uidC, `Cam remix ${RUN}`, [pick("Mixed")], 1, { cols: ", forked_from_id", vals: `, '${ORIG}'` });
await page.goto(APP + "/" + handleOf(CAMREMIX));
await page.getByRole("heading", { level: 1, name: `Cam remix ${RUN}` }).waitFor();
r6.othersOrder = await order(page);
r6.gap = await page.evaluate(() => {
  const [a, b] = document.querySelectorAll("[data-card-band] > button");
  return Math.round(b.getBoundingClientRect().left - a.getBoundingClientRect().right);
});
r6.sizes = await page.locator("[data-card-band] > button").evaluateAll((bs) => bs.map((b) => `${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`).join("|"));
await shot("r-6-others");
check("R-6. Someone else's remix's page: [remix] then [＋] in the band, 8px apart, the same size (24px, owner Dec 13)", r6.othersOrder === "Remixed. See the original|Follow Cam Closed" && r6.gap === 8 && r6.sizes === "24x24|24x24", JSON.stringify({ order: r6.othersOrder, gap: r6.gap, sizes: r6.sizes }));

// ── R-5: the feed card: the remix button on the band's right; its card doesn't open the Stack. ──
const r5 = {};
await page.goto(APP + "/");
const rc = feedCard(`Cam remix ${RUN}`);
await rc.waitFor({ timeout: 15000 });
await rc.scrollIntoViewIfNeeded();
r5.band = await rc.locator("[data-card-band]").evaluate((band) => {
  const m = band.querySelector("[data-remix-mark]");
  return { buttons: [...band.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")), right: m ? Math.round(band.getBoundingClientRect().right - m.getBoundingClientRect().right) : null };
});
const before = where();
await rc.locator("[data-remix-mark]").click();
await pop.waitFor({ timeout: 5000 });
await page.waitForTimeout(500);
r5.text = (await pop.innerText()).replace(/\s+/g, " ").trim();
await pop.click({ position: { x: 20, y: 20 } });
await page.waitForTimeout(500);
r5.stayed = where() === before;
await shot("r-5-feed-card");
await pop.getByRole("link", { name: "Open" }).click();
await page.waitForURL("**/" + handleOf(ORIG), { timeout: 10000 }).catch(() => {});
r5.opened = where() === "/" + handleOf(ORIG);
check(
  "R-5. A remixed feed card has only the remix button on its band's right; tapping it and its card shows \"Remixed from …\" without opening the Stack; Open goes to the original",
  r5.band.buttons.join("|") === "Remixed. See the original" && r5.band.right <= 12 && r5.text.startsWith(`🍜 Remixed from ${TITLE}`) && r5.stayed && r5.opened,
  JSON.stringify(r5),
);

// ── R-10: on a desktop, by keyboard: Tab to a feed card's remix button, Enter opens the card, Escape closes it with
// focus back on the button; neither key opens the remixed Stack underneath. ──
const r10 = {};
{
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await ctx.storageState() });
  const pd = await desk.newPage();
  pd.on("pageerror", (e) => errors.push(e.message));
  await pd.goto(APP + "/");
  const dc = pd.locator("article").filter({ has: pd.getByText(`Cam remix ${RUN}`, { exact: true }) }).first();
  await dc.waitFor({ timeout: 15000 });
  await dc.scrollIntoViewIfNeeded();
  await pd.waitForTimeout(500);
  const focused = () => pd.evaluate(() => (document.activeElement?.hasAttribute("data-remix-mark") ? "remix" : document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName));
  // From the card's band (its own link to the Stack), Tab: the creator's pill, then the remix button.
  await dc.locator("[data-card-band]").focus();
  const stops = [];
  for (let i = 0; i < 4 && (await focused()) !== "remix"; i++) {
    await pd.keyboard.press("Tab");
    stops.push(await focused());
  }
  r10.tabbed = stops;
  const at = new URL(pd.url()).pathname;
  await pd.keyboard.press("Enter");
  r10.opened = await pd.locator("[data-remix-card]").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  r10.expanded = await dc.locator("[data-remix-mark]").getAttribute("aria-expanded");
  r10.focusOpen = await focused();
  await pd.waitForTimeout(400);
  r10.stayedEnter = new URL(pd.url()).pathname === at;
  if (SHOTS) await pd.screenshot({ path: `${SHOTS}/r-10-desktop.png` });
  await pd.keyboard.press("Escape");
  await pd.waitForTimeout(400);
  r10.closed = (await pd.locator("[data-remix-card]").count()) === 0;
  r10.focusAfter = await focused();
  r10.expandedAfter = await dc.locator("[data-remix-mark]").getAttribute("aria-expanded");
  r10.stayedEscape = new URL(pd.url()).pathname === at;
  // Again, with focus inside the card (Tab from the button reaches its Open): Escape closes it, focus back on the button.
  await pd.keyboard.press("Enter");
  await pd.locator("[data-remix-card]").waitFor({ timeout: 5000 });
  await pd.locator("[data-remix-card] a").first().waitFor({ timeout: 5000 });
  await pd.locator("[data-remix-card] a").first().focus();
  r10.inCard = await pd.evaluate(() => !!document.activeElement?.closest("[data-remix-card]"));
  await pd.keyboard.press("Escape");
  await pd.waitForTimeout(400);
  r10.closedFromCard = (await pd.locator("[data-remix-card]").count()) === 0;
  r10.focusFromCard = await focused();
  r10.stayedCard = new URL(pd.url()).pathname === at;
  await desk.close();
}
check(
  "R-10. On a desktop, by keyboard: Tab reaches a feed card's remix button, Enter opens the \"Remixed from\" card, Escape closes it with focus still on the button (also from inside the card); the remixed Stack doesn't open",
  r10.tabbed.at(-1) === "remix" && r10.opened && r10.expanded === "true" && r10.focusOpen === "remix" && r10.stayedEnter && r10.closed && r10.focusAfter === "remix" && r10.expandedAfter === "false" && r10.stayedEscape &&
    r10.inCard && r10.closedFromCard && r10.focusFromCard === "remix" && r10.stayedCard,
  JSON.stringify(r10),
);

// ── R-7: the original made private → no longer available; deleted → no button. ──
const r7 = {};
psql(`update public.stacks set visibility = 'private' where id = '${ORIG}'`, false);
await page.goto(APP + "/" + handleOf(CAMREMIX));
await page.getByRole("heading", { level: 1, name: `Cam remix ${RUN}` }).waitFor();
await mark.click();
await pop.waitFor();
await page.getByText("The original is no longer available.").waitFor({ timeout: 5000 }).catch(() => {});
r7.text = (await pop.innerText()).replace(/\s+/g, " ").trim();
r7.open = await pop.getByRole("link", { name: "Open" }).count();
await shot("r-7-private");
psql(`delete from public.stacks where id = '${ORIG}'`, false);
await page.reload();
await page.getByRole("heading", { level: 1, name: `Cam remix ${RUN}` }).waitFor();
await page.waitForTimeout(600);
r7.deleted = await mark.count();
check("R-7. Original private → \"The original is no longer available.\" with no Open; original deleted → no remix button", r7.text === "The original is no longer available." && r7.open === 0 && r7.deleted === 0, JSON.stringify(r7));

// ── R-8: signed out, the repost button asks to sign in first. ──
const r8 = {};
await pageB.goto(APP + "/" + handleOf(CLOSED));
await pageB.getByRole("heading", { level: 1, name: `Closed ${RUN}` }).waitFor();
// Signed out, a Stack's address is its link page (Dec 8), whose ↻ asks to sign in.
await pageB.getByRole("button", { name: /^Repost/ }).first().click();
r8.asked = await pageB.getByText("Sign in or create a free account to like, save and repost Stacks.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
r8.sheet = await pageB.getByRole("dialog", { name: "Repost or remix" }).count();
check("R-8. Signed out, the repost button (the link page's ↻) asks to sign in before Repost or Remix", r8.asked && r8.sheet === 0, JSON.stringify(r8));

check("R-0. No page errors", errors.length === 0, errors.join(" | "));
await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
