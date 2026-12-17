// The frosted float bottom bar (docs/profile-v2-plan.md, NV-1 to NV-5): a translucent cream pill over the page; the
// current tab ink on a faint tint; content scrolls under it and its last item clears it on every screen that shows it;
// toasts sit above it; Select mode's Delete bar takes its place.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (nav.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/nav-float.e2e.mjs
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
  const email = `nav.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Nav ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`n${RUN}${tag}`.slice(0, 30));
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
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);




// Enough to scroll: 12 Public Stacks (they also fill the feed) and a follower, so the lists have rows.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (let i = 1; i <= 12; i++)
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Nav ${i} ${RUN}', '[{"label":null,"lines":[${line("One")},${line("Two")},${line("Three")}]}]', 'published', 'public', 3, now() - interval '${i} minutes')`,
    false,
  );
const nav = (pg = page) => pg.getByRole("navigation", { name: "Main" });

// The last thing in the screen's scroll area, scrolled to the end, against the bar's top.
async function clearance(pg, path) {
  await pg.goto(APP + path);
  await pg.waitForTimeout(1500);
  return pg.evaluate(() => {
    const bar = document.querySelector("nav[aria-label=Main]");
    if (!bar) return { bar: false };
    // The page itself (screens that scroll as the page, Dec 4), or the screen's own scroll box.
    const scrollers = [...document.querySelectorAll("main *")].filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.clientHeight > 200;
    });
    const page = !!document.querySelector("[data-page]");
    const sc = page ? document.querySelector("main") : scrollers.sort((a, b) => b.clientHeight - a.clientHeight)[0];
    if (!sc) return { bar: true, scroller: false };
    if (page) window.scrollTo(0, document.documentElement.scrollHeight);
    else sc.scrollTop = sc.scrollHeight;
    const leaves = [...sc.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // Visible content only: not a 1 px screen-reader-only region or anything placed out of the flow.
      return r.height > 2 && r.width > 2 && el.children.length === 0 && cs.visibility !== "hidden" && cs.position !== "absolute" && cs.position !== "fixed";
    });
    const lastBottom = Math.max(...leaves.map((el) => el.getBoundingClientRect().bottom));
    const barTop = bar.getBoundingClientRect().top;
    return { bar: true, scroller: true, page, scrolls: page ? document.documentElement.scrollHeight > innerHeight : sc.scrollHeight > sc.clientHeight, lastBottom: Math.round(lastBottom), barTop: Math.round(barTop), clear: lastBottom <= barTop };
  });
}

