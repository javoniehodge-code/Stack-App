// Desktop pack (Dec 23): Home, Explore and Inbox at desktop widths. Phone widths (under 900) must look and work exactly as
// before; the same addresses work at every width, including when the window is resized with the page open.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (deskscr.<run>.*@stack.test) and a follow of it, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/desktop-screens.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  MAIL = env("MAILPIT_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SHOTS = process.env.SHOTS || "";
const RUN = Date.now().toString(36);

const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: {
      ...process.env,
      PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "",
    },
  }).trim();
const sql = (q) => psql(q, true);

for (const u of [APP, API, MAIL])
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname))
    refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (
  !(await fetch(`${MAIL}/api/v1/info`)
    .then((r) => r.ok)
    .catch(() => false))
)
  refuse("MAILPIT_URL isn't a Mailpit inbox");
console.log(
  `target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`,
);

const created = [];
const cleanup = () => {
  if (created.length)
    psql(
      `delete from auth.users where email in (${created.map((e) => `'${e}'`).join(",")})`,
      false,
    );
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
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
};

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (
      await fetch(
        `${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json();
    const m = (r.messages || []).find(
      (x) => new Date(x.Created).getTime() > after,
    );
    if (m)
      return ((
        await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()
      ).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}
async function signUp(page, tag) {
  const email = `deskscr.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page
    .getByLabel("New password", { exact: true })
    .fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Screens ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`ds${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) =>
  SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const at = async (w, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
};

/** The Home categories rail and the feed beside it. */
const home = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const rail = document.querySelector(
      "aside[aria-labelledby=home-categories]",
    );
    const shown =
      !!rail &&
      getComputedStyle(rail).display !== "none" &&
      box(rail).width > 0;
    const tiles = shown
      ? [...rail.querySelectorAll("button")].filter((b) => box(b).width > 0)
      : [];
    const feed = box(
      document.querySelector("main [role=tablist]") ||
        document.querySelector("main"),
    );
    return {
      rail: shown,
      tiles: tiles.length,
      beside: shown && !!feed && box(rail).left >= feed.right,
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

// H-1: Home under 1200 wide has no categories rail (phone, half-width laptop, a small laptop window).
await page.goto(APP + "/");
await page.getByRole("tab", { name: "For you" }).waitFor();
const h1 = {};
for (const w of [375, 899, 1024, 1199]) {
  await at(w);
  h1[w] = await home();
}
check(
  "H-1. Under 1200 wide Home has no categories rail and nothing sideways",
  Object.values(h1).every((m) => !m.rail && m.scrollX <= 0),
  JSON.stringify(h1),
);

// H-2: from 1200 the same page grows the rail (also when the window is widened with the page open): all 20 categories,
// beside the feed (600 wide, Javonie Dec 23).
const h2 = { w1200: (await at(1200, 800), await home()) };
h2.w1440 = (await at(1440), await home());
h2.feed = await page.evaluate(() =>
  Math.round(
    document.querySelector("main [class*=feedScroll]").getBoundingClientRect()
      .width,
  ),
);
await shot("home-1440");
check(
  "H-2. From 1200 Home shows all 20 categories in a rail to the right of a 600 wide feed",
  [h2.w1200, h2.w1440].every(
    (m) => m.rail && m.tiles === 20 && m.beside && m.scrollX <= 0,
  ) && h2.feed === 600,
  JSON.stringify(h2),
);

// H-3: a rail tile opens that category in Explore, and Back returns to Home, even after a category was opened from
// Explore itself earlier (Javonie's review: Back mustn't inherit that earlier visit).
await page.goto(APP + "/explore");
await page
  .getByRole("button", { name: /^.*Music$/ })
  .first()
  .click();
await page.waitForURL(/cat=Music/);
await page
  .locator("[data-sidebar]")
  .getByRole("link", { name: "Home" })
  .click();
await page.getByRole("tab", { name: "For you" }).waitFor();
await page
  .locator("aside[aria-labelledby=home-categories]")
  .getByRole("button", { name: /Food & Drink/ })
  .click();
await page.waitForURL(/\/explore\?cat=/);
const h3url = page.url();
await page.getByRole("button", { name: "Back to Explore" }).click();
await page.waitForURL((u) => u.pathname === "/" || u.pathname === "/explore");
await page.waitForTimeout(500);
check(
  "H-3. A rail tile opens that category in Explore, and its Back returns to Home (not an earlier Explore category)",
  /cat=Food/.test(decodeURIComponent(h3url)) &&
    new URL(page.url()).pathname === "/",
  `${h3url} -> ${page.url()}`,
);

// H-4: a short window (500 tall): the rail scrolls on its own, so the last category can still be reached.
await page.goto(APP + "/");
await page.getByRole("tab", { name: "For you" }).waitFor();
await at(1440, 500);
const h4 = await page.evaluate(async () => {
  const rail = document.querySelector("aside[aria-labelledby=home-categories]");
  const before = { scroll: rail.scrollHeight, client: rail.clientHeight };
  // Scrolled down the feed a little, the rail is pinned to the window's top; then it scrolls to its end.
  window.scrollTo(0, 300);
  await new Promise((r) => setTimeout(r, 100));
  rail.scrollTop = rail.scrollHeight;
  await new Promise((r) => setTimeout(r, 100));
  const last = [...rail.querySelectorAll("button")]
    .pop()
    .getBoundingClientRect();
  return { ...before, lastInView: last.bottom <= innerHeight && last.top >= 0 };
});
check(
  "H-4. In a short window the categories rail scrolls on its own and the last category comes into view",
  h4.scroll > h4.client && h4.lastInView,
  JSON.stringify(h4),
);

/** Explore's category tiles: how many show, how many a row, and whether More categories shows. */
const explore = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const heading = [...document.querySelectorAll("main h2")].find(
      (h) => h.textContent.trim() === "Categories",
    );
    const grid = heading?.closest("section")?.querySelector("[class*=catGrid]");
    const tiles = grid
      ? [...grid.querySelectorAll("button")].filter((b) => box(b).width > 0)
      : [];
    const top = tiles.length ? box(tiles[0]).top : 0;
    const more = [...document.querySelectorAll("main button")].find((b) =>
      b.textContent.includes("More categories"),
    );
    return {
      shown: tiles.length,
      perRow: tiles.filter((t) => Math.abs(box(t).top - top) < 2).length,
      more: !!more && box(more).width > 0,
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

// E-1: Explore on a phone keeps the first 10 and More categories; 899 the same.
await page.goto(APP + "/explore");
await page.getByRole("heading", { name: "Categories" }).waitFor();
const e1 = {};
for (const w of [375, 899]) {
  await at(w);
  e1[w] = await explore();
}
check(
  "E-1. Under 900 wide Explore shows 10 categories, 2 a row, and More categories",
  Object.values(e1).every(
    (m) => m.shown === 10 && m.perRow === 2 && m.more && m.scrollX <= 0,
  ),
  JSON.stringify(e1),
);
// E-2: wider: all 20 with no button, 4 a row at 900-1279 and 5 a row from 1280.
const e2 = {};
for (const w of [1024, 1440]) {
  await at(w);
  e2[w] = await explore();
}
await shot("explore-1440");
check(
  "E-2. From 900 wide Explore shows all 20 categories with no More categories: 4 a row at 1024, 5 a row at 1440",
  e2[1024].shown === 20 &&
    e2[1024].perRow === 4 &&
    e2[1440].shown === 20 &&
    e2[1440].perRow === 5 &&
    !e2[1024].more &&
    !e2[1440].more,
  JSON.stringify(e2),
);
// E-3: back to a phone width: the phone's 10 and the button again (state isn't lost).
await at(375, 812);
const e3 = await explore();
check(
  "E-3. Narrowing the window again brings back the phone's 10 categories and More categories",
  e3.shown === 10 && e3.more,
  JSON.stringify(e3),
);

// I-1..3: Inbox. Someone follows the account, so there's one row.
psql(
  `insert into public.follows (follower_id, followee_id) select id, '${uid}' from public.profiles where id <> '${uid}' order by created_at limit 1`,
  false,
);
const notices = () =>
  Number(
    psql(
      `select count(*) from public.notifications where recipient_id = '${uid}'`,
      true,
    ),
  );
const inbox = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const main = box(document.querySelector("main[data-wide]"));
    const side = box(document.querySelector("[data-sidebar]"));
    const rm = document.querySelector("main button[aria-label=Remove]");
    const rest =
      side &&
      side.width > 0 &&
      getComputedStyle(document.querySelector("[data-sidebar]")).display !==
        "none"
        ? side.right
        : 0;
    return {
      width: Math.round(main.width),
      // At the left of the shared page frame (1160 with 40 inside, centred beside the sidebar; Dec 24).
      atFrameLeft:
        Math.abs(main.left - (rest + Math.max(0, (innerWidth - rest - 1160) / 2) + 40)) <= 1,
      hoverRemove: !!rm && getComputedStyle(rm).display !== "none",
      visible: !!rm && getComputedStyle(rm).opacity === "1",
      // The ✕ itself (its round dot) whole inside the window and clear of the sidebar.
      inView:
        !!rm &&
        ((d) => d.left >= rest && d.right <= innerWidth)(
          box(rm.firstElementChild),
        ),
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });
await page.goto(APP + "/notifications");
await page.getByText("started following you").waitFor();
const i1 = await inbox();
check(
  "I-1. On a phone Inbox has no hover Remove button (swipe stays the way)",
  !i1.hoverRemove && i1.width <= 440 && i1.scrollX <= 0,
  JSON.stringify(i1),
);
await at(1440);
await page.mouse.move(5, 5);
const i2 = await inbox();
await page.getByText("started following you").hover();
await page.waitForTimeout(300);
const i2b = await inbox();
await shot("inbox-1440");
check(
  "I-2. At 1440 Inbox is one 720 column at the left of the page frame, where Explore starts; Remove appears on hovering a row",
  i2.width === 720 &&
    i2.atFrameLeft &&
    i2.hoverRemove &&
    !i2.visible &&
    i2b.visible &&
    i2.scrollX <= 0,
  JSON.stringify({ i2, i2b }),
);
// I-2b: narrower desktop windows (900 with the icon sidebar, 1024 and 1100 with the wide one): the hovered ✕ still
// shows whole, never clipped by the window's edge (Javonie's review).
const i2c = {};
for (const w of [900, 1024, 1100]) {
  await at(w);
  await page.getByText("started following you").hover();
  await page.waitForTimeout(300);
  i2c[w] = await inbox();
}
check(
  "I-2b. At 900, 1024 and 1100 the hovered Remove ✕ shows whole inside the window, and nothing scrolls sideways",
  Object.values(i2c).every((m) => m.visible && m.inView && m.scrollX <= 0),
  JSON.stringify(i2c),
);
await at(1440);
const before = notices();
await page.locator("main button[aria-label=Remove]").first().click();
await page.getByText("started following you").waitFor({ state: "detached" });
await page.waitForTimeout(800);
check(
  "I-3. Clicking the hover Remove removes the row and its notice",
  before === 1 && notices() === 0,
  `${before} -> ${notices()}`,
);

// H-5: signed out, Home at 1200 and 1440: the categories rail; Sign in and Join free are in the sidebar, as on every
// page (Javonie, Dec 24: their row at Home's top pushed it lower than the other pages). The light/dark switch is at the
// page's far right at 1440, and in the sidebar at 1200, where the feed and categories leave no room for it.
const outCtx = await browser.newContext({
  viewport: { width: 1200, height: 800 },
  deviceScaleFactor: 1,
});
const out = await outCtx.newPage();
await out.goto(APP + "/");
await out.getByRole("tab", { name: "For you" }).waitFor();
const topRight = () =>
  out.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const main = document.querySelector("main[data-wide]");
    const btn = (root, t) =>
      [...root.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === t && box(b).width > 0,
      );
    const side = document.querySelector("[data-sidebar]");
    const signIn = btn(main, "Sign in");
    const rail = document.querySelector(
      "aside[aria-labelledby=home-categories]",
    );
    const sw = [
      ...main.querySelectorAll(
        "button[aria-label*=ight], button[aria-label*=ark]",
      ),
    ].find((b) => box(b).width > 0);
    return {
      rail: !!rail && box(rail).width > 0,
      signIn: !!signIn,
      join: !!btn(main, "Join free"),
      switchInMain: !!sw && box(sw).width > 0,
      sideSignIn: !!btn(side, "Sign in"),
      sideJoin: !!btn(side, "Join free"),
      sideSwitch: [...side.querySelectorAll("button")].some(
        (b) =>
          /ight|ark/.test(b.getAttribute("aria-label") || "") &&
          box(b).width > 0,
      ),
    };
  });
const h5 = { w1200: await topRight() };
await out.setViewportSize({ width: 1440, height: 900 });
await out.waitForTimeout(300);
h5.w1440 = await topRight();
if (SHOTS) await out.screenshot({ path: `${SHOTS}/home-signed-out-1440.png` });
await out.goto(APP + "/explore");
await out.getByRole("heading", { name: "Categories" }).waitFor();
h5.explore = await out.evaluate(() =>
  [...document.querySelectorAll("[data-sidebar] button")].some(
    (b) => b.textContent.trim() === "Sign in",
  ),
);
check(
  "H-5. Signed out, Home shows the categories; Sign in and Join free are in the sidebar; the switch is on the page at 1440, in the sidebar at 1200",
  [h5.w1200, h5.w1440].every(
    (m) => m.rail && !m.signIn && !m.join && m.sideSignIn && m.sideJoin,
  ) &&
    !h5.w1200.switchInMain &&
    h5.w1200.sideSwitch &&
    h5.w1440.switchInMain &&
    !h5.w1440.sideSwitch &&
    h5.explore,
  JSON.stringify(h5),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
