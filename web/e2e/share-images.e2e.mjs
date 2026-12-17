// Share images and the share sheet (docs/party-mode-build-plan.md › Task 25b, PR 1; checks S-1 to S-6, S-10, S-11, S-13;
// updated Dec 16 for the plain images, stack-page pack § 9): the sheet's Images and Link tabs, the images as whole picks
// per page, balanced (Mexico City Bars and Etsy Finds from the Dec 6 handoff), the row and its counters, the saved files,
// and a long name cut with "…" (S-13). The look of each image is stack-share-image.e2e.mjs's.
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
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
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
const mexId = insert("Mexico City Bars", "mexico-city-bars", "Where I actually drink after three trips — mezcal dens, rooftop spots, and one very loud cantina.", MEX, "🍜", "#f6c45d", "2 days 1 hour", [842, 310, 96]);
const etsyId = insert("Etsy Finds Worth the Shipping Wait", "etsy-finds-worth-the-shipping-wait", "Small makers, slow shipping, zero regrets.", ETSY, "👗", "#8fe0b8", "8 days", [356, 190, 44]);
for (const [sid, body] of [[mexId, "Baltra Bar is no joke, bring cash."], [mexId, "Went to Limantour off this list."], [etsyId, "The paperweight is heavier than I expected."]])
  psql(`insert into public.comments (stack_id, author_id, body) values ('${sid}', '${uid}', '${q(body)}')`, false);

const sheet = () => page.getByRole("dialog", { name: "Share stack" });
const canvases = (pg = page) => pg.locator("canvas[data-picks]");
async function openShare(slug, pg = page, who = handle) {
  await pg.goto(`${APP}/${who}/${slug}`);
  await pg.getByRole("button", { name: "Share", exact: true }).first().click();
  await pg.getByRole("dialog", { name: "Share stack" }).waitFor();
  await canvases(pg).first().waitFor({ timeout: 15000 });
  await pg.waitForTimeout(500);
}
/** Which picks (by place in the Stack) each image holds, and the counter under it. */
const pagesInfo = async () => ({
  picks: (await canvases().evaluateAll((els) => els.map((el) => el.dataset.picks))).map((p) => (p ? p.split(",").map(Number) : [])),
  counters: (await page.locator("[class*=pageWrap] [class*=counter]").allInnerTexts()).map((t) => t.trim()),
});
/** Every pick once, in order, whole picks per image; and no last image two or more picks short of the one before. */
const wholeAndBalanced = (pages, total) => {
  const flat = pages.flat();
  const inOrder = flat.length === total && flat.every((v, k) => v === k) && pages.every((p) => p.length > 0);
  const n = pages.length;
  return inOrder && (n < 2 || pages[n - 2].length - pages[n - 1].length < 2);
};

// S-1: tabs, opening on Images; no "In a text"; the Link tab is the address row that copies it.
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
    noOpen: (await page.getByRole("button", { name: "Open page" }).count()) === 0,
    noBio: (await page.getByText("Add to bio").count()) === 0,
  };
  await shot("s1-link");
  await row.click();
  link.toast = await page.getByText(`Link copied · `).first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  link.clip = (await page.evaluate(() => navigator.clipboard.readText())).endsWith(`/${handle}/mexico-city-bars`);
  await page.getByRole("tab", { name: /Images/ }).click();
  await canvases().first().waitFor();
  check(
    "S-1. The share sheet has tabs 📸 Images and 🔗 Link, opening on Images, with no \"In a text\"; Link is the address row that copies it (\"Link copied · …\"), with no Open page or Add to bio",
    tabs.map((t) => t.replace(/\s+/g, " ").trim()).join("|") === "📸 Images|🔗 Link" && selected === "true" && inText === 0 && Object.values(link).every(Boolean),
    JSON.stringify({ tabs, selected, inText, link }),
  );
}

// S-2: Mexico City Bars (7 picks in 3 sections) makes several images of whole picks, balanced (stack-page pack § 9).
const mex = await pagesInfo();
check(
  "S-2. Mexico City Bars: every pick on exactly one image, in order, whole picks only (a section title goes with its first pick), and the last image isn't two or more picks short of the one before",
  mex.picks.length >= 2 && wholeAndBalanced(mex.picks, 7),
  JSON.stringify(mex),
);
const N = mex.picks.length;

