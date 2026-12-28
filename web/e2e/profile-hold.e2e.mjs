// Profile v2, P6 (docs/profile-v2-plan.md): press and hold your Stacks (H-1 to H-8): the hold sheet, Pin to top /
// Unpin, Move mode, Share, Delete with its confirm, and the keyboard (⋯, Shift+F10, the Menu key).
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (hold.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-hold.e2e.mjs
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
if (sql("select to_regclass('public.profile_pins')") === "") refuse("the profile_pins migration isn't applied");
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
  const email = `hold.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Hold ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`h${RUN}${tag}`.slice(0, 30));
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
const page = await ctx.newPage(); // A, the owner
const uid = await signUp(page, "a");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, a visitor who saved one of A's Stacks
const uidB = await signUp(pageB, "b");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (pg = page) => pg.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// A: P1, P2 pinned (in that order); U1 (newest) … U5 (oldest) Public; PR Private; IO Invite Only. 7 Public: search shows.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (const [n, vis, days] of [["P1", "public", 6], ["P2", "public", 5], ["U1", "public", 1], ["U2", "public", 2], ["U3", "public", 3], ["U4", "public", 4], ["U5", "public", 8], ["PR", "private", 0], ["IO", "unlisted", 0]])
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_emoji, theme_color) values ('${uid}', '${n} ${RUN}', '[{"label":null,"lines":[${line(n + " line")}]}]', 'published', '${vis}', 1, now() - interval '${days} days', '🍜', '#f6c45d')`,
    false,
  );
const idOf = (n) => sql(`select id from public.stacks where title = '${n} ${RUN}'`);
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${idOf("P1")}', 1), ('${uid}', '${idOf("P2")}', 2)`, false);
psql(`insert into public.saves (user_id, stack_id) values ('${uidB}', '${idOf("U1")}')`, false);
const pins = () => sql(`select coalesce(string_agg(s.title, ',' order by p.position), '') from public.profile_pins p join public.stacks s on s.id = p.stack_id where p.owner_id = '${uid}'`).replaceAll(` ${RUN}`, "");

const tile = (n, pg = page) => pg.locator("[data-tile-id]", { hasText: `${n} ${RUN}` }).first();
const titles = async (pg = page) => (await pg.locator("[data-tile-id] [class*=gridTitle], [data-tile-id] [class*=tileRowTitle]").allInnerTexts()).map((t) => t.trim().replace(` ${RUN}`, ""));
const sheetOf = (n, pg = page) => pg.getByRole("dialog", { name: `Actions for ${n} ${RUN}` });
const toast = (text, pg = page) => pg.getByText(text).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
const index = (pg = page) => pg.evaluate(() => navigation.currentEntry.index);
async function openProfile(q = "") {
  await page.goto(APP + "/profile" + q);
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
}
// Holds with the mouse (pointer events), moving `dx` px first.
async function hold(n, { ms = 650, dx = 0, pg = page } = {}) {
  await tile(n, pg).scrollIntoViewIfNeeded();
  const b = await tile(n, pg).boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await pg.mouse.move(x, y);
  await pg.mouse.down();
  if (dx) await pg.mouse.move(x + dx, y, { steps: 4 });
  await pg.waitForTimeout(ms);
  await pg.mouse.up();
  await pg.waitForTimeout(300);
}
// A real touch hold (touch events through the browser's devtools interface); `dy` moves the finger first, as a scroll.
async function touchHold(n, ms = 650, dy = 0) {
  await tile(n).scrollIntoViewIfNeeded();
  const b = await tile(n).boundingBox();
  const cdp = await ctx.newCDPSession(page);
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
  for (let i = 1; dy && i <= 4; i++) {
    await page.waitForTimeout(30);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y - (dy * i) / 4 }] });
  }
  await page.waitForTimeout(ms);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
  await cdp.detach();
}
const rowsOf = async (n) => (await sheetOf(n).locator("button").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());

