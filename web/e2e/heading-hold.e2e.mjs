// Holding a section heading's text (Dec 11, iPhone Safari freeze report: edit a pick, add a section, type its heading,
// tap an existing pick, type again). The row's press-and-hold used to arm on the heading's text field too, so holding
// the text 0.3 s started a row drag: the caret and the selection went, and on iPhone Safari the editor could be left
// stuck. A field being written in never arms the hold now; a heading still moves from its bar (reorder.e2e.mjs V4-4).
//
// Checks, with touch events as on a phone:
//   HH-1. Holding the new heading's text past 0.3 s starts no drag (no drag state at any point) and keeps the caret in
//         the heading; then tapping an existing pick opens it, and text typed there appears and is saved.
//   HH-2. The quick-tap path: the same sequence with a quick tap on the heading instead of a hold; typed text appears
//         and is saved. (The focused element, the open row and the drag state are printed after each tap and after the
//         first keystroke.)
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (hh.<run>.*@stack.test) and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/heading-hold.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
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

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}

/** A new account (email code, then name and username), signed in on `page`. Returns its user id. */
async function signUp(page, label) {
  const email = `hh.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Hold ${label}`);
  await page.getByLabel("Username").fill(`h${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await signUp(page, "a");
const settle = (ms = 350) => page.waitForTimeout(ms);
const bar = page.locator("header [role=toolbar]");
const cdp = await ctx.newCDPSession(page);
/** A finger on an element's text (its left part), held `ms`, then lifted, with touch events. */
async function touch(locator, ms) {
  const b = await locator.boundingBox();
  const p = { x: Math.round(b.x + 30), y: Math.round(b.y + b.height / 2) };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
  const during = [];
  for (let t = 0; t < ms; t += 100) {
    await page.waitForTimeout(100);
    during.push(await state());
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  return during;
}
/** What's focused, which row is open (a pick's or a heading's id) and the drag state (being set up or under way). */
const state = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    const open = document.querySelector("[data-line-box]")?.closest("[data-row-id]") ?? document.querySelector("[class*=sectionBox][data-open]")?.closest("[data-row-id]");
    return {
      focus: a?.getAttribute("aria-label") ?? a?.tagName,
      value: a instanceof HTMLTextAreaElement ? a.value : undefined,
      open: open?.dataset.rowId ?? null,
      openName: open ? (open.querySelector("textarea")?.value ?? "") : null,
      drag: !!document.querySelector("[data-drag]") || !!document.querySelector("[data-dragging]"),
    };
  });
const draftId = () => (new URL(page.url()).pathname.match(/\/drafts\/([0-9a-f-]{36})/) || [])[1];
const lines = () => (JSON.parse(sql(`select content from public.drafts where id = '${draftId()}'`) || "null")?.sections ?? []).flatMap((x) => x.lines);
async function untilSaved(test) {
  for (let i = 0; i < 40; i++) {
    if (draftId() && test(lines())) return true;
    await settle(250);
  }
  return false;
}

async function run(label, holdMs) {
  await page.goto(APP + "/new");
  await page.getByLabel("Title", { exact: true }).fill(`${label} ${RUN}`);
  // Edit a pick.
  await page.getByText("Empty line — tap to write").click();
  await page.keyboard.type("Fuunji tsukemen", { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nagi niboshi", { delay: 15 });
  await settle(600);
  // Add a section and type its heading.
  await bar.getByRole("button", { name: "Section", exact: true }).click();
  await settle();
  await page.keyboard.type("Shinjuku", { delay: 15 });
  await settle(600);
  // Touch the heading's text: held past the threshold, or a quick tap.
  const title = page.getByRole("textbox", { name: "Section title" });
  const during = await touch(title, holdMs);
  await settle(500);
  const afterHold = await state();
  // Tap an existing pick, then type.
  await page.getByText("Fuunji tsukemen", { exact: true }).tap();
  await settle(400);
  const afterTap = await state();
  await page.keyboard.press("End");
  await page.keyboard.type(" X", { delay: 15 });
  const afterKey = await state();
  await page.keyboard.type("YZ", { delay: 15 });
  const after = await state();
  const saved = await untilSaved((ls) => ls.some((l) => l.text === "Fuunji tsukemen XYZ"));
  console.log(`${label}: ${JSON.stringify({ during: during.map((d) => `${d.focus}${d.drag ? "+drag" : ""}`), afterHold, afterTap, afterKey })}`);
  return { during, afterHold, afterTap, afterKey, after, saved };
}

const h = await run("Hold", 700);
check(
  "HH-1. Holding the new heading's text past 0.3 s starts no drag and keeps the caret in the heading; tapping the pick Fuunji then opens it, and text typed there appears and is saved",
  h.during.every((d) => !d.drag && d.focus === "Section title" && d.value === "Shinjuku") && !h.afterHold.drag && h.afterHold.focus === "Section title" &&
    h.afterTap.focus === "Item heading" && h.afterTap.openName === "Fuunji tsukemen" && h.after.value === "Fuunji tsukemen XYZ" && h.saved && !h.after.drag,
  JSON.stringify({ afterHold: h.afterHold, afterTap: h.afterTap, after: h.after, saved: h.saved }),
);
const q = await run("Tap", 0);
check(
  "HH-2. The quick-tap path: tapping the heading's text, then the pick Fuunji, then typing: the text appears and is saved",
  q.afterHold.focus === "Section title" && !q.afterHold.drag && q.afterTap.focus === "Item heading" && q.afterTap.openName === "Fuunji tsukemen" && q.after.value === "Fuunji tsukemen XYZ" && q.saved,
  JSON.stringify({ afterHold: q.afterHold, afterTap: q.afterTap, after: q.after, saved: q.saved }),
);
check("HH-3. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
