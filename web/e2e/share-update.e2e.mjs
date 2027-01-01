// Create flow v4, V9: Share update is retired. No "Updated: note" banner or Share update copy on any reachable screen,
// and edits never move a Stack: For you, Following (with a repost) and the profile (manual order, featured first) keep
// their order after a content edit and a settings-only edit made in the app, and an older app's Save & share.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (v9.<run>.*@stack.test) and their
// Stacks, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/share-update.e2e.mjs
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

async function signUp(page, tag) {
  const email = `v9.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`V9 ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`v${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const page = await ctxA.newPage(); // A, the author
const uidA = await signUp(page, "a");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B follows A and C
const uidB = await signUp(pageB, "b");
const ctxC = await browser.newContext(phone);
const uidC = await signUp(await ctxC.newPage(), "c");
await ctxC.close();
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const clean = (s) => s.replace(/\s+/g, " ").trim();
const OLD_COPY = /Updated:|Old note|Share update|share an update|update note|once every 7 days|Save & share/i;

// A's three Stacks. Alpha was published 3 days ago, Charlie 2 days ago. Bravo was published 10 days ago and shared as
// an update yesterday with a note, before the feature was retired. C reposted Alpha a day and a half ago. A's profile
// was ordered by hand (Charlie, then Alpha; Bravo has no position) and features Alpha: history that P5a's profile order
// (pins, then first-published date) no longer reads.
const T = { a: `V9 alpha ${RUN}`, b: `V9 bravo ${RUN}`, c: `V9 charlie ${RUN}` };
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const make = (title, published) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color, published_at)
     values ('${uidA}', '${title}', '[{"label":null,"lines":[${["First", "Second"].map(line).join(",")}]}]', 'published', 'public', 2, '🍜', '#f6c45d', now() - interval '${published}') returning id`,
    false,
  ).split("\n")[0];
const id = { a: make(T.a, "3 days"), b: make(T.b, "10 days"), c: make(T.c, "2 days") };
psql(
  `update public.stacks set updated_at = published_at where id in ('${id.a}', '${id.b}', '${id.c}');
   update public.stacks set shared_at = now() - interval '1 day', update_note = 'Old note' where id = '${id.b}';
   update public.stacks set profile_position = 1 where id = '${id.c}';
   update public.stacks set profile_position = 2 where id = '${id.a}';
   update public.profiles set pinned_stack_id = '${id.a}' where id = '${uidA}';
   insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uidA}'), ('${uidB}', '${uidC}');
   insert into public.reposts (user_id, stack_id, created_at) values ('${uidC}', '${id.a}', now() - interval '36 hours');`,
  false,
);

/** The three titles in the order they appear on the page (missing ones are left out). */
async function orderOn(pg) {
  const text = await pg.locator("main").first().innerText().catch(() => pg.locator("body").innerText());
  return Object.entries(T)
    .map(([k, t]) => [k, text.indexOf(t)])
    .filter(([, i]) => i >= 0)
    .sort((x, y) => x[1] - y[1])
    .map(([k]) => k)
    .join("");
}
async function waitForAll(pg) {
  for (let i = 0; i < 40 && (await orderOn(pg)).length < 3; i++) await pg.waitForTimeout(250);
}
async function forYou(pg) {
  await pg.goto(APP + "/");
  await waitForAll(pg);
  return orderOn(pg);
}
async function following(pg) {
  await pg.goto(APP + "/");
  await pg.getByRole("tablist", { name: "Feed" }).getByRole("tab", { name: "Following" }).click();
  await pg.getByText("V9 C reposted").first().waitFor({ timeout: 15000 });
  await waitForAll(pg);
  // Which card carries the repost line: Alpha's.
  const reposted = await pg.locator("div").filter({ has: pg.getByText("V9 C reposted") }).filter({ has: pg.getByText(T.a, { exact: true }) }).count();
  return `${await orderOn(pg)}${reposted ? " (alpha reposted)" : ""}`;
}
async function profile(pg) {
  await pg.goto(APP + `/${handleA}`);
  await waitForAll(pg);
  return orderOn(pg);
}
async function ownProfile() {
  await page.goto(APP + "/profile");
  await waitForAll(page);
  return orderOn(page);
}
const orders = async () => ({ forYou: await forYou(pageB), following: await following(pageB), profile: await profile(pageB), ownProfile: await ownProfile() });

// V9-1: no banner or note for Bravo (shared yesterday, with a note) on its Stack page, its For you and Following
// cards, or its Explore search result; its date label still reads from its content.
{
  const seen = {};
  await pageB.goto(APP + `/s/${id.b}`);
  await pageB.getByText(T.b, { exact: true }).first().waitFor();
  const stackPage = clean(await pageB.locator("body").innerText());
  seen.stackPage = OLD_COPY.test(stackPage);
  // The plain Stack page hides its date line (pmMeta), so read the label from the DOM rather than the visible text.
  const dateLine = clean(await pageB.locator("[class*=pmMeta]").first().textContent().catch(() => ""));
  const published = /Published [A-Z][a-z]{2} \d+/.test(dateLine) && !/Updated [A-Z][a-z]{2} \d+/.test(dateLine);
  await shot(pageB, "v9-1-stack-page");
  const card = (title) => pageB.locator("article").filter({ has: pageB.getByText(title, { exact: true }) }).first();
  await pageB.goto(APP + "/");
  await card(T.b).waitFor({ timeout: 15000 });
  seen.forYou = OLD_COPY.test(clean(await card(T.b).innerText()));
  await shot(pageB, "v9-1-for-you");
  await following(pageB);
  seen.following = OLD_COPY.test(clean(await card(T.b).innerText()));
  await pageB.goto(APP + `/explore?q=${encodeURIComponent(`bravo ${RUN}`)}`);
  await card(T.b).waitFor({ timeout: 15000 });
  seen.explore = OLD_COPY.test(clean(await card(T.b).innerText()));
  check(
    "V9-1. A Stack shared as an update yesterday, with a note, shows no Updated: banner or note on its Stack page, its For you and Following cards, or its Explore search result; its date still says Published",
    !Object.values(seen).some(Boolean) && published,
    JSON.stringify({ oldCopySeen: seen, published }),
  );
}

