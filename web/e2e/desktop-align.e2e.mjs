// Every desktop page starts in the same place (Javonie, Dec 24: "same distance from the toolbar, same beginning height",
// Explore as the guide). From 900 wide each page's first element starts at the left of the shared page frame (a 1080
// column with 40 on each side, centred in the space beside the sidebar) and 32 from the top of the window. Signed out
// and read-only: it opens pages and measures them, nothing else. The signed-in pages (Home with your lists, your
// profile, Inbox, a Stack, a list) are measured by desktop-screens, desktop-stack and desktop-list.
//
//   APP_URL=<local app> STACK_PATH=/<handle>/<slug> PROFILE_PATH=/u/<handle>  node web/e2e/desktop-align.e2e.mjs
import { createRequire } from "node:module";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  STACK = env("STACK_PATH"),
  PROFILE = env("PROFILE_PATH");
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) refuse(`${APP} isn't local`);

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
let failed = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `\n     ${info}`}`);
  if (!ok) failed++;
};

// The first thing on the page: the top of the highest visible box and the left of the leftmost, inside <main>.
const firstBox = (page) =>
  page.evaluate(() => {
    const side = document.querySelector("[data-sidebar]");
    const sideRight = side && getComputedStyle(side).display !== "none" ? side.getBoundingClientRect().right : 0;
    const boxes = [...document.querySelectorAll("main *")]
      .filter((e) => {
        const cs = getComputedStyle(e);
        return cs.display !== "contents" && cs.visibility !== "hidden" && (e.children.length === 0 || /^(BUTTON|A|H1|H2|INPUT|svg)$/.test(e.tagName) || e.getAttribute("role") === "tablist");
      })
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    return {
      sideRight,
      top: Math.round(Math.min(...boxes.map((r) => r.top + scrollY))),
      left: Math.round(Math.min(...boxes.map((r) => r.left))),
      frameLeft: Math.round(sideRight + Math.max(0, (innerWidth - sideRight - 1160) / 2) + 40),
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

const pages = [
  ["Explore", "/explore"],
  ["Home", "/"],
  ["a profile", PROFILE],
  ["a Stack's link page", STACK],
];
for (const w of [900, 1024, 1440, 1920]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  const seen = {};
  for (const [name, path] of pages) {
    await page.goto(APP + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    seen[name] = await firstBox(page);
  }
  // Explore's own first row is its 50-tall search box at 32 (the title is centred on it).
  check(
    `A-1. At ${w} wide Home, a profile and a Stack's link page start where Explore does: at the frame's left, 32 from the top`,
    Object.values(seen).every((m) => Math.abs(m.left - m.frameLeft) <= 1 && m.scrollX <= 0) &&
      Object.entries(seen).every(([n, m]) => (n === "Explore" ? m.top <= 36 : m.top === 32)),
    JSON.stringify(seen),
  );
  await ctx.close();
}

// A-2: signed out, Home has no row of its own at the top: Sign in and Join free are in the sidebar, stacked, as on
// every page; the light/dark switch is at the page's far right (level with the first row) where there's room, and in
// the sidebar from 1200 to 1319, where the blank column right of the categories is too narrow (Javonie, Dec 24).
for (const w of [1024, 1250, 1440]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(APP + "/", { waitUntil: "networkidle" });
  const m = await page.evaluate(() => {
    const shown = (root, re) => [...root.querySelectorAll("button")].filter((b) => re.test(b.textContent.trim() || b.getAttribute("aria-label") || "") && b.getBoundingClientRect().width > 0).map((b) => b.getBoundingClientRect());
    const main = document.querySelector("main"),
      side = document.querySelector("[data-sidebar]");
    const sw = shown(main, /light|dark/i)[0];
    const [signIn] = shown(side, /^Sign in$/),
      [join] = shown(side, /^Join free$/);
    const frameRight = main.getBoundingClientRect().right - parseFloat(getComputedStyle(main).paddingRight);
    return {
      mainAuth: shown(main, /^(Sign in|Join free)$/).length > 0,
      mainSwitch: sw ? { top: Math.round(sw.top), atRight: Math.abs(sw.right - frameRight) <= 1 } : null,
      sideSwitch: shown(side, /light|dark/i).length > 0,
      stacked: !!signIn && !!join && join.top >= signIn.bottom && Math.abs(join.left - signIn.left) <= 1,
    };
  });
  const switchOnPage = w !== 1250;
  check(
    `A-2. At ${w} signed out, Home's Sign in and Join free are stacked in the sidebar; the switch is ${switchOnPage ? "at the page's far right, at 32" : "in the sidebar"}`,
    !m.mainAuth && m.stacked && (switchOnPage ? m.mainSwitch?.top === 32 && m.mainSwitch.atRight && !m.sideSwitch : !m.mainSwitch && m.sideSwitch),
    JSON.stringify(m),
  );
  await ctx.close();
}

// A-3: phones are untouched: Home still has its own header with the logo and the switch at the top.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(APP + "/", { waitUntil: "networkidle" });
  const m = await page.evaluate(() => {
    const sw = [...document.querySelectorAll("main header button")].find((b) => /light|dark/i.test(b.getAttribute("aria-label") || ""));
    return { headerSwitch: !!sw && sw.getBoundingClientRect().top < 60, sidebar: getComputedStyle(document.querySelector("[data-sidebar]")).display };
  });
  check("A-3. On a phone Home keeps its header switch and there is no sidebar", m.headerSwitch && m.sidebar === "none", JSON.stringify(m));
  await ctx.close();
}

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