// H-1: the hold (touch and mouse), a scroll-like move, release, right-click, a tap; grid and list.
await openProfile();
const h1 = { start: await titles() };
await touchHold("U1");
h1.touch = await sheetOf("U1").isVisible();
h1.touchStayed = new URL(page.url()).pathname === "/profile";
await shot(page, "h-1-sheet");
h1.head = (await sheetOf("U1").innerText()).split("\n").slice(0, 3).join(" | ");
await page.keyboard.press("Escape");
await hold("U2");
h1.mouse = await sheetOf("U2").isVisible();
h1.mouseStayed = new URL(page.url()).pathname === "/profile";
await page.keyboard.press("Escape");
await touchHold("U3", 650, 20);
h1.scrollNoSheet = (await page.getByRole("dialog").count()) === 0 && new URL(page.url()).pathname === "/profile";
await tile("U4").click({ button: "right" });
h1.right = await sheetOf("U4").isVisible();
await page.keyboard.press("Escape");
await page.getByRole("tab", { name: "Stacks" }).click();
await page.getByRole("menuitem", { name: "Show as list" }).click();
await settle();
await hold("U2");
h1.list = await sheetOf("U2").isVisible();
await page.keyboard.press("Escape");
await page.getByRole("tab", { name: "Stacks" }).click();
await page.getByRole("menuitem", { name: "Show as grid" }).click();
await settle();
await tile("U1").click();
h1.tap = await page.waitForURL((u) => u.pathname !== "/profile", { timeout: 10000 }).then(() => true).catch(() => false);
check(
  "H-1. Holding a Stack 450 ms opens its sheet (touch and mouse, grid and list) without opening the Stack; a finger moving 20 px first (a scroll) opens nothing; right-click opens it; a tap opens the Stack",
  h1.touch && h1.touchStayed && h1.mouse && h1.mouseStayed && h1.scrollNoSheet && h1.right && h1.list && h1.tap && /U1/.test(h1.head),
  JSON.stringify(h1),
);

// H-2: the rows for a pinned, an unpinned Public, a Private and an Invite Only Stack; closing; focus back.
await openProfile();
const h2 = {};
await hold("P1");
h2.pinned = await rowsOf("P1");
h2.pinnedMeta = (await sheetOf("P1").innerText()).includes("📌 Pinned ·");
await page.getByRole("button", { name: "Cancel" }).click();
h2.cancel = (await page.getByRole("dialog").count()) === 0;
await hold("U1");
h2.unpinned = await rowsOf("U1");
h2.moveOff = (await sheetOf("U1").getByRole("button", { name: /^Move/ }).getAttribute("aria-disabled")) === "true";
await sheetOf("U1").getByRole("button", { name: /^Move/ }).click({ force: true });
h2.moveNothing = (await page.locator("[class*=moveBar]").count()) === 0 && (await sheetOf("U1").isVisible());
await page.mouse.click(195, 60);
// Closing steps back over the sheet's history entry first, so it goes a moment after the tap.
h2.backdrop = await page.getByRole("dialog").waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
await hold("U2");
await page.goBack();
await settle();
h2.back = (await page.getByRole("dialog").count()) === 0 && new URL(page.url()).pathname === "/profile";
await openProfile("?list=private");
await hold("PR");
h2.private = await rowsOf("PR");
h2.privateMeta = (await sheetOf("PR").innerText()).includes("🔒 Private");
await page.keyboard.press("Escape");
await hold("IO");
h2.invite = await rowsOf("IO");
h2.inviteMeta = (await sheetOf("IO").innerText()).includes("🔗 Invite Only");
await page.keyboard.press("Escape");
await tile("IO").focus();
await page.keyboard.press("Shift+F10");
await sheetOf("IO").waitFor();
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
h2.focusBack = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
const want2 = {
  pinned: ["Move Drag it among your pinned stacks", "📌 Unpin", "↗ Share", "⧉ Duplicate Start a new stack from a copy of this one", "🗑️ Delete stack", "Cancel"],
  unpinned: ["Move Only pinned stacks can be moved. The rest go by date.", "📌 Pin to top Up to 3 pinned stacks", "↗ Share", "⧉ Duplicate Start a new stack from a copy of this one", "🗑️ Delete stack", "Cancel"],
  hidden: ["Move Only pinned stacks can be moved. The rest go by date.", "↗ Share", "⧉ Duplicate Start a new stack from a copy of this one", "🗑️ Delete stack", "Cancel"],
};
check(
  "H-2. Sheet rows: pinned Move, Unpin, Share, Duplicate (Dec 5), Delete stack; unpinned Public Move (faded, with its note, does nothing) and Pin to top (Up to 3 pinned stacks); Private and Invite Only have no Pin row; Cancel, the backdrop, Escape and Back close it; focus returns to the tile",
  same(h2.pinned, want2.pinned) && same(h2.unpinned, want2.unpinned) && same(h2.private, want2.hidden) && same(h2.invite, want2.hidden) &&
    h2.pinnedMeta && h2.privateMeta && h2.inviteMeta && h2.moveOff && h2.moveNothing && h2.cancel && h2.backdrop && h2.back && h2.focusBack === `IO ${RUN}`,
  JSON.stringify(h2),
);

