// Settings pack (Dec 28): your profile's ⋯ opens Settings; Settings' rows and pages, the remix switch, Log out; the
// follower counts switch in Edit profile; Share profile as its own button; and the visitor's ⋯ (P9: Share profile and
// Block). Replaces the Profile v2 P1a ⋯ menu checks.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (menu.<run>.*@stack.test) and their
// Stacks and blocks, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN EXISTING_EMAIL [SHOTS=<dir>]  node web/e2e/profile-menu.e2e.mjs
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
  const email = `menu.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Menu ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`m${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage(); // A, the owner
const uid = await signUp(page, "a");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, a visitor A blocks
const uidB = await signUp(pageB, "b");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const handleB = sql(`select handle from public.profiles where id = '${uidB}'`);
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const clean = (s) => s.replace(/\s+/g, " ").trim();
const settle = () => page.waitForTimeout(400);
// Your profile's ⋯: a link to Settings (settings pack, Dec 28).
const more = () => page.locator("main").getByRole("link", { name: "Settings" });
const logOutButton = () => page.getByRole("button", { name: "Log out" });
const openSettings = async () => {
  await page.goto(APP + "/settings");
  await logOutButton().waitFor();
  await settle();
};

// A's Stacks: 2 Public, 1 Invite Only, 1 Private; A has blocked one account.
const line = `{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}`;
for (const [t, v] of [["Pub one", "public"], ["Pub two", "public"], ["Link only", "unlisted"], ["Just me", "private"]])
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${uid}', '${t} ${RUN}', '[{"label":null,"lines":[${line}]}]', 'published', '${v}', 1, '🍜', '#f6c45d')`,
    false,
  );
psql(`insert into public.blocks (blocker_id, blocked_id) values ('${uid}', '${uidB}')`, false);
// A shows their counts (on by default since Dec 29), so the share card and header counts below can be checked.
psql(`update public.profiles set show_follow_counts = true where id = '${uid}'`, false);
await page.goto(APP + "/profile");
await more().waitFor();

// S-1: your profile's ⋯ opens Settings; Back comes back to Profile. Share profile is the round button beside it.
{
  const share = await page.locator("main").getByRole("button", { name: "Share profile" }).count();
  await more().click();
  await page.waitForURL((u) => u.pathname === "/settings", { timeout: 10000 });
  await logOutButton().waitFor();
  const at = new URL(page.url()).pathname;
  await shot("s-1-settings");
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/profile", { timeout: 10000 }).catch(() => {});
  check("S-1. Your profile's ⋯ opens Settings (no menu) and Back returns to Profile; Share profile is its own button", at === "/settings" && new URL(page.url()).pathname === "/profile" && share === 1, JSON.stringify({ at, back: page.url(), share }));
}

// S-2: Settings' sections and rows (settings pack), for an account that isn't an admin.
{
  await openSettings();
  const text = clean(await page.locator("main").innerText());
  // Each clock reads "Not built yet" too; the key at the bottom is the last one.
  const expected = "Settings ACCOUNT Account and sign-in Notifications PRIVACY Allow others to remix your Stacks Blocked accounts APPEARANCE System Light Dark SUPPORT Help center Terms and privacy policy Log out Not built yet";
  const settingsList = text.slice(0, text.lastIndexOf("Not built yet") + "Not built yet".length).replace(/(?: Not built yet)+(?= [A-Z])/g, "").replace(/(?: Not built yet)+$/, " Not built yet");
  const remixOn = (await page.getByRole("switch", { name: /remix/ }).getAttribute("aria-checked")) === "true";
  check(
    "S-2. Settings lists ACCOUNT (Account and sign-in, Notifications), PRIVACY (remix switch, on by default; Blocked accounts), APPEARANCE, SUPPORT (Help center, Terms and privacy policy), Log out and the Not built yet key; no Reports inbox or counts switch",
    settingsList.replace(/\s+/g, " ") === expected && remixOn && !/Reports inbox|Team inbox|follower counts/.test(text),
    JSON.stringify({ settingsList, remixOn }),
  );
}

