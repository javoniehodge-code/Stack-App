// End-to-end checks for themed cards (agreed Nov 27): feed and search cards with the theme band, Follow and the first
// 5 picks; Explore's Trending band with the picks count; Recently added with the theme square; profile tiles with the
// theme strip. Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target
// checks as the other runners (test-target.mjs). It writes only to the accounts it creates (cards.<run>.*@stack.test)
// and their Stacks, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/cards.e2e.mjs
import { execFileSync, spawn } from "node:child_process";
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

async function signUp(page, tag) {
  const email = `cards.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Cards ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`c${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}


const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uidA = await signUp(pageA, "a");
const ctxB = await browser.newContext(phone);
const page = await ctxB.newPage();
const uidB = await signUp(page, "b");
const ctxC = await browser.newContext(phone);
const uidC = await signUp(await ctxC.newPage(), "c");
await ctxC.close();
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);
const handleC = sql(`select handle from public.profiles where id = '${uidC}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));

// A's Stacks, written straight to the test database: one with a theme and category chosen in Finalize and 7 picks,
// one published before themes (no theme: it gets the one its title suggests) with 2 picks.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const seven = ["Tacos El Gordo", "Contramar", "Pujol", "Rosetta", "Masala y Maiz", "Expendio de Maiz", "Panaderia Rosetta"];
const W = `Tacos ${RUN}`;
const themedId = psql(
  `insert into public.stacks (author_id, title, sections, status, published_at, line_count, theme_emoji, theme_color, categories, visibility)
   values ('${uidA}', '${W} in Mexico City', '[{"label":null,"lines":[${seven.map(line).join(",")}]}]', 'published', now() - interval '2 hours', 7, '🌮', 'oklch(84% 0.12 40)', '{"Food & Drink"}', 'public') returning id`,
  false,
).split("\n")[0];
const plainId = psql(
  `insert into public.stacks (author_id, title, sections, status, published_at, line_count, likes_count, visibility)
   values ('${uidA}', 'Books ${RUN} to read', '[{"label":null,"lines":[${["Dune", "Piranesi"].map(line).join(",")}]}]', 'published', now() - interval '1 hour', 2, 1000000, 'public') returning id`,
  false,
).split("\n")[0];
const card = (pg, title) => pg.locator("article").filter({ has: pg.getByText(title, { exact: true }) });
const follows = (who, whom) => sql(`select count(*) from public.follows where follower_id = '${who}' and followee_id = '${whom}'`) === "1";

// 0. A repost in Following: B follows C, not A; C reposts A's Stack. The card is A's, so its follow button is for A.
psql(`insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uidC}')`, false);
psql(`insert into public.reposts (user_id, stack_id) values ('${uidC}', '${themedId}')`, false);
await page.goto(APP + "/");
await page.getByRole("tablist", { name: "Feed" }).getByRole("tab", { name: "Following" }).click();
const rp = page.locator("div").filter({ has: page.getByText("Cards C reposted") }).locator("article").filter({ has: page.getByText(`${W} in Mexico City`, { exact: true }) }).first();
await rp.waitFor({ timeout: 15000 });
const rpFollow = rp.locator("[data-card-band]").getByRole("button");
const rpLabel = await rpFollow.getAttribute("aria-label");
await shot(page, "repost-follow");
await rpFollow.click();
for (let i = 0; i < 40 && !follows(uidB, uidA); i++) await new Promise((r) => setTimeout(r, 250));
check(
  "0. A repost from someone B follows, of an author B doesn't follow, has the follow button for the author (Follow Cards A); tapping it follows that author (not the reposter)",
  rpLabel === "Follow Cards A" && follows(uidB, uidA) && (await rpFollow.getAttribute("aria-label")) === "Unfollow Cards A",
  `label before: ${rpLabel}, B follows A: ${follows(uidB, uidA)}`,
);
// Back to B not following A, for the checks below.
psql(`delete from public.follows where follower_id = '${uidB}' and followee_id = '${uidA}'`, false);

