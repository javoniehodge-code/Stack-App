// Linked words in an item's heading and subheading are blue (Javonie, Jan 2 2027), in the signed-out editor (no
// database): blue as soon as the link is added, while the field is written, only the linked words, back to the text
// colour when the link is removed; the closed item and the Finalize preview (the feed card) blue too; a field without
// links unchanged; nothing moves (size, weight, line height, the field's height), and the field keeps focus.
//
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/word-link-colour.e2e.mjs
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
const URL1 = "https://www.example.com/tacos";
const STYLE = ["fontSize", "fontWeight", "lineHeight", "letterSpacing"];
const b = await chromium.launch();

async function run(name, vp, phone, dark) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  const p = await ctx.newPage();
  const shot = (n, loc) => OUT && (loc ?? p).screenshot({ path: `${OUT}${name}-${n}.png` });
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  if (dark) await p.evaluate(() => document.documentElement.setAttribute("data-scheme", "dark"));
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  const rgb = await p.evaluate(() => {
    const d = document.createElement("span");
    d.style.color = "var(--c-link)";
    document.body.append(d);
    const v = getComputedStyle(d).color;
    d.remove();
    return v;
  });
  ok(rgb === (dark ? "rgb(106, 169, 255)" : "rgb(26, 115, 232)"), `${name}: the links' blue is ${rgb}`);
  await p.locator("textarea").first().click();
  await p.keyboard.type("Taco crawl");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  await head.waitFor();
  const sub = p.getByRole("textbox", { name: "Item subheading" });
  const card = p.locator("[data-pick-card]").first();
  const mirror = p.locator('[data-field-mirror="text"]');
  const subMirror = p.locator('[data-field-mirror="sub"]');
  const spans = mirror.locator("span");
  const sheet = p.locator("[data-link-sheet]");
  const linkBtn = p.getByRole("button", { name: "Link", exact: true });
  const colour = (loc) => loc.evaluate((e) => getComputedStyle(e).color);
  const fill = (loc) => loc.evaluate((e) => getComputedStyle(e).webkitTextFillColor);
  const style = (loc) => loc.evaluate((e, ks) => ks.map((k) => getComputedStyle(e)[k]).join(" "), STYLE);
  const headText = await colour(head);
  const subText = await colour(sub);

  await head.fill("Best tacos in east Austin");
  await sub.fill("Get the al pastor at the window");
  const headStyle = await style(head);
  const subStyle = await style(sub);
  const h0 = (await head.boundingBox()).height;
  const s0 = (await sub.boundingBox()).height;
  ok(!(await mirror.count()) && !(await subMirror.count()) && (await fill(head)) === headText && (await fill(sub)) === subText, `${name}: fields with no links look as before`);

  const addLink = async (loc, a, z) => {
    await loc.evaluate((e, [a, z]) => (e.focus(), e.setSelectionRange(a, z)), [a, z]);
    await linkBtn.click();
    await sheet.waitFor();
    await p.locator("#ls-url").fill(URL1);
    await sheet.getByRole("button", { name: "Save" }).click();
    await p.waitForTimeout(250);
  };
  const removeLink = async (loc, at) => {
    await loc.evaluate((e, at) => (e.focus(), e.setSelectionRange(at, at)), at);
    await linkBtn.click();
    await sheet.waitFor();
    await sheet.getByRole("button", { name: "Remove link" }).click();
    await p.waitForTimeout(250);
  };
  // The copy lines up with its field: same box, same line breaks.
  const linesUp = async (m, f) => {
    const mb = await m.boundingBox();
    const fb = await f.boundingBox();
    const same = ["x", "y", "width", "height"].every((k) => Math.abs(mb[k] - fb[k]) < 0.5);
    const clone = await f.evaluate((t) => {
      const c = document.createElement("div");
      const cs = getComputedStyle(t);
      for (const k of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "overflowWrap", "padding", "wordBreak"]) c.style[k] = cs[k];
      c.style.whiteSpace = "pre-wrap";
      c.style.width = t.clientWidth + "px";
      c.textContent = t.value;
      document.body.append(c);
      const h = c.getBoundingClientRect().height;
      c.remove();
      return h;
    });
    return same && Math.abs(clone - fb.height) < 1;
  };

  // "tacos" (5-10) becomes a link.
  await addLink(head, 5, 10);
  ok((await mirror.count()) === 1 && (await spans.count()) === 1 && (await spans.first().innerText()) === "tacos", `${name}: heading: only the linked words are marked`);
  ok((await colour(spans.first())) === rgb && (await colour(mirror)) === headText, `${name}: heading: linked words blue as soon as the link is added, the rest its text colour`);
  ok((await fill(head)) === "rgba(0, 0, 0, 0)", `${name}: heading: the field's own letters are see-through (caret stays)`);
  ok((await style(head)) === headStyle && (await head.boundingBox()).height === h0, `${name}: heading: size, weight, spacing, height unchanged`);
  ok(await linesUp(mirror, head), `${name}: heading: copy sits exactly on the field`);
  ok(await head.evaluate((e) => document.activeElement === e), `${name}: heading keeps focus`);

  // While it's written: typing before the linked words keeps them blue.
  await head.evaluate((e) => (e.focus(), e.setSelectionRange(0, 0)));
  await p.keyboard.type("The ");
  await p.waitForTimeout(150);
  ok((await spans.first().innerText()) === "tacos" && (await colour(spans.first())) === rgb, `${name}: heading: still blue while edited`);
  ok((await mirror.evaluate((e) => e.textContent.replace("\u200b", ""))) === (await head.inputValue()), `${name}: heading: the copy follows the typing`);
  // A second link on other words: both blue, the words between not.
  await addLink(head, 18, 22);
  ok((await spans.count()) === 2 && (await spans.nth(1).innerText()) === "east" && (await colour(spans.nth(1))) === rgb, `${name}: two linked phrases, both blue (${await spans.allInnerTexts()})`);

  // The subheading: "al pastor" (8-17).
  await addLink(sub, 8, 17);
  const subSpans = subMirror.locator("span");
  ok((await subSpans.count()) === 1 && (await subSpans.first().innerText()) === "al pastor" && (await colour(subSpans.first())) === rgb && (await colour(subMirror)) === subText, `${name}: subheading: only its linked words blue`);
  ok((await fill(sub)) === "rgba(0, 0, 0, 0)" && (await style(sub)) === subStyle && (await sub.boundingBox()).height === s0, `${name}: subheading: see-through field, size/weight/spacing/height unchanged`);
  ok(await linesUp(subMirror, sub), `${name}: subheading: copy sits exactly on the field`);
  await sub.evaluate((e) => (e.focus(), e.setSelectionRange(0, 0)));
  await p.keyboard.type("Must: ");
  await p.waitForTimeout(150);
  ok((await subSpans.first().innerText()) === "al pastor" && (await colour(subSpans.first())) === rgb, `${name}: subheading: still blue while edited`);
  await shot("1-open", card);

  // Closed: linked words blue and underlined, heading and subheading.
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const headLinks = row.locator("[class*=head] a.word-link");
  const subLink = row.locator("[class*=subView] a.word-link").first();
  ok((await headLinks.count()) === 2, `${name}: closed heading has its 2 links`);
  const look = (loc) => loc.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).textDecorationLine].join(" "));
  ok((await look(headLinks.first())) === `${rgb} underline` && (await look(subLink)) === `${rgb} underline`, `${name}: closed: heading and subheading linked words blue and underlined`);
  await shot("2-closed", row);

  // Remove links: those words go back to the text colour.
  await row.click({ position: { x: 4, y: 4 } });
  await head.waitFor();
  await removeLink(head, 20);
  ok((await spans.count()) === 1 && (await spans.first().innerText()) === "tacos", `${name}: removing a link turns its words back (${await spans.allInnerTexts()})`);
  await removeLink(head, 11);
  ok(!(await mirror.count()) && (await fill(head)) === headText, `${name}: heading with no links left: its normal text colour`);
  await removeLink(sub, 16);
  ok(!(await subMirror.count()) && (await fill(sub)) === subText, `${name}: subheading with no links left: its normal text colour`);
  await addLink(head, 4, 15);
  await addLink(sub, 14, 23);

  // Finalize preview (the feed card).
  await p.locator("button", { hasText: /^Done$/ }).last().click();
  await p.waitForTimeout(300);
  await p.getByRole("button", { name: /^Finalize/ }).last().click();
  await p.locator("[data-finalize]").waitFor();
  await p.waitForTimeout(600);
  const prev = p.locator("[data-finalize] .word-link");
  ok((await prev.count()) === 2 && (await colour(prev.first())) === rgb && (await colour(prev.nth(1))) === rgb, `${name}: Finalize preview: heading and subheading links blue`);
  await shot("3-finalize");
  await ctx.close();
}

await run("phone", { width: 390, height: 844 }, true, false);
await run("phone-dark", { width: 390, height: 844 }, true, true);
await run("desktop", { width: 1440, height: 900 }, false, false);
await run("desktop-dark", { width: 1440, height: 900 }, false, true);
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
