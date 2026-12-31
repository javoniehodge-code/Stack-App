// Desktop pack (Dec 23): the profile at desktop widths and the sidebar that replaces the bottom bar from 900px wide.
// Phone widths (under 900) must look exactly as before; the same addresses work at every width, including when the
// window is resized with the page open.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (desk.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/desktop-profile.e2e.mjs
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
  const email = `desk.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Desk ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`d${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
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
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
psql(
  `update public.profiles set bio = 'Coffee and small decisions.', profession = 'Designer', location_name = 'San Juan', show_follow_counts = true where id = '${uid}'`,
  false,
);
const line = (t) =>
  `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (let i = 1; i <= 6; i++)
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'S${i} ${RUN}', '[{"label":null,"lines":[${line("pick")}]}]', 'published', 'public', 1, now() - interval '${i} days')`,
    false,
  );
const shot = async (pg, name) =>
  SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));

/** Where things are at this width: the sidebar, the bottom bar, the profile's head and tiles. */
const measure = (pg) =>
  pg.evaluate(() => {
    const box = (el) => (el ? el.getBoundingClientRect() : null);
    const shown = (el) =>
      !!el && getComputedStyle(el).display !== "none" && box(el).width > 0;
    const side = document.querySelector("[data-sidebar]");
    const bar = document.querySelector("nav[aria-label=Main]");
    const tiles = [...document.querySelectorAll("[data-tile-id]")].map(box);
    const top = tiles.length ? tiles[0].top : 0;
    const avatar = box(
      document
        .querySelector("main h1")
        ?.closest("main")
        ?.querySelector("[class*=heroAvatar]"),
    );
    const name = box(document.querySelector("main h1"));
    const main = box(document.querySelector("main[data-wide]"));
    const label = side?.querySelector("[aria-current=page] [class*=sideLabel]");
    return {
      side: shown(side) ? Math.round(box(side).width) : 0,
      sideLabel: !!label && box(label).width > 1,
      bar: shown(bar) && box(bar).width > 0,
      perRow: tiles.filter((t) => Math.abs(t.top - top) < 2).length,
      beside: !!avatar && !!name && avatar.right <= name.left,
      main: main && {
        left: Math.round(main.left),
        width: Math.round(main.width),
      },
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });
const at = async (w, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  return measure(page);
};

// D-1: phone widths: the bottom bar, no sidebar, the 440 column; nothing wider than the window.
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
const d1 = { w375: await at(375, 812), w899: await at(899) };
await shot(page, "d1-375");
check(
  "D-1. Under 900 wide the profile is the phone layout: bottom bar, no sidebar, the photo above the name, two tiles a row, nothing sideways",
  [d1.w375, d1.w899].every(
    (m) =>
      m.bar && m.side === 0 && !m.beside && m.perRow === 2 && m.scrollX <= 0,
  ),
  JSON.stringify(d1),
);

// D-2: 900-1023: an icon sidebar (76), no bottom bar; the profile tabs pack's boxes (photo above the name in the left
// box), two tiles a row in the right box.
const d2 = {
  w900: await at(900),
  w1000: await at(1000, 768),
  w1023: await at(1023),
};
await shot(page, "d2-1000");
check(
  "D-2. From 900 to 1023 the sidebar is 76 wide with icons only, the bottom bar is gone, the photo sits above the name (left box) and the tiles run two a row (three once the box has room, at 1023)",
  [d2.w900, d2.w1000, d2.w1023].every(
    (m) =>
      !m.bar &&
      m.side === 76 &&
      !m.sideLabel &&
      !m.beside &&
      m.scrollX <= 0,
  ) && d2.w900.perRow === 2 && d2.w1000.perRow === 2 && d2.w1023.perRow === 3,
  JSON.stringify(d2),
);

// D-3: 1024 and up (Javonie, Dec 23: the words fit on a laptop): the 240 sidebar with names (Profile current); the boxes
// fill the space beside it, three tiles a row once the right box has room (two at 1024).
const d3 = {
  w1024: await at(1024, 768),
  w1280: await at(1280),
  w1440: await at(1440),
  w1920: await at(1920, 1080),
};
await page.setViewportSize({ width: 1440, height: 900 });
await shot(page, "d3-1440");
const centred = (m, w) =>
  Math.abs(m.main.left - (240 + (w - 240 - m.main.width) / 2)) <= 1;
check(
  "D-3. From 1024 the sidebar is 240 wide with names (Profile current); the page fills the space beside it and the tiles run two a row at 1024, three from 1280",
  [d3.w1024, d3.w1280, d3.w1440, d3.w1920].every(
    (m) =>
      !m.bar && m.side === 240 && m.sideLabel && !m.beside && m.scrollX <= 0,
  ) &&
    d3.w1024.perRow === 2 &&
    [d3.w1280, d3.w1440, d3.w1920].every((m) => m.perRow === 3) &&
    d3.w1440.main.width === 1200 &&
    centred(d3.w1440, 1440) &&
    centred(d3.w1920, 1920),
  JSON.stringify(d3),
);

// D-4: the same controls work on a desktop (and after a tab, a sheet and Back, the sidebar's Profile still goes there:
// Dec 31 it stayed on Explore): the Lists tab opens Lists, Edit profile opens its sheet, the
// sidebar's Explore and Profile links go where the bar's do.
await page.getByRole("tablist", { name: "Profile" }).getByRole("tab", { name: "Lists", exact: true }).click();
await page.waitForTimeout(400);
const d4 = {
  url: new URL(page.url()).search,
  pill: await page
    .getByRole("tablist", { name: "Profile" }).getByRole("tab", { name: "Lists", exact: true })
    .getAttribute("aria-selected"),
};
await page.getByRole("button", { name: "Edit profile" }).click();
d4.edit = await page.getByRole("dialog").count();
// Edit profile closes with Back or its backdrop (not Escape).
await page.goBack();
await page.waitForTimeout(500);
d4.closed = (await page.getByRole("dialog").count()) === 0;

// D-8: an open sheet's backdrop covers the whole window (the sidebar and both sides of the profile), so nothing
// behind it can be clicked; the sheet itself stays 440 wide, centred. Edit profile, Connect, ⋯ and Share profile.
const covered = () =>
  page.evaluate(() => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].pop();
    // The backdrop: the dialog's outermost fixed ancestor (or the dialog itself, for a full-screen sheet).
    let scrim = dialog;
    for (let el = dialog; el && el !== document.body; el = el.parentElement)
      if (getComputedStyle(el).position === "fixed") scrim = el;
    const explore = document
      .querySelector("[data-sidebar] a[href='/explore']")
      .getBoundingClientRect();
    const blocked = (x, y) => scrim.contains(document.elementFromPoint(x, y));
    const d = dialog.getBoundingClientRect();
    return {
      sidebar: blocked(
        explore.left + explore.width / 2,
        explore.top + explore.height / 2,
      ),
      left: blocked(innerWidth * 0.3, 40),
      right: blocked(innerWidth - 20, 40),
      // A sheet keeps its column; a full-screen one (Share profile) is the backdrop itself.
      width: dialog === scrim ? 0 : Math.round(d.width),
      centre:
        dialog === scrim
          ? 0
          : Math.round(d.left + d.width / 2 - innerWidth / 2),
    };
  });
