// Profile v2, P1a (docs/profile-v2-plan.md, checks P1a-1 to P1a-9): your profile's ⋯ circle and menu (Edit profile,
// Share profile, Account and sign-in, Blocked accounts, Log out), Back/Escape/backdrop, focus, the Public count on the
// share card, and the visitor's ⋯ (P9: Share profile and Block).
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
const more = () => page.getByRole("button", { name: "Profile menu" });
const menu = () => page.getByRole("dialog", { name: "Profile menu" });
const openMenu = async () => {
  await more().click();
  await menu().waitFor();
  await settle();
};
const isOpen = () => menu().isVisible().catch(() => false);

// A's Stacks: 2 Public, 1 Invite Only, 1 Private; A has blocked one account.
const line = `{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}`;
for (const [t, v] of [["Pub one", "public"], ["Pub two", "public"], ["Link only", "unlisted"], ["Just me", "private"]])
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${uid}', '${t} ${RUN}', '[{"label":null,"lines":[${line}]}]', 'published', '${v}', 1, '🍜', '#f6c45d')`,
    false,
  );
psql(`insert into public.blocks (blocker_id, blocked_id) values ('${uid}', '${uidB}')`, false);
// A shows their counts (off by default since P1c), so the share card and header counts below can be checked.
psql(`update public.profiles set show_follow_counts = true where id = '${uid}'`, false);
await page.goto(APP + "/profile");
await more().waitFor();

// P1a-1: the top bar and header.
{
  const box = await more().evaluate((el) => {
    const c = getComputedStyle(el);
    return { w: Math.round(el.getBoundingClientRect().width), border: c.borderTopWidth, shadow: c.boxShadow !== "none", bg: c.backgroundColor };
  });
  const shareArrow = await page.locator("header").first().getByRole("button", { name: "Share profile" }).count();
  const editButton = await page.getByRole("button", { name: "Edit profile", exact: true }).count();
  const connect = await page.getByRole("button", { name: /^Connect/ }).isVisible();
  // No Tundra logo on your own profile (Dec 22): a round Back in its place, as on other people's profiles.
  const wordmark = (await page.locator("header").first().locator("[aria-label=Tundra] svg").count()) === 0;
  const backButton = (await page.locator("header").first().getByRole("button", { name: "Back" }).count()) === 1;
  await shot("p1a-1-top");
  check(
    "P1a-1. The owner's top bar has Back (no Tundra logo) and a ⋯ circle (36 px, white, 2 px border, offset shadow, Profile menu); no share arrow, Edit profile button or Connect ▾ (the Connect tab replaced it in P2)",
    box.w === 36 && box.border === "2px" && box.shadow && /^(rgb\(255, 255, 255\)|lab\(100 0 0\)|oklch\(1 0 0\))$/.test(box.bg) && shareArrow === 0 && editButton === 0 && !connect && wordmark && backButton,
    JSON.stringify({ box, shareArrow, editButton, connect, wordmark, backButton }),
  );
}

// P1a-2: the menu's rows, groups and Log out.
{
  await openMenu();
  const text = clean(await menu().innerText());
  const rows = await menu().locator("button").evaluateAll((bs) => bs.map((b) => ({ t: b.innerText.replace(/\s+/g, " ").trim(), h: Math.round(b.getBoundingClientRect().height) })));
  const scrim = await menu().evaluate((el) => getComputedStyle(el.parentElement).backgroundColor);
  const radius = await menu().evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  await shot("p1a-2-menu");
  // Group labels are uppercase in CSS (ACCOUNT, PRIVACY); the row icons are emoji or an SVG.
  const expected = "Edit profile › Share profile › ACCOUNT Account and sign-in › PRIVACY Show stack and follower counts Blocked accounts 1 › Log out";
  check(
    "P1a-2. ⋯ opens a sheet over a dimmed backdrop: Edit profile, Share profile; ACCOUNT: Account and sign-in; PRIVACY: Show stack and follower counts and Blocked accounts (1), no remix switch (Duplicate replaced Remix, Dec 5); then Log out; rows at least 50 px; no Notifications, remix, Help or Terms yet",
    text.replace(/\p{Extended_Pictographic}\uFE0F?/gu, "").replace(/\s+/g, " ").trim() === expected && rows.every((r) => r.h >= 50) && !/Notifications|Help|Terms/.test(text) && radius === "28px" && scrim !== "rgba(0, 0, 0, 0)",
    JSON.stringify({ text, rows, scrim, radius }),
  );
}

