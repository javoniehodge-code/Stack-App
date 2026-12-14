// Share images and the share sheet (docs/party-mode-build-plan.md › Task 25b, PR 1; checks S-1 to S-6, S-10, S-11):
// the sheet's Images and Link tabs, the images cut like screenshots of one scrolling card (Mexico City Bars and Etsy
// Finds from the Dec 6 handoff, project/party-mode/sharing-dec6) and the saved files, and a long name cut with "…"
// (S-13). Dec 14: the safe zones, the caption and Open page are gone; the address is a blue link row that copies.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (share.<run>.*@stack.test) and its Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/share-images.e2e.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
async function signUp(page, tag, name) {
  const email = `share.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`s${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext({ ...phone, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
const uid = await signUp(page, "r", "Renata Díaz");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));

// The handoff's two sample Stacks, as in the design canvas (tags in the app's names).
const pid = () => crypto.randomUUID();
const pick = (text, note, tags, format = "num", link) =>
  ({ id: pid(), text, note, tags, format, links: link ? [{ url: link, name: "" }] : [] });
const MEX = [
  { label: "Roma Norte", lines: [
    pick("Licorería Limantour", "No menu, just tell them what you like", ["Must-do", "$$", "Late night"], "num", "https://limantour.com.mx"),
    pick("Departamento", "Rooftop, arrive before 8pm or wait an hour", ["$$", "Date night", "Go early", "Sunset"], "num", "https://departamento.mx"),
    pick("Baltra Bar", "Unmarked door, ring the bell twice", ["Hidden gem", "$$", "Walk-in"]),
  ] },
  { label: "Condesa", lines: [
    pick("Bling Bling Bar", "Natural wine, seats six people max", ["$$$", "Date night", "Book ahead"]),
    pick("Mono", "Mezcal flights, go on a Tuesday", ["$$", "Groups"]),
  ] },
  { label: "Centro", lines: [
    pick("Hanky Panky", "Speakeasy behind a taxidermy shop", ["Must-do", "$$$", "Book ahead", "Late night"]),
    pick("Salón Cielito Lindo", "Cheap micheladas, plastic chairs, perfect", ["$", "Groups", "Cash only"]),
  ] },
];
const ETSY = [
  { label: "For the kitchen", lines: [
    pick("Hand-thrown mug from ClayAndKin", "Every one is slightly different", ["Must-do", "$$"], "bullet", "https://etsy.com/shop/clayandkin"),
    pick("Linen napkins from FieldFolkCo", "Get the oat color, not white", ["$$"], "bullet", "https://etsy.com/shop/fieldfolkco"),
  ] },
  { label: "For the desk", lines: [
    pick("Brass paperweight from OrsoStudio", "Heavier than it looks, worth it", ["Hidden gem", "$$$"], "bullet", "https://etsy.com/shop/orsostudio"),
    pick("Letterpress notepad from PressAndPaper", "Refills are cheap", ["$"], "bullet"),
  ] },
];
const q = (s) => s.replace(/'/g, "''");
// Two of the design's picks have 4 tags, and the app allows 3: these rows skip the write checks (as older content does
// in other suites) so the images can be compared with the handoff's.
const insert = (title, slug, desc, sections, emoji, color, ago, counts) =>
  psql(
    `set session_replication_role = replica; insert into public.stacks (author_id, title, slug, description, sections, status, visibility, line_count, published_at, theme_emoji, theme_color, likes_count, saves_count, reposts_count, style)
     values ('${uid}', '${q(title)}', '${slug}', '${q(desc)}', '${q(JSON.stringify(sections))}', 'published', 'public', ${sections.flatMap((s) => s.lines).length}, now() - interval '${ago}', '${emoji}', '${color}', ${counts[0]}, ${counts[1]}, ${counts[2]}, '${sections[0].lines[0].format === "bullet" ? "bulleted" : "numbered"}') returning id`,
    false,
  ).split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l));
const mexId = insert("Mexico City Bars", "mexico-city-bars", "Where I actually drink after three trips — mezcal dens, rooftop spots, and one very loud cantina.", MEX, "🍸", "oklch(86% 0.13 85)", "2 days 1 hour", [842, 310, 96]);
const etsyId = insert("Etsy Finds Worth the Shipping Wait", "etsy-finds-worth-the-shipping-wait", "Small makers, slow shipping, zero regrets.", ETSY, "🛍️", "oklch(85% 0.1 160)", "8 days", [356, 190, 44]);
for (const [sid, body] of [[mexId, "Baltra Bar is no joke, bring cash."], [mexId, "Went to Limantour off this list."], [etsyId, "The paperweight is heavier than I expected."]])
  psql(`insert into public.comments (stack_id, author_id, body) values ('${sid}', '${uid}', '${q(body)}')`, false);

const sheet = () => page.getByRole("dialog", { name: "Share stack" });
async function openShare(slug) {
  await page.goto(`${APP}/${handle}/${slug}`);
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await sheet().waitFor();
  await page.locator("[data-end]").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
}
/** Each image's start and end, and what its last and first content is (read from the off-screen card's line boxes). */
const pagesInfo = () =>
  page.evaluate(() => {
    const root = document.querySelector("[data-share-measure]");
    const o = root.getBoundingClientRect();
    const items = [];
    const range = document.createRange();
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.textContent.trim()) continue;
      const pill = n.parentElement.closest("[data-pill]");
      if (pill) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) items.push({ kind: n.parentElement.closest("[data-nocut]") ? "title" : "text", text: n.textContent.trim(), top: r.top - o.top, bottom: r.bottom - o.top });
    }
    root.querySelectorAll("[data-pill]").forEach((p) => {
      const r = p.getBoundingClientRect();
      items.push({ kind: "tags", text: p.closest("[data-sb]").textContent.slice(0, 60), top: r.top - o.top, bottom: r.bottom - o.top });
    });
    return [...document.querySelectorAll("[data-end]")].map((el) => {
      const start = +el.dataset.start, end = +el.dataset.end;
      const inside = items.filter((it) => it.top >= start - 1 && it.bottom <= end + 1);
      const last = inside.reduce((a, b) => (!a || b.bottom > a.bottom ? b : a), null);
      const first = inside.reduce((a, b) => (!a || b.top < a.top ? b : a), null);
      return { start, end, cardH: +el.dataset.cardH, last, first, counter: el.textContent.trim() };
    });
  });

