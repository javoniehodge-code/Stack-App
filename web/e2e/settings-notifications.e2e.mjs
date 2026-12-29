// Settings › Notifications (settings PR 3, Dec 28; badge switches Dec 29): the row has no clock and opens the page;
// every type on with nothing saved, no push and no News; each change saves at once and only that setting; a failed save goes back; quick changes to one
// setting with a slow first reply still leave the database on the last choice; only you can read or write your row; a switched-off type doesn't add to the Inbox badge but stays in the list.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the account it creates (notif.<run>@stack.test) and removes it.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/settings-notifications.e2e.mjs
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
const ANON = env("ANON_KEY");
for (const u of [APP, API, MAIL]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (!(await fetch(`${MAIL}/api/v1/info`).then((r) => r.ok).catch(() => false))) refuse("MAILPIT_URL isn't a Mailpit inbox");
console.log(`target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`);

const email = `notif.${RUN}@stack.test`;
const cleanup = () => {
  psql(`delete from auth.users where email = '${email}'`, false);
  console.log("cleaned up the account created by this run");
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

async function latestCode(after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(APP + "/profile");
await page.getByRole("button", { name: "Sign in / Create account" }).click();
await page.getByRole("button", { name: "Continue with email" }).click();
await page.getByRole("button", { name: "Create account", exact: true }).click();
await page.getByLabel("Email address").fill(email);
const after = Date.now() - 1000;
await page.getByRole("button", { name: "Send code" }).click();
await page.getByLabel("6-digit code").fill(await latestCode(after));
await page.getByLabel("New password", { exact: true }).fill("test-password-1");
await page.getByRole("button", { name: "Continue", exact: true }).click();
await page.getByRole("heading", { name: "Make it yours" }).waitFor();
await page.getByLabel("Display name").fill("Notif Test");
await page.getByLabel("Username").fill(`n${RUN}`.slice(0, 30));
await page.getByText("✓ Available").waitFor();
await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
await page.getByRole("button", { name: "Create account", exact: true }).click();
await page.getByRole("dialog").waitFor({ state: "detached" });
const uid = sql(`select id from auth.users where email = '${email}'`);
const row = (cols) => sql(`select ${cols} from public.notification_settings where user_id = '${uid}'`);

const pane = page.locator('[class*="pane"]');
const switches = () => pane.locator('[role="switch"]').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}:${e.getAttribute("aria-checked")}`));
const ready = async () => {
  await pane.getByText("Comments", { exact: true }).waitFor();
  await page.waitForTimeout(300);
};

// N-1: the row has no "not built yet" clock any more (Dec 29: the switches work) and opens the page.
{
  await page.goto(APP + "/settings");
  await page.getByRole("button", { name: "Log out" }).waitFor();
  const link = page.getByRole("link", { name: /Notifications/ });
  const clock = await link.locator('[title="Not built yet"]').count();
  await link.click();
  await page.waitForURL(/\/settings\/notifications/);
  await ready();
  check("N-1. The Notifications row has no clock and opens its page", clock === 0, `clock ${clock}`);
}

// N-2: nothing saved yet: every type on; no push (web app) and News from Tundra hidden (Javonie, Dec 29).
{
  const st = await switches();
  const want = ["Comments:true", "New followers:true", "Remixes:true", "Likes:true", "Saves:true", "Reposts:true"];
  const gone = await pane.getByText(/Activity emails|Push|News from Tundra/).count();
  check("N-2. With nothing saved: all 6 types on; no Push, News from Tundra or Activity emails", JSON.stringify(st) === JSON.stringify(want) && gone === 0 && row("count(*)") === "0", JSON.stringify({ st, gone }));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/notifications-390.png`, fullPage: true });
}

// N-3: each change saves at once, only that setting, and survives a reload.
{
  await pane.getByRole("switch", { name: "Saves" }).click();
  await page.waitForTimeout(700);
  const r1 = row("saves||','||comments||','||reposts");
  await pane.getByRole("switch", { name: "Saves" }).click();
  await page.waitForTimeout(700);
  const r2 = row("saves");
  await page.reload();
  await ready();
  const saves = await pane.getByRole("switch", { name: "Saves" }).getAttribute("aria-checked");
  check("N-3. Each change saves at once (only that setting) and is still there after a reload", r1 === "false,true,true" && r2 === "true" && saves === "true", JSON.stringify({ r1, r2, saves }));
}