// 1–4 (FC-1 to FC-4, Dec 12). The feed card: the band with the creator pill, "{emoji} {n}" and the follow button; the
// body from the title, up to the height limit with "…"; the smaller bottom row with Show all.
await page.goto(APP + "/");
const fc = card(page, `${W} in Mexico City`);
await fc.waitFor({ timeout: 15000 });
const bandEl = fc.locator("[data-card-band]");
const b1 = await bandEl.evaluate((b) => {
  const r = b.getBoundingClientRect();
  const who = b.querySelector("[class*=bandWho]"), count = b.querySelector("[class*=bandCount]"), follow = b.querySelector("button");
  const cs = getComputedStyle(who);
  const card = b.closest("article");
  const body = card.querySelector("[class*=pmClip]");
  return {
    who: who.innerText.replace(/\s+/g, " ").trim(),
    whoLeft: Math.round(who.getBoundingClientRect().left - r.left),
    whoLook: [cs.backgroundColor, cs.borderTopWidth, cs.borderTopStyle].join("|"),
    nameBold: getComputedStyle(who.querySelector("[class*=bandName]")).fontWeight,
    count: count.innerText.replace(/\s+/g, " ").trim(),
    countSr: count.querySelector(".sr-only")?.textContent.trim(),
    rightOrder: count.getBoundingClientRect().right <= follow.getBoundingClientRect().left && r.right - follow.getBoundingClientRect().right < 20,
    followSize: [Math.round(follow.getBoundingClientRect().width), Math.round(follow.getBoundingClientRect().height)].join("x"),
    oldPill: !!card.querySelector("[class*=pmPicks]"),
    authorRow: !!card.querySelector("[class*=pmAuthorRow]"),
    firstIsTitle: !!body.querySelector(":scope > div > [class*=pmTitle]:first-child"),
    time: /\d+[mhd]\b|ago|Just now/.test(b.innerText),
  };
});
check(
  "1 (FC-1). The band: the creator pill on the left (avatar, bold name, @handle; white, 2px ink border), then \"🌮 7\" and the 28px follow button on the right; no N picks pill, no time, no creator row, and the body starts with the title",
  b1.who === `CA Cards A @${handleA}` && b1.whoLeft <= 14 && /\|2px\|solid$/.test(b1.whoLook) && /^(oklch\(1 0 0\)|rgb\(255, 255, 255\)|lab\(100 0 0\))\|/.test(b1.whoLook) && +b1.nameBold >= 700 &&
    /^🌮 ?7 picks$/.test(b1.count) && b1.countSr === "picks" && b1.rightOrder && b1.followSize === "28x28" && !b1.oldPill && !b1.time && !b1.authorRow && b1.firstIsTitle,
  JSON.stringify(b1),
);
const bandBg = await bandEl.evaluate((el) => el.style.background);
check("2. The band is in the chosen theme colour", /oklch\((84%|0\.84) 0\.12 40\)/.test(bandBg), bandBg);
// FC-3: over the limit, "…" at the end of the last line shown (no fade, no See all); under it, all 7 and no "…".
const tall = await fc.evaluate((a) => a.querySelector("[class*=pmClip]").firstElementChild.getBoundingClientRect().height > 334);
const cut3 = await fc.evaluate((a) => {
  const clip = a.querySelector("[class*=pmClip]").getBoundingClientRect();
  const dots = a.querySelector("[class*=moreDots]");
  return {
    picks: [...a.querySelectorAll("[class*=pmNum]")].filter((n) => n.getBoundingClientRect().bottom <= clip.bottom).length,
    dots: dots ? dots.textContent.trim() : null,
    dotsBg: dots ? getComputedStyle(dots).backgroundImage : null,
    seeAll: /See all/.test(a.innerText),
  };
});
check(
  "3 (FC-3). Over the 334px limit (280 until Dec 12: the creator row's space goes to the content) the card shows the picks that fit and \"…\" at the end of the last line shown (no fade, no See all); under it, all 7 and no \"…\"",
  !cut3.seeAll && (tall ? cut3.picks > 0 && cut3.picks < 7 && cut3.dots === "…" && cut3.dotsBg === "none" : cut3.picks === 7 && cut3.dots === null),
  JSON.stringify({ tall, ...cut3 }),
);
await shot(page, "feed-card");
const followLook = () =>
  bandEl.getByRole("button").evaluate((el) => {
    const c = getComputedStyle(el);
    return { label: el.getAttribute("aria-label"), bg: c.backgroundColor, color: c.color, border: `${c.borderTopWidth} ${c.borderTopStyle}`, radius: c.borderTopLeftRadius, shadow: c.boxShadow, glyph: el.querySelector("path").getAttribute("d") };
  });