// S-3: each row opens its page; Notifications (clock) doesn't open yet.
{
  const opened = {};
  for (const [row, path, sign] of [
    ["Account and sign-in", "/settings/account", "Account email"],
    ["Blocked accounts", "/settings/blocked", `@${handleB}`],
    ["Help center", "/settings/help", "Still stuck?"],
    ["Terms and privacy policy", "/settings/terms", "Tundra Terms of Service"],
  ]) {
    await openSettings();
    await page.getByRole("link", { name: new RegExp(row) }).first().click();
    await page.waitForURL((u) => u.pathname === path, { timeout: 10000 }).catch(() => {});
    opened[row] = new URL(page.url()).pathname === path && (await page.getByText(sign, { exact: false }).first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false));
  }
  await openSettings();
  const notif = await page.getByRole("button", { name: /Notifications/ }).isDisabled();
  check("S-3. Account and sign-in, Blocked accounts (shows who you blocked), Help center and Terms open their pages; Notifications doesn't open yet", Object.values(opened).every(Boolean) && notif, JSON.stringify({ opened, notif }));
}

// S-4: the remix switch saves at once; a failed save puts it back.
{
  await openSettings();
  const sw = () => page.getByRole("switch", { name: /remix/ });
  await sw().click();
  await page.waitForTimeout(800);
  const off = sql(`select allow_remix from public.profiles where id = '${uid}'`);
  await page.route("**/rest/v1/profiles*", (r) => (r.request().method() === "PATCH" ? r.abort() : r.fallback()));
  await sw().click();
  await page.waitForTimeout(800);
  const reverted = (await sw().getAttribute("aria-checked")) === "false";
  const said = await page.getByText("Couldn't save. Try again.").isVisible().catch(() => false);
  await page.unroute("**/rest/v1/profiles*");
  await sw().click();
  await page.waitForTimeout(800);
  const on = sql(`select allow_remix from public.profiles where id = '${uid}'`);
  check("S-4. Allow others to remix your Stacks saves off and on at once; a failed save puts it back and says Couldn't save", off === "f" && reverted && said && on === "t", JSON.stringify({ off, reverted, said, on }));
}

// S-5: Show stack and follower counts is in Edit profile and saves with Save.
{
  psql(`update public.profiles set show_follow_counts = false where id = '${uid}'`, false);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Edit profile" });
  await sheet.waitFor();
  const sw = sheet.getByRole("switch", { name: /Show stack and follower counts/ });
  const startsOff = (await sw.getAttribute("aria-checked")) === "false";
  await sw.click();
  await page.waitForTimeout(400);
  const notYet = sql(`select show_follow_counts from public.profiles where id = '${uid}'`);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await sheet.waitFor({ state: "detached" });
  await settle();
  const saved = sql(`select show_follow_counts from public.profiles where id = '${uid}'`);
  const shown = /\d+\s*Stacks?\b/.test(await page.locator("main").first().innerText());
  check("S-5. Edit profile has Show stack and follower counts (off here); flipping it saves nothing until Save, then the counts show", startsOff && notYet === "f" && saved === "t" && shown, JSON.stringify({ startsOff, notYet, saved, shown }));
}