// S-1: tabs, opening on Images; no "In a text"; the Link tab's controls.
await openShare("mexico-city-bars");
await shot("s1-images");
{
  const tabs = await page.getByRole("tab").allInnerTexts();
  const selected = await page.getByRole("tab", { name: /Images/ }).getAttribute("aria-selected");
  const inText = await page.getByText("In a text").count();
  await page.getByRole("tab", { name: /Link/ }).click();
  const row = sheet().getByRole("button", { name: /^Copy link .*\/mexico-city-bars$/ });
  const link = {
    url: (await sheet().innerText()).includes(`/${handle}/mexico-city-bars`),
    copy: await row.isVisible(),
    blue: await row.locator("span[class*=url]").first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return cs.textDecorationLine.includes("underline") && cs.color !== getComputedStyle(el.parentElement).color;
    }),
    noOpen: (await page.getByRole("button", { name: "Open page" }).count()) === 0,
    noBio: (await page.getByText("Add to bio").count()) === 0,
  };
  await shot("s1-link");
  await row.click();
  link.toast = await page.getByText(`Link copied · `).first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  link.clip = (await page.evaluate(() => navigator.clipboard.readText())).endsWith(`/${handle}/mexico-city-bars`);
  await page.getByRole("tab", { name: /Images/ }).click();
  check(
    "S-1. The share sheet has tabs 📸 Images and 🔗 Link, opening on Images, with no \"In a text\"; Link has the address as a blue underlined row that copies it (\"Link copied · …\"), and no Open page or Add to bio (Dec 14)",
    tabs.map((t) => t.replace(/\s+/g, " ").trim()).join("|") === "📸 Images|🔗 Link" && selected === "true" && inText === 0 && Object.values(link).every(Boolean),
    JSON.stringify({ tabs, selected, inText, link }),
  );
}

// S-2, S-4, S-5: Mexico City Bars makes 3 images cut as in the handoff's images.
const mex = await pagesInfo();
{
  const [p1, p2, p3] = mex;
  check(
    "S-2. Mexico City Bars makes 3 images (since Dec 13 each pick's link takes a row under its subheading, so the breaks moved): image 1 ends on the line \"03 Baltra Bar\", image 2 starts with its note and ends on Hanky Panky's subheading, and image 3 is a short card",
    mex.length === 3 && p1.last?.text === "Baltra Bar" && p2.first?.text === "Unmarked door, ring the bell twice" && p2.last?.text === "Speakeasy behind a taxidermy shop" && p3.cardH < 612,
    JSON.stringify(mex.map((p) => ({ start: p.start, end: p.end, cardH: p.cardH, last: p.last?.text.slice(0, 40), lastKind: p.last?.kind, first: p.first?.text.slice(0, 40) }))),
  );
}

