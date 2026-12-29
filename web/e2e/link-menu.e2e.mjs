// Link menu + clearer link labels (Javonie, Dec 29), in the signed-out editor (no database). Closed items' links
// open; double-tapping a link in the open item opens Open / Edit / Copy / Remove; labels show site + path.
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/link-menu.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) { console.error("refusing to run: APP_URL isn't local"); process.exit(2); }
const OUT = process.env.OUT || "";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m); };
const b = await chromium.launch();

async function run(name, vp, touch, dark) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  await ctx.route(/instagram\.com/, (r) => r.fulfill({ body: "ok", contentType: "text/html" }));
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  const hide = () => p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await hide();
  await p.locator("textarea").first().click();
  await p.keyboard.type("Best run clubs");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  await head.waitFor();
  await head.fill("www.instagram.com/runthisdown");
  const sub = p.getByRole("textbox", { name: "Item subheading" });
  await sub.fill("https://www.instagram.com/p/C1x2y3z4/?igsh=abc123 is their latest reel");
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const rowText = await row.innerText();
  ok(rowText.includes("instagram.com/runthisdown") && rowText.includes("instagram.com/p/C1x2y3z4"), `${name}: closed labels tell the two links apart (${JSON.stringify(rowText)})`);
  OUT && await p.screenshot({ path: `${OUT}${name}-1-closed.png` });
  // Closed: the link opens in a new tab and the item stays closed.
  const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 4000 }).catch(() => null), row.locator("a").nth(1).click()]);
  ok(!!pop && /instagram\.com\/p\/C1x2y3z4/.test(pop.url()), `${name}: tapping a closed item's link opens it (${pop?.url()})`);
  if (pop) await pop.close();
  ok(!(await head.count()), `${name}: the item stayed closed`);
  // Open it again by tapping its words.
  await row.locator("[class*=subView]").click({ position: { x: 200, y: 5 } }).catch(() => row.click());
  await head.waitFor();
  // Double-tap the heading (all one address).
  const hb = await head.boundingBox();
  if (touch) {
    await p.touchscreen.tap(hb.x + 40, hb.y + hb.height / 2);
    await p.waitForTimeout(120);
    await p.touchscreen.tap(hb.x + 40, hb.y + hb.height / 2);
  } else await p.mouse.dblclick(hb.x + 40, hb.y + hb.height / 2);
  const menu = p.locator("[data-link-menu]");
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  ok(await menu.isVisible(), `${name}: double-tapping a typed address opens the link menu`);
  const mt = (await menu.innerText().catch(() => "")).replace(/\n+/g, " | ");
  ok(mt.includes("instagram.com/runthisdown") && /Open link.*Edit link.*Copy link.*Remove link/.test(mt), `${name}: menu shows the address and 4 actions (${mt})`);
  OUT && await p.screenshot({ path: `${OUT}${name}-2-menu.png` });
  // Copy
  await menu.getByRole("menuitem", { name: "Copy link" }).click();
  await p.waitForTimeout(300);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "?");
  ok(clip === "https://www.instagram.com/runthisdown", `${name}: Copy link copies the full address (${clip})`);
  // Edit the subheading's address.
  const sb = await sub.boundingBox();
  if (touch) { await p.touchscreen.tap(sb.x + 30, sb.y + 10); await p.waitForTimeout(120); await p.touchscreen.tap(sb.x + 30, sb.y + 10); }
  else await p.mouse.dblclick(sb.x + 30, sb.y + 10);
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  const mt2 = await menu.innerText().catch(() => "");
  ok(mt2.includes("instagram.com/p/C1x2y3z4/?igsh=abc123"), `${name}: subheading address menu shows full address`);
  await menu.getByRole("menuitem", { name: "Edit link" }).click();
  const url = p.locator("#ls-url");
  await url.waitFor();
  ok((await p.locator("#link-title").innerText()) === "Edit link" && (await url.inputValue()).startsWith("https://www.instagram.com/p/C1x2y3z4"), `${name}: Edit link opens with the address`);
  OUT && await p.screenshot({ path: `${OUT}${name}-3-edit.png` });
  await url.fill("instagram.com/p/NEW123");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.waitForTimeout(300);
  ok((await sub.inputValue()) === "https://instagram.com/p/NEW123 is their latest reel", `${name}: saving rewrites the address in the words (${await sub.inputValue()})`);
  // Remove the heading's address.
  const hb2 = await head.boundingBox();
  if (touch) { await p.touchscreen.tap(hb2.x + 40, hb2.y + hb2.height / 2); await p.waitForTimeout(120); await p.touchscreen.tap(hb2.x + 40, hb2.y + hb2.height / 2); }
  else await p.mouse.dblclick(hb2.x + 40, hb2.y + hb2.height / 2);
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  await menu.getByRole("menuitem", { name: "Remove link" }).click();
  await p.waitForTimeout(200);
  ok((await head.inputValue()) === "", `${name}: Remove link takes the address out (${JSON.stringify(await head.inputValue())})`);
  // A chip link (Link button at the caret).
  await head.fill("Run This Down");
  await head.click();
  await p.keyboard.press("End");
  await p.getByRole("button", { name: "Link", exact: true }).click();
  await p.locator("#ls-url").fill("https://www.instagram.com/runthisdown/");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await p.waitForTimeout(300);
  const chip = p.locator("[data-link-chips] button").first();
  ok((await chip.innerText()).includes("instagram.com/runthisdown"), `${name}: chip shows site and path (${await chip.innerText()})`);
  await chip.click();
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  ok(await menu.isVisible(), `${name}: tapping a chip opens its link menu`);
  OUT && await p.screenshot({ path: `${OUT}${name}-4-chip-menu.png` });
  const [pop2] = await Promise.all([ctx.waitForEvent("page", { timeout: 4000 }).catch(() => null), menu.getByRole("menuitem", { name: "Open link" }).click()]);
  ok(!!pop2 && pop2.url().includes("instagram.com/runthisdown"), `${name}: Open link opens a new tab`);
  if (pop2) await pop2.close();
  await p.mouse.click(5, vp.height - 5);
  // Tips
  const tipsBtn = p.getByRole("button", { name: /Tips/ }).first();
  if (await tipsBtn.count()) {
    if (!(await p.locator("[aria-label=Tips]").count())) await tipsBtn.click().catch(() => {});
    await p.waitForTimeout(300);
    const tips = await p.locator("[role=dialog][aria-label=Tips], [role=region][aria-label=Tips]").first().innerText().catch(() => "");
    ok(tips.includes(touch ? "Double-tap a link" : "Double-click a link"), `${name}: Tips has the link tip`);
    OUT && await p.screenshot({ path: `${OUT}${name}-5-tips.png` });
  }
  await ctx.close();
}
await run("phone-390", { width: 390, height: 844 }, true, false);
await run("desktop-1440", { width: 1440, height: 900 }, false, false);
await run("phone-390-dark", { width: 390, height: 844 }, true, true);
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