const f0 = await followLook();
// FC-4: the bottom row with every count at 0 (C's repost from 0 is taken back first).
psql(`delete from public.reposts where stack_id = '${themedId}'`, false);
psql(`update public.stacks set reposts_count = 0, likes_count = 0, saves_count = 0 where id = '${themedId}'`, false);
await page.reload();
await card(page, `${W} in Mexico City`).waitFor();
const barLook = (loc) =>
  loc.locator("[class*=barCompact]").evaluate((row) => {
    const r = row.getBoundingClientRect();
    const group = row.querySelector("[class*=barGroup]");
    const icons = [...group.querySelectorAll("[class*=barEmoji], [class*=barGlyph], [class*=barSave], [class*=barRepost], svg")].map((x) => x.getBoundingClientRect());
    const show = row.querySelector("[class*=showAll]");
    return {
      h: Math.round(r.height),
      text: (group.innerText.match(/\d+/g) ?? []).join(" "),
      buttons: group.querySelectorAll("button").length,
      groupW: Math.round(group.getBoundingClientRect().width),
      gaps: icons.slice(1).map((x, i) => Math.round(x.left - icons[i].right)),
      sizes: [...group.querySelectorAll("[class*=barGlyph], [class*=barEmoji]")].map((x) => getComputedStyle(x).fontSize),
      show: show.innerText.replace(/\s+/g, " ").trim(),
      showLook: `${getComputedStyle(show).fontSize}/${getComputedStyle(show).fontWeight}`,
      showRight: Math.round(r.right - show.getBoundingClientRect().right),
      groupLeft: Math.round(group.getBoundingClientRect().left - r.left),
    };
  });