// N-4: a failed save puts the switch back and says so.
{
  await page.route("**/rest/v1/notification_settings*", (r) => (r.request().method() === "GET" ? r.fallback() : r.abort()));
  await pane.getByRole("switch", { name: "Likes" }).click();
  const toast = await page.getByText("Couldn't save. Try again.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(300);
  const back = await pane.getByRole("switch", { name: "Likes" }).getAttribute("aria-checked");
  await page.unroute("**/rest/v1/notification_settings*");
  check("N-4. A failed save puts the switch back and says Couldn't save", toast && back === "true" && row("likes") === "t", JSON.stringify({ toast, back }));
}

// N-5: quick changes to one setting while the first save is slow (Javonie's review): saves for one setting go one at a
// time and send the latest choice, so the database ends on what the screen shows.
{
  let n = 0;
  const sent = [];
  await page.route("**/rest/v1/notification_settings*", async (r) => {
    if (r.request().method() === "GET") return r.fallback();
    const i = ++n;
    sent.push(JSON.parse(r.request().postData() || "{}").reposts);
    if (i === 1) await new Promise((res) => setTimeout(res, 1500));
    await r.fallback();
  });
  // On → off (slow) → on → off → on: the first save (off) must not land last.
  for (let i = 0; i < 4; i++) await pane.getByRole("switch", { name: "Reposts" }).click();
  await page.waitForTimeout(3000);
  await page.unroute("**/rest/v1/notification_settings*");
  const db = row("reposts");
  const shown = await pane.getByRole("switch", { name: "Reposts" }).getAttribute("aria-checked");
  check("N-5. Quick changes to one setting with a slow first reply: the database ends on the last choice (on), as shown", sent[0] === false && db === "t" && shown === "true", JSON.stringify({ db, shown, sent }));
}

const tokens = JSON.parse(Buffer.from(((await ctx.cookies()).find((c) => c.name.endsWith("-auth-token"))?.value || "").replace(/^base64-/, ""), "base64url").toString() || "{}");
const badge = async () =>
  (await fetch(`${API}/rest/v1/rpc/inbox_badge_count`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" }, body: "{}" })).json();

// N-6: only you can read or write your row.
{
  const signedOut = await fetch(`${API}/rest/v1/notification_settings?user_id=eq.${uid}`, { headers: { apikey: ANON } });
  const other = sql(`select id from public.profiles where id <> '${uid}' limit 1`);
  const forge = await fetch(`${API}/rest/v1/notification_settings`, {
    method: "POST",
    headers: { apikey: ANON, authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
    body: JSON.stringify({ user_id: other, saves: true }),
  });
  const otherRow = sql(`select count(*) from public.notification_settings where user_id = '${other}' and saves`);
  check("N-6. Signed out can't read anyone's settings, and you can't write someone else's", signedOut.status >= 400 && forge.status >= 400 && otherRow === "0", JSON.stringify({ signedOut: signedOut.status, forge: forge.status }));
}

// N-8: with New followers off, new followers stay in the Inbox list but don't add to the badge; replies follow
// Comments. Other types still count.
{
  const other = sql(`select id from public.profiles where id <> '${uid}' limit 1`);
  const stack = sql(`select id from public.stacks limit 1`);
  psql(`insert into public.notifications (recipient_id, actor_id, type) values ('${uid}', '${other}', 'follow')`, false);
  psql(`insert into public.notifications (recipient_id, actor_id, type, stack_id) values ('${uid}', '${other}', 'reply', '${stack}'), ('${uid}', '${other}', 'like', '${stack}')`, false);
  await page.reload();
  await ready();
  const inboxLabel = () => page.locator('[aria-label^="Inbox"]').first().getAttribute("aria-label");
  const before = await badge();
  const shownBefore = await inboxLabel();
  await pane.getByRole("switch", { name: "New followers" }).click();
  await pane.getByRole("switch", { name: "Comments" }).click();
  await page.waitForTimeout(800);
  const offBoth = await badge();
  const shownOff = await inboxLabel(); // no reload or focus: the save itself refreshes the badge (Javonie's review)
  const listed = sql(`select count(*) from public.notifications where recipient_id = '${uid}' and read_at is null`);
  await pane.getByRole("switch", { name: "New followers" }).click();
  await page.waitForTimeout(800);
  const followsBack = await badge();
  const shownBack = await inboxLabel();
  check(
    "N-8. A switched-off type leaves the badge at once but stays unread in the Inbox; replies follow Comments",
    before === 3 && offBoth === 1 && listed === "3" && followsBack === 2 && shownBefore === "Inbox, 3 unread" && shownOff === "Inbox, 1 unread" && shownBack === "Inbox, 2 unread",
    JSON.stringify({ before, offBoth, listed, followsBack, shownBefore, shownOff, shownBack }),
  );
}

// N-7: Back returns to Settings; signed out, the page asks to sign in.
{
  await page.getByRole("button", { name: "Back" }).first().click();
  await page.waitForURL((u) => u.pathname === "/settings", { timeout: 10000 }).catch(() => {});
  const backOk = new URL(page.url()).pathname === "/settings";
  const out = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await out.newPage();
  await p2.goto(APP + "/settings/notifications");
  const gate = await p2.getByText("Sign in to change your settings").first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  await out.close();
  check("N-7. Back returns to Settings; signed out, Notifications asks to sign in", backOk && gate, JSON.stringify({ backOk, gate }));
}

await browser.close();
cleanup();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
