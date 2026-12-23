// Profile share pack (Dec 22): the profile share image and the one-view share sheet, from the test pages
// /dev/profile-share and /dev/share-image (the dev server started with CARD_HARNESS=1; no database).
//   APP_URL=http://localhost:3000 SHOTS=<dir> node web/e2e/profile-share.e2e.mjs
// Checks: no Image / Link tabs; Share, Save image and Copy link in that order; Copy link copies the address and shows
// "✓ Link copied" for about 2 seconds; Save image gives a 1080 × 1920 PNG; what the profile image shows for 0, 3, 6 and
// 14 Stacks, pinned Stacks, no bio, a long bio and hidden counts (its label); white and black. Saves each image and
// each sheet to SHOTS.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const APP = process.env.APP_URL || "http://localhost:3000";
const SHOTS = process.env.SHOTS || "/tmp/profile-share-shots";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error(`refusing to run: ${APP} isn't local`);
  process.exit(2);
}
mkdirSync(SHOTS, { recursive: true });

let failed = 0;
function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== "" ? `  [${detail}]` : ""}`);
}

// What each made-up profile's image should list (its label, after "Share image: profile. ").
const EXPECT = {
  renata: (l) => l.includes("14 Stacks, 8400 Followers, 212 Following") && l.includes("Mexico City Bars (pinned)") && l.endsWith("Cafés to work from, + 8 more") && count(l) === 6,
  none: (l) => l.endsWith("No Stacks yet"),
  three: (l) => count(l) === 3 && !l.includes("more") && !l.includes("(pinned)"),
  six: (l) => count(l) === 6 && !l.includes("more") && (l.match(/\(pinned\)/g) ?? []).length === 3,
  nobio: (l) => count(l) === 5,
  // A two-line bio leaves room for two rows above the tagline: 4 Stacks and "+ 5 more".
  longbio: (l) => l.includes("1250000 Followers") && count(l) === 4 && l.endsWith("+ 5 more"),
  hidden: (l) => !/Stacks, \d+ Followers/.test(l) && count(l) === 4,
};
const TITLES = ["Mexico City Bars", "Tacos worth the line", "CDMX in 4 days", "Small museums, big rooms", "Markets I go back to", "Cafés to work from", "Mezcal bars"];
const count = (l) => TITLES.filter((t) => l.includes(t)).length;

// The dev server's own badge, kept out of the screenshots.
const hideDev = (page) => page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    for (const [key, want] of Object.entries(EXPECT)) {
      if (scheme === "dark" && !["renata", "none"].includes(key)) continue;
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${APP}/dev/profile-share?p=${key}&scheme=${scheme}`);
      const img = page.locator("canvas[data-share-image]");
      await img.waitFor({ timeout: 30000 });
      await hideDev(page);
      const label = (await img.getAttribute("aria-label")).replace(/^Share image: profile\. /, "");
      check(`${scheme} ${key}: the image shows what it should`, want(label), label);
      if (key === "renata") {
        const dialog = page.getByRole("dialog", { name: "Share profile" });
        check(`${scheme}: no Image / Link tabs, no link page preview`, (await page.getByRole("tab").count()) === 0 && (await page.locator("iframe").count()) === 0);
        const buttons = (await dialog.getByRole("button").filter({ visible: true }).allInnerTexts()).map((t) => t.trim()).filter((t) => t && t !== "Close");
        check(`${scheme}: Share, Save image and Copy link; the title for screen readers only`, JSON.stringify(buttons) === JSON.stringify(["Share", "Save image", "Copy link"]) && ((await page.getByText("Share profile", { exact: true }).boundingBox())?.height ?? 0) <= 1, buttons.join("|"));
        // Javonie, Dec 23: a round ✕ at the top left closes the sheet.
        const x = await dialog.getByRole("button", { name: "Close" }).boundingBox();
        check(`${scheme}: a round ✕ at the top left`, !!x && x.x < 30 && x.y < 30 && x.width >= 36 && Math.abs(x.width - x.height) < 1, JSON.stringify(x));
        // Javonie, Dec 22: the image takes the space the top row had.
        const box = await img.boundingBox();
        check(`${scheme}: the image is nearly full width (at least 360 × 640) on a 390×844 phone`, box.width >= 360 && box.height >= 640, JSON.stringify(box));
        await page.screenshot({ path: `${SHOTS}/sheet-${scheme}.png` });
        await dialog.getByRole("button", { name: "Copy link" }).click();
        const pill = page.getByRole("status").filter({ hasText: "Link copied" });
        await pill.waitFor({ timeout: 2000 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/sheet-${scheme}-copied.png` });
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        check(`${scheme}: Copy link copies the profile's address`, copied === `${APP}/renata`, copied);
        await page.waitForTimeout(2400);
        check(`${scheme}: "✓ Link copied" goes after about 2 seconds`, (await pill.count()) === 0);
        // Tapping the image or between the buttons keeps it open; tapping outside the image closes it.
        await img.click();
        await dialog.getByRole("button", { name: "Save image" }).evaluate((b) => b.parentElement.dispatchEvent(new MouseEvent("click", { bubbles: true })));
        const stillOpen = await dialog.isVisible();
        await page.mouse.click(4, 400);
        const closedNow = await page.getByText("Closed", { exact: true }).isVisible();
        check(`${scheme}: tapping the image keeps the sheet open; tapping outside it closes the sheet`, stillOpen && closedNow);
        await page.reload();
        await img.waitFor({ timeout: 30000 });
        await hideDev(page);
        await page.getByRole("dialog", { name: "Share profile" }).getByRole("button", { name: "Close" }).click();
        const closes = await page.evaluate(() => window.__shareCloses);
        check(`${scheme}: one tap on ✕ closes the sheet once (the backdrop doesn't close it again)`, (await page.getByText("Closed", { exact: true }).isVisible()) && closes === 1, String(closes));
        await page.reload();
        await img.waitFor({ timeout: 30000 });
        await hideDev(page);
      }
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save image" }).click()]);
      const file = `${SHOTS}/profile-${key}-${scheme}.png`;
      await dl.saveAs(file);
      const png = readFileSync(file);
      check(`${scheme} ${key}: Save image gives a 1080×1920 PNG named {handle}-on-tundra.png`, png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1920 && /-on-tundra\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
      check(`${scheme} ${key}: no page errors`, !errors.length, errors.join(" | "));
      await ctx.close();
    }
  }

  // A Stack's share sheet: the same frame (no tabs, the three buttons), its images unchanged (share-image-pack.e2e.mjs).
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await page.goto(`${APP}/dev/share-image?s=long`);
  await page.locator("canvas[data-picks]").first().waitFor({ timeout: 30000 });
  await hideDev(page);
  const dialog = page.getByRole("dialog", { name: "Share Stack" });
  const buttons = (await dialog.getByRole("button").filter({ visible: true }).allInnerTexts()).map((t) => t.trim()).filter((t) => t && t !== "Close");
  check("Stack: no tabs or title; Share, Save images and Copy link (and the Next image arrow)", (await page.getByRole("tab").count()) === 0 && JSON.stringify(buttons) === JSON.stringify(["Share", "Save images", "Copy link"]), buttons.join("|"));
  const sx = await dialog.getByRole("button", { name: "Close" }).boundingBox();
  check("Stack: the same round ✕ at the top left", !!sx && sx.x < 30 && sx.y < 30, JSON.stringify(sx));
  check("Stack: several pages keep their 1 / N and arrows", (await page.getByText(/^1 \/ \d$/).count()) >= 1 && (await page.getByRole("button", { name: "Next image" }).count()) === 1);
  await page.screenshot({ path: `${SHOTS}/stack-sheet.png` });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await page.getByRole("status").filter({ hasText: "Link copied" }).waitFor({ timeout: 2000 });
  check("Stack: Copy link copies its address", (await page.evaluate(() => navigator.clipboard.readText())).endsWith("/long"));
  // Opened the app's way (a history entry of its own), ✕ steps back once: the sheet closes and the page stays.
  await page.goto(`${APP}/dev/share-image?s=long&button=1`);
  await page.getByRole("button", { name: "Share" }).click();
  await page.locator("canvas[data-picks]").first().waitFor({ timeout: 30000 });
  await page.getByRole("dialog", { name: "Share Stack" }).getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(1000);
  check("Stack: ✕ closes the sheet and leaves you on the same page", (await page.getByRole("dialog").count()) === 0 && page.url().endsWith("/dev/share-image?s=long&button=1"), page.url());
  await ctx.close();
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