// H-3: Pin to top (to the end of the pins), a 4th, Unpin.
await openProfile();
const h3 = {};
await hold("U1");
await sheetOf("U1").getByRole("button", { name: /^Pin to top/ }).click();
h3.pinToast = await toast("Pinned to the top of your profile");
await settle();
h3.afterPin = pins();
h3.order = (await titles()).slice(0, 3);
h3.badge = (await tile("U1").locator("[data-kind=pinned]").count()) === 1;
await hold("U2");
await sheetOf("U2").getByRole("button", { name: /^Pin to top/ }).click();
h3.limitToast = await toast("You can pin up to 3. Unpin one first.");
h3.afterLimit = pins();
await settle();
await hold("U1");
await sheetOf("U1").getByRole("button", { name: /^Unpin/ }).click();
h3.unpinToast = await toast("Unpinned");
await settle();
h3.afterUnpin = pins();
check(
  "H-3. Pin to top toasts Pinned to the top of your profile and joins the end of the pins (with the badge); a 4th toasts You can pin up to 3. Unpin one first. and changes nothing; Unpin toasts Unpinned",
  h3.pinToast && h3.afterPin === "P1,P2,U1" && same(h3.order, ["P1", "P2", "U1"]) && h3.badge && h3.limitToast && h3.afterLimit === "P1,P2,U1" && h3.unpinToast && h3.afterUnpin === "P1,P2",
  JSON.stringify(h3),
);