const z = await barLook(card(page, `${W} in Mexico City`));
// Large counts: 431 likes and 96 saves.
psql(`update public.stacks set likes_count = 431, saves_count = 96 where id = '${themedId}'`, false);
await page.reload();
await card(page, `${W} in Mexico City`).waitFor();
const big = await barLook(card(page, `${W} in Mexico City`));
const numsW = await card(page, `${W} in Mexico City`).evaluate((a) => {
  const range = document.createRange();
  let w = 0;
  for (const b of a.querySelectorAll("[class*=barGroup] button")) for (const n of b.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { range.selectNodeContents(n); w += range.getBoundingClientRect().width; }
  return Math.round(w);
});
await shot(page, "feed-card-counts");
check(
  "3c (FC-4). The bottom row: 💬 ♡ 🔖 ↻ Share grouped on the left, smaller (16px glyphs, were 19), no numbers at 0 with the icons about 14px apart; with 431 likes and 96 saves the numbers sit by their icons and the row grows only by them; \"Show all 7 ⌄\" (13px, bold) on the right",
  z.h === 52 && z.buttons >= 4 && z.text === "" && z.gaps.every((g) => g >= 8 && g <= 20) && z.sizes.includes("16px") && z.groupLeft <= 16 &&
    big.text === "431 96" && big.groupW - z.groupW <= numsW + 12 && big.groupW < 260 &&
    z.show === "Show all 7" && /^13px\/(800|700)$/.test(z.showLook) && z.showRight <= 18,
  JSON.stringify({ z, big, numsW }),
);
const before = page.url();
await card(page, `${W} in Mexico City`).getByRole("link", { name: /^Show all 7/ }).click();
await page.waitForURL((u) => u.href !== before, { timeout: 10000 }).catch(() => {});
const showAllOpens = new URL(page.url()).pathname.startsWith(`/${handleA}/`) || new URL(page.url()).pathname.startsWith(`/s/`);
check("3d (FC-4). Show all opens the Stack page", showAllOpens, page.url());
await page.goto(APP + "/");
await card(page, `${W} in Mexico City`).waitFor();
await card(page, `${W} in Mexico City`).locator("[data-card-band]").getByRole("button").click();
for (let i = 0; i < 40 && !follows(uidB, uidA); i++) await new Promise((r) => setTimeout(r, 250));
const f1 = await followLook();
await page.reload();
await card(page, `${W} in Mexico City`).waitFor();
const f2 = await card(page, `${W} in Mexico City`).locator("[data-card-band]").getByRole("button").getAttribute("aria-label");
const white = /^(oklch\(1 0 0\)|rgb\(255, 255, 255\)|lab\(100 0 0\))$/;
check(
  "3b, 4 (FC-2). Follow: a white round button (2px ink border), not following a pink + with a hard ink shadow; tapping follows (saved, still after a reload) and shows a dark ✓ with no shadow",
  f0.label === "Follow Cards A" && white.test(f0.bg) && f0.border === "2px solid" && f0.radius === "50%" && f0.shadow !== "none" && /M12 4.5v15/.test(f0.glyph) &&
    follows(uidB, uidA) && f1.label === "Unfollow Cards A" && f1.shadow === "none" && f1.color !== f0.color && /M5 12.5/.test(f1.glyph) && f2 === "Unfollow Cards A",
  JSON.stringify({ f0, f1, f2 }),
);
const old = card(page, `Books ${RUN} to read`);
const oldBand = (await old.locator("[data-card-band] [class*=bandCount]").innerText()).replace(/\s+/g, " ");
check("5. A Stack published before themes gets the theme its title suggests, with 2 picks", /^\S+ ?2 picks$/.test(oldBand) && !/🌮/.test(oldBand), oldBand);
// FC-2: your own Stack has no follow button.
const mineTitle = `Mine ${RUN} picks`;
psql(
  `insert into public.stacks (author_id, title, sections, status, published_at, line_count, visibility)
   values ('${uidB}', '${mineTitle}', '[{"label":null,"lines":[${["One", "Two"].map(line).join(",")}]}]', 'published', now(), 2, 'public')`,
  false,
);
await page.goto(APP + "/");
const mineCard = card(page, mineTitle);
await mineCard.waitFor({ timeout: 15000 });
check("5b (FC-2). Your own Stack's band has no follow button", (await mineCard.locator("[data-card-band] button").count()) === 0 && (await mineCard.locator("[data-card-band]").innerText()).includes("Cards B"));
await shot(page, "feed-card-mine");

// 6–7. Explore: Trending band with the picks count (no category since Dec 6); Recently added with the theme square and "Name · N picks".
await page.goto(APP + "/explore");
const trend = page.locator("[class*=pmTrending]").filter({ hasText: `Books ${RUN} to read` });
await trend.waitFor({ timeout: 10000 });
const tBand = (await trend.locator("[class*=pmBand]").innerText()).replace(/\s+/g, " ");
check("6. A Trending card has the small band with the picks count", /2 picks/.test(tBand), tBand);
const recent = page.locator("a[class*=recentStack]").filter({ hasText: `${W} in Mexico City` });
const rText = (await recent.innerText()).replace(/\s+/g, " ");
check(
  "7. Recently added shows the theme emoji, \"Cards A · 7 picks\", and links to the readable address",
  rText.includes("🌮") && rText.includes("Cards A · 7 picks") && (await recent.getAttribute("href")).startsWith(`/${handleA}/`),
  rText,
);
await shot(page, "explore");
const trendT = page.locator("[class*=pmTrending]").filter({ hasText: `${W} in Mexico City` });
if (await trendT.count()) check("6b. The themed Stack's Trending band shows no category (Dec 6)", !(await trendT.locator("[class*=pmBand]").innerText()).includes("Food & Drink"));

// 8. Search results are feed cards.
await page.goto(APP + `/explore?q=${encodeURIComponent(W)}`);
const sc = card(page, `${W} in Mexico City`);
await sc.waitFor({ timeout: 10000 });
check("8. A search result is a feed card with the band, the follow button (following) and the same height limit", /🌮\s*7/.test(await sc.locator("[data-card-band]").innerText()) && (await sc.locator("[class*=moreDots]").count() > 0) === tall && (await sc.locator("[data-card-band]").getByRole("button", { name: "Unfollow Cards A" }).isVisible()));
await shot(page, "search");

// 8b. Search results load their comments: C's comment shows when the discussion opens, and B can reply to it.
psql(`insert into public.comments (stack_id, author_id, body) values ('${themedId}', '${uidC}', 'Try the al pastor ${RUN}')`, false);
await page.goto(APP + `/explore?q=${encodeURIComponent(W)}`);
const sc2 = card(page, `${W} in Mexico City`);
await sc2.waitFor({ timeout: 10000 });
// Since Dec 4 the card's 💬 (with its count) opens the comments in a sheet.
const toggle = sc2.getByRole("button", { name: "1 comment", exact: true });
const toggleShown = (await toggle.isVisible()) && (await toggle.innerText()).includes("1");
await toggle.click();
await page.getByRole("dialog", { name: "Comments" }).waitFor({ timeout: 5000 }).catch(() => {});
// Search results read their comments when the sheet first opens (Dec 6, explore.e2e.mjs ER-3): wait for them.
const commentShown = await sc2.getByText(`Try the al pastor ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
let reply = "";
if (commentShown) {
  await sc2.getByRole("button", { name: "Reply", exact: true }).first().click();
  await sc2.getByLabel(`Reply to @${handleC}`).fill(`Will do ${RUN}`);
  await sc2.getByRole("button", { name: "Post", exact: true }).click();
}
for (let i = 0; i < 40 && commentShown && !reply; i++) {
  reply = sql(`select r.body from public.comments r join public.comments c on c.id = r.parent_id where c.stack_id = '${themedId}' and r.author_id = '${uidB}' and c.author_id = '${uidC}'`);
  if (!reply) await new Promise((r) => setTimeout(r, 250));
}
const replyShown = await sc2.getByText(`Will do ${RUN}`).isVisible().catch(() => false);
await shot(page, "search-comments");
check(
  "8b. A search result's 💬 shows 1 and opens the comments sheet with C's comment, and B's reply is saved as a reply to it and shown",
  toggleShown && commentShown && reply.includes(`Will do ${RUN}`) && replyShown,
  `toggle ${toggleShown} · comment ${commentShown} · saved "${reply}" · shown ${replyShown}`,
);

// 9. Profile tiles: a strip in the theme with its emoji.
await page.goto(APP + `/${handleA}`);
const tile = page.locator("[class*=gridCard]").filter({ hasText: `${W} in Mexico City` });
await tile.waitFor({ timeout: 10000 });
const strip = tile.locator("[class*=gridStrip]");
check("9. A profile tile has the theme strip with the emoji", (await strip.innerText()).includes("🌮") && /oklch\((84%|0\.84) 0\.12 40\)/.test(await strip.evaluate((el) => el.style.background)));
await shot(page, "profile");
await pageA.goto(APP + "/profile");
const ownTile = pageA.locator("[class*=gridCard]").filter({ hasText: `Books ${RUN} to read` });
await ownTile.waitFor({ timeout: 10000 });
check("10. Your own profile's tiles have the strip too", (await ownTile.locator("[class*=gridStrip]").count()) === 1);

// 11. Nothing overflows sideways on a 320 px phone.
const narrow = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, storageState: await ctxB.storageState() });
const np = await narrow.newPage();
let wide = [];
for (const p of ["/", "/explore", `/explore?q=${encodeURIComponent(W)}`, `/${handleA}`]) {
  await np.goto(APP + p);
  await np.waitForLoadState("networkidle");
  if (await np.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) wide.push(p);
}
check("11. On a 320 px phone none of these pages scroll sideways", wide.length === 0, wide.join(" "));
await shot(np, "explore-320");

// 12. The app's backgrounds: the page in cream, the inside of Stacks in a lighter cream (agreed Dec 3; Nov 28 before).
const bgOf = (pg, sel) => pg.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
await page.goto(APP + "/");
await page.locator("[class*=feedScroll]").waitFor();
const feedRail = await bgOf(page, "[class*=feedScroll]");
const feedHeader = await bgOf(page, "header");
const [page_, paper] = await page.evaluate(() => ["--bg", "--paper"].map((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim()));
await page.goto(APP + `/${handleA}`);
const grid = await bgOf(page, "[class*=userGrid]");
const theme = await page.locator('meta[name="theme-color"]').getAttribute("content");
const cream = (c) => /lab\(97\.8|0\.98 0\.02 95|98% 0\.02 95/.test(c);
check(
  "12. Backgrounds as agreed Dec 3: the page (--bg), the feed, its header and profile grids in cream oklch(98% 0.02 95); inside Stacks (--paper) oklch(99.5% 0.01 95); the browser bar #fcf9ea",
  cream(page_) && /lab\(99\.48|99\.5% 0\.01 95|0\.995 0\.01 95/.test(paper) && cream(feedRail) && cream(feedHeader) && cream(grid) && theme === "#fcf9ea",
  JSON.stringify({ page: page_, paper, feedRail, feedHeader, grid, theme }),
);
await shot(page, "profile-cream");

// 13. Back to the feed (the swipe, or Back on a Stack) keeps its place: the same Stacks loaded (past the first page) and
// the same spot. Tapping Home in the bar starts at the top (agreed Nov 28).
// 20 more Stacks, an hour apart: every fifth is B's own (so B can edit one past the first page, check 14), the rest
// A's (B follows A, so Following has more than a page too).
const many = Array.from({ length: 20 }, (_, i) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, published_at, line_count, visibility)
     values ('${i % 5 === 4 ? uidB : uidA}', 'Long feed ${RUN} ${String(i).padStart(2, "0")}', '[{"label":null,"lines":[${["One", "Two", "Three"].map(line).join(",")}]}]', 'published', now() - interval '${i + 3} hours', 3, 'public') returning id`,
    false,
  ).split("\n")[0],
);
const rail = page.locator("[class*=feedScroll]");
const feedCards = rail.locator("article[class*=pmFeedCard]");
// The feed scrolls as the page (Dec 4).
const railTop = () => page.evaluate(() => Math.round(window.scrollY));
const keepsPlace = async (how) => {
  await page.goto(APP + "/");
  await feedCards.first().waitFor();
  for (let i = 0; i < 10 && (await feedCards.count()) <= 12; i++) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(700);
  }
  const target = feedCards.nth(13);
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -40));
  const before = { top: await railTop(), cards: await feedCards.count() };
  const title = (await target.locator("[class*=pmTitle]").innerText()).trim();
  await target.locator("[class*=pmTitle]").click();
  await page.getByRole("heading", { name: title }).waitFor({ timeout: 10000 });
  if (how === "swipe") await page.goBack();
  else await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await feedCards.first().waitFor();
  await page.waitForTimeout(500);
  return { ...before, after: await railTop(), cardsAfter: await feedCards.count() };
};
const bySwipe = await keepsPlace("swipe");
const byButton = await keepsPlace("button");
const kept = (r) => r.cards > 12 && r.top > 1000 && Math.abs(r.after - r.top) <= 2 && r.cardsAfter === r.cards;
// The tab bar: from Profile, tapping Feed starts at the top.
await page.evaluate(() => window.scrollTo(0, 1500));
await page.waitForTimeout(200);
await page.getByRole("link", { name: "Profile", exact: true }).click();
await page.waitForURL((u) => u.pathname !== "/");
await page.waitForTimeout(500);
await page.getByRole("link", { name: "Home", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/");
await feedCards.first().waitFor();
await page.waitForTimeout(300);
const fromBar = await railTop();
check(
  "13. Back to the feed keeps its place (more than the first page loaded, same spot), by the back gesture and by Back on a Stack; tapping Home in the bar starts at the top",
  kept(bySwipe) && kept(byButton) && fromBar === 0,
  `gesture ${JSON.stringify(bySwipe)} · Back ${JSON.stringify(byButton)} · tab bar ${fromBar}`,
);
// 14. Publishing an edit from the feed (V8): with Following and For you loaded past their first pages, edit one of B's
// Stacks there (new theme emoji) and Publish: the Published screen. Back on the feed, the Stack is where it was in For
// you (an edit doesn't move it), its card shows the new emoji, and Following has the same Stacks.
const pickFeed = async (name) => {
  await page.getByRole("tablist", { name: "Feed" }).getByRole("tab", { name }).click();
  await page.waitForTimeout(300);
};
const loadPastFirstPage = async () => {
  await feedCards.first().waitFor();
  for (let i = 0; i < 10 && (await feedCards.count()) <= 12; i++) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(700);
  }
};
await page.goto(APP + "/");
await pickFeed("Following");
await loadPastFirstPage();
const followingCount = await feedCards.count();
await pickFeed("For you");
await loadPastFirstPage();
const mine = feedCards.filter({ has: page.getByText(`Long feed ${RUN} 14`, { exact: true }) });
await mine.scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, -40));
const titlesNow = async () => (await feedCards.locator("[class*=pmTitle]").allInnerTexts()).map((t) => t.trim());
const before14 = { cards: await feedCards.count(), at: (await titlesNow()).indexOf(`Long feed ${RUN} 14`) };
await mine.locator("[class*=pmTitle]").click();
await page.getByRole("heading", { name: `Long feed ${RUN} 14` }).waitFor({ timeout: 10000 });
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Edit stack" }).click();
await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
await page.getByRole("button", { name: "Finalize" }).click();
// The theme is in Finalize's Theme panel since V6.
await page.locator("[data-fz-tab=theme]").click();
await page.getByRole("button", { name: "Theme emoji 🎨" }).click();
await page.getByRole("button", { name: "Publish", exact: true }).click();
const live14 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
await page.goto(APP + "/");
await loadPastFirstPage();
let newEmoji = false;
for (let i = 0; i < 40 && !newEmoji; i++) {
  newEmoji = /🎨\s*3/.test((await mine.locator("[data-card-band] [class*=bandCount]").innerText().catch(() => "")).replace(/\s+/g, " "));
  if (!newEmoji) await page.waitForTimeout(250);
}
const after14 = { feed: (await page.getByRole("tablist", { name: "Feed" }).getByRole("tab", { selected: true }).innerText()).trim(), cards: await feedCards.count(), at: (await titlesNow()).indexOf(`Long feed ${RUN} 14`) };
await pickFeed("Following");
await loadPastFirstPage();
const followingAfter = await feedCards.count();
check(
  "14. Publishing an edit from the feed: Your Stack is live; back on For you the Stack keeps its place (not moved to the top), its card shows the change (🎨), and Following keeps its Stacks",
  live14 && newEmoji && after14.feed === "For you" && after14.at === before14.at && before14.at > 0 && before14.cards > 12 && followingCount > 12 && followingAfter === followingCount,
  `before ${JSON.stringify(before14)} · after ${JSON.stringify(after14)} · 🎨 shown ${newEmoji} · Following ${followingCount} → ${followingAfter}`,
);