// S-11: the row, its counters and the info line; no safe zones; the images fill the space and have arrows (Dec 14).
{
  const out = {};
  out.counters = mex.map((p) => p.counter).join("|");
  out.info = await page.getByText("3 images · 1080×1920").isVisible();
  out.snap = await page.locator("[class*=pages]").first().evaluate((el) => getComputedStyle(el).scrollSnapType.startsWith("x"));
  out.noSafe = (await page.getByRole("button", { name: /safe zones/ }).count()) === 0;
  out.pageH = await page.locator("[class*=pageWrap] > div").first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
  out.arrows = [await page.getByRole("button", { name: "Previous image" }).count(), await page.getByRole("button", { name: "Next image" }).count()].join("");
  await page.getByRole("button", { name: "Next image" }).click();
  await page.waitForTimeout(800);
  out.afterNext = await page.locator("[class*=pages]").first().evaluate((el) => Math.round(el.scrollLeft) > 0);
  await page.locator("[class*=pages]").first().evaluate((el) => el.scrollTo({ left: 0 }));
  await shot("s11-row");
  check(
    "S-11. The images snap one by one with \"1 / 3\", \"2 / 3\", \"3 / 3\" under them, then \"3 images · 1080×1920\"; no safe zones button; on a 390×844 phone each image is at least 520 tall; a Next image arrow (no Previous on the first) moves the row",
    out.counters === "1 / 3|2 / 3|3 / 3" && out.info && out.snap && out.noSafe && out.pageH >= 520 && out.arrows === "01" && out.afterNext,
    JSON.stringify(out),
  );
}

// S-10: exactly Share… and Save 3 images; no caption (Dec 14).
{
  const buttons = (await sheet().getByRole("button").allInnerTexts()).map((t) => t.trim());
  const caption = await page.getByText("links in bio").count();
  check(
    "S-10. The Images tab's sheet has exactly two buttons, Share… and Save 3 images, and no caption or Copy caption",
    buttons.join("|") === "Share…|Save 3 images" && caption === 0,
    JSON.stringify({ buttons, caption }),
  );
}

// S-6: Save downloads 1080×1920 PNGs named {slug}-{n}.png, the same each time.
async function saveAll(label) {
  const files = [];
  const done = new Promise((resolve) => {
    page.on("download", async function onD(d) {
      const path = await d.path();
      files.push({ name: d.suggestedFilename(), bytes: readFileSync(path) });
      if (files.length === 3) {
        page.off("download", onD);
        resolve();
      }
    });
  });
  await sheet().getByRole("button", { name: label }).click();
  await Promise.race([done, new Promise((r) => setTimeout(r, 15000))]);
  return files;
}
{
  const first = await saveAll("Save 3 images");
  const toast = await page.getByText("3 images saved").first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await openShare("mexico-city-bars");
  const plain = await saveAll("Save 3 images");
  const info = first.map((f) => ({ name: f.name, png: f.bytes.subarray(1, 4).toString() === "PNG", w: f.bytes.readUInt32BE(16), h: f.bytes.readUInt32BE(20) }));
  const hash = (f) => createHash("sha256").update(f.bytes).digest("hex");
  const same = first.length === 3 && plain.length === 3 && first.every((f, i) => hash(f) === hash(plain[i]));
  if (SHOTS) first.forEach((f) => writeFileSync(`${SHOTS}/${f.name}`, f.bytes));
  check(
    "S-6. Save 3 images downloads mexico-city-bars-1.png to -3.png, 1080×1920 PNGs (\"3 images saved\"), identical when saved again",
    info.map((x) => x.name).join("|") === "mexico-city-bars-1.png|mexico-city-bars-2.png|mexico-city-bars-3.png" && info.every((x) => x.png && x.w === 1080 && x.h === 1920) && toast && same,
    JSON.stringify({ info, toast, same }),
  );
}