// H-4: Move mode.
await openProfile();
const h4 = { i0: await index() };
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
await page.locator("[class*=moveBar]").waitFor();
h4.bar = (await page.locator("[class*=moveBar]").innerText()).replace(/\s+/g, " ").trim();
h4.noSearch = (await page.getByRole("searchbox").count()) === 0;
h4.noHint = (await page.getByText("Press and hold a stack for Move, Pin, Share, Duplicate, Delete").count()) === 0;
h4.marks = await page.locator("[data-tile-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-move")));
h4.rest = await tile("U1").evaluate((el) => getComputedStyle(el).opacity);
await tile("U1").click();
h4.tapNothing = new URL(page.url()).pathname === "/profile";
await shot(page, "h-4-move");
// Drag P2 onto P1's place.
{
  const a = await tile("P2").boundingBox(), b = await tile("P1").boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await page.waitForTimeout(200);
  h4.dragging = await page.locator("[data-move=drag]").count();
  await page.mouse.up();
}
h4.dragged = (await titles()).slice(0, 2);
await page.getByRole("button", { name: "Done" }).click();
h4.saveToast = await toast("Pinned order saved");
await settle();
h4.saved = pins();
await page.reload();
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
h4.afterRefresh = (await titles()).slice(0, 2);
// The keyboard: P1 one place earlier, then Done.
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
await page.locator("[class*=moveBar]").waitFor();
await tile("P1").focus();
await page.keyboard.press("ArrowLeft");
await page.waitForTimeout(200);
h4.announce = await page.locator("[aria-live=polite]").last().innerText();
h4.keyOrder = (await titles()).slice(0, 2);
await page.getByRole("button", { name: "Done" }).click();
await toast("Pinned order saved");
await settle();
h4.keySaved = pins();
// Back leaves Move mode without saving, with no extra Back step.
h4.i1 = await index();
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
await page.locator("[class*=moveBar]").waitFor();
await tile("P1").focus();
await page.keyboard.press("ArrowRight");
await page.goBack();
await settle();
h4.backOut = (await page.locator("[class*=moveBar]").count()) === 0 && new URL(page.url()).pathname === "/profile";
h4.backUnsaved = pins();
h4.backOrder = (await titles()).slice(0, 2);
h4.i2 = await index();
// Switching tabs leaves it too.
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
await page.locator("[class*=moveBar]").waitFor();
await page.getByRole("tab", { name: "Saved" }).click();
await settle();
h4.tabOut = new URL(page.url()).search === "?tab=saved" && (await page.locator("[class*=moveBar]").count()) === 0;
h4.i3 = await index();
// A failed save puts the saved order back, with a message.
await openProfile();
h4.i4 = await index();
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
await page.locator("[class*=moveBar]").waitFor();
await tile("P1").focus();
await page.keyboard.press("ArrowRight");
await page.route("**/rest/v1/rpc/set_pin_order", (r) => r.fulfill({ status: 500, body: "{}" }));
await page.getByRole("button", { name: "Done" }).click();
h4.failToast = await toast("Couldn't save the new order. Your pins are as they were.");
await page.unroute("**/rest/v1/rpc/set_pin_order");
await settle();
h4.failOrder = (await titles()).slice(0, 2);
h4.failPins = pins();
h4.i5 = await index();
check(
  "H-4. Move: the yellow bar with Done; pinned tiles movable, the rest at 40% and inert; no search or hint; dragging P2 onto P1 swaps them; Done saves (Pinned order saved) and it survives a refresh; arrow keys move a focused pin (announced); Back or switching tabs leaves without saving or an extra Back step; a failed save puts the saved order back with a message",
  h4.bar.startsWith("↕ Drag pinned stacks to reorder") && h4.bar.endsWith("Done") && h4.noSearch && h4.noHint && same(h4.marks.slice(0, 2), ["pin", "pin"]) && h4.marks.slice(2).every((m) => m === "rest") &&
    h4.rest === "0.4" && h4.tapNothing && h4.dragging === 1 && same(h4.dragged, ["P2", "P1"]) && h4.saveToast && h4.saved === "P2,P1" && same(h4.afterRefresh, ["P2", "P1"]) &&
    /P1 .*place 1 of 2/.test(h4.announce) && same(h4.keyOrder, ["P1", "P2"]) && h4.keySaved === "P1,P2" &&
    h4.backOut && h4.backUnsaved === "P1,P2" && same(h4.backOrder, ["P1", "P2"]) && h4.i2 === h4.i1 && h4.tabOut && h4.i3 === h4.i1 &&
    h4.failToast && same(h4.failOrder, ["P1", "P2"]) && h4.failPins === "P1,P2" && h4.i5 === h4.i4,
  JSON.stringify(h4),
);