// S-11: the row, its counters and the info line; no safe zones; the images fill the space and have arrows (Dec 14).
{
  const out = {};
  out.counters = mex.counters.join("|");
  out.info = await page.getByText(`${N} images · 1080×1920`).isVisible();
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
    `S-11. The images snap one by one with "1 / ${N}" … "${N} / ${N}" under them, then "${N} images · 1080×1920"; no safe zones button; on a 390×844 phone each image is at least 520 tall; a Next image arrow (no Previous on the first) moves the row`,
    out.counters === Array.from({ length: N }, (_, k) => `${k + 1} / ${N}`).join("|") && out.info && out.snap && out.noSafe && out.pageH >= 520 && out.arrows === "01" && out.afterNext,
    JSON.stringify(out),
  );
}

// S-10: exactly Share… and Save N images; no caption (Dec 14).
{
  const buttons = (await sheet().getByRole("button").allInnerTexts()).map((t) => t.trim());
  const caption = await page.getByText("links in bio").count();
  check(`S-10. The Images tab's sheet has exactly two buttons, Share… and Save ${N} images, and no caption or Copy caption`, buttons.join("|") === `Share…|Save ${N} images` && caption === 0, JSON.stringify({ buttons, caption }));
}

// S-6: Save downloads 1080×1920 PNGs named {slug}-{n}.png, the same each time.
async function saveAll(label, count) {
  const files = [];
  const done = new Promise((resolve) => {
    page.on("download", async function onD(d) {
      const path = await d.path();
      files.push({ name: d.suggestedFilename(), bytes: readFileSync(path) });
      if (files.length === count) {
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
  const first = await saveAll(`Save ${N} images`, N);
  const toast = await page.getByText(`${N} images saved`).first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await openShare("mexico-city-bars");
  const again = await saveAll(`Save ${N} images`, N);
  const info = first.map((f) => ({ name: f.name, png: f.bytes.subarray(1, 4).toString() === "PNG", w: f.bytes.readUInt32BE(16), h: f.bytes.readUInt32BE(20) }));
  const hash = (f) => createHash("sha256").update(f.bytes).digest("hex");
  const same = first.length === N && again.length === N && first.every((f, k) => hash(f) === hash(again[k]));
  if (SHOTS) first.forEach((f) => writeFileSync(`${SHOTS}/${f.name}`, f.bytes));
  check(
    `S-6. Save ${N} images downloads mexico-city-bars-1.png to -${N}.png, 1080×1920 PNGs ("${N} images saved"), identical when saved again`,
    info.map((x) => x.name).join("|") === Array.from({ length: N }, (_, k) => `mexico-city-bars-${k + 1}.png`).join("|") && info.every((x) => x.png && x.w === 1080 && x.h === 1920) && toast && same,
    JSON.stringify({ info, toast, same }),
  );
}

// S-3: Etsy Finds (4 picks in 2 sections): whole picks, balanced. (The look of each page, the pill on the last page
// only and no box around the picks are stack-share-image.e2e.mjs's SI checks.)
await openShare("etsy-finds-worth-the-shipping-wait");
await shot("s3-etsy");
const etsy = await pagesInfo();
check("S-3. Etsy Finds: every pick on exactly one image, in order, whole picks only, balanced", wholeAndBalanced(etsy.picks, 4), JSON.stringify(etsy));

// S-13: a 50-character display name. On image 1 the name is cut with "…" inside its own box, in the preview and the
// saved PNG alike; nothing of it is drawn over the gap before "· just now". Twelve picks, so the Stack takes several images
// and image 1 isn't grown (the head is drawn at 22, 98 in the 405-wide frame, at its measured size).
{
  const LONG = "Bartholomew Alexandria Montgomery-Featherstonehaug";
  const ctxL = await browser.newContext({ ...phone, acceptDownloads: true });
  const pl = await ctxL.newPage();
  const emailL = `share.${RUN}.long@stack.test`;
  created.push(emailL);
  await pl.goto(APP + "/profile");
  await pl.getByRole("button", { name: "Sign in / Create account" }).click();
  await pl.getByRole("button", { name: "Continue with email" }).click();
  await pl.getByRole("button", { name: "Create account", exact: true }).click();
  await pl.getByLabel("Email address").fill(emailL);
  const after = Date.now() - 1000;
  await pl.getByRole("button", { name: "Send code" }).click();
  await pl.getByLabel("6-digit code").fill(await latestCode(emailL, after));
  await pl.getByLabel("New password", { exact: true }).fill("test-password-1");
  await pl.getByRole("button", { name: "Continue", exact: true }).click();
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
  const twelve = Array.from({ length: 12 }, (_, k) => pick(`Pick number ${k + 1}`, "A note long enough to take a line", ["$$"]));
  psql(
    `insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at, theme_emoji, theme_color)
     values ('${uidL}', 'Long names ${RUN}', 'long-names', '${q(JSON.stringify([{ label: null, lines: twelve }]))}', 'published', 'public', 12, now(), '🍜', '#f6c45d')`,
    false,
  );
  await openShare("long-names", pl, handleL);
  const images = await canvases(pl).count();
  // The name's box and the "· now" after it in the off-screen head, in the image's 405-wide units.
  const boxes = await pl.evaluate(() => {
    const root = document.querySelector("[class*=phHead]");
    const o = root.getBoundingClientRect();
    const name = root.querySelector("[class*=phName]"),
      ago = root.querySelector("[class*=phAgo]");
    const rel = (el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left - o.left + 22, r: r.right - o.left + 22, t: r.top - o.top + 98, b: r.bottom - o.top + 98 };
    };
    return { name: rel(name), ago: rel(ago), clipped: name.scrollWidth > name.clientWidth };
  });
  // Ink in a box of an image's pixels (anything clearly darker than the page).
  const inkIn = (src, b) =>
    pl.evaluate(
      async ({ src, b }) => {
        let c;
        if (src === "preview") {
          const cv = document.querySelector("canvas[data-picks]");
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
        const x = Math.round(b.l * c.k),
          y = Math.round(b.t * c.k),
          w = Math.max(1, Math.round((b.r - b.l) * c.k)),
          h = Math.max(1, Math.round((b.b - b.t) * c.k));
        const d = c.ctx.getImageData(x, y, w, h).data;
        let ink = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) < 200) ink++;
        return ink;
      },
      { src, b },
    );
  const gap = { l: boxes.name.r + 1, r: boxes.ago.l - 1, t: boxes.name.t, b: boxes.name.b };
  const nameEnd = { l: boxes.name.r - 12, r: boxes.name.r, t: boxes.name.t, b: boxes.name.b };
  const look = async (src) => ({ gap: await inkIn(src, gap), ellipsis: await inkIn(src, nameEnd), ago: await inkIn(src, boxes.ago) });
  const preview = await look("preview");
  if (SHOTS) await canvases(pl).first().screenshot({ path: `${SHOTS}/s13-long-name.png` });
  const dl = pl.waitForEvent("download");
  await pl.getByRole("dialog", { name: "Share stack" }).getByRole("button", { name: `Save ${images} images` }).click();
  const file = await (await dl).path();
  const png = await look(`data:image/png;base64,${readFileSync(file).toString("base64")}`);
  if (SHOTS) writeFileSync(`${SHOTS}/s13-long-name-saved.png`, readFileSync(file));
  const ok = (x) => x.gap === 0 && x.ellipsis > 0 && x.ago > 0;
  check(
    "S-13. A 50-character display name: on image 1 it ends with \"…\" inside its box and nothing of it is drawn over the gap before \"· just now\", in the preview and the saved PNG",
    nameL.length === 50 && handleL.length === 30 && images > 1 && boxes.clipped && gap.r > gap.l && ok(preview) && ok(png),
    JSON.stringify({ nameLen: nameL.length, handleLen: handleL.length, images, clipped: boxes.clipped, gapW: Math.round(gap.r - gap.l), preview, png }),
  );
  await ctxL.close();
}

await browser.close();
psql(`delete from public.stacks where id in ('${mexId}', '${etsyId}')`, false);
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
