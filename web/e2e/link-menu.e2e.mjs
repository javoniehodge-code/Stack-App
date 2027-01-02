// Links in the editor (Javonie, Dec 29), in the signed-out editor (no database): labels show site + path (two
// Instagram links look different), no ↗; a closed item's link opens on a click (desktop) with a pencil that shows
// only while pointing at the link and opens Edit link (Javonie, Jan 1 2027); on a phone tapping the link opens the
// link menu (address, Open, Edit, Copy, Remove). Inside the open item, Link-made chips still open Edit link.
//
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/link-menu.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const OUT = process.env.OUT || "";
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m);
};
const b = await chromium.launch();

async function run(name, vp, phone, dark) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  await ctx.route(/instagram\.com/, (r) => r.fulfill({ body: "ok", contentType: "text/html" }));
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  const shot = (n) => OUT && p.screenshot({ path: `${OUT}${name}-${n}.png` });
  const tap = async (loc) => (phone ? loc.tap() : loc.click());
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.locator("textarea").first().click();
  await p.keyboard.type("Travel creators to follow");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  const sub = p.getByRole("textbox", { name: "Item subheading" });
  await head.waitFor();
  await head.fill("Run This Down");
  await sub.fill("Start with https://www.instagram.com/runthisdown?igsh=abc for city guides, then https://www.instagram.com/p/C1x2y3z4/ for packing tips");
  ok((await sub.inputValue()).includes("https://www.instagram.com/runthisdown"), `${name}: open item: the pasted addresses stay as typed`);
  ok(!(await p.locator(".link-edit").count()), `${name}: open item: no pencils`);
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const rowText = (await row.innerText()).replace(/\s+/g, " ");
  ok(rowText.includes("instagram.com/runthisdown for city") && rowText.includes("instagram.com/p/C1x2y3z4 for packing") && !rowText.includes("↗"), `${name}: closed labels tell the links apart, no arrows (${JSON.stringify(rowText)})`);
  await shot("1-closed");
  const link = row.locator("a").first();
  const pencil = row.locator(".link-edit").first();
  const menu = p.locator("[data-link-menu]");
  if (!phone) {
    ok((await pencil.evaluate((e) => getComputedStyle(e).opacity)) === "0", `${name}: the pencil is hidden until pointing at the link`);
    const before = await row.locator("[class*=subView]").boundingBox();
    await link.hover();
    await p.waitForTimeout(200);
    ok((await pencil.evaluate((e) => getComputedStyle(e).opacity)) === "1", `${name}: pointing at the link shows its pencil`);
    const after = await row.locator("[class*=subView]").boundingBox();
    ok(before.height === after.height && before.width === after.width, `${name}: no words move when it shows`);
    await shot("2-hover");
    const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 4000 }).catch(() => null), link.click()]);
    ok(!!pop && pop.url().includes("instagram.com/runthisdown"), `${name}: clicking the link opens it (${pop?.url()})`);
    if (pop) await pop.close();
    ok(!(await head.count()), `${name}: the item stayed closed`);
    await link.hover();
    await pencil.click();
    await p.locator("#ls-url").waitFor({ timeout: 3000 }).catch(() => {});
    ok((await p.locator("#ls-url").inputValue().catch(() => "")) === "https://www.instagram.com/runthisdown?igsh=abc" && !(await menu.count()), `${name}: the pencil opens Edit link, not the menu`);
    ok(!(await head.count()), `${name}: the item stayed closed with Edit link open`);
    await p.getByRole("button", { name: "Cancel" }).click();
  } else {
    ok(!(await pencil.isVisible()), `${name}: no pencil on a phone`);
    await link.tap();
    await menu.waitFor({ timeout: 3000 }).catch(() => {});
    const mt = (await menu.innerText().catch(() => "")).replace(/\n+/g, " | ");
    ok(mt.startsWith("www.instagram.com/runthisdown?igsh=abc") && /Open link.*Edit link.*Copy link.*Remove link/.test(mt), `${name}: the menu shows the full address, Open first (${mt})`);
    ok(!(await head.count()), `${name}: the item stayed closed with the menu open`);
    ok((await menu.getByRole("menuitem", { name: "Remove link" }).evaluate((e) => getComputedStyle(e).color)) === "rgb(224, 37, 127)", `${name}: the menu's Remove link is pink`);
    await shot("3-menu");
    await tap(menu.getByRole("menuitem", { name: "Copy link" }));
    await p.waitForTimeout(300);
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "?");
    ok(clip === "https://www.instagram.com/runthisdown?igsh=abc", `${name}: Copy link copies the full address (${clip})`);
  }
  // Second link: Edit rewrites it in the words.
  const link2 = row.locator("a").nth(1);
  if (phone) {
    await link2.tap();
    await menu.waitFor({ timeout: 3000 }).catch(() => {});
    await tap(menu.getByRole("menuitem", { name: "Edit link" }));
  } else {
    await link2.hover();
    await row.locator(".link-edit").nth(1).click();
  }
  const url = p.locator("#ls-url");
  await url.waitFor();
  ok((await url.inputValue()) === "https://www.instagram.com/p/C1x2y3z4/", `${name}: Edit link opens with the second address`);
  await shot("4-edit");
  await url.fill("https://www.instagram.com/p/NEW123/");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.waitForTimeout(300);
  ok((await row.innerText()).replace(/\s+/g, " ").includes("instagram.com/p/NEW123 for packing"), `${name}: saving rewrites it (${JSON.stringify(await row.innerText())})`);
  ok(!(await head.count()), `${name}: still closed after editing`);
  // Open link from the menu (phone).
  if (phone) {
    await row.locator("a").first().tap();
    await menu.waitFor({ timeout: 3000 }).catch(() => {});
    const [pop2] = await Promise.all([ctx.waitForEvent("page", { timeout: 4000 }).catch(() => null), tap(menu.getByRole("menuitem", { name: "Open link" }))]);
    ok(!!pop2 && pop2.url().includes("instagram.com/runthisdown"), `${name}: Open link opens a new tab`);
    if (pop2) await pop2.close();
  }
  // Remove the first (phone: from the menu; desktop: Remove link on Edit link).
  if (phone) {
    await row.locator("a").first().tap();
    await menu.waitFor({ timeout: 3000 }).catch(() => {});
    await tap(menu.getByRole("menuitem", { name: "Remove link" }));
  } else {
    await row.locator("a").first().hover();
    await row.locator(".link-edit").first().click();
    await p.getByRole("button", { name: "Remove link" }).click();
  }
  await p.waitForTimeout(300);
  ok((await row.innerText()).includes("Start with for city guides") && (await row.locator("a").count()) === 1, `${name}: Remove link takes it out (${JSON.stringify(await row.innerText())})`);
  // Tapping elsewhere still opens the item; a Link chip there still opens Edit link.
  await tap(row.locator("[class*=head]").first());
  await head.waitFor();
  await head.click();
  await p.keyboard.press("End");
  await p.getByRole("button", { name: "Link", exact: true }).click();
  await p.locator("#ls-url").fill("https://www.runthisdown.com/");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.waitForTimeout(300);
  const chip = p.locator("[data-link-chips] button").first();
  ok((await chip.innerText()).includes("runthisdown.com"), `${name}: Link chip label (${await chip.innerText()})`);
  await tap(chip);
  ok(await p.locator("#ls-url").isVisible(), `${name}: a chip in the open item still opens Edit link`);
  await p.keyboard.press("Escape");
  await p.locator("#ls-url").waitFor({ state: "hidden" }).catch(() => {});
  if (await p.locator("#ls-url").isVisible()) await p.getByRole("button", { name: "Cancel" }).click();
  // Tips
  const tipsBtn = p.getByRole("button", { name: /Tips/ }).first();
  if (!(await p.locator("[role=region][aria-label=Tips]").count())) await tipsBtn.click().catch(() => {});
  await p.waitForTimeout(300);
  const tips = await p.locator("[role=dialog][aria-label=Tips], [role=region][aria-label=Tips]").first().innerText().catch(() => "");
  ok(tips.includes(phone ? "Tap a link to open or edit it" : "Hover over a link, then click the pencil"), `${name}: Tips has the link tip`);
  await shot("5-tips");
  await ctx.close();
}
// A repeated address (review, Dec 29): the pasted address made into linked words with Link, then the same address
// pasted again later. The menu of the second must act on the second, not the linked words.
async function repeated(name, vp, phone) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: phone, isMobile: phone });
  const p = await ctx.newPage();
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.locator("textarea").first().click();
  await p.keyboard.type("Repeated link");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  const sub = p.getByRole("textbox", { name: "Item subheading" });
  await head.waitFor();
  await head.fill("Run This Down");
  const U = "https://www.instagram.com/runthisdown";
  await sub.fill(`See ${U} for guides`);
  // Link the word "guides" to the same address with Link (selecting the pasted address itself now edits it).
  await sub.evaluate((el) => {
    const i = el.value.indexOf("guides");
    el.focus();
    el.setSelectionRange(i, i + 6);
  });
  await p.waitForTimeout(150);
  await p.getByRole("button", { name: "Link", exact: true }).click();
  await p.locator("#ls-url").fill(U);
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.waitForTimeout(200);
  // Then the same address again, later.
  await sub.evaluate((el) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
  await p.keyboard.type(` and again ${U} today`);
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const links = row.locator("[class*=subView] a");
  ok((await links.count()) === 3, `${name}: repeated: three links shown (${await links.count()})`);
  // Phone: the link's menu, then its item; desktop: the pencil opens Edit link (Remove link is on it).
  const act = async (i, item) => {
    if (phone) {
      await links.nth(i).tap();
      await p.locator("[data-link-menu]").waitFor({ timeout: 3000 });
      await p.locator("[data-link-menu]").getByRole("menuitem", { name: item }).click();
    } else {
      await links.nth(i).hover();
      await row.locator("[class*=subView] .link-edit").nth(i).click();
      if (item === "Remove link") await p.getByRole("button", { name: "Remove link" }).click();
    }
  };
  // Edit on the second opens the typed address, not the linked words.
  await act(2, "Edit link");
  await p.locator("#ls-url").waitFor();
  ok((await p.locator("#ls-url").inputValue()) === U && (await p.locator("#ls-name").inputValue()) === "", `${name}: repeated: Edit on the second opens that address`);
  await p.getByRole("button", { name: "Cancel" }).click();
  // Remove on the second takes out the second; the linked words stay.
  await act(2, "Remove link");
  await p.waitForTimeout(300);
  const t = (await row.locator("[class*=subView]").innerText()).replace(/\s+/g, " ");
  ok(t === `See instagram.com/runthisdown for guides and again today` && (await links.count()) === 2, `${name}: repeated: Remove on the second removes only it (${JSON.stringify(t)})`);
  // Remove on "guides" (the linked words) unlinks them and keeps the words.
  await act(1, "Remove link");
  await p.waitForTimeout(300);
  const t2 = (await row.locator("[class*=subView]").innerText()).replace(/\s+/g, " ");
  ok(t2 === "See instagram.com/runthisdown for guides and again today" && (await links.count()) === 1, `${name}: repeated: Remove on the linked words unlinks them (${JSON.stringify(t2)})`);
  await ctx.close();
}
await repeated("phone-390", { width: 390, height: 844 }, true);
await repeated("desktop-1440", { width: 1440, height: 900 }, false);
await run("phone-390", { width: 390, height: 844 }, true, false);
await run("desktop-1440", { width: 1440, height: 900 }, false, false);
await run("desktop-1440-dark", { width: 1440, height: 900 }, false, true);
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
