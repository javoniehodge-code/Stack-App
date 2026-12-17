// Create flow v4, V10: the Published screen after either publish path. Your Stack is live with Share your Stack, Start
// another stack and Done; Share uses the Stack's own address and respects its privacy (signed out, a second account,
// a blocked account); Start another opens a fresh Build; Done goes to Profile › Stacks without moving an edited Stack;
// the screen fits phones and a desktop.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (v10.<run>.*@stack.test) and their
// Stacks and drafts, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/published.e2e.mjs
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
  const email = `v10.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`V10 ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`t${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage(); // A, the author
const uid = await signUp(page, "a");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, a second account
await signUp(pageB, "b");
const ctxX = await browser.newContext(phone);
const pageX = await ctxX.newPage(); // X, an account A blocked
const uidX = await signUp(pageX, "x");
const ctxOut = await browser.newContext(phone);
const pageOut = await ctxOut.newPage(); // signed out
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
psql(`insert into public.blocks (blocker_id, blocked_id) values ('${uid}', '${uidX}')`, false);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const clean = (s) => s.replace(/\s+/g, " ").trim();
const live = (pg = page) => pg.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const actions = ["Share your Stack", "Start another stack", "Done"];
const actionsShown = async (pg = page) => (await Promise.all(actions.map((n) => pg.getByRole("button", { name: n, exact: true }).isVisible()))).every(Boolean);
const readable = (sid) => sql(`select '/' || p.handle || '/' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${sid}'`);
/** What a visitor sees at an address: the Stack's title, or Nothing here. */
async function sees(pg, path, title) {
  await pg.goto(APP + path);
  await pg.waitForLoadState("networkidle").catch(() => {});
  if (await pg.getByText(title, { exact: true }).first().isVisible().catch(() => false)) return "stack";
  if (await pg.getByText("Nothing here").isVisible().catch(() => false)) return "nothing";
  return "other";
}

