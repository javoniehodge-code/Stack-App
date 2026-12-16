// The page stays still behind a sheet, and scrolls again once it closes (Dec 16): Safari's Responsive Design Mode kept
// the old `html:has([aria-modal="true"])` lock applied after a sheet had closed, so the page wouldn't scroll. The lock
// is now <html data-modal-open>, set and cleared by useModalScrollLock. Read-only: signed out, it opens and closes the
// sign-in sheet on a public Stack's link page and writes nothing.
//
//   APP_URL=http://localhost:3000 STACK_PATH=/<handle>/<slug> node web/e2e/modal-scroll-lock.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { createRequire } from "node:module";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const APP = process.env.APP_URL || refuse("set APP_URL");
const PATH = process.env.STACK_PATH || refuse("set STACK_PATH (a public Stack, e.g. /stackapp/some-stack)");
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) refuse(`${APP} isn't local`);

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const errors = [];
try {
  const c = await browser.newContext({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  await p.goto(new URL(PATH, APP).toString(), { waitUntil: "networkidle" });
  const state = () =>
    p.evaluate(() => ({
      attr: document.documentElement.hasAttribute("data-modal-open"),
      overflow: getComputedStyle(document.documentElement).overflow,
      modals: document.querySelectorAll('[aria-modal="true"]').length,
    }));

  // ML-1: nothing in the page's styles locks scrolling through :has() (the rule Safari kept applying).
  const hasLocks = await p.evaluate(() => {
    const out = [];
    const walk = (rules) => {
      for (const r of rules) {
        if (r.selectorText && r.selectorText.includes(":has(") && /overflow/.test(r.style.cssText) && /(^|[\s,(])(html|:root|body)\b/.test(r.selectorText)) out.push(r.selectorText);
        if (r.cssRules) walk(r.cssRules);
      }
    };
    for (const s of document.styleSheets) {
      try {
        walk(s.cssRules);
      } catch {}
    }
    return out;
  });
  check("ML-1 no :has() scroll lock on html, :root or body", hasLocks.length === 0, hasLocks.join(" | "));

  const s0 = await state();
  check("ML-2 no lock with no sheet open", !s0.attr && s0.overflow !== "hidden", JSON.stringify(s0));

  const open = async () => {
    const b = p.getByRole("button", { name: /Join free/ }).first();
    await b.scrollIntoViewIfNeeded();
    const bb = await b.boundingBox();
    await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.waitForSelector('[aria-modal="true"]');
    await p.waitForTimeout(100);
  };
  const scrolls = async () => {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.mouse.move(195, 400);
    await p.mouse.wheel(0, 300);
    await p.waitForTimeout(300);
    return p.evaluate(() => window.scrollY > 0);
  };
  const ways = {
    backdrop: () => p.touchscreen.tap(195, 40),
    Escape: () => p.keyboard.press("Escape"),
    Back: () => p.goBack(),
  };
  for (const [way, close] of Object.entries(ways)) {
    await open();
    const s1 = await state();
    check(`ML-3 sheet open (${way}): locked`, s1.modals === 1 && s1.attr && s1.overflow === "hidden", JSON.stringify(s1));
    await close();
    await p.waitForFunction(() => !document.querySelector('[aria-modal="true"]'));
    await p.waitForTimeout(100);
    const s2 = await state();
    check(`ML-4 closed with ${way}: lock gone`, !s2.attr && s2.overflow !== "hidden", JSON.stringify(s2));
    check(`ML-5 closed with ${way}: the page scrolls`, await scrolls());
  }

  // ML-6: a sheet that stops being modal without leaving the page lets go too.
  await open();
  await p.evaluate(() => document.querySelector('[aria-modal="true"]').removeAttribute("aria-modal"));
  await p.waitForTimeout(100);
  const s3 = await state();
  check("ML-6 aria-modal removed: lock gone", !s3.attr && s3.overflow !== "hidden", JSON.stringify(s3));
} finally {
  await browser.close();
}
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(problems.length ? `\n${problems.length} failed` : "\nall passed");
process.exit(problems.length ? 1 : 0);