// NV-1 / NV-2: the bar's look and place.
await page.goto(APP + "/");
await nav().waitFor();
await page.waitForTimeout(800);
const look = await page.evaluate(() => {
  const bar = document.querySelector("nav[aria-label=Main]");
  const wrap = bar.parentElement;
  const cs = getComputedStyle(bar), ws = getComputedStyle(wrap);
  const r = bar.getBoundingClientRect();
  const tabs = [...bar.querySelectorAll("a")];
  const on = tabs.find((a) => a.hasAttribute("data-on"));
  const off = tabs.find((a) => !a.hasAttribute("data-on") && a.querySelector("[class*=tabLabel]"));
  const label = (a) => getComputedStyle(a.querySelector("[class*=tabLabel]"));
  const pill = bar.querySelector("[class*=createPill]");
  return {
    wrap: { position: ws.position, pointer: ws.pointerEvents, bg: ws.backgroundColor },
    bar: { h: Math.round(r.height), left: Math.round(r.left), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter, border: cs.borderTopWidth, pointer: cs.pointerEvents },
    items: tabs.map((a) => a.getAttribute("aria-label") || a.textContent.trim()),
    hrefs: tabs.map((a) => a.getAttribute("href")),
    on: { bg: getComputedStyle(on).backgroundColor, color: getComputedStyle(on).color, weight: label(on).fontWeight, size: label(on).fontSize, h: Math.round(on.getBoundingClientRect().height) },
    off: { color: getComputedStyle(off).color, weight: label(off).fontWeight, bg: getComputedStyle(off).backgroundColor },
    create: getComputedStyle(pill).backgroundColor,
    icons: [...bar.querySelectorAll("svg")].filter((s) => s.getAttribute("width") === "20").map((s) => s.getAttribute("stroke-width")),
  };
});
// A tap beside the pill reaches the page (the wrap lets it through).
const through = await page.evaluate(() => {
  const bar = document.querySelector("nav[aria-label=Main]").getBoundingClientRect();
  const el = document.elementFromPoint(8, bar.top + bar.height / 2);
  return !!el && !el.closest("[class*=tabBarWrap]");
});
await shot("nv-1-home");
check(
  "NV-1. The bar floats over the page (pinned to the screen, the wrap lets taps through): a 58 px pill, translucent cream with a 16 px blur and a 1 px border, 24 px from each side and at least 22 px from the bottom",
  look.wrap.position === "fixed" && look.wrap.pointer === "none" && look.bar.pointer === "auto" && look.bar.h === 58 && look.bar.left === 24 && look.bar.right === 24 && look.bar.bottom >= 22 &&
    /\/ 0\.74\)|, 0\.74\)/.test(look.bar.bg) && /blur\(16px\)/.test(look.bar.blur) && look.bar.border === "1px" && through,
  JSON.stringify({ ...look, through }),
);
check(
  "NV-2. Items, order and links unchanged (Home, Explore, Create, Profile, Inbox); the current tab is ink on a faint tint at 800, the others muted at 600 (10 px labels, 48 px tabs); Create stays yellow; icons 20 px at stroke 2.2",
  JSON.stringify(look.items) === JSON.stringify(["Home", "Explore", "Create a stack", "Profile", "Inbox"]) && JSON.stringify(look.hrefs) === JSON.stringify(["/", "/explore", "/new", "/profile", "/notifications"]) &&
    /\/ 0\.08\)|, 0\.08\)/.test(look.on.bg) && look.on.weight === "800" && look.off.weight === "600" && look.on.size === "10px" && look.on.h === 48 && look.on.color !== look.off.color &&
    look.off.bg === "rgba(0, 0, 0, 0)" && /oklch\(0\.92 0\.17 100\)|lab\(9[0-9]/.test(look.create) && look.icons.length === 4 && look.icons.every((w) => w === "2.2"),
  JSON.stringify(look),
);

// NV-3: on every screen that shows the bar, the last item scrolls clear of it; hidden routes have none.
const nv3 = {};
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage();
for (const path of ["/", "/explore", "/profile", "/notifications", "/settings", `/u/${handle}/followers`]) nv3[path] = await clearance(page, path);
nv3.visitor = await clearance(pageB, "/" + handle);
for (const path of ["/new", `/s/${sql(`select id from public.stacks where title = 'Nav 1 ${RUN}'`)}`]) {
  await page.goto(APP + path);
  await page.waitForTimeout(1200);
  nv3["hidden " + path.split("/")[1]] = { bar: (await nav().count()) > 0 };
}
await shot("nv-3-profile");
check(
  "NV-3. Home, Explore, Profile, Inbox, Settings, a follow list and someone's profile: scrolled to the end, the last item sits above the bar (Home, Profile and the visitor's profile scroll under it); the editor and a Stack's page show no bar",
  ["/", "/explore", "/profile", "/notifications", "/settings", `/u/${handle}/followers`, "visitor"].every((k) => nv3[k].bar && nv3[k].scroller && nv3[k].clear) &&
    nv3["/"].scrolls && nv3["/profile"].scrolls && nv3.visitor.scrolls && !nv3["hidden new"].bar && !nv3["hidden s"].bar,
  JSON.stringify(nv3),
);
await ctxB.close();

