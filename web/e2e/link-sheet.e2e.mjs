// The link sheet (Javonie, Jan 1 2027), in the signed-out editor (no database): adding, naming and editing a link all
// use the same two fields, Name then Link. Nothing selected / words selected / the cursor on a link, the paste clean-up,
// Save dimmed until a valid link, Remove keeping the words, Cancel changing nothing, and the closed item's pencil.
//
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/link-sheet.e2e.mjs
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
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  const shot = (n) => OUT && p.screenshot({ path: `${OUT}${name}-${n}.png` });
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  if (dark) await p.evaluate(() => document.documentElement.setAttribute("data-scheme", "dark"));
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.locator("textarea").first().click();
  await p.keyboard.type("Cozy farm mods");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  await head.waitFor();
  const sheet = p.locator("[data-link-sheet]");
  const linkBtn = p.getByRole("button", { name: "Link", exact: true });
  const nameBox = p.locator("#ls-name");
  const urlBox = p.locator("#ls-url");
  const save = sheet.getByRole("button", { name: "Save" });
  const links = () => p.evaluate(() => JSON.parse(localStorage.getItem("stack-guest-draft") || "{}"));
  const pickOf = async () => {
    const g = await links();
    const lines = (g.content?.sections ?? g.sections ?? []).flatMap((s) => s.lines ?? []);
    return lines[0] ?? {};
  };
  const paste = async (loc, text) => {
    await loc.focus();
    await p.evaluate((t) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", t);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, text);
    await p.waitForTimeout(150);
  };
  const focused = () => p.evaluate(() => document.activeElement?.id);
  const outline = (sel) => p.locator(sel).evaluate((e) => getComputedStyle(e).borderTopColor);

  // 1. Nothing selected.
  await head.fill("Better audio mod for cozy farms");
  await head.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length));
  await head.click();
  await p.keyboard.press("End");
  await linkBtn.click();
  await sheet.waitFor();
  await p.waitForTimeout(200);
  const labels = await sheet.locator("label").allInnerTexts();
  ok((await sheet.locator("h2").innerText()) === "Add link", `${name}: nothing selected: "Add link"`);
  ok(labels[0].replace(/\s+/g, " ").trim() === "Name What people see" && labels[1].replace(/\s+/g, " ").trim() === "Link Where it goes", `${name}: Name then Link, with their notes (${JSON.stringify(labels)})`);
  ok((await nameBox.getAttribute("placeholder")) === "Name this link" && (await urlBox.getAttribute("placeholder")) === "Paste a link", `${name}: placeholders`);
  ok((await nameBox.inputValue()) === "" && (await urlBox.inputValue()) === "", `${name}: both fields empty`);
  ok((await focused()) === "ls-url", `${name}: cursor starts in Link`);
  const nb = await nameBox.boundingBox();
  const ub = await sheet.locator("[class*=lsUrlBox]").boundingBox();
  ok(Math.round(nb.height) === 58 && Math.round(ub.height) === 46, `${name}: Name 58px, Link 46px (${nb.height}, ${ub.height})`);
  ok((await nameBox.evaluate((e) => getComputedStyle(e).fontSize + " " + getComputedStyle(e).fontWeight)) === "19px 700", `${name}: Name 19px bold`);
  ok((await urlBox.evaluate((e) => getComputedStyle(e).fontSize)) === "14.5px", `${name}: Link 14.5px`);
  ok(!(await sheet.getByText("Shows as").count()), `${name}: no "Shows as" line`);
  ok((await save.getAttribute("aria-disabled")) === "true", `${name}: Save dimmed with no link`);
  const pink = dark ? "rgb(255, 122, 181)" : "rgb(224, 37, 127)";
  ok((await outline("[class*=lsUrlBox]")) === pink && (await outline("#ls-name")) !== pink, `${name}: the Link field (with the cursor) is outlined pink`);
  await shot("1-add-empty");
  await urlBox.fill("nexusmods");
  ok((await save.getAttribute("aria-disabled")) === "true", `${name}: Save dimmed for "nexusmods"`);
  await urlBox.fill("");
  await paste(urlBox, "  nexusmods.com/stardewvalley/mods/14881 › ");
  ok((await urlBox.inputValue()) === "nexusmods.com/stardewvalley/mods/14881", `${name}: paste drops spaces and the › at the end (${await urlBox.inputValue()})`);
  ok((await focused()) === "ls-name", `${name}: after a paste the cursor moves to Name`);
  ok((await outline("#ls-name")) === pink, `${name}: Name now outlined pink`);
  ok((await save.getAttribute("aria-disabled")) === null, `${name}: Save on with a valid link`);
  await shot("2-add-pasted");
  await save.click();
  await p.waitForTimeout(300);
  let pk = await pickOf();
  ok(pk.textLinks?.length === 1 && !pk.textLinks[0].name && pk.textLinks[0].url === "https://nexusmods.com/stardewvalley/mods/14881" && pk.textLinks[0].at === 31, `${name}: saved where the cursor was, no name (${JSON.stringify(pk.textLinks)})`);
  const chip = p.locator("[data-link-chips] button").first();
  ok((await chip.innerText()).trim() === "nexusmods.com/stardewvalley/mods/14881".slice(0, 32) + "…" || (await chip.innerText()).includes("nexusmods.com/stardewvalley"), `${name}: no name shows the shortened address (${await chip.innerText()})`);

  // Editing a link in the text from its chip: no name -> cursor in Name.
  await chip.click();
  await sheet.waitFor();
  await p.waitForTimeout(200);
  ok((await sheet.locator("h2").innerText()) === "Edit link" && (await sheet.getByRole("button", { name: "Remove link" }).count()) === 1, `${name}: chip opens "Edit link" with Remove link`);
  ok((await nameBox.inputValue()) === "" && (await focused()) === "ls-name" && (await urlBox.inputValue()) === "https://nexusmods.com/stardewvalley/mods/14881", `${name}: no name: Name empty, cursor there, full address in Link`);
  ok((await sheet.getByRole("button", { name: "Remove link" }).evaluate((e) => getComputedStyle(e).color)) !== "rgb(229, 72, 77)", `${name}: Remove link isn't red`);
  await shot("3-edit-no-name");
  await nameBox.fill("Mod page");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(!pk.textLinks[0].name && pk.textLinks.length === 1, `${name}: Cancel changes nothing`);
  await chip.click();
  await nameBox.fill("Mod page");
  await save.click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(pk.textLinks[0].name === "Mod page" && pk.textLinks[0].url === "https://nexusmods.com/stardewvalley/mods/14881", `${name}: changing Name keeps Link`);
  await chip.click();
  await urlBox.fill("https://nexusmods.com/stardewvalley/mods/99 >");
  await save.click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(pk.textLinks[0].name === "Mod page" && pk.textLinks[0].url === "https://nexusmods.com/stardewvalley/mods/99", `${name}: changing Link keeps Name, > dropped on save (${JSON.stringify(pk.textLinks[0])})`);
  await chip.click();
  await sheet.getByRole("button", { name: "Remove link" }).click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(!pk.textLinks?.length && (await head.inputValue()) === "Better audio mod for cozy farms Mod page", `${name}: removing a named link keeps its name as words (${JSON.stringify(await head.inputValue())})`);

  // 2. Words selected.
  await head.fill("Better audio mod for cozy farms");
  await head.evaluate((e) => {
    e.focus();
    e.setSelectionRange(7, 16);
    e.dispatchEvent(new Event("select", { bubbles: true }));
  });
  await p.keyboard.press("Shift+ArrowRight");
  await p.keyboard.press("Shift+ArrowLeft");
  await linkBtn.click();
  await sheet.waitFor();
  await p.waitForTimeout(200);
  ok((await sheet.locator("h2").innerText()) === "Add link" && (await nameBox.inputValue()) === "audio mod" && (await focused()) === "ls-url", `${name}: words selected: "Add link", words as Name, cursor in Link (${await nameBox.inputValue()})`);
  await shot("4-add-words");
  await paste(urlBox, "nexusmods.com/stardewvalley/mods/14881");
  ok((await focused()) === "ls-url", `${name}: with a name already, the cursor stays in Link after a paste`);
  await urlBox.press("Enter");
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(pk.textLinks?.length === 1 && pk.textLinks[0].words === "audio mod" && pk.textLinks[0].at === 7 && (await head.inputValue()) === "Better audio mod for cozy farms", `${name}: only those words become the link (${JSON.stringify(pk.textLinks)})`);

  // 3. Cursor on an existing link: Edit link, filled in.
  await head.evaluate((e) => {
    e.focus();
    e.setSelectionRange(10, 10);
  });
  await p.keyboard.press("ArrowRight");
  await linkBtn.click();
  await sheet.waitFor();
  await p.waitForTimeout(200);
  ok((await sheet.locator("h2").innerText()) === "Edit link" && (await nameBox.inputValue()) === "audio mod" && (await urlBox.inputValue()) === "https://nexusmods.com/stardewvalley/mods/14881", `${name}: cursor in linked words: "Edit link", both filled`);
  await shot("5-edit-words");
  await nameBox.fill("sound pack");
  await save.click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok((await head.inputValue()) === "Better sound pack for cozy farms" && pk.textLinks[0].words === "sound pack" && pk.textLinks[0].url === "https://nexusmods.com/stardewvalley/mods/14881", `${name}: a new name rewrites the linked words, Link kept (${await head.inputValue()})`);
  // Undo takes back a rename in one step, words and link together.
  const undo = p.getByRole("button", { name: "Undo", exact: true }).first();
  await undo.click();
  await p.waitForTimeout(300);
  pk = await pickOf();
  ok((await head.inputValue()) === "Better audio mod for cozy farms" && pk.textLinks?.[0]?.words === "audio mod", `${name}: Undo takes back the rename (${await head.inputValue()})`);
  await p.getByRole("button", { name: "More: Redo" }).click();
  await p.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
  await p.waitForTimeout(300);
  ok((await head.inputValue()) === "Better sound pack for cozy farms", `${name}: Redo puts it back`);
  await head.evaluate((e) => {
    e.focus();
    e.setSelectionRange(9, 9);
  });
  await p.keyboard.press("ArrowRight");
  await linkBtn.click();
  await sheet.getByRole("button", { name: "Remove link" }).click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok(!pk.textLinks?.length && (await head.inputValue()) === "Better sound pack for cozy farms", `${name}: removing linked words keeps the words`);
  await undo.click();
  await p.waitForTimeout(300);
  pk = await pickOf();
  ok(pk.textLinks?.[0]?.words === "sound pack" && pk.textLinks[0].url === "https://nexusmods.com/stardewvalley/mods/14881", `${name}: Undo brings the removed link back`);
  await head.evaluate((e) => {
    e.focus();
    e.setSelectionRange(9, 9);
  });
  await p.keyboard.press("ArrowRight");
  await linkBtn.click();
  await sheet.getByRole("button", { name: "Remove link" }).click();
  await p.waitForTimeout(200);

  // Pasted address in the words, then Link: Edit link with Name empty.
  await head.fill("Better audio mod https://www.nexusmods.com/stardewvalley/mods/14881");
  await head.evaluate((e) => {
    e.focus();
    e.setSelectionRange(30, 30);
  });
  await p.keyboard.press("ArrowRight");
  await linkBtn.click();
  await sheet.waitFor();
  await p.waitForTimeout(200);
  ok((await sheet.locator("h2").innerText()) === "Edit link" && (await nameBox.inputValue()) === "" && (await focused()) === "ls-name" && (await urlBox.inputValue()) === "https://www.nexusmods.com/stardewvalley/mods/14881", `${name}: cursor on a pasted address: "Edit link", Name empty with the cursor`);
  await shot("6-edit-typed");
  await nameBox.fill("Mod page");
  await save.click();
  await p.waitForTimeout(200);
  pk = await pickOf();
  ok((await head.inputValue()) === "Better audio mod" && pk.textLinks?.length === 1 && pk.textLinks[0].name === "Mod page" && pk.textLinks[0].url === "https://www.nexusmods.com/stardewvalley/mods/14881", `${name}: naming a pasted address makes it a named link (${JSON.stringify(await head.inputValue())} ${JSON.stringify(pk.textLinks)})`);

  // The closed item's pencil (desktop).
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const link = row.locator("a").first();
  const pencil = row.locator(".link-edit").first();
  if (!phone) {
    const before = await row.boundingBox();
    await link.hover();
    await p.waitForTimeout(200);
    const after = await row.boundingBox();
    const pb = await pencil.boundingBox();
    const lb = await link.boundingBox();
    ok(Math.round(pb.width) === 17 && Math.round(pb.height) === 17, `${name}: pencil 17px`);
    ok(pb.x >= lb.x + lb.width && pb.x - (lb.x + lb.width) < 8 && Math.abs(pb.y + pb.height / 2 - (lb.y + lb.height / 2)) < 3, `${name}: pencil right of the link, same line (${JSON.stringify(pb)} ${JSON.stringify(lb)})`);
    ok(before.height === after.height, `${name}: showing it moves nothing`);
    const st = await pencil.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopColor, getComputedStyle(e).borderTopWidth, getComputedStyle(e).color].join(" "));
    ok(st === `${dark ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)"} ${pink} 2px ${pink}`, `${name}: white (dark: black), 2px pink outline, pink pencil (${st})`);
    const hit = await pencil.evaluate((e) => {
      const r = getComputedStyle(e, "::before");
      return r.inset || r.top;
    });
    ok(String(hit).includes("-15.5px"), `${name}: 44px tap area`);
    await shot("7-pencil");
    await pencil.click();
    await sheet.waitFor();
    await p.waitForTimeout(200);
    ok((await sheet.locator("h2").innerText()) === "Edit link" && (await nameBox.inputValue()) === "Mod page", `${name}: the pencil opens Edit link`);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    // Keyboard: Tab to the link, then to its pencil, Enter.
    await p.mouse.move(0, 0);
    await link.focus();
    await p.keyboard.press("Tab");
    ok((await p.evaluate(() => document.activeElement?.className)) === "link-edit" && (await pencil.evaluate((e) => getComputedStyle(e).opacity)) === "1", `${name}: keyboard reaches the pencil and shows it`);
    await p.keyboard.press("Enter");
    await sheet.waitFor();
    ok((await sheet.locator("h2").innerText()) === "Edit link", `${name}: Enter on the pencil opens Edit link`);
    await p.keyboard.press("Escape");
  }
  const snap = await p.locator("[data-row-id]").first().ariaSnapshot().catch(() => "");
  if (!phone) ok(snap.includes('button "Edit link Mod page"'), `${name}: screen reader hears "Edit link Mod page"`);
  await ctx.close();
}

await run("phone", { width: 390, height: 844 }, true, false);
await run("phone-dark", { width: 390, height: 844 }, true, true);
await run("desktop", { width: 1440, height: 900 }, false, false);
await run("desktop-dark", { width: 1440, height: 900 }, false, true);
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