// The orders before any edit (as B).
const before = await orders();
check(
  "V9-4a. Before the edits: For you is Bravo, Charlie, Alpha by the stored history (Bravo's old share is yesterday, so it leads), Following has C's repost of Alpha, A's profile (B's view and A's own) is newest first by first-published date, Charlie, Alpha, Bravo: the old manual order and featured Stack no longer count (P5a; no pins here)",
  before.forYou === "bca" && before.following === "bac (alpha reposted)" && before.profile === "cab" && before.ownProfile === "cab",
  JSON.stringify(before),
);

/** Opens the editor for the Stack, from its page's ⋯ menu. */
async function editFromStack(sid) {
  await page.goto(APP + `/s/${sid}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByLabel("Title", { exact: true }).waitFor();
}
const toFinalize = async () => {
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.locator("[data-finalize]").waitFor();
};
const publish = () => page.getByRole("button", { name: "Publish", exact: true }).click();
const live = () => page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const tab = (k) => page.locator(`[data-fz-tab=${k}]`);

// V9-2: no Share update, note or cooldown copy in the editor's Finalize (editing), the Stack page and its ⋯ menu,
// or Manage stacks.
const shown = {};
// 1. A content edit to Alpha, in the app.
await editFromStack(id.a);
await page.getByLabel("Description").fill("New words.");
await page.waitForTimeout(1600);
await toFinalize();
shown.finalize = clean(await page.locator("body").innerText());
await publish();
const liveA = await live();
// 2. A settings-only edit to Charlie (its theme), in the app.
await editFromStack(id.c);
await toFinalize();
if ((await tab("theme").getAttribute("aria-expanded")) !== "true") await tab("theme").click();
await page.waitForTimeout(350);
await page.getByRole("radio", { name: "Art & Design emoji" }).click();
await page.keyboard.press("Escape");
await publish();
const liveC = await live();
// 3. An older app's Save & share on Bravo, with a note (as A, straight to the database: it's what that app sends).
const secsB = sql(`select sections from public.stacks where id = '${id.b}'`).replace(/'/g, "''");
execFileSync("psql", ["-X", "-At", "-q", "-v", "ON_ERROR_STOP=1", DB], {
  encoding: "utf8",
  input: `begin;\nset local role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"${uidA}","role":"authenticated"}', true) \\g /dev/null\nselect public.apply_stack_edit('${id.b}', '${T.b}', 'Shared again', '${secsB}'::jsonb, true, 'New note') \\g /dev/null\ncommit;\n`,
});
await page.goto(APP + `/s/${id.a}`);
await page.getByText(T.a, { exact: true }).first().waitFor();
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.waitForTimeout(300);
shown.stackPageAndMenu = clean(await page.locator("body").innerText());
// The date line is hidden in the plain look: read its label from the DOM.
const alphaUpdated = /Updated [A-Z][a-z]{2} \d+/.test(clean(await page.locator("[class*=pmMeta]").first().textContent().catch(() => "")));
await page.keyboard.press("Escape");
// Your profile, in place of Manage stacks (retired in P10).
await page.goto(APP + "/profile");
await page.getByText(T.a, { exact: true }).first().waitFor({ timeout: 15000 });
shown.profile = clean(await page.locator("body").innerText());
const copy = Object.fromEntries(Object.entries(shown).map(([k, v]) => [k, (v.match(OLD_COPY) || [""])[0]]));
check(
  "V9-2. No Share update, update note, cooldown or Updated: copy in Finalize while editing, on the Stack page and its ⋯ menu, or on your profile; the content edit's Stack page says Updated",
  Object.values(copy).every((v) => !v) && alphaUpdated,
  JSON.stringify({ copy, alphaUpdated }),
);

// V9-4: after the three edits, every order is the same, and the stored history is untouched.
const after = await orders();
const stored = sql(
  `select string_agg(coalesce(shared_at::text, '-') || ':' || update_note || ':' || coalesce(profile_position::text, '-'), ' ' order by title) from public.stacks where id in ('${id.a}', '${id.b}', '${id.c}')`,
);
const edited = sql(`select description from public.stacks where id = '${id.a}'`) === "New words." && sql(`select theme_emoji from public.stacks where id = '${id.c}'`) === "🎨" &&
  sql(`select description from public.stacks where id = '${id.b}'`) === "Shared again";
check(
  "V9-4. After a content edit and a settings-only edit in the app and an older app's Save & share with a note, For you, Following (with the repost) and A's profile (pins first, then by first-published date; P5a) keep their order, and no share date, note or profile position changed",
  liveA && liveC && edited && after.forYou === before.forYou && after.following === before.following && after.profile === before.profile && after.ownProfile === before.ownProfile &&
    stored.split(" ").filter((s) => s.startsWith("-::")).length === 2 && stored.includes(":Old note:") && !stored.includes("New note"),
  JSON.stringify({ liveA, liveC, edited, before, after, stored }),
);
await shot(pageB, "v9-4-profile");

await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
