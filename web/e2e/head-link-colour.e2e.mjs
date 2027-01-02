// Linked words in an item's heading are blue (Javonie, Jan 2 2027), in the signed-out editor (no database): blue as
// soon as the link is added, while the heading is written, only the linked words, back to the text colour when the
// link is removed; the closed item and the Finalize preview (the feed card) blue too; a subheading's linked words and
// a heading without links unchanged; nothing moves (size, weight, line height, the field's height).
//
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/head-link-colour.e2e.mjs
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
const b = await chromium.launch();

async function run(name, vp, phone, dark) {
  const ctx = await b.newContext({
    viewport: vp,
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: 2,
    colorScheme: dark ? "dark" : "light",
  });
  const p = await ctx.newPage();
  const shot = (n, loc) =>
    OUT && (loc ?? p).screenshot({ path: `${OUT}${name}-${n}.png` });
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  if (dark)
    await p.evaluate(() =>
      document.documentElement.setAttribute("data-scheme", "dark"),
    );
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  const blue = await p.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--c-link")
      .trim(),
  );
  const rgb = await p.evaluate((c) => {
    const d = document.createElement("span");
    d.style.color = c;
    document.body.append(d);
    const v = getComputedStyle(d).color;
    d.remove();
    return v;
  }, blue);
  ok(
    rgb === (dark ? "rgb(106, 169, 255)" : "rgb(26, 115, 232)"),
    `${name}: the links' blue is ${rgb}`,
  );
  await p.locator("textarea").first().click();
  await p.keyboard.type("Taco crawl");
  await p.getByRole("button", { name: /Add item/ }).click();
  const head = p.getByRole("textbox", { name: "Item heading" });
  await head.waitFor();
  const sub = p.getByRole("textbox", { name: "Item subheading" });
  const card = p.locator("[data-pick-card]").first();
  const mirror = p.locator("[data-head-mirror]");
  const sheet = p.locator("[data-link-sheet]");
  const linkBtn = p.getByRole("button", { name: "Link", exact: true });
  const text = await head.evaluate((e) => getComputedStyle(e).color);

  await head.fill("Best tacos in east Austin");
  await sub.fill("Get the al pastor at the window");
  const plainStyle = await head.evaluate((e) =>
    ["fontSize", "fontWeight", "lineHeight", "letterSpacing"]
      .map((k) => getComputedStyle(e)[k])
      .join(" "),
  );
  const h0 = (await head.boundingBox()).height;
  ok(
    !(await mirror.count()) &&
      (await head.evaluate((e) => getComputedStyle(e).color)) === text,
    `${name}: a heading with no links is the field as before`,
  );

  const addLink = async (loc, a, z) => {
    await loc.evaluate(
      (e, [a, z]) => (e.focus(), e.setSelectionRange(a, z)),
      [a, z],
    );
    await linkBtn.click();
    await sheet.waitFor();
    await p.locator("#ls-url").fill(URL1);
    await sheet.getByRole("button", { name: "Save" }).click();
    await p.waitForTimeout(250);
  };
  // "tacos" (5-10) becomes a link.
  await addLink(head, 5, 10);
  const spans = mirror.locator("span");
  ok(
    (await mirror.count()) === 1 &&
      (await spans.count()) === 1 &&
      (await spans.first().innerText()) === "tacos",
    `${name}: only the linked words are marked`,
  );
  ok(
    (await spans.first().evaluate((e) => getComputedStyle(e).color)) === rgb,
    `${name}: linked words blue as soon as the link is added`,
  );
  ok(
    (await mirror.evaluate((e) => getComputedStyle(e).color)) === text,
    `${name}: the rest of the heading stays the text colour`,
  );
  ok(
    (await head.evaluate((e) => getComputedStyle(e).webkitTextFillColor)) ===
      "rgba(0, 0, 0, 0)",
    `${name}: the field's own letters are see-through (caret stays)`,
  );
  ok(
    (await head.evaluate((e) =>
      ["fontSize", "fontWeight", "lineHeight", "letterSpacing"]
        .map((k) => getComputedStyle(e)[k])
        .join(" "),
    )) === plainStyle && (await head.boundingBox()).height === h0,
    `${name}: size, weight, spacing, height unchanged`,
  );
  // The copy lines up with the field: with the field's letters shown in red instead, no red shows outside them.
  const mb = await mirror.boundingBox();
  const hb = await head.boundingBox();
  ok(
    Math.abs(mb.x - hb.x) < 0.5 &&
      Math.abs(mb.y - hb.y) < 0.5 &&
      Math.abs(mb.width - hb.width) < 0.5 &&
      Math.abs(mb.height - hb.height) < 0.5,
    `${name}: copy sits exactly on the field`,
  );
  const lined = await p.evaluate(() => {
    const t = document.querySelector('textarea[aria-label="Item heading"]');
    const m = document.querySelector("[data-head-mirror]");
    const c = document.createElement("div");
    const cs = getComputedStyle(t);
    for (const k of [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "lineHeight",
      "letterSpacing",
      "whiteSpace",
      "overflowWrap",
      "padding",
      "wordBreak",
      "textWrap",
    ])
      c.style[k] = cs[k];
    c.style.width = t.clientWidth + "px";
    c.textContent = t.value;
    m.parentElement.append(c);
    const h = c.getBoundingClientRect().height;
    c.remove();
    return [
      h,
      m.getBoundingClientRect().height,
      t.getBoundingClientRect().height,
    ];
  });
  ok(
    Math.abs(lined[0] - lined[2]) < 1 && Math.abs(lined[1] - lined[2]) < 1,
    `${name}: same line breaks as the field (${lined})`,
  );
  await shot("1-open-linked", card);

  // While it's written: typing before and inside the heading keeps the linked words blue.
  await head.evaluate((e) => (e.focus(), e.setSelectionRange(0, 0)));
  await p.keyboard.type("The ");
  await p.waitForTimeout(150);
  ok(
    (await spans.first().innerText()) === "tacos" &&
      (await spans.first().evaluate((e) => getComputedStyle(e).color)) === rgb,
    `${name}: still blue while the heading is edited`,
  );
  ok(
    (await mirror.evaluate((e) => e.textContent.replace("\u200b", ""))) ===
      (await head.inputValue()),
    `${name}: the copy follows the typing`,
  );
  // A second link on other words: both blue, the words between not.
  await addLink(head, 18, 22);
  ok(
    (await spans.count()) === 2 &&
      (await spans.nth(1).innerText()) === "east" &&
      (await spans.nth(1).evaluate((e) => getComputedStyle(e).color)) === rgb,
    `${name}: two linked phrases, both blue (${await spans.allInnerTexts()})`,
  );
  await shot("2-open-two-links", card);
  // The subheading's link stays underlined in its own colour (not asked).
  await addLink(sub, 8, 17);

  // Closed: the heading's linked words blue and underlined; the subheading's words keep their colour.
  await p
    .locator("button", { hasText: /^Done$/ })
    .last()
    .click();
  await p.waitForTimeout(400);
  const row = p.locator("[data-row-id]").first();
  const headLinks = row.locator("[class*=head] a.word-link");
  ok(
    (await headLinks.count()) === 2,
    `${name}: closed heading has its 2 links`,
  );
  const cs = await headLinks
    .first()
    .evaluate((e) =>
      [
        getComputedStyle(e).color,
        getComputedStyle(e).textDecorationLine,
        getComputedStyle(e).fontWeight,
      ].join(" "),
    );
  ok(
    cs.startsWith(rgb + " underline"),
    `${name}: closed heading's linked words blue and underlined (${cs})`,
  );
  const subLink = row.locator("[class*=subView] a.word-link").first();
  ok(
    !(await subLink.evaluate((e) => e.classList.contains("head-link"))) &&
      (await subLink.evaluate((e) => getComputedStyle(e).color)) ===
        (await subLink.evaluate(
          (e) => getComputedStyle(e.parentElement).color,
        )),
    `${name}: subheading's linked words keep their colour`,
  );
  await shot("3-closed", row);

  // Remove one link: those words go back to the text colour.
  await row.click({ position: { x: 4, y: 4 } });
  await head.waitFor();
  await head.evaluate((e) => (e.focus(), e.setSelectionRange(20, 20)));
  await linkBtn.click();
  await sheet.waitFor();
  await sheet.getByRole("button", { name: "Remove link" }).click();
  await p.waitForTimeout(250);
  ok(
    (await spans.count()) === 1 &&
      (await spans.first().innerText()) === "tacos",
    `${name}: removing a link turns its words back (${await spans.allInnerTexts()})`,
  );
  await head.evaluate((e) => (e.focus(), e.setSelectionRange(11, 11)));
  await linkBtn.click();
  await sheet.waitFor();
  await sheet.getByRole("button", { name: "Remove link" }).click();
  await p.waitForTimeout(250);
  ok(
    !(await mirror.count()) &&
      (await head.evaluate((e) => getComputedStyle(e).color)) === text,
    `${name}: no links left: the heading's normal text colour`,
  );
  await addLink(head, 4, 15);

  // Finalize preview (the feed card).
  await p
    .locator("button", { hasText: /^Done$/ })
    .last()
    .click();
  await p.waitForTimeout(300);
  await p
    .getByRole("button", { name: /^Finalize/ })
    .last()
    .click();
  await p.locator("[data-finalize]").waitFor();
  await p.waitForTimeout(600);
  const prev = p
    .locator(
      "[data-finalize] a.word-link.head-link, [data-finalize] span.word-link.head-link",
    )
    .first();
  ok(
    (await prev.count()) === 1 &&
      (await prev.evaluate((e) => getComputedStyle(e).color)) === rgb,
    `${name}: Finalize preview heading link blue`,
  );
  await shot("4-finalize");
  await ctx.close();
}

await run("phone", { width: 390, height: 844 }, true, false);
await run("phone-dark", { width: 390, height: 844 }, true, true);
await run("desktop", { width: 1440, height: 900 }, false, false);
await run("desktop-dark", { width: 1440, height: 900 }, false, true);
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
