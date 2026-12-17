// Profile v2, P10 (docs/profile-v2-plan.md, MS-1 to MS-4): Manage stacks retired. No link leads to it; an old
// /settings/stacks link opens the matching profile list in its place; an edit's Exit returns to the Stack page (or
// Profile › Drafts) and never to Manage stacks; a new Stack shows right after the pins, an edited one keeps its place.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (retire.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-retire.e2e.mjs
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
if (sql("select to_regprocedure('public.delete_stacks(uuid[],text,uuid)') is not null") !== "t") refuse("the bulk_delete migration isn't applied");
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
  const email = `retire.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Retire ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`r${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);




const where = (pg = page) => new URL(pg.url()).pathname + new URL(pg.url()).search;
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const addStack = (n, days) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', '${n} ${RUN}', '[{"label":null,"lines":[${line(n + " pick")}]}]', 'published', 'public', 1, now() - interval '${days} days') returning id`,
    false,
  ).split("\n")[0];
// A pinned Stack (oldest), then Old 1 (newer) and Old 2 (newest of these).
const pinned = addStack("Pinned", 30), old1 = addStack("Old 1", 20), old2 = addStack("Old 2", 10);
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${pinned}', 1)`, false);
const titles = (pg = page) => pg.locator("[data-tile-id]").evaluateAll((els) => els.map((el) => el.querySelector("[class*=gridTitle]")?.textContent?.trim()));
const strip = (arr) => arr.map((t) => t?.replace(` ${RUN}`, ""));

// MS-1: nothing links to Manage stacks.
const ms1 = {};
for (const path of ["/", "/profile", "/profile?tab=drafts", "/settings", "/settings/account"]) {
  await page.goto(APP + path);
  await page.waitForTimeout(1200);
  ms1[path] = { links: await page.locator('a[href^="/settings/stacks"]').count(), words: await page.getByText(/Manage stack/i).count() };
}
await page.goto(APP + "/profile");
await page.getByRole("button", { name: "Profile menu" }).click();
await page.waitForTimeout(400);
ms1.menu = { links: await page.locator('a[href^="/settings/stacks"]').count(), words: await page.getByText(/Manage stack/i).count() };
await page.keyboard.press("Escape");
check("MS-1. No Manage stacks row or link anywhere: the feed, Profile (Stacks, Drafts, ⋯), Settings and Account", Object.values(ms1).every((x) => x.links === 0 && x.words === 0), JSON.stringify(ms1));

// MS-2: old links open the matching profile list in their place; signed out, the profile's sign-in.
const ms2 = {};
const cases = [["", "/profile"], ["?filter=all", "/profile"], ["?filter=public", "/profile"], ["?filter=private", "/profile?list=private"], ["?filter=unlisted", "/profile?list=private"], ["?filter=drafts", "/profile?tab=drafts"]];
for (const [q, want] of cases) {
  await page.goto(APP + "/settings");
  await page.waitForTimeout(400);
  await page.goto(APP + "/settings/stacks" + q);
  await page.getByRole("tablist", { name: "Profile" }).waitFor({ timeout: 10000 });
  const at = where();
  const selected = await page.getByRole("tab", { selected: true }).innerText();
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await page.waitForTimeout(800);
  ms2[q || "(none)"] = { at, selected: selected.replace(/\s+/g, " ").trim(), backTo: where() };
}
{
  const ctxS = await browser.newContext(phone);
  const s = await ctxS.newPage();
  await s.goto(APP + "/settings/stacks?filter=drafts");
  await s.waitForTimeout(1500);
  ms2.signedOut = { at: new URL(s.url()).pathname, signIn: await s.getByRole("button", { name: "Sign in / Create account" }).first().isVisible().catch(() => false) };
  await ctxS.close();
}
check(
  "MS-2. Old /settings/stacks links open Profile in their place (Back returns to the page before, never the old address): Stacks for none, all and public; Private & Invite Only for private and unlisted; Drafts for drafts; signed out, the profile's sign-in",
  cases.every(([q, want]) => {
    const x = ms2[q || "(none)"];
    const tab = want.includes("tab=drafts") ? /^Drafts/ : want.includes("list=private") ? /Private/ : /^Stacks/;
    return x.at === want && tab.test(x.selected) && x.backTo === "/settings";
  }) && ms2.signedOut.at === "/profile" && ms2.signedOut.signIn,
  JSON.stringify(ms2),
);