// S-5: every full image's card is 612 tall with a blank footer; only the last has the counts and the tagline.
{
  await openShare("mexico-city-bars");
  const look = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll("[data-end] canvas")];
    return canvases.map((cv) => {
      const k = cv.width / 405, c = cv.getContext("2d");
      const cardH = +cv.closest("[data-end]").dataset.cardH;
      const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data];
      const dark = (p) => p[0] + p[1] + p[2] < 300;
      // The footer: a row through its middle, between the card's edges.
      const fy = 32 + cardH - 2 - 25;
      let darkInFooter = 0;
      // The counts bar's icons are drawn in the bar's grey (Dec 13, 10i), so "marked" is anything well darker than the card.
      const marked = (p) => p[0] + p[1] + p[2] < 500;
      let first = null, last = null;
      for (let x = 30; x < 375; x += 1) if (marked(px(x, fy))) { darkInFooter++; first ??= x; last = x; }
      // Under the card: the tagline's middle (card colour) or the theme.
      const under = px(202, 32 + cardH + 22 + 21);
      // The header band's rule, 2 px of ink under it.
      const rule = dark(px(200, 32 + 2 + 51));
      return { cardH, darkInFooter, first, last, underLight: under[0] + under[1] + under[2] > 720, rule };
    });
  });
  const [a, b, c] = look;
  check(
    "S-5. Images 1 and 2: the 612-tall card with the header band and a blank footer, no tagline; image 3: shorter, with the counts bar (laid out like the card's bottom row: grouped on the left, Dec 13) and the tagline under it",
    look.length === 3 && a.cardH === 612 && b.cardH === 612 && a.darkInFooter === 0 && b.darkInFooter === 0 && c.cardH < 612 && c.darkInFooter > 3 && c.first < 50 && c.last < 300 && c.underLight && !a.underLight && look.every((x) => x.rule),
    JSON.stringify(look),
  );
}

// S-3 and S-4: Etsy Finds makes 2 images; "For the desk" and "Brass paperweight…" end image 1, its note starts image 2.
await openShare("etsy-finds-worth-the-shipping-wait");
await shot("s3-etsy");
const etsy = await pagesInfo();
{
  const [p1, p2] = etsy;
  const p1Titles = await page.evaluate(({ start, end }) => {
    const root = document.querySelector("[data-share-measure]");
    const o = root.getBoundingClientRect();
    return [...root.querySelectorAll("[data-nocut]")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top - o.top >= start - 1 && r.bottom - o.top <= end + 1;
    }).map((el) => el.textContent.trim());
  }, p1);
  check(
    "S-3. Etsy Finds makes 2 images (breaks moved Dec 13, links under subheadings): image 1 ends under Linen napkins' tags, and the section \"For the desk\" starts image 2",
    etsy.length === 2 && p1Titles.join() === "For the kitchen" && p1.last?.kind === "tags" && p1.last.text.includes("Linen napkins from FieldFolkCo") && p2.first?.text === "For the desk",
    JSON.stringify({ p1Titles, pages: etsy.map((p) => ({ start: p.start, end: p.end, last: p.last?.text, first: p.first?.text })) }),
  );
}
check(
  "S-4. No image ends with a section title as its last line (Mexico City Bars and Etsy Finds)",
  [...mex, ...etsy].every((p) => p.last && p.last.kind !== "title"),
  JSON.stringify([...mex, ...etsy].map((p) => p.last?.kind)),
);