/** Writes and publishes a new Stack in the app: a title and two picks, a category, no city. */
async function publishNew(title) {
  await page.goto(APP + "/new");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await openPick(page);
  const heading = page.getByRole("textbox", { name: "Item heading" }).first();
  await heading.click();
  await heading.fill("First pick");
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByRole("textbox", { name: "Item heading" }).first().fill("Second pick");
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const catTab = page.locator("[data-fz-tab=category]");
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
  const city = page.getByLabel("City");
  if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await page.getByRole("radio", { name: "No" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  return live();
}
const idOf = (title) => sql(`select id from public.stacks where author_id = '${uid}' and title = '${title}' and status = 'published'`);

// An older Stack of A's, so Done can show the new one first and an edited one keeps its place.
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color, published_at)
   values ('${uid}', 'Older ${RUN}', '[{"label":null,"lines":[{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, '🍜', '#f6c45d', now() - interval '1 day')`,
  false,
);

// V10-1 (AC-12.1, new).
const T1 = `Published ${RUN}`;
const shown1 = await publishNew(T1);
const sid = idOf(T1);
await page.waitForURL((u) => u.pathname === readable(sid), { timeout: 10000 }).catch(() => {});
const meta1 = clean(await page.locator("main").innerText());
await shot(page, "v10-1-published");
check(
  "V10-1. Publishing a new Stack shows Your Stack is live with its title and count, and Share your Stack, Start another stack and Done; the address is the Stack's /{username}/{slug}",
  shown1 && meta1.includes(`${T1} · 2 items`) && (await actionsShown()) && new URL(page.url()).pathname === readable(sid) && readable(sid).startsWith(`/${handle}/`),
  JSON.stringify({ shown1, meta: meta1.slice(0, 80), path: new URL(page.url()).pathname, readable: readable(sid) }),
);

// V10-2 (Share, public).
{
  await page.getByRole("button", { name: "Share your Stack" }).click();
  const sheet = page.getByRole("dialog", { name: "Share stack" });
  const opened = await sheet.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  // The address is on the share sheet's Link tab (Dec 6, sharing handoff).
  if (opened) await page.getByRole("tab", { name: /Link/ }).click();
  const sheetText = opened ? clean(await sheet.innerText()) : "";
  const shortUrl = `${new URL(APP).host}${readable(sid)}`;
  if (opened) await sheet.getByRole("button", { name: "Copy", exact: true }).click();
  const copied = await page.getByText(`Link copied · ${shortUrl}`).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  const signedOut = await sees(pageOut, readable(sid), T1);
  const second = await sees(pageB, readable(sid), T1);
  await shot(page, "v10-2-share");
  check(
    "V10-2. Share your Stack opens the share sheet with the Stack's address; copying it on the Link tab gives that address (\"Link copied · …\"); a signed-out visitor and a second account open it and see the Stack",
    opened && sheetText.includes(shortUrl) && copied && clip === `${APP}${readable(sid)}` && signedOut === "stack" && second === "stack",
    JSON.stringify({ opened, shortUrl, inSheet: sheetText.includes(shortUrl), copied, clip, signedOut, second }),
  );
}

// V10-3 (Start another): from the Published screen again (a reload of the address shows the Stack, so publish anew).
{
  const T3 = `Second ${RUN}`;
  await publishNew(T3);
  const sid3 = idOf(T3);
  const drafts = () => sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
  const before = drafts();
  await page.getByRole("button", { name: "Start another stack" }).click();
  await page.waitForURL(/\/new$/, { timeout: 10000 }).catch(() => {});
  const title = page.getByLabel("Title", { exact: true });
  await title.waitFor();
  await page.waitForTimeout(600);
  const fresh = (await title.inputValue()) === "" && (await title.evaluate((el) => el === document.activeElement)) && !(await page.getByText("First pick").count()) && (await page.getByText(/1\/2 · Build/).isVisible());
  const noDraftYet = drafts() === before;
  await page.keyboard.type(`Another ${RUN}`);
  await page.waitForURL(/\/drafts\/[0-9a-f-]+$/, { timeout: 10000 }).catch(() => {});
  const newId = (page.url().match(/\/drafts\/([0-9a-f-]+)$/) || [])[1];
  const draftRow = newId ? sql(`select content->>'title' from public.drafts where id = '${newId}' and owner_id = '${uid}'`) : "";
  const untouched = sql(`select title from public.stacks where id = '${sid3}'`) === T3;
  await shot(page, "v10-3-start-another");
  check(
    "V10-3. Start another stack opens a fresh Build: empty title with the caret, nothing from the published Stack, no draft until typing; the first save makes a new draft (new id) and leaves the published Stack alone",
    fresh && noDraftYet && !!newId && newId !== sid3 && newId !== sid && draftRow === `Another ${RUN}` && untouched,
    JSON.stringify({ fresh, noDraftYet, newId, draftRow, untouched }),
  );
  psql(`delete from public.drafts where id = '${newId}'`, false);
}

// V10-4 (Done, new).
{
  const T4 = `Newest ${RUN}`;
  await publishNew(T4);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForURL(/\/profile/, { timeout: 10000 }).catch(() => {});
  await page.getByText(T4, { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
  const tab = clean(await page.getByRole("tab", { selected: true }).innerText().catch(() => ""));
  const text = await page.locator("main").innerText();
  const order = [T4, `Second ${RUN}`, T1, `Older ${RUN}`].map((t) => text.indexOf(t));
  await shot(page, "v10-4-done");
  check(
    "V10-4. Done after a new Stack opens Profile › Stacks with the new Stack first",
    /Stacks/.test(tab) && order.every((i) => i >= 0) && order.every((i, k) => k === 0 || i > order[k - 1]),
    JSON.stringify({ tab, order }),
  );
}

// V10-5 (edit): the Older Stack is last on the profile; editing it keeps it there.
{
  const old = sql(`select id from public.stacks where author_id = '${uid}' and title = 'Older ${RUN}'`);
  const addr = readable(old);
  await page.goto(APP + `/s/${old}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByLabel("Description").fill("Edited for V10.");
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const catTab = page.locator("[data-fz-tab=category]");
  if ((await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const shown = await live();
  const screen = shown && (await actionsShown());
  const sameAddr = readable(old) === addr && new URL(page.url()).pathname === addr;
  await page.getByRole("button", { name: "Share your Stack" }).click();
  const sheet = page.getByRole("dialog", { name: "Share stack" });
  await page.getByRole("tab", { name: /Link/ }).click({ timeout: 5000 }).catch(() => {});
  const shared = await sheet.getByText(`${new URL(APP).host}${addr}`).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.keyboard.press("Escape");
  // The Published screen's sheet closes with its × (the tabs sit where the dark top edge was, Dec 6).
  if (await sheet.isVisible().catch(() => false)) await page.getByRole("button", { name: "Close", exact: true }).first().click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForURL(/\/profile/, { timeout: 10000 }).catch(() => {});
  await page.getByText(`Older ${RUN}`, { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
  const text = await page.locator("main").innerText();
  const last = text.indexOf(`Older ${RUN}`) > text.indexOf(`Published ${RUN}`) && text.indexOf(`Published ${RUN}`) >= 0;
  // Start another from an edit's Published screen.
  await page.goto(APP + `/s/${old}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await live();
  await page.getByRole("button", { name: "Start another stack" }).click();
  await page.waitForURL(/\/new$/, { timeout: 10000 }).catch(() => {});
  const title = page.getByLabel("Title", { exact: true });
  await title.waitFor();
  const fresh = (await title.inputValue()) === "" && !(await page.getByText("Editing a published stack").count());
  check(
    "V10-5. Publishing an edit shows the same screen on the same address; Share uses that address; Done shows the Stack in its old place, not moved first; Start another opens a fresh Build, not the edit",
    screen && sameAddr && shared && last && fresh,
    JSON.stringify({ shown, screen, sameAddr, shared, last, fresh }),
  );
}

// V10-6 (privacy): Invite Only (unlisted) shares; Private asks first and stays hidden.
{
  const setVis = async (v) => {
    await page.getByRole("button", { name: "Finalize" }).click();
    await page.getByText("2/2 · Finalize").waitFor();
    const t = page.locator("[data-fz-tab=privacy]");
    await t.click();
    await page.locator("#fz-panel").getByRole("button", { name: new RegExp(`^${v}`) }).first().click();
    await page.keyboard.press("Escape");
  };
  const publishAs = async (title, v) => {
    await page.goto(APP + "/new");
    await page.getByLabel("Title", { exact: true }).fill(title);
    await openPick(page);
    const h = page.getByRole("textbox", { name: "Item heading" }).first();
    await h.click();
    await h.fill("Only pick");
    await page.getByRole("button", { name: "Done", exact: true }).first().click();
    await page.waitForTimeout(1600);
    await setVis(v);
    const catTab = page.locator("[data-fz-tab=category]");
    if ((await catTab.innerText()).includes("None")) {
      await catTab.click();
      await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    return live();
  };
  const TU = `Link only ${RUN}`;
  const okU = await publishAs(TU, "Invite Only");
  const uidU = idOf(TU);
  await page.getByRole("button", { name: "Share your Stack" }).click();
  const sheetU = await page.getByRole("dialog", { name: "Share stack" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  // One name on screen (Nov 30): Invite Only, never Unlisted. The note is on the Link tab (Dec 6).
  if (sheetU) await page.getByRole("tab", { name: /Link/ }).click();
  const noteU = sheetU && (await page.getByRole("dialog", { name: "Share stack" }).getByText("Invite Only: only people with this link can open the page.").isVisible());
  const screensU = [clean(await page.locator("body").innerText())];
  await page.keyboard.press("Escape");
  // Its page and your profile's Private & Invite Only list (Manage stacks was retired in P10).
  for (const path of [readable(idOf(TU)), "/profile?list=private"]) {
    await page.goto(APP + path);
    await page.getByText(TU, { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
    screensU.push(clean(await page.locator("body").innerText()));
  }
  const unlistedShown = screensU.some((t) => /Unlisted/.test(t.replaceAll(TU, "")));
  const visU = sql(`select visibility from public.stacks where id = '${uidU}'`);
  const outU = await sees(pageOut, readable(uidU), TU);
  const TP = `Private ${RUN}`;
  const okP = await publishAs(TP, "Private");
  const uidP = idOf(TP);
  const visP = sql(`select visibility from public.stacks where id = '${uidP}'`);
  await page.getByRole("button", { name: "Share your Stack" }).click();
  await page.waitForTimeout(600);
  const asked = await page.getByText("This stack is private. Make it public or invite only to share it.").isVisible().catch(() => false);
  const noSheetP = !(await page.getByRole("dialog", { name: "Share stack" }).isVisible().catch(() => false));
  await shot(page, "v10-6-private");
  const outP = await sees(pageOut, readable(uidP), TP);
  const bP = await sees(pageB, readable(uidP), TP);
  // W-2: the privacy sheet's Invite Only row, and the toast for choosing it (the Private Stack becomes Invite Only).
  await page.goto(APP + readable(uidP));
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  const row = page.getByRole("button", { name: /^Invite Only/ }).first();
  const rowText = clean(await row.innerText().catch(() => ""));
  await row.click();
  const toastW = await page.getByText("Now invite only · anyone with the link can view").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check(
    "W-2. The Who can see this stack? sheet's Invite Only row says Anyone with the link can view. Hidden from your profile, the feed and search; choosing it toasts Now invite only · anyone with the link can view",
    rowText.includes("Invite Only") && rowText.includes("Anyone with the link can view. Hidden from your profile, the feed and search") && toastW,
    JSON.stringify({ rowText, toastW }),
  );
  check(
    "V10-6. An Invite Only Stack's Share opens the share sheet, whose Link tab says Invite Only: only people with this link can open the page. (no Unlisted on the Published screen, share sheet, Stack page or Manage stacks), and its link works signed out; a Private one asks to change its privacy instead of sharing, and its address shows nothing to a signed-out visitor or a second account",
    okU && visU === "unlisted" && sheetU && noteU && !unlistedShown && outU === "stack" && okP && visP === "private" && asked && noSheetP && outP === "nothing" && bP === "nothing",
    JSON.stringify({ okU, visU, sheetU, noteU, unlistedShown, outU, okP, visP, asked, noSheetP, outP, bP }),
  );
}

// V10-7 (blocked): an account A blocked doesn't see the shared Stack.
{
  const x = await sees(pageX, readable(sid), T1);
  const xById = await sees(pageX, `/s/${sid}`, T1);
  check("V10-7. An account the author blocked opens the shared address (and /s/{id}) and doesn't see the Stack", x === "nothing" && xById === "nothing", JSON.stringify({ x, xById }));
}

// V10-8 (widths): the Published screen at 320, 390, 430 and a 1280 desktop.
{
  const sizes = [
    { w: 320, h: 640, mobile: true },
    { w: 390, h: 844, mobile: true },
    { w: 430, h: 932, mobile: true },
    { w: 1280, h: 800, mobile: false },
  ];
  const out = {};
  for (const [i, z] of sizes.entries()) {
    await page.setViewportSize({ width: z.w, height: z.h });
    await publishNew(`Width ${z.w} ${RUN}`);
    const fit = await page.evaluate((names) => {
      const btns = [...document.querySelectorAll("button")].filter((b) => names.includes(b.textContent.trim()));
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      return {
        n: btns.length,
        inside: btns.every((b) => {
          const r = b.getBoundingClientRect();
          return r.left >= 0 && r.right <= vw && r.top >= 0 && r.bottom <= vh && r.height >= 40;
        }),
        sideways: document.documentElement.scrollWidth > vw,
      };
    }, actions);
    await shot(page, `v10-8-${z.w}`);
    out[z.w] = fit;
    if (i === sizes.length - 1) await page.setViewportSize({ width: 390, height: 844 });
  }
  check(
    "V10-8. At 320, 390 and 430 px and on a 1280 px desktop, the three actions are on screen, at least 40 px tall, with nothing scrolling sideways",
    Object.values(out).every((f) => f.n === 3 && f.inside && !f.sideways),
    JSON.stringify(out),
  );
}

await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