// NV-5: with Stacks ▾ or Drafts ▾ open, a tap over the bar closes the menu (the bar sits below the menu layer), stays
// on Profile and removes the menu's history entry; afterwards the bar navigates as usual. (NV-4 then checks Select.)
const nv5 = {};
const idx = () => page.evaluate(() => navigation.currentEntry?.index ?? -1);
for (const [name, tabName, q] of [["stacks", /Stacks/, ""], ["drafts", /^Drafts/, "?tab=drafts"]]) {
  await page.goto(APP + "/profile" + q);
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await page.waitForTimeout(600);
  const i0 = await idx();
  await page.getByRole("tab", { name: tabName }).click();
  const menu = page.getByRole("menu").first();
  await menu.waitFor();
  const opened = await idx();
  // Where Explore sits on the bar (the bar is under the menu's backdrop now).
  const b = await nav().getByRole("link", { name: "Explore" }).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  const closed = await menu.waitFor({ state: "detached", timeout: 3000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(600);
  nv5[name] = { opened: opened - i0, closed, at: new URL(page.url()).pathname, steps: (await idx()) - i0 };
  // Then the bar works as usual.
  await nav().getByRole("link", { name: "Explore" }).click();
  await page.waitForURL("**/explore", { timeout: 10000 }).catch(() => {});
  nv5[name].navigates = new URL(page.url()).pathname === "/explore";
}
check(
  "NV-5. With Stacks ▾ or Drafts ▾ open, a tap over the bottom bar closes the menu, stays on Profile and leaves no menu history step; then the bar navigates as usual",
  ["stacks", "drafts"].every((k) => nv5[k].opened === 1 && nv5[k].closed && nv5[k].at === "/profile" && nv5[k].steps === 0 && nv5[k].navigates),
  JSON.stringify(nv5),
);

// NV-4: a toast sits above the bar; Select mode's Delete bar takes its place and deletes.
const nv4 = {};
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.getByRole("button", { name: "Profile menu" }).click();
await page.getByRole("dialog", { name: "Profile menu" }).getByRole("button", { name: /Share profile/ }).click();
await page.getByRole("button", { name: "Copy link" }).click();
const toastEl = page.locator("[role=status]", { hasText: "Profile link copied" });
await toastEl.waitFor({ timeout: 5000 });
nv4.toast = { bottom: Math.round((await toastEl.boundingBox()).y + (await toastEl.boundingBox()).height), barTop: Math.round((await nav().boundingBox()).y) };
await shot("nv-4-toast");
await page.waitForTimeout(2200);
await page.getByRole("tab", { name: /Stacks/ }).click();
await page.getByRole("menuitem", { name: "Select stacks" }).click();
const deleteBar = page.getByRole("button", { name: /^Select stacks to delete$|^Delete \d+ stacks?$/ });
await deleteBar.waitFor();
nv4.select = await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => /Select stacks to delete/.test(x.textContent));
  const wrap = b.parentElement;
  return { navGone: !document.querySelector("nav[aria-label=Main]"), wrap: getComputedStyle(wrap).position, pointer: getComputedStyle(b).pointerEvents };
});
await page.locator("[data-tile-id]", { hasText: `Nav 12 ${RUN}` }).first().click();
await deleteBar.click();
await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 stack" }).click();
nv4.deleted = await page.getByText("Stack deleted").waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
nv4.db = sql(`select count(*) from public.stacks where title = 'Nav 12 ${RUN}'`);
await page.waitForTimeout(800);
nv4.navBack = (await nav().count()) > 0;
check(
  "NV-4. A toast sits above the bar; Select mode's Delete bar takes the bar's place (floating, tappable) and deletes; the bar comes back",
  nv4.toast.bottom <= nv4.toast.barTop && nv4.select.navGone && nv4.select.wrap === "fixed" && nv4.select.pointer === "auto" && nv4.deleted && nv4.db === "0" && nv4.navBack,
  JSON.stringify(nv4),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