// S-6: Share profile (the round button) opens the share card with the Public count.
{
  await page.goto(APP + "/profile");
  await page.locator("main").getByRole("button", { name: "Share profile" }).click();
  const card = page.getByRole("dialog", { name: "Share profile" });
  const ok = await card.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  // The card is drawn as an image, so its counts aren't text; check the image is there.
  const two = ok && (await card.locator("img, canvas").first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
  await page.keyboard.press("Escape");
  check("S-6. Share profile opens the share card with its image", ok && two, JSON.stringify({ ok, image: two }));
}

// Someone else's profile (P9): ⋯ (More options) with Share profile and Block; Share profile opens the share card.
{
  psql(`delete from public.blocks where blocker_id = '${uid}'`, false);
  await page.goto(APP + `/${handleB}`);
  const more = page.getByRole("button", { name: "More options" });
  await more.waitFor({ timeout: 10000 });
  await more.click();
  const menuV = page.getByRole("dialog", { name: "More options" });
  const rows = (await menuV.locator("button").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  await menuV.getByRole("button", { name: /Share profile/ }).click();
  const sheet = page.getByRole("dialog", { name: "Share profile" });
  const ok = (await sheet.waitFor({ timeout: 5000 }).then(() => true).catch(() => false)) && JSON.stringify(rows) === JSON.stringify(["Share profile ›", "Report", "🚫 Block"]) && !(await page.locator("main").getByRole("link", { name: "Settings" }).count());
  check("P1a-V. Someone else's profile has ⋯ (More options) with Share profile, Report and Block, and Share profile opens the share card; no Settings link", ok, JSON.stringify({ ok, rows }));
  await page.keyboard.press("Escape");
}

// S-7 (was P1a-5): Settings › Log out goes Home with "Logged out". With the server call failing (offline), Supabase still ends the session on
// this device, so it's the same log out, and Profile then asks to sign in; never "Couldn't log out" while signed out.
{
  await page.goto(APP + "/profile");
  await more().waitFor({ timeout: 15000 }).catch(async () => {
    await page.screenshot({ path: `${SHOTS || "/tmp"}/p1a-5-no-menu.png` });
    throw new Error(`no Settings link at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 200)}`);
  });
  const logOut = async (offline) => {
    if (offline) await page.route("**/auth/v1/logout*", (r) => r.abort("internetdisconnected"));
    await openSettings();
    await logOutButton().click();
    const r = {
      toast: await page.getByText("Logged out").waitFor({ timeout: 5000 }).then(() => true).catch(() => false),
      wrong: await page.getByText("Couldn't log out. Try again.").isVisible().catch(() => false),
    };
    await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
    r.home = new URL(page.url()).pathname === "/";
    if (offline) await page.unroute("**/auth/v1/logout*");
    await page.goto(APP + "/profile");
    r.gate = await page.getByText("Sign in to see your profile").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    return r;
  };
  const offline = await logOut(true);
  check(
    "S-7. Settings › Log out with the server call failing (offline): this device is signed out all the same: Home, Logged out, and Profile asks to sign in (no Couldn't log out while signed out)",
    offline.toast && !offline.wrong && offline.home && offline.gate,
    JSON.stringify(offline),
  );
  // Signed in again (a new code), then a normal log out.
  const email = created[0];
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await more().waitFor({ timeout: 15000 });
  const online = await logOut(false);
  check("S-7b. Settings › Log out: Home, Logged out, and Profile asks to sign in", online.toast && !online.wrong && online.home && online.gate, JSON.stringify(online));
}

// S-8 (was P1b-8): a settings save that finishes after Log out is ignored: the app stays signed out.
{
  const email = created[0];
  // Auth sends one code per address every 30 s, and P1a-5 just asked for one.
  await page.waitForTimeout(31000);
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
  await more().waitFor({ timeout: 15000 });
  let release;
  const held = new Promise((r) => (release = r));
  let caught = false;
  await page.route("**/rest/v1/profiles*", async (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    caught = true;
    await held;
    await r.continue().catch(() => {});
  });
  await openSettings();
  await page.getByRole("switch", { name: /remix/ }).click();
  await page.waitForTimeout(300);
  await logOutButton().click();
  await page.getByText("Logged out").waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
  release();
  await page.waitForTimeout(1500);
  await page.unroute("**/rest/v1/profiles*");
  // Signed out, in the app as it is (no reload): Profile asks to sign in and Settings isn't offered. (+ opens the
  // editor as a guest draft since guest create, Dec 16, so it no longer tells signed in from signed out.)
  await page.getByRole("link", { name: "Profile", exact: true }).click().catch(() => {});
  const gate = await page.getByText("Sign in to see your profile").first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const noSettings = !(await page.locator("main").getByRole("link", { name: "Settings" }).count());
  await shot("p1b-8-after");
  check(
    "S-8. A Settings save (the remix switch) held until after Log out, then released: the app stays signed out (Profile asks to sign in, no Settings link)",
    caught && gate && noSettings,
    JSON.stringify({ caught, gate, noSettings, at: new URL(page.url()).pathname }),
  );
}

// S-9: signed out, Help center and Terms still open (someone who can't sign in can get help); account settings ask
// to sign in.
{
  const out = await browser.newContext(phone);
  const pg = await out.newPage();
  const seen = {};
  for (const [path, sign] of [["/settings/help", "Still stuck?"], ["/settings/terms", "Tundra Terms of Service"], ["/settings/account", "Sign in to change your settings"], ["/settings", "Sign in to change your settings"]]) {
    await pg.goto(APP + path);
    seen[path] = await pg.getByText(sign, { exact: false }).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  }
  await out.close();
  check("S-9. Signed out: Help center and Terms open; Settings and Account and sign-in ask to sign in", Object.values(seen).every(Boolean), JSON.stringify(seen));
}

await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