// 15. Leaving while Following's first page is still loading (its request held 4 s), then coming back with Back: it
// loads again instead of saying "Nothing here yet".
await page.goto(APP + "/");
await feedCards.first().waitFor();
const holdFollowing = async (route) => {
  await new Promise((r) => setTimeout(r, 4000));
  await route.continue().catch(() => {});
};
await page.route(/\/rpc\/following_feed/, holdFollowing);
await pickFeed("Following");
const loadingFirst = await page.getByText("Loading…").first().isVisible().catch(() => false);
await page.getByRole("link", { name: "Profile", exact: true }).click();
await page.waitForURL((u) => u.pathname !== "/");
await page.waitForTimeout(300);
await page.goBack();
await page.waitForURL((u) => u.pathname === "/");
await page.waitForTimeout(500);
const falselyEmpty = await page.getByText("Nothing here yet").isVisible().catch(() => false);
const feed15 = (await page.getByRole("tablist", { name: "Feed" }).getByRole("tab", { selected: true }).innerText()).trim();
await feedCards.first().waitFor({ timeout: 15000 }).catch(() => {});
const cards15 = await feedCards.count();
const emptyAfter = await page.getByText("Nothing here yet").isVisible().catch(() => false);
await page.unroute(/\/rpc\/following_feed/, holdFollowing);
check(
  "15. Leaving while Following's first page loads (held 4 s) and coming back with Back: still Following, it loads its Stacks, never \"Nothing here yet\"",
  loadingFirst && feed15 === "Following" && !falselyEmpty && !emptyAfter && cards15 > 0,
  `loading at first ${loadingFirst} · back on ${feed15} · empty on return ${falselyEmpty} · cards ${cards15} · empty after ${emptyAfter}`,
);