// MS-3: an edit opened from the Stack page returns there; opened directly, to the Stack page or Profile › Drafts.
const ms3 = {};
const editFromStack = async (id) => {
  await page.goto(APP + "/profile");
  await page.goto(APP + `/s/${id}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByLabel("Title", { exact: true }).waitFor();
  await page.waitForTimeout(500);
};
await page.goto(APP + `/s/${old1}`);
const stackAddr = new URL(page.url()).pathname;
await editFromStack(old1);
await page.getByRole("button", { name: "Exit" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/create"), { timeout: 10000 });
ms3.unchanged = where();
await editFromStack(old1);
await page.getByLabel("Title", { exact: true }).fill(`Old 1 ${RUN} edited`);
await page.waitForTimeout(1600);
await page.getByRole("button", { name: "Exit" }).click();
ms3.toast = await page.getByText("Changes saved as a draft").waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
await page.waitForURL((u) => !u.pathname.startsWith("/create"), { timeout: 10000 });
ms3.changed = where();
await page.goBack({ waitUntil: "commit" }).catch(() => {});
await page.getByRole("tablist", { name: "Profile" }).waitFor({ timeout: 10000 });
await page.getByRole("tab", { name: /^Drafts/ }).click();
ms3.inDrafts = await page.locator("[data-tile-id]", { hasText: `Old 1 ${RUN} edited` }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
// After a reload in the editor, unchanged Exit still goes back to the Stack page.
await editFromStack(old2);
await page.reload();
await page.getByLabel("Title", { exact: true }).waitFor();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Exit" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/create"), { timeout: 10000 });
ms3.afterReload = where();
// Exit's own navigation finished (the Stack page is up) before opening another address over it.
await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 10000 }).catch(() => {});
await page.waitForTimeout(400);
// /s/{id} forwards to the readable address; a first load cut short by that forward is tried once more.
await page.goto(APP + `/s/${old2}`).catch(async (e) => {
  if (!/ERR_ABORTED/.test(String(e))) throw e;
  await page.goto(APP + `/s/${old2}`);
});
await page.waitForURL((u) => !u.pathname.startsWith("/s/"), { timeout: 10000 });
const old2Addr = new URL(page.url()).pathname;
// Opened directly in a new tab (nothing behind it).
for (const change of [false, true]) {
  const t = await ctx.newPage();
  await t.goto(APP + `/create?edit=${old2}`);
  await t.getByLabel("Title", { exact: true }).waitFor();
  await t.waitForTimeout(600);
  if (change) {
    await t.getByLabel("Title", { exact: true }).fill(`Old 2 ${RUN} edited`);
    await t.waitForTimeout(1600);
  }
  await t.getByRole("button", { name: "Exit" }).click();
  await t.waitForURL((u) => !u.pathname.startsWith("/create"), { timeout: 10000 }).catch(() => {});
  await t.waitForTimeout(800);
  ms3[change ? "directChanged" : "directUnchanged"] = where(t);
  await t.close();
}
check(
  "MS-3. An edit from the Stack page: unchanged Exit returns to the Stack page; changed: Changes saved as a draft, back on the Stack page, and Profile › Drafts shows it after Back; after a reload unchanged Exit still returns; opened directly: unchanged to the Stack's page, changed to Profile › Drafts",
  ms3.unchanged === stackAddr && ms3.toast && ms3.changed === stackAddr && ms3.inDrafts && ms3.afterReload === old2Addr && ms3.directUnchanged === old2Addr && ms3.directChanged === "/profile?tab=drafts",
  JSON.stringify({ stackAddr, old2Addr, ...ms3 }),
);
psql(`delete from public.drafts where owner_id = '${uid}'`, false);

// MS-4: a new Stack shows right after the pins; an edited one keeps its place.
const ms4 = {};
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
ms4.before = strip(await titles());
await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(`Fresh ${RUN}`);
await openPick(page);
await page.getByRole("textbox", { name: "Item heading" }).first().click();
await page.keyboard.type("Fresh pick");
// Finalize steps aside while a pick is being written: Done first.
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
const city = page.getByLabel("City");
if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await page.getByRole("radio", { name: "No" }).click().catch(() => {});
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForURL("**/profile", { timeout: 10000 });
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(800);
ms4.afterNew = strip(await titles());
await page.goto(APP + `/create?edit=${old1}`);
await page.getByLabel("Title", { exact: true }).fill(`Old 1 ${RUN} renamed`);
await page.getByLabel("Title", { exact: true }).blur();
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForURL("**/profile", { timeout: 10000 });
await page.waitForTimeout(800);
ms4.afterEdit = strip(await titles());
check(
  "MS-4. Done after publishing a new Stack opens Profile with it right after the pinned Stack; publishing an edit keeps that Stack's place",
  JSON.stringify(ms4.before) === JSON.stringify(["Pinned", "Old 2", "Old 1"]) &&
    JSON.stringify(ms4.afterNew) === JSON.stringify(["Pinned", "Fresh", "Old 2", "Old 1"]) &&
    JSON.stringify(ms4.afterEdit) === JSON.stringify(["Pinned", "Fresh", "Old 2", "Old 1 renamed"]),
  JSON.stringify(ms4),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