// P1a-4: closing: backdrop, Escape (focus back on ⋯), Back (first closes, then leaves).
{
  await page.mouse.click(195, 30);
  await settle();
  const byBackdrop = !(await isOpen());
  await openMenu();
  const focusedIn = await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
  await page.keyboard.press("Escape");
  await settle();
  const byEscape = !(await isOpen()) && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Profile menu";
  await openMenu();
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await settle();
  const byBack = !(await isOpen()) && new URL(page.url()).pathname === "/profile";
  check(
    "P1a-4. The sheet closes by tapping the backdrop, by Escape (focus returns to ⋯) and by Back (the profile stays); focus moves into the sheet when it opens",
    byBackdrop && focusedIn && byEscape && byBack,
    JSON.stringify({ byBackdrop, focusedIn, byEscape, byBack }),
  );
}

// P1a-4b: Tab and Shift+Tab stay inside the open menu (its first row is Edit profile, its last Log out), both ways round.
{
  await openMenu();
  const where = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return { inside: !!el?.closest("[role=dialog]"), text: (el?.innerText || el?.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim() };
    });
  const start = await where();
  await page.keyboard.press("Shift+Tab");
  const back = await where();
  await page.keyboard.press("Tab");
  const fwd = await where();
  // All the way round forwards, then backwards: focus never leaves the menu.
  const steps = [];
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Tab");
    steps.push(await where());
  }
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Shift+Tab");
    steps.push(await where());
  }
  const open = await isOpen();
  await page.keyboard.press("Escape");
  await settle();
  const returned = (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Profile menu";
  check(
    "P1a-4b. Tab and Shift+Tab stay inside the open menu: Shift+Tab on the first row (Edit profile) goes to Log out, Tab on Log out goes back to Edit profile, and seven Tabs each way never leave it; Escape then closes it and focus returns to ⋯",
    /Edit profile/.test(start.text) && back.inside && back.text === "Log out" && fwd.inside && /Edit profile/.test(fwd.text) && steps.every((x) => x.inside) && open && returned,
    JSON.stringify({ start, back, fwd, left: steps.filter((x) => !x.inside).map((x) => x.text), open, returned }),
  );
}