// H-4b: a save still on its way when its Move session ends (Back) belongs to that session only. Released while a newer
// session is open, it must not close that session, change its arrangement or its history, or toast; as a success it
// still saves (the database has its order), as a failure nothing changes. Then the newer session saves normally.
const h4b = {};
for (const outcome of ["success", "failure"]) {
  await openProfile();
  const r = {};
  let release;
  const gate = new Promise((res) => (release = res));
  await page.route("**/rest/v1/rpc/set_pin_order", async (route) => {
    await gate;
    if (outcome === "success") await route.continue();
    else await route.fulfill({ status: 500, body: "{}" });
  });
  r.before = pins();
  // Session 1: P1 one place later, Done (the save waits), then Back.
  await hold("P1");
  await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
  await page.locator("[class*=moveBar]").waitFor();
  await tile("P1").focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(300);
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await settle();
  r.leftFirst = (await page.locator("[class*=moveBar]").count()) === 0;
  // Session 2: opened, left as it is (P1, P2).
  await hold("P1");
  await sheetOf("P1").getByRole("button", { name: /^Move/ }).click();
  await page.locator("[class*=moveBar]").waitFor();
  r.i = await index();
  r.arranged = (await titles()).slice(0, 2);
  // The old response arrives.
  release();
  await page.waitForTimeout(1500);
  r.stillOpen = (await page.locator("[class*=moveBar]").count()) === 1;
  r.arrangedAfter = (await titles()).slice(0, 2);
  r.iAfter = await index();
  r.noToast = !(await page.getByText(/Pinned order saved|Couldn't save the new order/).isVisible().catch(() => false));
  r.db = pins();
  await page.unroute("**/rest/v1/rpc/set_pin_order");
  // Session 2 still works: Done saves its arrangement (P1, P2). (If the old response closed it, there's no Done.)
  if (r.stillOpen) {
    await page.getByRole("button", { name: "Done" }).click();
    r.ownToast = outcome === "success" ? await toast("Pinned order saved") : true;
    await settle();
    r.closed = (await page.locator("[class*=moveBar]").count()) === 0;
  }
  r.final = pins();
  h4b[outcome] = r;
  // Back to P1, P2 for what follows, whatever happened.
  psql(`update public.profile_pins set position = case stack_id when '${idOf("P1")}' then 1 else 2 end where owner_id = '${uid}'`, false);
}
check(
  "H-4b. A save still on its way when its Move session is left with Back, released while a new session is open (success and failure): the new session stays open with its arrangement and history, no toast; a success still saves the old order, a failure changes nothing; the new session then saves normally",
  ["success", "failure"].every((o) => {
    const r = h4b[o];
    return r.before === "P1,P2" && r.leftFirst && same(r.arranged, ["P1", "P2"]) && r.stillOpen && same(r.arrangedAfter, ["P1", "P2"]) && r.iAfter === r.i && r.noToast &&
      r.db === (o === "success" ? "P2,P1" : "P1,P2") && r.ownToast && r.final === "P1,P2" && r.closed;
  }),
  JSON.stringify(h4b),
);

// H-5: Share, and Share on a Private Stack.
await openProfile();
const h5 = {};
await hold("U1");
await sheetOf("U1").getByRole("button", { name: /Share/ }).click();
h5.sheet = await page.getByRole("dialog", { name: "Share stack" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
await page.keyboard.press("Escape");
await page.goBack().catch(() => {});
await openProfile("?list=private");
await hold("PR");
await sheetOf("PR").getByRole("button", { name: /Share/ }).click();
h5.private = await page.getByText("This stack is private. Make it public or invite only to share it.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
h5.noShare = (await page.getByRole("dialog", { name: "Share stack" }).count()) === 0;
check("H-5. Share opens the share sheet; on a Private Stack, the privacy sheet with This stack is private. Make it public or invite only to share it.", h5.sheet && h5.private && h5.noShare, JSON.stringify(h5));

// H-6: Delete with its confirm (an unpinned and a pinned Stack).
await openProfile();
const h6 = { slug: sql(`select slug from public.stacks where id = '${idOf("U5")}'`) };
await hold("U5");
await sheetOf("U5").getByRole("button", { name: /Delete stack/ }).click();
const confirm = page.getByRole("alertdialog");
await confirm.waitFor();
h6.text = (await confirm.innerText()).replace(/\s+/g, " ").trim();
await shot(page, "h-6-confirm");
await confirm.getByRole("button", { name: "Cancel" }).click();
await settle();
h6.kept = (await tile("U5").count()) === 1 && sql(`select count(*) from public.stacks where id = '${idOf("U5")}'`) === "1";
const u5 = idOf("U5");
await hold("U5");
await sheetOf("U5").getByRole("button", { name: /Delete stack/ }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete stack" }).click();
h6.toast = await toast("Stack deleted");
await settle();
h6.gone = (await tile("U5").count()) === 0 && sql(`select count(*) from public.stacks where id = '${u5}'`) === "0";
await hold("P1");
await sheetOf("P1").getByRole("button", { name: /Delete stack/ }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete stack" }).click();
await toast("Stack deleted");
await settle();
h6.pinsAfter = pins();
h6.firstAfter = (await titles())[0];
await page.goto(APP + `/${handle}/${h6.slug}`);
h6.link = await page.getByText("Nothing here").isVisible();
check(
  "H-6. Delete stack asks Delete “…”? (removes it from your profile, feeds and search; links stop working; can't be undone); Cancel keeps it; Delete removes it (Stack deleted), a pinned one leaves the pins, and its link shows the unavailable page",
  h6.text.startsWith(`Delete “U5 ${RUN}”? This removes it from your profile, feeds and search, and shared links stop working. This can’t be undone.`) && h6.text.includes("Delete stack") &&
    h6.kept && h6.toast && h6.gone && h6.pinsAfter === "P2" && h6.firstAfter === "P2" && h6.link,
  JSON.stringify(h6),
);

// H-7: the keyboard.
await openProfile();
const h7 = {};
const more = (n) => page.getByRole("button", { name: `More actions for ${n} ${RUN}` });
await tile("U2").hover();
h7.hoverHidden = await more("U2").evaluate((el) => getComputedStyle(el).opacity);
await tile("U1").focus();
await page.keyboard.press("Tab");
h7.onMore = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
h7.moreShown = await more("U1").evaluate((el) => getComputedStyle(el).opacity);
h7.ring = await tile("U1").evaluate((el) => getComputedStyle(el).outlineWidth);
await page.keyboard.press("Shift+Tab");
h7.ring = await tile("U1").evaluate((el) => getComputedStyle(el).outlineWidth);
await page.keyboard.press("Tab");
await shot(page, "h-7-more");
await page.keyboard.press("Enter");
h7.enterMore = await sheetOf("U1").isVisible();
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
h7.backToMore = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
await tile("U1").focus();
await page.keyboard.press("Shift+F10");
h7.shiftF10 = await sheetOf("U1").isVisible();
await page.keyboard.press("Escape");
await tile("U1").focus();
await page.keyboard.press("ContextMenu");
h7.menuKey = await sheetOf("U1").isVisible();
await page.keyboard.press("Escape");
await tile("U1").focus();
await page.keyboard.press(" ");
h7.space = await page.waitForURL((u) => u.pathname !== "/profile", { timeout: 10000 }).then(() => true).catch(() => false);
await openProfile();
await tile("U1").focus();
await page.keyboard.press("Enter");
h7.enter = await page.waitForURL((u) => u.pathname !== "/profile", { timeout: 10000 }).then(() => true).catch(() => false);
check(
  "H-7. Tab to a tile (pink ring), Tab again to its ⋯ (More actions for …, shown only for keyboard focus) and Enter opens the sheet; focus comes back to ⋯; Shift+F10 and the Menu key open it; Space and Enter open the Stack; hovering with a mouse never shows the ⋯",
  h7.hoverHidden === "0" && h7.onMore === `More actions for U1 ${RUN}` && h7.moreShown === "1" && h7.ring === "3px" && h7.enterMore && h7.backToMore === `More actions for U1 ${RUN}` &&
    h7.shiftF10 && h7.menuKey && h7.space && h7.enter,
  JSON.stringify(h7),
);

// H-8: the hint; no hold on Saved or on someone else's profile.
await openProfile();
const h8 = { hint: await page.getByText("Press and hold a stack for Move, Pin, Share, Duplicate, Delete").isVisible() };
await pageB.goto(APP + "/profile?tab=saved");
await pageB.getByRole("tablist", { name: "Profile" }).waitFor();
await settle(pageB);
await tile("U1", pageB).click({ button: "right" });
h8.saved = (await pageB.getByRole("dialog").count()) === 0;
await pageB.goto(APP + `/${handle}`);
await tile("U1", pageB).waitFor();
await hold("U1", { pg: pageB });
h8.visitorHold = (await pageB.getByRole("dialog").count()) === 0;
h8.visitorNoMore = (await pageB.getByRole("button", { name: /More actions for/ }).count()) === 0;
check(
  "H-8. Your Stacks show the hint Press and hold a stack for Move, Pin, Share, Duplicate, Delete; Saved and someone else's profile have no hold sheet or ⋯",
  h8.hint && h8.saved && h8.visitorHold && h8.visitorNoMore,
  JSON.stringify(h8),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