const d8 = {};
for (const [name, open] of [
  ["edit", () => page.getByRole("button", { name: "Edit profile" }).click()],
  [
    "connect",
    () => page.locator("main").getByRole("button", { name: "Connect" }).click(),
  ],
  [
    "share",
    () =>
      page
        .locator("main")
        .getByRole("button", { name: "Share profile" })
        .click(),
  ],
]) {
  await open();
  await page.getByRole("dialog").first().waitFor();
  await page.waitForTimeout(500);
  d8[name] = await covered();
  if (name === "edit") await shot(page, "d8-edit-profile-1440");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  if (await page.getByRole("dialog").count()) {
    await page.goBack();
    await page.waitForTimeout(500);
  }
}
check(
  "D-8. At 1440 an open sheet (Edit profile, Connect, Share profile) covers the whole window: the sidebar and the page beside it can't be clicked; the sheet stays at most 440 wide, centred",
  Object.values(d8).every(
    (m) =>
      m.sidebar &&
      m.left &&
      m.right &&
      m.width <= 440 &&
      Math.abs(m.centre) <= 1,
  ),
  JSON.stringify(d8),
);
await page
  .getByRole("navigation", { name: "Main menu" })
  .getByRole("link", { name: "Explore" })
  .click();
await page.waitForURL("**/explore");
d4.explore = new URL(page.url()).pathname;
await page
  .getByRole("navigation", { name: "Main menu" })
  .getByRole("link", { name: "Profile" })
  .click();
