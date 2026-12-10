// The edit screen's toolbar at the top (docs/party-mode-build-plan.md › Edit screen, Dec 10; handoff
// project/party-mode/editor-dec10 § 1; checks E-1, E-2, E-3 and ED-A1): it takes the Exit / Save draft row while a pick
// or heading is open, or once opened from the top row's button; Done closes it; tapping the title, the description or
// empty space closes it. Runs only against the disposable test environment (web/e2e/README.md), after the same
// read-only target checks as the other runners. It writes only to the account it creates (tb.<run>.*@stack.test) and
// removes it at the end, with its drafts.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/editor-toolbar.e2e.mjs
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
  const email = `tb.${RUN}.${label}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Toolbar ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}



const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const SHOTS = process.env.SHOTS || "";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));

const toolbar = page.locator("header [role=toolbar]");
const topRow = async () => ({
  toolbar: await toolbar.count(),
  exit: await page.getByRole("button", { name: "Exit" }).isVisible().catch(() => false),
  saveDraft: await page.getByRole("button", { name: "Save draft" }).isVisible().catch(() => false),
  finalize: await page.getByRole("button", { name: "Finalize" }).isVisible().catch(() => false),
  open: await page.locator("[data-line-box]").count(),
});
const closedOk = (r) => r.toolbar === 0 && r.exit && r.saveDraft && r.open === 0;
const openOk = (r) => r.toolbar === 1 && !r.exit && !r.saveDraft && !r.finalize;
const emptyRow = () => page.getByText("Empty item — tap to write");
/** A tap at a blank spot of the editor's page (no field, pick, button or link under it). */
const blankTap = async () => {
  const pt = await page.evaluate(() => {
    const sc = document.querySelector("[class*=__scroll]");
    const r = sc.getBoundingClientRect();
    for (let y = r.bottom - 20; y > r.top + 40; y -= 10) {
      const el = document.elementFromPoint(r.left + 6, y);
      if (el && sc.contains(el) && !el.closest("textarea, input, button, a, [role=button], [data-line-box], [role=menu], [role=toolbar]")) return { x: r.left + 6, y };
    }
    return null;
  });
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(150);
};

// E-1: a new Stack: the title has the caret, Exit / Save draft at the top, the empty pick a row to tap, no toolbar.
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.waitForTimeout(400);
const e1 = { ...(await topRow()), focus: await page.evaluate(() => document.activeElement?.getAttribute("data-fid")), row: await emptyRow().count() };
await shot("e1-new");
check("E-1. A new Stack: caret in the title, Exit and Save draft at the top, one empty pick as a row to tap, no toolbar", closedOk(e1) && e1.focus === "title" && e1.row === 1, JSON.stringify(e1));
await page.keyboard.type(`Toolbar ${RUN}`);

// E-2: opening a pick puts the toolbar in place of Exit / Save draft (and Finalize goes); tapping the title, the
// description or empty space closes it, the empty pick too.
const e2 = {};
await emptyRow().click();
e2.opened = await topRow();
e2.look = await toolbar.evaluate((row) => {
  const bar = row.parentElement;
  const cs = getComputedStyle(bar);
  const head = document.querySelector("header").getBoundingClientRect();
  return {
    border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    radius: cs.borderTopLeftRadius,
    shadow: cs.boxShadow,
    inHeader: bar.getBoundingClientRect().top >= head.top && bar.getBoundingClientRect().bottom <= head.bottom,
    // Every button wholly inside the bar at 375 wide (nothing scrolled out of sight).
    // and each label within its button.
    labelsFit: [...bar.querySelectorAll("[class*=toolLabel]")].every((l) => l.scrollWidth <= l.closest("button").clientWidth),
    allShown: (() => {
      const rr = row.getBoundingClientRect();
      return row.scrollWidth <= row.clientWidth + 1 && [...row.querySelectorAll("button")].every((b) => b.getBoundingClientRect().right <= rr.right + 0.5 && b.getBoundingClientRect().left >= rr.left - 0.5);
    })(),
    labels: [...bar.querySelectorAll("button")].map((b) => (b.getAttribute("aria-label") === "Done editing" ? "Done" : b.innerText.trim().split("\n").at(-1).trim())),
    label: getComputedStyle(bar.querySelector("[class*=toolLabel]")).fontSize + "/" + getComputedStyle(bar.querySelector("[class*=toolLabel]")).fontWeight,
  };
});
await shot("e2-open");
await page.getByLabel("Title").click();
await page.waitForTimeout(150);
e2.title = await topRow();
// The empty pick went with it; Add item opens a new one.
e2.titleRowGone = (await emptyRow().count()) === 0;
await page.getByRole("button", { name: "Add item" }).click();
await page.getByLabel("Description").click();
await page.waitForTimeout(150);
e2.desc = await topRow();
await page.getByRole("button", { name: "Add item" }).click();
await blankTap();
e2.blank = await topRow();
check(
  "E-2. Opening a pick puts the toolbar (2px ink border, 18px corners, 3px ink shadow; 9px/700 labels; Section, Numbered, Bulleted, Link, Tags, Location, Undo, Done, all in view at 375 wide) in place of Exit / Save draft, and Finalize goes; tapping the title, the description or empty space closes it, even with the pick empty",
  openOk(e2.opened) && e2.opened.open === 1 && e2.look.border === "2px solid" && e2.look.radius === "18px" && /3px 3px 0px/.test(e2.look.shadow) && e2.look.inHeader && e2.look.allShown && e2.look.labelsFit &&
    e2.look.labels.join("|") === "Section|Numbered|Bulleted|Link|Tags|Location|Undo|Done" && e2.look.label === "9px/700" &&
    closedOk(e2.title) && e2.titleRowGone && closedOk(e2.desc) && closedOk(e2.blank),
  JSON.stringify(e2),
);

// Two picks and a heading to work with.
await page.getByRole("button", { name: "Show toolbar" }).click();
await page.getByRole("button", { name: "Numbered", exact: true }).click();
await page.keyboard.type("Fuunji");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("Nagi");
await page.getByRole("button", { name: "Done editing" }).click();
await page.waitForTimeout(200);

// ED-A1: with nothing open the top row's toolbar button opens the toolbar; Section there adds a section at the end and
// opens it; Done closes it all, Exit and Save draft back.
const a1 = {};
a1.button = await page.getByRole("button", { name: "Show toolbar" }).isVisible();
await page.getByRole("button", { name: "Show toolbar" }).click();
a1.opened = await topRow();
await page.getByRole("button", { name: "Section", exact: true }).click();
await page.keyboard.type("Shinjuku");
a1.heading = await page.evaluate(() => {
  const els = [...document.querySelectorAll("textarea[aria-label='Section title'], [class*=__line] [class*=__head]")];
  return { last: els.at(-1)?.value ?? els.at(-1)?.textContent, focused: document.activeElement?.getAttribute("aria-label") };
});
await page.getByRole("button", { name: "Done editing" }).click();
await page.waitForTimeout(150);
a1.closed = await topRow();
await page.getByRole("button", { name: "Show toolbar" }).click();
await page.getByRole("button", { name: "Done editing" }).click();
a1.closedAgain = await topRow();
check(
  "ED-A1. With nothing open the top row's toolbar button opens the toolbar; Section adds a section at the end and opens it; Done closes it, Exit and Save draft back",
  a1.button && openOk(a1.opened) && a1.opened.open === 0 && a1.heading.last === "Shinjuku" && a1.heading.focused === "Section title" && closedOk(a1.closed) && closedOk(a1.closedAgain),
  JSON.stringify(a1),
);

// E-3: with nothing open, tapping a section heading opens it with the toolbar, and it stays open.
await page.getByRole("textbox", { name: "Section title" }).click();
await page.waitForTimeout(500);
const e3 = { ...(await topRow()), focused: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) };
await shot("e3-heading");
check("E-3. With nothing open, tapping a section heading opens it with the toolbar, and it stays open", openOk(e3) && e3.focused === "Section title", JSON.stringify(e3));
await page.getByRole("button", { name: "Done editing" }).click();

// The toolbar fits a 320-wide phone without the page scrolling sideways.
await page.setViewportSize({ width: 320, height: 640 });
await page.getByText("Nagi", { exact: true }).click();
await page.waitForTimeout(200);
const fit = await page.evaluate(() => {
  const bar = document.querySelector("header [role=toolbar]").parentElement.getBoundingClientRect();
  return { sideways: document.documentElement.scrollWidth > innerWidth, right: Math.round(bar.right), width: innerWidth };
});
await shot("fit-320");
check("ED-A2. At 320 wide the toolbar stays on screen and the page doesn't scroll sideways", !fit.sideways && fit.right <= fit.width, JSON.stringify(fit));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