// P1a-3: each row opens what it opened before.
{
  const out = {};
  // Edit profile: a change saves and shows in the header.
  await openMenu();
  await menu().getByRole("button", { name: /Edit profile/ }).click();
  await page.getByLabel("Name", { exact: true }).waitFor();
  await page.getByLabel("Name", { exact: true }).fill(`Menu A ${RUN}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  out.edit = await page.getByRole("heading", { name: `Menu A ${RUN}` }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  // Share profile: the share sheet; Copy link copies the profile address; the card shows the Public count (P1a-7).
  await openMenu();
  await menu().getByRole("button", { name: /Share profile/ }).click();
  const share = page.getByRole("dialog", { name: "Share profile" });
  out.share = await share.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  out.card = clean(await page.locator("body").innerText()).includes(`@${handle} · 2 stacks`);
  await shot("p1a-3-share");
  await share.getByRole("button", { name: "Copy link" }).click();
  out.copied = (await page.evaluate(() => navigator.clipboard.readText()).catch(() => "")) === `${APP}/${handle}`;
  await settle();
  // Account and sign-in, then Back.
  await openMenu();
  await menu().getByRole("button", { name: /Account and sign-in/ }).click();
  await page.waitForURL(/\/settings\/account/, { timeout: 10000 }).catch(() => {});
  out.account = new URL(page.url()).pathname === "/settings/account";
  await page.goBack();
  await settle();
  out.accountBack = new URL(page.url()).pathname === "/profile" && !(await isOpen());
  // Blocked accounts, then Back.
  await openMenu();
  await menu().getByRole("button", { name: /Blocked accounts/ }).click();
  await page.waitForURL(/\/settings\/blocked/, { timeout: 10000 }).catch(() => {});
  out.blocked = new URL(page.url()).pathname === "/settings/blocked" && (await page.getByText(`@${handleB}`).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  await page.goBack();
  await settle();
  out.blockedBack = new URL(page.url()).pathname === "/profile" && !(await isOpen());
  check(
    "P1a-3. Edit profile opens the Edit profile sheet and a change saves; Share profile opens the share sheet and Copy link copies the profile address; Account and sign-in and Blocked accounts open their screens, and Back returns to Profile with the sheet closed",
    Object.values(out).every(Boolean),
    JSON.stringify(out),
  );
}

// P1a-7: the Public count on the share card (checked above) and for visitors; the owner's own header count unchanged.
{
  const own = clean(await page.locator("main").first().innerText()).match(/(\d+) Stacks/)?.[1];
  const ctxOut = await browser.newContext(phone);
  const out = await ctxOut.newPage();
  await out.goto(APP + `/${handle}`);
  await out.getByText(`Pub one ${RUN}`).first().waitFor({ timeout: 10000 }).catch(() => {});
  const visitor = clean(await out.locator("main").first().innerText()).match(/(\d+) Stacks/)?.[1];
  await ctxOut.close();
  check(
    "P1a-7. With 2 Public, 1 Invite Only and 1 Private Stack, the share card says 2 stacks (Public only) and a signed-out visitor sees 2; the owner's header count is unchanged (4)",
    own === "4" && visitor === "2",
    JSON.stringify({ own, visitor }),
  );
}

// P1a-6: a failed Edit profile save (a taken username) keeps the sheet, the typed value and an error.
{
  const taken = sql(`select handle from public.profiles where id = '${uidB}'`);
  await openMenu();
  await menu().getByRole("button", { name: /Edit profile/ }).click();
  await page.getByLabel("Username").waitFor();
  await page.locator("#ep-handle").fill(taken);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1500);
  const error = clean(await page.locator("body").innerText());
  const kept = (await page.locator("#ep-handle").inputValue().catch(() => "")) === taken;
  check(
    "P1a-6. A failed Edit profile save (a taken username) keeps the sheet and the typed value, with the error",
    kept && /taken|isn.t available/i.test(error),
    JSON.stringify({ kept, error: (error.match(/[^.]*(taken|available)[^.]*/i) || [""])[0] }),
  );
  await page.goto(APP + "/profile");
  await more().waitFor();
}

// P1a-8: the follow-count preference.
{
  psql(`update public.profiles set show_follow_counts = false where id = '${uid}'`, false);
  await page.reload();
  await more().waitFor();
  const off = !(await page.getByText(/Followers/).count());
  psql(`update public.profiles set show_follow_counts = true where id = '${uid}'`, false);
  await page.reload();
  await more().waitFor();
  const on = await page.getByText(/Followers/).first().isVisible();
  check("P1a-8. The follow-count preference still works: off hides Followers and Following in the header, on shows them", off && on, JSON.stringify({ off, on }));
}

// P1a-9: widths; the bottom navigation doesn't move.
{
  const out = {};
  for (const [w, h] of [[320, 568], [390, 844], [430, 932], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(APP + "/profile");
    await more().waitFor();
    const nav = () => page.getByRole("navigation", { name: "Main" }).boundingBox();
    const before = await nav();
    await openMenu();
    const fit = await menu().evaluate((el) => {
      const vw = document.documentElement.clientWidth;
      const r = el.getBoundingClientRect();
      const out = el.querySelector("button:last-of-type");
      out.scrollIntoView({ block: "nearest" });
      const lo = out.getBoundingClientRect();
      return { inside: r.left >= 0 && r.right <= vw + 0.5, sideways: document.documentElement.scrollWidth > vw, logOut: lo.bottom <= window.innerHeight + 0.5 && lo.top >= 0 };
    });
    await page.keyboard.press("Escape");
    await settle();
    const after = await nav();
    out[w] = { ...fit, nav: JSON.stringify(before) === JSON.stringify(after) };
    if (w === 320) await shot("p1a-9-320");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  check(
    "P1a-9. At 320, 390, 430 px and a 1280 px desktop the sheet fits (Log out reachable, nothing sideways), and the bottom navigation stays where it was",
    Object.values(out).every((f) => f.inside && !f.sideways && f.logOut && f.nav),
    JSON.stringify(out),
  );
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
  const ok = (await sheet.waitFor({ timeout: 5000 }).then(() => true).catch(() => false)) && JSON.stringify(rows) === JSON.stringify(["Share profile ›", "🚫 Block"]) && !(await page.getByRole("button", { name: "Profile menu" }).count());
  check("P1a-V. Someone else's profile has ⋯ (More options) with Share profile and Block, and Share profile opens the share card; no owner Profile menu", ok, JSON.stringify({ ok, rows }));
  await page.keyboard.press("Escape");
}

// P1b: the Privacy switch. Remix and its switch were retired Dec 5 (Duplicate replaced it), so these checks use the
// remaining switch, "Show stack and follower counts" (off by default), which saves the same way.
{
  const sw = () => menu().getByRole("switch", { name: /Show stack and follower counts/ });
  const look = () => sw().evaluate((el) => ({ on: el.getAttribute("aria-checked"), bg: getComputedStyle(el.querySelector("[data-on]")).backgroundColor, h: Math.round(el.getBoundingClientRect().height) }));
  const saved = () => sql(`select show_follow_counts from public.profiles where id = '${uid}'`);
  const remixShown = async (pg, path) => {
    await pg.goto(APP + path);
    await pg.getByText(`Pub one ${RUN}`).first().waitFor({ timeout: 10000 });
    await pg.waitForTimeout(300);
    return pg.getByRole("button", { name: /^Remix/ }).isVisible();
  };
  const stackPath = `/s/${sql(`select id from public.stacks where author_id = '${uid}' and title = 'Pub one ${RUN}'`)}`;
  const ctxOut = await browser.newContext(phone);
  const out = await ctxOut.newPage();

  // P1b-1: tapping the row flips it (pink on, grey off), saved and kept after a refresh; Space flips it back. (It may
  // already be on here: an earlier check turns the counts on.)
  await page.goto(APP + "/profile");
  await more().waitFor();
  await openMenu();
  const first = await look();
  await shot("p1b-1-on");
  await menu().getByText("Show stack and follower counts").click();
  await page.waitForTimeout(800);
  const off = await look();
  const offSaved = saved();
  await shot("p1b-1-off");
  await page.reload();
  await more().waitFor();
  await openMenu();
  const afterRefresh = (await look()).on;
  // DU-6: no Remix for B or a signed-out visitor, nor on your own Stack.
  const offB = await remixShown(pageB, stackPath);
  const offOut = await remixShown(out, stackPath);
  // P1b-2: the switch by keyboard: focus it, Space flips it back.
  await sw().focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(800);
  const byKey = await look();
  const onSaved = saved();
  const onB = await remixShown(pageB, stackPath);
  const onOut = await remixShown(out, stackPath);
  const own = await remixShown(page, stackPath);
  await ctxOut.close();
  check(
    "P1b-1. PRIVACY's switch (Show stack and follower counts): tapping the row flips it (its colour changes), it's saved, and a refresh keeps it",
    ["true", "false"].includes(first.on) && first.bg !== off.bg && off.on !== first.on && offSaved === (off.on === "true" ? "t" : "f") && afterRefresh === off.on && first.h >= 50,
    JSON.stringify({ first, off, offSaved, afterRefresh }),
  );
  check("P1b-2. The switch is a switch with its state announced; Space flips it back, and that's saved", byKey.on === first.on && onSaved === (first.on === "true" ? "t" : "f"), JSON.stringify({ first: first.on, byKey, onSaved }));
  check(
    "DU-6. No Remix on your Stack page for another account, a signed-out visitor or you (Remix replaced by Duplicate, Dec 5)",
    !offB && !offOut && !onB && !onOut && !own,
    JSON.stringify({ offB, offOut, onB, onOut, own }),
  );

  // P1b-3: a failed save puts the switch back and says so.
  await page.goto(APP + "/profile");
  await more().waitFor();
  await page.route("**/rest/v1/profiles*", (r) => (r.request().method() === "PATCH" ? r.abort("internetdisconnected") : r.fallback()));
  await openMenu();
  await menu().getByText("Show stack and follower counts").click();
  const told = await page.getByText("Couldn't save. Try again.").first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(300);
  // Visible means on top: at the message's own centre, the topmost element is the message (or inside it), and it's in
  // the window; not merely present behind the menu's backdrop.
  const seen = await page.evaluate(() => {
    const els = [...document.querySelectorAll("body *")].filter((el) => el.childElementCount === 0 && el.textContent.trim() === "Couldn't save. Try again.");
    return els.map((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { inMenu: !!el.closest("[role=dialog]"), onTop: !!top && (el === top || el.contains(top) || top.contains(el)), inView: r.top >= 0 && r.bottom <= window.innerHeight && r.width > 0 };
    });
  });
  const visible = seen.some((x) => x.onTop && x.inView);
  await shot("p1b-3-failed");
  const back = (await look()).on;
  await page.unroute("**/rest/v1/profiles*");
  await page.keyboard.press("Escape");
  check(
    "P1b-3. A failed save puts the switch back (still on) and says Couldn't save. Try again. where it can be seen: on top, in the window, not behind the open menu",
    told && visible && back === "true" && saved() === "t",
    JSON.stringify({ told, seen, back, saved: saved() }),
  );
}

// P1a-5: Log out goes Home with "Logged out". With the server call failing (offline), Supabase still ends the session on
// this device, so it's the same log out, and Profile then asks to sign in; never "Couldn't log out" while signed out.
{
  await page.goto(APP + "/profile");
  await more().waitFor({ timeout: 15000 }).catch(async () => {
    await page.screenshot({ path: `${SHOTS || "/tmp"}/p1a-5-no-menu.png` });
    throw new Error(`no Profile menu at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 200)}`);
  });
  const logOut = async (offline) => {
    if (offline) await page.route("**/auth/v1/logout*", (r) => r.abort("internetdisconnected"));
    await openMenu();
    await menu().getByRole("button", { name: "Log out" }).click();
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
    "P1a-5. Log out with the server call failing (offline): this device is signed out all the same: Home, Logged out, and Profile asks to sign in (no Couldn't log out while signed out)",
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
  check("P1a-5b. Log out: Home, Logged out, and Profile asks to sign in", online.toast && !online.wrong && online.home && online.gate, JSON.stringify(online));
}

// P1b-8: a settings save that finishes after Log out is ignored: the app stays signed out.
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
  await openMenu();
  await menu().getByText("Show stack and follower counts").click();
  await page.waitForTimeout(300);
  await menu().getByRole("button", { name: "Log out" }).click();
  await page.getByText("Logged out").waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
  release();
  await page.waitForTimeout(1500);
  await page.unroute("**/rest/v1/profiles*");
  // Signed out, in the app as it is (no reload): + asks to sign in instead of opening the editor, and Profile asks too.
  await page.getByRole("link", { name: "Create a stack" }).click();
  const asked = await page.getByRole("button", { name: "Continue with email" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  const editor = await page.getByLabel("Title", { exact: true }).isVisible().catch(() => false);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Profile", exact: true }).click().catch(() => {});
  const gate = await page.getByText("Sign in to see your profile").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  await shot("p1b-8-after");
  check(
    "P1b-8. A settings save held until after Log out, then released: the app stays signed out (+ asks to sign in instead of opening the editor; Profile asks to sign in)",
    caught && asked && !editor && gate,
    JSON.stringify({ caught, asked, editor, gate, at: new URL(page.url()).pathname }),
  );
}

await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