psql(`delete from public.stacks where id in (${many.map((i) => `'${i}'`).join(",")})`, false);

// 16. The bottom bar is the design's dark floating pill (agreed Nov 29): Home, Explore, Create (the yellow +), Profile,
// Inbox, in that order; the current tab in yellow; the Inbox badge pink, capped at 9+.
await page.goto(APP + "/");
await feedCards.first().waitFor();
const nav = page.getByRole("navigation", { name: "Main" });
const items = await nav.getByRole("link").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") || el.textContent.trim()));
const navLook = await nav.evaluate((el) => {
  const c = getComputedStyle(el);
  const home = el.querySelector('a[aria-current="page"]');
  const create = el.querySelector('a[aria-label="Create a stack"] span');
  return {
    height: Math.round(el.getBoundingClientRect().height),
    radius: c.borderRadius,
    ink: c.backgroundColor,
    current: home?.textContent.trim(),
    currentBg: home && getComputedStyle(home).backgroundColor,
    createBg: create && getComputedStyle(create).backgroundColor,
  };
});
// 12 unread for B (mentions, which may repeat): the badge says 9+.
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id)
   select '${uidB}', '${uidA}', 'mention', '${themedId}' from generate_series(1, 12)`,
  false,
);
await page.reload();
await feedCards.first().waitFor();
const inbox = nav.getByRole("link", { name: /^Inbox/ });
let badgeText = "";
for (let i = 0; i < 20 && !badgeText; i++) {
  badgeText = (await inbox.locator("[class*=badge]").innerText().catch(() => "")).trim();
  if (!badgeText) await page.waitForTimeout(250);
}
const inboxLabel = await inbox.getAttribute("aria-label");
// The Inbox page: its heading and browser tab title say Inbox too.
await inbox.click();
await page.waitForURL((u) => u.pathname === "/notifications");
await page.getByRole("heading", { name: "Inbox" }).waitFor({ timeout: 10000 }).catch(() => {});
const inboxPage = { heading: await page.getByRole("heading", { name: "Inbox", exact: true }).isVisible().catch(() => false), title: await page.title(), on: (await nav.locator('a[aria-current="page"] [class*=tabLabel]').innerText().catch(() => "")).trim() };
// Opening Inbox clears the badge (agreed Nov 29): on to Profile, no badge; the 12 still show as new in Inbox. One
// that arrives afterwards brings the badge back with 1.
await page.getByLabel("Unread", { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
const dotsInInbox = await page.getByLabel("Unread", { exact: true }).count();
await nav.getByRole("link", { name: "Profile", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/profile");
await page.waitForTimeout(1500);
const badgeAfterOpening = await nav.locator("[class*=badge]").count();
const stillUnread = sql(`select count(*) from public.notifications where recipient_id = '${uidB}' and read_at is null`);
psql(`insert into public.notifications (recipient_id, actor_id, type, stack_id) values ('${uidB}', '${uidA}', 'mention', '${themedId}')`, false);
await page.reload();
let badgeForNew = "";
for (let i = 0; i < 20 && !badgeForNew; i++) {
  badgeForNew = (await nav.locator("[class*=badge]").innerText().catch(() => "")).trim();
  if (!badgeForNew) await page.waitForTimeout(250);
}
const seen = { dotsInInbox, badgeAfterOpening, stillUnread, badgeForNew };
await page.goto(APP + "/");
await shot(page, "nav-pill");
psql(`delete from public.notifications where recipient_id = '${uidB}'`, false);
const ink = (c) => /lab\(8\.98|0\.22 0\.04 300|22% 0\.04 300/.test(c);
const yellow = (c) => /lab\(9[0-9]\.[0-9]+ -?[0-9.]+ [4-9][0-9]|0\.92 0\.17 100|92% 0\.17 100/.test(c);
check(
  "16. The bottom bar is the frosted float (Dec 2026): Home, Explore, Create, Profile, Inbox in a 58 px translucent cream pill; the current tab ink on a faint tint; Create a yellow +; Inbox's badge says 9+ for 12 unread; the Inbox page's heading and tab title say Inbox; opening Inbox clears the badge while the 12 stay new, and one arriving later shows 1",
  items.join() === "Home,Explore,Create a stack,Profile,Inbox" &&
    inboxLabel === "Inbox, 12 unread" && badgeText === "9+" &&
    seen.dotsInInbox === 12 && seen.badgeAfterOpening === 0 && seen.stillUnread === "12" && seen.badgeForNew === "1" &&
    inboxPage.heading && /^Inbox\b/.test(inboxPage.title) && inboxPage.on === "Inbox" &&
    navLook.height === 58 && navLook.radius === "999px" && /\/ 0\.74\)|, 0\.74\)/.test(navLook.ink) && navLook.current === "Home" && ink(navLook.currentBg) && /\/ 0\.08\)|, 0\.08\)/.test(navLook.currentBg) && yellow(navLook.createBg),
  JSON.stringify({ items, inboxLabel, badgeText, inboxPage, seen, ...navLook }),
);

// 17. The badge race (agreed Nov 29): opening Inbox asks for the count twice, once as the page changes (still 12) and
// once after Inbox is marked seen (0). Hold the first answer (12), let the second (0) finish, then release the first:
// the badge stays cleared. A notification arriving later still shows 1.
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id)
   select '${uidB}', '${uidA}', 'mention', '${themedId}' from generate_series(1, 12)`,
  false,
);
await page.goto(APP + "/");
await feedCards.first().waitFor();
for (let i = 0; i < 20 && (await nav.locator("[class*=badge]").innerText().catch(() => "")).trim() !== "9+"; i++) await page.waitForTimeout(250);
let oldFetched;
const oldReady = new Promise((r) => (oldFetched = r));
let releaseOld;
const released = new Promise((r) => (releaseOld = r));
let countRequests = 0;
let heldBody = null;
const laterBodies = [];
const holdOldCount = async (route) => {
  if (++countRequests === 1) {
    const res = await route.fetch(); // answered now, before Inbox is marked seen
    heldBody = (await res.text()).trim();
    oldFetched();
    await released;
    await route.fulfill({ response: res, body: heldBody }).catch(() => {});
  } else {
    const res = await route.fetch();
    const body = (await res.text()).trim();
    laterBodies.push(body);
    await route.fulfill({ response: res, body }).catch(() => {});
  }
};
const markAfterOld = async (route) => {
  await oldReady;
  await route.continue().catch(() => {});
};
await page.route(/\/rpc\/inbox_badge_count/, holdOldCount);
await page.route(/\/rpc\/mark_inbox_seen/, markAfterOld);
await nav.getByRole("link", { name: /^Inbox/ }).click();
await page.waitForURL((u) => u.pathname === "/notifications");
for (let i = 0; i < 40 && !laterBodies.includes("0"); i++) await page.waitForTimeout(250);
await page.waitForTimeout(300);
const badgeBeforeRelease = await nav.locator("[class*=badge]").count();
releaseOld();
await page.waitForTimeout(1500);
const badgeAfterRelease = await nav.locator("[class*=badge]").count();
await page.unroute(/\/rpc\/inbox_badge_count/, holdOldCount);
await page.unroute(/\/rpc\/mark_inbox_seen/, markAfterOld);
await nav.getByRole("link", { name: "Profile", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/profile");
await page.waitForTimeout(1200);
const badgeOnProfile = await nav.locator("[class*=badge]").count();
psql(`insert into public.notifications (recipient_id, actor_id, type, stack_id) values ('${uidB}', '${uidA}', 'mention', '${themedId}')`, false);
await page.reload();
let laterBadge = "";
for (let i = 0; i < 20 && !laterBadge; i++) {
  laterBadge = (await nav.locator("[class*=badge]").innerText().catch(() => "")).trim();
  if (!laterBadge) await page.waitForTimeout(250);
}
psql(`delete from public.notifications where recipient_id = '${uidB}'`, false);
check(
  "17. Badge race: the old count (12) answering after the newer one (0) doesn't bring the badge back, on Inbox or on Profile; a later notification shows 1",
  heldBody === "12" && laterBodies.includes("0") && badgeBeforeRelease === 0 && badgeAfterRelease === 0 && badgeOnProfile === 0 && laterBadge === "1",
  JSON.stringify({ heldBody, laterBodies, badgeBeforeRelease, badgeAfterRelease, badgeOnProfile, laterBadge }),
);

await browser.close();
psql(`delete from public.stacks where id in ('${themedId}', '${plainId}')`, false);
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