// S-13: a 50-character display name beside a 30-character username. The name is cut with "…" inside its own box, in
// the preview and the saved PNG alike; nothing of it is drawn over the gap or the username.
{
  const LONG = "Bartholomew Alexandria Montgomery-Featherstonehaug";
  const ctxL = await browser.newContext({ ...phone, acceptDownloads: true });
  const pl = await ctxL.newPage();
  const emailL = `share.${RUN}.long@stack.test`;
  created.push(emailL);
  await pl.goto(APP + "/profile");
  await pl.getByRole("button", { name: "Sign in / Create account" }).click();
  await pl.getByRole("button", { name: "Continue with email" }).click();
  await pl.getByLabel("Email address").fill(emailL);
  const after = Date.now() - 1000;
  await pl.getByRole("button", { name: "Send code" }).click();
  await pl.getByLabel("6-digit code").fill(await latestCode(emailL, after));
  await pl.getByRole("heading", { name: "Make it yours" }).waitFor();
  await pl.getByLabel("Display name").fill(LONG);
  const longHandle = `long.username_${RUN}`.padEnd(30, "x").slice(0, 30);
  await pl.getByLabel("Username").fill(longHandle);
  await pl.getByText("✓ Available").waitFor();
  await pl.getByRole("button", { name: "Create account", exact: true }).click();
  await pl.getByRole("dialog").waitFor({ state: "detached" });
  const uidL = sql(`select id from auth.users where email = '${emailL}'`);
  const handleL = sql(`select handle from public.profiles where id = '${uidL}'`);
  // Sign-up takes 40 characters; Edit profile takes 50, saved straight to the profile as here.
  psql(`update public.profiles set name = '${LONG}' where id = '${uidL}'`, false);
  const nameL = sql(`select name from public.profiles where id = '${uidL}'`);
  psql(
    `insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at, theme_emoji, theme_color)
     values ('${uidL}', 'Long names ${RUN}', 'long-names', '${q(JSON.stringify([{ label: null, lines: [pick("One pick", "", ["$$"])] }]))}', 'published', 'public', 1, now(), '🍸', 'oklch(86% 0.13 85)')`,
    false,
  );
  await pl.goto(`${APP}/${handleL}/long-names`);
  await pl.getByRole("button", { name: "Share", exact: true }).first().click();
  await pl.locator("[data-end]").first().waitFor({ timeout: 15000 });
  await pl.waitForTimeout(500);
  // The name's and the username's boxes in the off-screen card, in page units (content starts at 38, 104 on image 1).
  const boxes = await pl.evaluate(() => {
    const root = document.querySelector("[data-share-measure]");
    const o = root.getBoundingClientRect();
    const [, name, handle] = root.querySelector("[data-sb] > div").children;
    const rel = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - o.left + 38, r: r.right - o.left + 38, t: r.top - o.top + 104, b: r.bottom - o.top + 104 }; };
    return { name: rel(name), handle: rel(handle), clipped: name.scrollWidth > name.clientWidth };
  });
  // Ink in a page-unit box of an image's pixels (anything clearly darker than the card).
  const inkIn = (src, b) =>
    pl.evaluate(async ({ src, b }) => {
      let c;
      if (src === "preview") {
        const cv = document.querySelector("[data-end] canvas");
        c = { k: cv.width / 405, ctx: cv.getContext("2d") };
      } else {
        const img = new Image();
        img.src = src;
        await img.decode();
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        cv.getContext("2d").drawImage(img, 0, 0);
        c = { k: img.width / 405, ctx: cv.getContext("2d") };
      }
      const x = Math.round(b.l * c.k), y = Math.round(b.t * c.k), w = Math.max(1, Math.round((b.r - b.l) * c.k)), h = Math.max(1, Math.round((b.b - b.t) * c.k));
      const d = c.ctx.getImageData(x, y, w, h).data;
      let ink = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) < 200) ink++;
      return ink;
    }, { src, b });
  const gap = { l: boxes.name.r + 1, r: boxes.handle.l - 1, t: Math.min(boxes.name.t, boxes.handle.t), b: Math.max(boxes.name.b, boxes.handle.b) };
  const nameEnd = { l: boxes.name.r - 12, r: boxes.name.r, t: boxes.name.t, b: boxes.name.b };
  const look = async (src) => ({ gap: await inkIn(src, gap), ellipsis: await inkIn(src, nameEnd), handle: await inkIn(src, boxes.handle) });
  const preview = await look("preview");
  // Before Save, which closes the sheet.
  if (SHOTS) await pl.locator("[data-end]").first().screenshot({ path: `${SHOTS}/s13-long-name.png` });
  const dl = pl.waitForEvent("download");
  await pl.getByRole("dialog", { name: "Share stack" }).getByRole("button", { name: "Save image" }).click();
  const file = await (await dl).path();
  const png = await look(`data:image/png;base64,${readFileSync(file).toString("base64")}`);
  if (SHOTS) writeFileSync(`${SHOTS}/s13-long-name-saved.png`, readFileSync(file));
  const ok = (x) => x.gap === 0 && x.ellipsis > 0 && x.handle > 0;
  check(
    "S-13. A 50-character display name beside a 30-character username: the name ends with \"…\" inside its box and nothing of it is drawn over the gap or the username, in the preview and the saved PNG",
    nameL.length === 50 && handleL.length === 30 && boxes.clipped && gap.r > gap.l && ok(preview) && ok(png),
    JSON.stringify({ nameLen: nameL.length, handleLen: handleL.length, clipped: boxes.clipped, gapW: Math.round(gap.r - gap.l), preview, png }),
  );
  await ctxL.close();
}

await browser.close();
psql(`delete from public.stacks where id in ('${mexId}', '${etsyId}')`, false);
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