await page.waitForURL((u) => u.pathname === "/profile", { waitUntil: "commit", timeout: 10000 }).catch(() => {});
d4.profile = new URL(page.url()).pathname;
check(
  "D-4. On a desktop the Lists tab opens Lists (?tab=lists), Edit profile opens its sheet, and the sidebar's Explore and Profile go there",
  d4.url.includes("tab=lists") &&
    d4.pill === "true" &&
    d4.edit >= 1 &&
    d4.closed &&
    d4.explore === "/explore" &&
    d4.profile === "/profile",
  JSON.stringify(d4),
);

// D-5: one address at every width: resizing with the page open switches layouts without a reload, and back.
await page.goto(APP + "/" + handle);
await page.waitForURL("**/profile");
await page.evaluate(() => (window.__same = 1));
const d5 = {
  wide: await at(1440),
  phone: await at(390, 844),
  again: await at(1000),
};
d5.same = await page.evaluate(() => window.__same === 1);
check(
  "D-5. /{handle} (your own, forwarded to /profile) works at every width, and resizing the open page switches between the layouts without reloading",
  d5.wide.side === 240 &&
    d5.phone.side === 0 &&
    d5.phone.bar &&
    d5.again.side === 76 &&
    d5.same,
  JSON.stringify(d5),
);

// D-6: someone else's profile and the signed-out link page at 1440: Follow on the right, the sidebar's Sign in and
// Join free when signed out, the Join free bar centred over the profile.
const ctxB = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const pageB = await ctxB.newPage();
await pageB.goto(APP + "/" + handle);
await pageB.getByRole("heading", { level: 1 }).waitFor();
await pageB.waitForTimeout(500);
await shot(pageB, "d6-signed-out-1440");
const d6 = await pageB.evaluate(() => {
  const box = (el) => el?.getBoundingClientRect();
  const side = document.querySelector("[data-sidebar]");
  const follow = [...document.querySelectorAll("main button")].find((b) =>
    /^Follow/.test(b.textContent.trim()),
  );
  const name = box(document.querySelector("main h1"));
  const join = box(document.querySelector("[data-join-bar]"));
  const main = box(document.querySelector("main[data-wide]"));
  return {
    signIn:
      !!side &&
      [...side.querySelectorAll("button")].some(
        (b) => b.textContent.trim() === "Sign in",
      ),
    joinFree:
      !!side &&
      [...side.querySelectorAll("button")].some(
        (b) => b.textContent.trim() === "Join free",
      ),
    followUnder: !!follow && box(follow).top > name.bottom,
    joinCentred:
      !!join &&
      Math.abs(join.left + join.width / 2 - (main.left + main.width / 2)) <= 2,
  };
});
check(
  "D-6. Signed out at 1440: the sidebar offers Sign in and Join free, Follow sits under the name (left box), and the Join free bar is centred over the profile",
  d6.signIn && d6.joinFree && d6.followUnder && d6.joinCentred,
  JSON.stringify(d6),
);

// D-7: the editor stays full screen on a desktop (no sidebar, no bar).
await pageB.goto(APP + "/new");
await pageB.waitForTimeout(1000);
const d7 = await pageB.evaluate(() => ({
  side: !!document.querySelector("[data-sidebar]"),
  bar: !!document.querySelector("nav[aria-label=Main]"),
}));
check(
  "D-7. The editor has no sidebar and no bottom bar on a desktop",
  !d7.side && !d7.bar,
  JSON.stringify(d7),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
