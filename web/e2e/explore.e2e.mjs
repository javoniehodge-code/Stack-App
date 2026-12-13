// End-to-end checks for categories in Explore and search (agreed Nov 27, part 2): the 12 categories with their emoji and
// colour, 6 shown then "More categories"; tapping one shows only the Stacks in it (choice 2A); search also matches a
// category's name and still matches the title, city, name and username; a Back button instead of Cancel. Runs only
// against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the other
// runners (test-target.mjs). It writes only to the accounts it creates (explore.<run>.*@stack.test) and their
// Stacks, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/explore.e2e.mjs
import { execFileSync } from "node:child_process";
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
if (sql("select to_regproc('public.category_stacks') is not null") !== "t") refuse("the explore categories migration isn't applied to the test database");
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

const results_ = [];
const check = (name, ok, detail = "") => {
  results_.push(!!ok);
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
  const email = `explore.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Explore ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`e${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}



const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const uidA = await signUp(await ctxA.newPage(), "a");
await ctxA.close();
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
await signUp(page, "b");
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const pathOf = (pg) => decodeURIComponent(new URL(pg.url()).pathname + new URL(pg.url()).search);

// A's Stacks, written straight to the test database.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const stack = (title, cats, extra = {}) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, published_at, line_count, categories, visibility, likes_count, location)
     values ('${uidA}', '${title}', '[{"label":null,"lines":[${line("One")}]}]', 'published', now(), 1, '${cats}', '${extra.visibility ?? "public"}', ${extra.likes ?? 0}, '${extra.location ?? ""}') returning id`,
    false,
  ).split("\n")[0];
const ramen = `Ramen ${RUN}`, hikes = `Hikes ${RUN}`, foodPhotos = `Food photos ${RUN}`, secret = `Secret supper ${RUN}`;
const ids = [
  stack(ramen, '{"Food & Drink"}', { likes: 900000, location: `Sapporo${RUN}` }),
  stack(hikes, '{"Sports & Outdoors","Travel & Places"}', { likes: 800000 }),
  stack(foodPhotos, '{"Art & Design"}'), // "Food" in its title, but not in Food & Drink
  stack(secret, '{"Food & Drink"}', { visibility: "unlisted", likes: 950000 }), // unlisted: never in Explore
];
const results = () => page.locator("article[class*=pmFeedCard] [class*=pmTitle]").allInnerTexts();
const waitResults = async () => {
  await page.getByText(/^\d+ stacks?$/).waitFor({ timeout: 15000 });
};

// 1–2. Explore: 6 chips with emoji and colour, then a dashed More categories; 6 boxes, with sample titles.
await page.goto(APP + "/explore");
const chips = page.locator("[class*=chips] button");
const chipTexts = (await chips.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
check(
  "1. Six category chips with their emoji (🍜 Food & Drink … 🏺 Home & Living), then More categories",
  chipTexts.length === 7 && chipTexts[0] === "🍜 Food & Drink" && chipTexts[5] === "🏺 Home & Living" && chipTexts[6] === "More categories",
  chipTexts.join(" | "),
);
const boxes = page.locator("button[class*=category]");
const foodBox = (await boxes.first().innerText()).replace(/\s+/g, " ");
const foodBg = await boxes.first().evaluate((el) => el.style.background);
check(
  "2. Six category boxes; Food & Drink in its colour, with its most-liked public Stack and not the unlisted one",
  (await boxes.count()) === 6 && foodBox.includes(ramen) && !foodBox.includes(secret) && /0\.84 0\.12 40|84% 0\.12 40/.test(foodBg),
  `${await boxes.count()} boxes · ${foodBox} · ${foodBg}`,
);
await shot(page, "explore-top");

// 3. More categories · 6 more, then Fewer categories.
const more = page.getByRole("button", { name: "More categories · 6 more" });
await more.click();
const twelve = await boxes.count();
const fewer = await page.getByRole("button", { name: "Fewer categories" }).isVisible();
await page.getByRole("button", { name: "Fewer categories" }).click();
check("3. More categories · 6 more shows all 12; Fewer categories goes back to 6", twelve === 12 && fewer && (await boxes.count()) === 6, `${twelve} then ${await boxes.count()}`);

// 4. The dashed chip opens the full grid and scrolls to it.
await page.locator("[class*=chipMore]").click();
await page.waitForTimeout(800);
const gridTop = await page.getByRole("heading", { name: "Categories" }).evaluate((el) => el.getBoundingClientRect().top);
check("4. The More categories chip opens all 12 and scrolls to them", (await boxes.count()) === 12 && gridTop >= 0 && gridTop < 300, `top ${Math.round(gridTop)}`);
await shot(page, "explore-categories");

// 5. Tapping a category box shows only the Stacks in it (2A).
await boxes.filter({ hasText: "Sports & Outdoors" }).click();
await page.waitForURL(/cat=/);
await waitResults();
const sports = await results();
check(
  "5. Tapping Sports & Outdoors shows its Stacks only, under its name, at /explore?cat=Sports & Outdoors",
  pathOf(page) === "/explore?cat=Sports & Outdoors" && sports.includes(hikes) && !sports.includes(ramen) && (await page.getByRole("heading", { name: "Sports & Outdoors" }).isVisible()),
  `${pathOf(page)} · ${sports.join(", ")}`,
);

// 6. Back returns to Explore; there's no Cancel button.
const cancel = await page.getByRole("button", { name: "Cancel" }).count();
await page.getByRole("button", { name: "Back to Explore" }).click();
await page.waitForURL((u) => u.pathname === "/explore" && !u.search);
check("6. Back (not Cancel) clears the category and returns to Explore", cancel === 0 && (await chips.count()) === 7 && (await page.getByRole("button", { name: "Back to Explore" }).count()) === 0);

// 7. A chip: Food & Drink shows Ramen, not "Food photos" (Food in its title only) and not the unlisted one.
await chips.first().click();
await page.waitForURL(/cat=/);
await waitResults();
const food = await results();
check(
  "7. The Food & Drink chip shows only Stacks in Food & Drink: not one with Food in its title, nor an unlisted one",
  food.includes(ramen) && !food.includes(foodPhotos) && !food.includes(secret),
  food.join(", "),
);
await shot(page, "explore-category");

// 8. An empty category.
await page.goto(APP + "/explore?cat=Games %26 Hobbies");
const empty = await page.getByText("Nothing in Games & Hobbies yet").isVisible();
check("8. An empty category says Nothing in Games & Hobbies yet", empty);

// 9. Addresses: any letter case works; an unknown category shows Explore.
await page.goto(APP + "/explore?cat=food %26 drink");
await waitResults();
const lower = (await results()).includes(ramen) && (await page.getByRole("heading", { name: "Food & Drink" }).isVisible());
await page.goto(APP + "/explore?cat=Books");
const unknown = (await chips.count()) === 7;
check("9. /explore?cat=food & drink opens Food & Drink; an unknown category shows Explore", lower && unknown);

// 10–11. Search: a category's name, and still the title, city, name and username.
const search = async (q) => {
  await page.goto(APP + "/explore");
  const box = page.getByRole("searchbox", { name: "Search stacks" });
  await box.fill(q);
  await box.press("Enter");
  await page.waitForURL(/q=/);
  await waitResults();
  return results();
};
const byCat = await search("outdoors");
check("10. Searching \"outdoors\" finds a Stack by its category (Sports & Outdoors)", byCat.includes(hikes), byCat.join(", "));
const byTitle = await search(`Ramen ${RUN}`), byCity = await search(`Sapporo${RUN}`), byName = await search("Explore A"), byHandle = await search(`@${handleA}`);
check(
  "11. Search still matches the title, city, name and @username",
  byTitle.includes(ramen) && byCity.includes(ramen) && byName.includes(ramen) && byHandle.includes(hikes) && !byHandle.includes(secret),
  `${byTitle.length} · ${byCity.length} · ${byName.length} · ${byHandle.length}`,
);
const backOnSearch = await page.getByRole("button", { name: "Back to Explore" }).isVisible();
await shot(page, "search-back");
check("12. A search shows Back too", backOnSearch);

// TR-1 to TR-4 (owner, Dec 6; replaces 13): a Trending card has the feed card's band and bar.
psql(`insert into public.comments (stack_id, author_id, body) values ('${ids[0]}', '${uidA}', 'Go early ${RUN}')`, false);
await page.goto(APP + "/explore");
const trend = page.locator("[class*=pmTrending]").filter({ hasText: ramen });
await trend.waitFor({ timeout: 10000 });
{
  // TC-1 (Dec 12): the cards' band (one pill: the creator and "{emoji} N"), no follow, no creator row, the title first,
  // the first 3 picks and no "+ N more lines".
  const band = await trend.evaluate((c) => {
    const b = c.querySelector("[data-card-band]"), who = b.querySelector("[class*=bandWho]"), count = b.querySelector("[class*=bandCount]");
    const q = count.cloneNode(true);
    q.querySelectorAll(".sr-only").forEach((x) => x.remove());
    const body = c.querySelector("[class*=pmTrendBody]");
    return {
      name: who.querySelector("[class*=bandName]").textContent.trim(),
      count: q.textContent.trim(),
      sr: count.querySelector(".sr-only")?.textContent.trim(),
      inPill: who.contains(count),
      buttons: b.querySelectorAll("button").length,
      category: b.textContent.includes("Food"),
      titleFirst: !!body.firstElementChild?.className.includes("pmTrendTitle"),
      lines: body.querySelectorAll("[class*=pmTrendLine]").length,
      more: /more lines/.test(c.textContent),
    };
  });
  check(
    "TC-1. A Trending card's band is the cards' band: one pill with Explore A and \"{emoji} 1\" (1 pick for screen readers), no follow button, no category; the body starts with the title, then its picks (up to 3), no + N more lines",
    band.name === "Explore A" && /^\S+ ?1$/u.test(band.count) && band.sr === "pick" && band.inPill && band.buttons === 0 && !band.category && band.titleFirst && band.lines === 1 && !band.more,
    JSON.stringify(band),
  );
  // The row's real bounds on one card (by default the Ramen Stack's).
  const barLook = (row = trend.locator("[class*=barRow]")) =>
    row.evaluate((b) => {
      const card = b.closest("[class*=pmTrending]").getBoundingClientRect();
      const show = b.querySelector("[class*=showAll]");
      const svg = show.querySelector("svg");
      const probe = document.createElement("span");
      probe.style.color = "var(--danger)";
      b.appendChild(probe);
      const red = getComputedStyle(probe).color;
      probe.remove();
      // The real bounds: the five buttons and Show all, left to right.
      const els = [...b.querySelectorAll("[class*=barGroup] button"), show];
      const rs = els.map((x) => x.getBoundingClientRect());
      const range = document.createRange();
      const ic = (el) => { const c = el.cloneNode(true); c.querySelectorAll("svg[data-bar-icon]").forEach((s) => s.replaceWith({ comment: "💬", like: "♡", save: "🔖", repost: "↻" }[s.dataset.barIcon])); return c.textContent; };
      // Every count's text inside its own button (not clipped or spilling).
      const countsInside = els.slice(0, 5).every((btn) => {
        const r = btn.getBoundingClientRect();
        return [...btn.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).every((n) => {
          range.selectNodeContents(n);
          const t = range.getBoundingClientRect();
          return t.left >= r.left - 0.5 && t.right <= r.right + 0.5 && t.top >= r.top - 0.5 && t.bottom <= r.bottom + 0.5;
        });
      });
      return {
        labels: els.slice(0, 5).map((x) => x.getAttribute("aria-label")).join("|"),
        texts: els.slice(0, 5).map((x) => ic(x).replace(/\s+/g, "")).join("|"),
        show: show.textContent.trim(),
        showLabel: show.getAttribute("aria-label"),
        tight: b.hasAttribute("data-tight"),
        overlap: rs.slice(1).some((r, i) => r.left < rs[i].right - 0.5),
        inCard: rs.every((r) => r.left >= card.left + 2 && r.right <= card.right - 2 && r.width > 0),
        clipped: els.some((x) => x.scrollWidth > x.clientWidth + 1) || b.scrollWidth > b.clientWidth + 1,
        countsInside,
        tall: rs.every((r) => r.height >= 40),
        arrowRed: getComputedStyle(svg).color === red,
        height: Math.round(b.getBoundingClientRect().height),
      };
    });
  const ok = (x) => !x.overlap && x.inCard && !x.clipped && x.countsInside && x.tall && x.height === 52 && x.show === "Show all" && x.arrowRed;
  /** The Ramen Stack's counts for one look at the row; `comments` real comment rows (triggers off, test database only). */
  const withCounts = async (likes, saves, reposts, comments, name) => {
    psql(`update public.stacks set likes_count = ${likes}, saves_count = ${saves}, reposts_count = ${reposts} where id = '${ids[0]}'`, false);
    psql(`set session_replication_role = replica; delete from public.comments where stack_id = '${ids[0]}';${comments ? ` insert into public.comments (stack_id, author_id, body) select '${ids[0]}', '${uidA}', 'Go early ${RUN}' from generate_series(1, ${comments});` : ""} set session_replication_role = origin;`, false);
    await page.reload();
    await trend.waitFor({ timeout: 20000 });
    await trend.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const look = await barLook();
    await shot(page, name);
    return look;
  };
  const was = sql(`select likes_count || ',' || saves_count || ',' || reposts_count from public.stacks where id = '${ids[0]}'`).split(",");
  // Every count at 0: a Stack at 0 isn't trending, so this is a Trending card that has no comments, likes, saves or
  // reposts (the test accounts' own Stacks fill Trending's last places).
  await page.reload();
  await trend.waitFor({ timeout: 20000 });
  const zeroRow = page.locator("[class*=pmTrending]").filter({ hasNot: page.locator("[class*=barGroup] button", { hasText: /\d/ }) }).first().locator("[class*=barRow]");
  await zeroRow.scrollIntoViewIfNeeded();
  const zero = await barLook(zeroRow);
  const big = await withCounts(1200, 96, 0, 1, "trending-big");
  const bigLabel = big.showLabel;
  const huge = await withCounts(900000, 900000, 900000, 900000, "trending-900k");
  // Back as it was: its own counts and the one comment the next checks read.
  await withCounts(was[0], was[1], was[2], 1, "trending-back");
  check(
    "TC-2. Its bottom row is the cards' smaller row on the left with Show all → (red arrow; no number on this narrow card, it's in the band) on the right, 52 px, with every button and Show all whole, inside the card, apart and at least 40 px tall, and each count inside its button: with every count at 0 (no numbers), with 1 comment, 1.2K likes and 96 saves, and with all four counts at 900K (counts under their icons)",
    ok(zero) && zero.labels === "Add a comment|Like|Save|Repost|Share" && zero.texts === "💬|♡|🔖|↻|" && !zero.tight && /^Show all \d+ picks?$/.test(zero.showLabel) &&
      ok(big) && big.texts === "💬1|♡1.2K|🔖96|↻|" && bigLabel === "Show all 1 picks" && !big.tight &&
      ok(huge) && huge.texts === "💬900K|♡900K|🔖900K|↻900K|" && huge.labels.startsWith("900000 comments|") && huge.tight,
    JSON.stringify({ zero, big, huge }),
  );
  const before = page.url();
  await trend.getByRole("link", { name: /^Show all 1 picks/ }).click();
  await page.waitForURL((u) => u.href !== before, { timeout: 10000 }).catch(() => {});
  const opened = new URL(page.url()).pathname !== "/explore";
  check("TC-2b. Show all on a Trending card opens the Stack page", opened, page.url());
  await page.goto(APP + "/explore");
  await trend.waitFor({ timeout: 10000 });
}
{
  const out = {};
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await trend.getByRole("button", { name: "1 comment", exact: true }).click();
  out.open = await sheet.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  // The comments are read when the sheet first opens (EP-3).
  out.existing = await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await sheet.getByLabel(`Comment on ${ramen}`).fill(`Trending reply ${RUN}`);
  await page.keyboard.press("Enter");
  out.posted = await sheet.getByText(`Trending reply ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  out.saved = sql(`select count(*) from public.comments where stack_id = '${ids[0]}' and body = 'Trending reply ${RUN}'`) === "1";
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  out.doneClosed = !(await sheet.isVisible());
  out.count = await trend.getByRole("button", { name: "2 comments", exact: true }).isVisible();
  await trend.getByRole("button", { name: "2 comments", exact: true }).click();
  await sheet.waitFor({ timeout: 5000 }).catch(() => {});
  await page.goBack();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  out.backClosed = !(await sheet.isVisible()) && pathOf(page) === "/explore";
  await shot(page, "tr-3");
  check(
    "TR-3. 💬 opens the comments sheet over Explore with the Stack's comments; a comment posts and the count goes up; Done closes it, and Back closes it and stays on Explore",
    Object.values(out).every(Boolean),
    JSON.stringify(out),
  );
}
{
  const out = {};
  await trend.getByRole("button", { name: "Like", exact: true }).click();
  await page.waitForTimeout(800);
  out.liked = (await trend.getByRole("button", { name: "Like", exact: true }).getAttribute("aria-pressed")) === "true";
  await trend.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(800);
  out.saved = (await trend.getByRole("button", { name: "Save", exact: true }).getAttribute("aria-pressed")) === "true";
  out.noChooser = !(await page.getByRole("dialog").isVisible().catch(() => false));
  const viewer = sql(`select id from auth.users where email = '${created[1]}'`);
  out.rows = sql(`select (select count(*) from public.likes where stack_id = '${ids[0]}' and user_id = '${viewer}') || ',' || (select count(*) from public.saves where stack_id = '${ids[0]}' and user_id = '${viewer}')`) === "1,1";
  await trend.getByRole("button", { name: "Repost", exact: true }).click();
  out.repostSheet = await page.getByRole("dialog", { name: "Repost or remix" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.goBack();
  await page.getByRole("dialog", { name: "Repost or remix" }).waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  check("TR-4. Like and Save on a Trending card work as on the feed (Save at once, no chooser); Repost opens the repost sheet", Object.values(out).every(Boolean), JSON.stringify(out));
}

// EP-1 to EP-4 (Dec 6): Explore reads less. Comments come as a count; a card reads them on its first 💬.
const uidB = sql(`select id from auth.users where email = '${created[1]}'`);
{
  // EP-1: an empty category's response has no Stack rows in it (Trending's carry author_id; Recently added and the
  // category samples carry only titles), while Explore's does; Back shows Trending again.
  const html = await (await fetch(`${APP}/explore?cat=${encodeURIComponent("Games & Hobbies")}`)).text();
  const plain = await (await fetch(`${APP}/explore`)).text();
  await page.goto(APP + "/explore");
  await trend.waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "More categories", exact: true }).click();
  await page.getByRole("button", { name: "Games & Hobbies" }).first().click();
  await page.waitForURL(/cat=/, { timeout: 10000 });
  await page.getByText(/Nothing in Games & Hobbies yet|\d+ stacks?/).first().waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Back to Explore" }).click();
  await page.waitForURL((u) => u.search === "", { timeout: 10000 });
  const back = await trend.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  check(
    "EP-1. A category's response holds no Trending Stack (Explore's does), and Back to Explore shows Trending again",
    !html.includes("author_id") && plain.includes("author_id") && back,
    JSON.stringify({ inCategory: html.includes("author_id"), inExplore: plain.includes("author_id"), back }),
  );
}
{
  // EP-2: two comments by someone B blocked aren't counted for B; signed out, all are.
  const x = sql(`select id from public.profiles where id not in ('${uidA}', '${uidB}') order by created_at limit 1`);
  psql(`insert into public.comments (stack_id, author_id, body) values ('${ids[0]}', '${x}', 'Blocked one ${RUN}'), ('${ids[0]}', '${x}', 'Blocked two ${RUN}')`, false);
  psql(`insert into public.blocks (blocker_id, blocked_id) values ('${uidB}', '${x}')`, false);
  await page.goto(APP + "/explore");
  await trend.waitFor({ timeout: 10000 });
  const forB = await trend.locator("[class*=barRow] button").first().getAttribute("aria-label");
  const guestCtx = await browser.newContext(phone);
  const guest = await guestCtx.newPage();
  await guest.goto(APP + "/explore");
  const gTrend = guest.locator("[class*=pmTrending]").filter({ hasText: ramen });
  await gTrend.waitFor({ timeout: 10000 });
  const forGuest = await gTrend.locator("[class*=barRow] button").first().getAttribute("aria-label");
  check("EP-2. Trending's 💬 counts what the viewer may see: 2 for B (who blocked the author of 2 more), 4 signed out", forB === "2 comments" && forGuest === "4 comments", JSON.stringify({ forB, forGuest }));

  // EP-4: signed out, 💬 shows the comments, and Post asks to sign in.
  const gSheet = guest.getByRole("dialog", { name: "Comments" });
  await gTrend.getByRole("button", { name: "4 comments", exact: true }).click();
  await gSheet.waitFor({ timeout: 5000 });
  const gShown = await gSheet.getByText(`Blocked two ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await gSheet.getByLabel(`Comment on ${ramen}`).fill(`Guest note ${RUN}`);
  await guest.keyboard.press("Enter");
  const signIn = await guest.getByRole("button", { name: "Continue with email" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check("EP-4. Signed out, 💬 shows the comments and Post asks to sign in", gShown && signIn, JSON.stringify({ gShown, signIn }));
  await guestCtx.close();
}
{
  // EP-3: no comment reads at page load; the first 💬 reads once; closing and opening again reads nothing more; a
  // reply posts under its comment.
  const reads = [];
  const onReq = (r) => /\/rest\/v1\/comments\?/.test(r.url()) && r.method() === "GET" && reads.push(r.url());
  page.on("request", onReq);
  await page.goto(APP + "/explore");
  await trend.waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  const atLoad = reads.length;
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await trend.getByRole("button", { name: "2 comments", exact: true }).click();
  await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 });
  const blockedHidden = !(await sheet.getByText(`Blocked one ${RUN}`).isVisible());
  const afterOpen = reads.length;
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await trend.getByRole("button", { name: "2 comments", exact: true }).click();
  await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 });
  const afterReopen = reads.length;
  await sheet.getByRole("button", { name: "Reply", exact: true }).first().click();
  await sheet.getByLabel(`Reply to @${handleA}`).fill(`Thanks ${RUN}`);
  await page.keyboard.press("Enter");
  const replied = await sheet.getByText(`Thanks ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  const parent = sql(`select c.parent_id is not null from public.comments c where c.stack_id = '${ids[0]}' and c.body like '%Thanks ${RUN}'`);
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  const count = await trend.getByRole("button", { name: "3 comments", exact: true }).isVisible();
  page.off("request", onReq);
  check(
    "EP-3. No comment reads at page load; the first 💬 reads once (blocked author's hidden); reopening reads nothing more; a reply posts under its comment and the count goes up",
    atLoad === 0 && afterOpen === 1 && afterReopen === 1 && blockedHidden && replied && parent === "t" && count,
    JSON.stringify({ atLoad, afterOpen, afterReopen, blockedHidden, replied, parent, count }),
  );
  psql(`delete from public.blocks where blocker_id = '${uidB}'`, false);
}
{
  // EP-6: a thread longer than the API's row limit (1,000, as on Supabase): the count is exact, every comment comes,
  // and a post adds one.
  const hikesTrend = page.locator("[class*=pmTrending]").filter({ hasText: hikes });
  psql(`insert into public.comments (stack_id, author_id, body, created_at) select '${ids[1]}', '${uidA}', 'Many ' || g || ' ${RUN}', now() - ((2000 - g) || ' seconds')::interval from generate_series(1, 1003) g`, false);
  const capped = (await (await fetch(`${API}/rest/v1/comments?select=id&stack_id=eq.${ids[1]}`, { headers: { apikey: process.env.ANON_KEY } })).json()).length;
  await page.goto(APP + "/explore");
  await hikesTrend.waitFor({ timeout: 10000 });
  const before = await hikesTrend.locator("[class*=barRow] button").first().getAttribute("aria-label");
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await hikesTrend.getByRole("button", { name: "1003 comments", exact: true }).click();
  await sheet.getByText(`Many 1 ${RUN}`, { exact: true }).waitFor({ timeout: 15000 });
  const last = await sheet.getByText(`Many 1003 ${RUN}`, { exact: true }).waitFor({ state: "attached", timeout: 15000 }).then(() => true).catch(() => false);
  const shown = await sheet.locator("[class*=fcComment]").count();
  await sheet.getByLabel(`Comment on ${hikes}`).fill(`After many ${RUN}`);
  await page.keyboard.press("Enter");
  const posted = await sheet.getByText(`After many ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  const after = await hikesTrend.locator("[class*=barRow] button").first().getAttribute("aria-label");
  check(
    "EP-6. With 1,003 comments and the API's 1,000-row limit on: the card says 1003 comments, the sheet shows all 1,003 (first and last), and a post makes it 1004",
    capped === 1000 && before === "1003 comments" && last && shown === 1003 && posted && after === "1004 comments",
    JSON.stringify({ capped, before, last, shown, posted, after }),
  );
}
{
  // EP-7: back from Google to reply, the first read of the thread fails; after Try again the reply is still to that
  // comment, and posting attaches it there.
  const parentId = sql(`select id from public.comments where stack_id = '${ids[0]}' and body = 'Go early ${RUN}'`);
  let failed = 0;
  await page.route(`**/rest/v1/comments?**stack_id=eq.${ids[0]}**`, (r) => (r.request().method() === "GET" && failed++ === 0 ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
  await page.goto(APP + "/explore");
  await trend.waitFor({ timeout: 10000 });
  await page.evaluate(({ id, cid }) => sessionStorage.setItem("stack-pending-sign-in", JSON.stringify({ path: "/explore", message: "Sign in to reply.", resume: `comment:${id}:${cid}`, state: { draft: "" }, at: Date.now() })), { id: ids[0], cid: parentId });
  await page.goto(APP + "/explore?signin=google");
  const sheet = page.getByRole("dialog", { name: "Comments" });
  const out = {};
  out.failedShown = await sheet.getByText("Couldn't load comments").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  await sheet.getByRole("button", { name: "Try again" }).click();
  await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 }).catch(() => {});
  out.replying = await sheet.getByLabel(`Reply to @${handleA}`).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  if (out.replying) {
    await sheet.getByLabel(`Reply to @${handleA}`).fill(`Resumed reply ${RUN}`);
    await page.keyboard.press("Enter");
    await sheet.getByText(`Resumed reply ${RUN}`).waitFor({ timeout: 8000 }).catch(() => {});
  }
  out.parent = sql(`select coalesce(parent_id::text, 'none') from public.comments where body = 'Resumed reply ${RUN}'`) === parentId;
  out.reads = failed;
  await page.unroute(`**/rest/v1/comments?**stack_id=eq.${ids[0]}**`);
  check("EP-7. Back from Google to reply, a failed first read keeps the reply: after Try again it's \"Reply to @…\" and the post is a reply to that comment", out.failedShown && out.replying && out.parent, JSON.stringify(out));
}
{
  // ER-1 to ER-3 (Dec 6): search and category results come with comment counts; a card reads its thread on first 💬.
  const visible = sql(`select count(*) from public.comments where stack_id = '${ids[0]}'`);
  const qUrl = `${APP}/explore?q=${encodeURIComponent(ramen)}`, cUrl = `${APP}/explore?cat=${encodeURIComponent("Food & Drink")}`;
  const [qHtml, cHtml] = await Promise.all([qUrl, cUrl].map(async (u) => (await fetch(u)).text()));
  const er1 = { q: { bodies: qHtml.includes(`Go early ${RUN}`), count: qHtml.includes("comment_count") }, cat: { bodies: cHtml.includes(`Go early ${RUN}`), count: cHtml.includes("comment_count") } };
  check("ER-1. A search's and a category's response hold no comment text, only each result's count", !er1.q.bodies && er1.q.count && !er1.cat.bodies && er1.cat.count, JSON.stringify(er1));

  const reads = [];
  const onReq = (r) => /\/rest\/v1\/comments\?/.test(r.url()) && r.method() === "GET" && reads.push(r.url());
  page.on("request", onReq);
  await page.goto(qUrl);
  const card = page.locator("article[class*=pmFeedCard]").filter({ hasText: ramen });
  await card.waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const label = await card.locator("[class*=barRow] button").first().getAttribute("aria-label");
  check(`ER-2. A search result's 💬 count is what the viewer may see (${visible})`, label === `${visible} comments`, label);

  const out = { atLoad: reads.length };
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await card.getByRole("button", { name: `${visible} comments`, exact: true }).click();
  out.shown = await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  out.afterOpen = reads.length;
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await card.getByRole("button", { name: `${visible} comments`, exact: true }).click();
  await sheet.getByText(`Go early ${RUN}`).waitFor({ timeout: 8000 }).catch(() => {});
  out.afterReopen = reads.length;
  await sheet.getByLabel(`Comment on ${ramen}`).fill(`From search ${RUN}`);
  await page.keyboard.press("Enter");
  out.posted = await sheet.getByText(`From search ${RUN}`).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  out.count = await card.getByRole("button", { name: `${Number(visible) + 1} comments`, exact: true }).isVisible();
  page.off("request", onReq);
  check(
    "ER-3. No comment reads at load; a search result's first 💬 reads its thread once, reopening reads nothing more; a comment posts and the count goes up",
    out.atLoad === 0 && out.shown && out.afterOpen === 1 && out.afterReopen === 1 && out.posted && out.count,
    JSON.stringify(out),
  );
}

// 15. Back while a category is still loading: Explore stays open after the slow request finishes.
await page.goto(APP + "/explore");
await chips.first().waitFor();
let delayed = 0;
const slow = async (route) => {
  delayed++;
  await new Promise((r) => setTimeout(r, 3000));
  await route.continue().catch(() => {});
};
await page.route(/\/explore\?cat=/, slow);
await chips.first().click(); // Food & Drink
await page.getByText("Loading…").waitFor({ timeout: 2000 }).catch(() => {});
const loadingShown = await page.getByText("Loading…").isVisible();
await page.getByRole("button", { name: "Back to Explore" }).click();
await page.waitForTimeout(5000); // the delayed category request has finished by now
await page.unroute(/\/explore\?cat=/, slow);
const after = pathOf(page);
const exploreOpen = (await chips.count()) === 7 && (await page.getByRole("heading", { name: "Categories" }).isVisible());
const categoryShown = await page.getByRole("heading", { name: "Food & Drink" }).isVisible().catch(() => false);
check(
  "15. Back while a category is loading (request delayed 3 s) returns to Explore, and Explore stays open after the request finishes",
  delayed > 0 && loadingShown && after === "/explore" && exploreOpen && !categoryShown,
  `delayed ${delayed} · loading shown ${loadingShown} · ${after} · Explore open ${exploreOpen} · category shown ${categoryShown}`,
);
// 16. The phone's back gesture while a category is loading: from the Feed to Explore (tab bar), tap a category with
// its request delayed 3 s, go back at once: Explore, not the Feed, and it stays there after the request finishes.
await page.goto(APP + "/");
await page.getByRole("link", { name: "Explore", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/explore");
await chips.first().waitFor();
await page.route(/\/explore\?cat=/, slow);
await chips.first().click();
await page.waitForTimeout(400);
await page.goBack();
await page.waitForTimeout(5000);
await page.unroute(/\/explore\?cat=/, slow);
const gesture = pathOf(page);
const gestureExplore = (await chips.count()) === 7 && !(await page.getByRole("heading", { name: "Food & Drink" }).isVisible().catch(() => false));
check("16. The back gesture while a category is loading returns to Explore (not the Feed), and Explore stays open", gesture === "/explore" && gestureExplore, `${gesture} · Explore open ${gestureExplore}`);

// 17. Back lands where you were: scrolled down to all 12 categories, open one, come back (button, then gesture).
await page.goto(APP + "/explore");
await chips.first().waitFor();
// Explore scrolls as the page (Dec 4).
const scrollOf = () => page.evaluate(() => Math.round(window.scrollY));
const backTo = async (how) => {
  await page.getByRole("button", { name: "More categories · 6 more" }).click();
  // In the middle of the screen, clear of the floating bar (Dec 2026), so the tap doesn't scroll it further first.
  await boxes.filter({ hasText: "Sports & Outdoors" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  const before = await scrollOf();
  await boxes.filter({ hasText: "Sports & Outdoors" }).click();
  await page.waitForURL(/cat=/);
  await waitResults();
  if (how === "button") await page.getByRole("button", { name: "Back to Explore" }).click();
  else await page.goBack();
  await page.waitForURL((u) => u.pathname === "/explore" && !u.search, { timeout: 5000 }).catch(() => {});
  await boxes.first().waitFor();
  await page.waitForTimeout(300);
  const r = { before, after: await scrollOf(), boxes: await boxes.count() };
  if (await page.getByRole("button", { name: "Fewer categories" }).isVisible().catch(() => false)) await page.getByRole("button", { name: "Fewer categories" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  return r;
};
const viaButton = await backTo("button");
const viaGesture = await backTo("gesture");
const same = (r) => r.before > 200 && Math.abs(r.after - r.before) <= 2 && r.boxes === 12;
check(
  "17. Back returns to the same place on Explore, with all 12 categories still open (Back button, and the back gesture)",
  same(viaButton) && same(viaGesture),
  `button ${JSON.stringify(viaButton)} · gesture ${JSON.stringify(viaGesture)}`,
);

// 18. "More categories · 6 more" and "Fewer categories" are centred.
const centred = async (name) =>
  page.getByRole("button", { name }).evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const t = r.getBoundingClientRect(), b = el.getBoundingClientRect();
    return Math.round(Math.abs(t.left + t.width / 2 - (b.left + b.width / 2)));
  });
const offMore = await centred("More categories · 6 more");
await page.getByRole("button", { name: "More categories · 6 more" }).click();
const offFewer = await centred("Fewer categories");
await page.getByRole("button", { name: "Fewer categories" }).click();
check("18. More categories · 6 more and Fewer categories are centred", offMore <= 2 && offFewer <= 2, `off by ${offMore} and ${offFewer} px`);

// 19. Recent searches drop down under the search box while it's focused (not on the page).
await page.goto(APP + "/explore");
await chips.first().waitFor();
const onPage = await page.getByText("Recent searches").isVisible().catch(() => false);
const box = page.getByRole("searchbox", { name: "Search stacks" });
await box.tap();
const pop = page.locator("#recent-searches");
await pop.waitFor({ timeout: 3000 }).catch(() => {});
const listed = (await pop.locator("[class*=recentTerm]").allInnerTexts().catch(() => [])).map((t) => t.replace("↺", "").trim());
await box.fill("outd");
const filtered = (await pop.locator("[class*=recentTerm]").allInnerTexts().catch(() => [])).map((t) => t.replace("↺", "").trim());
await shot(page, "recents-dropdown");
await pop.locator("[class*=recentTerm]").first().tap().catch(() => {});
await page.waitForURL(/q=/, { timeout: 5000 }).catch(() => {});
const ran = pathOf(page);
const closedAfter = !(await pop.isVisible().catch(() => false));
check(
  "19. Recent searches aren't on the page; tapping the search box shows them below it, typing narrows them, and tapping one runs it and closes the list",
  !onPage && listed.length >= 2 && listed.includes("outdoors") && filtered.length === 1 && filtered[0] === "outdoors" && ran === "/explore?q=outdoors" && closedAfter,
  `on page ${onPage} · listed ${listed.join(", ")} · typed "outd": ${filtered.join(", ")} · ${ran} · closed ${closedAfter}`,
);
await page.goto(APP + "/explore");
await chips.first().waitFor();
await box.tap();
await pop.waitFor({ timeout: 3000 }).catch(() => {});
const n0 = await pop.locator("[class*=recentRow]").count();
await pop.getByRole("button", { name: "Remove outdoors" }).tap().catch(() => {});
const n1 = await pop.locator("[class*=recentRow]").count();
const stillOpen = await pop.isVisible().catch(() => false);
await pop.getByRole("button", { name: "Clear" }).tap().catch(() => {});
const goneAfterClear = !(await pop.isVisible().catch(() => false));
await page.getByRole("heading", { name: "Categories" }).tap();
await page.goto(APP + "/explore");
check("20. × removes one and keeps the list open; Clear empties it and closes the list", n0 >= 2 && n1 === n0 - 1 && stillOpen && goneAfterClear, `${n0} → ${n1} · open ${stillOpen} · closed after Clear ${goneAfterClear}`);

// 21. A second search from the results replaces the first: Back still returns to Explore.
await chips.first().waitFor();
await box.fill("outdoors");
await box.press("Enter");
await waitResults();
await box.fill(`Ramen ${RUN}`);
await box.press("Enter");
await page.waitForURL(/Ramen/);
await waitResults();
await page.getByRole("button", { name: "Back to Explore" }).click();
await page.waitForTimeout(800);
check("21. After two searches in a row, Back returns to Explore", pathOf(page) === "/explore" && (await chips.count()) === 7, pathOf(page));

// 22. Explore's look matches the design's values (agreed Nov 28: section titles and spacing were off).
await page.goto(APP + "/explore");
await chips.first().waitFor();
const look = await page.evaluate(() => {
  const cs = (el) => el && getComputedStyle(el);
  const h2 = [...document.querySelectorAll("h2")].map((h) => {
    const c = cs(h);
    return { text: h.textContent.trim(), size: c.fontSize, weight: c.fontWeight, family: c.fontFamily.split(",")[0].replace(/"/g, "").trim(), padding: c.padding };
  });
  const title = cs(document.querySelector("h1"));
  const header = cs(document.querySelector("header[class*=header]"));
  const body = cs(document.querySelector("[class*=body]"));
  const [left, right] = [...document.querySelectorAll("button[class*=category]")].slice(0, 2).map((b) => b.getBoundingClientRect());
  const row = cs(document.querySelector("[class*=trendingRow]"));
  return {
    h2,
    title: { size: title.fontSize, weight: title.fontWeight, text: document.querySelector("h1").textContent },
    headerLine: header.borderBottomWidth,
    paper: body.backgroundColor,
    gridSides: [Math.round(left.left), Math.round(innerWidth - right.right)],
    trendingGap: row.columnGap,
  };
});
const titlesOk = look.h2.length === 3 && look.h2.every((h) => h.size === "20px" && h.weight === "800" && /Outfit/.test(h.family)) && look.h2[0].text === "🔥 Trending this week";
check(
  "22. Explore matches the design: \"Explore.\" 25/900, section titles Outfit 20/800, 2 px header line, cream paper, grid 16 px from the edges, Trending 14 px apart",
  titlesOk && look.title.size === "25px" && look.title.weight === "900" && look.title.text === "Explore." && look.headerLine === "2px" && /0\.98 0\.02 95|98% 0\.02 95|lab\(97\.8/.test(look.paper) && look.gridSides.join() === "16,16" && look.trendingGap === "14px",
  JSON.stringify({ ...look, h2: look.h2.map((h) => `${h.text} ${h.size}/${h.weight} ${h.family} ${h.padding}`) }),
);

// 14. Nothing scrolls sideways on a 320 px phone.
const narrow = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 } });
const np = await narrow.newPage();
const wide = [];
for (const p of ["/explore", "/explore?cat=Entertainment %26 Culture", "/explore?q=outdoors"]) {
  await np.goto(APP + p);
  await np.waitForLoadState("networkidle");
  if (p === "/explore") await np.getByRole("button", { name: "More categories · 6 more" }).click();
  if (await np.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) wide.push(p);
}
await shot(np, "explore-320");
check("14. On a 320 px phone none of these pages scroll sideways (all 12 categories open)", wide.length === 0, wide.join(" "));

await browser.close();
psql(`delete from public.stacks where id in (${ids.map((i) => `'${i}'`).join(",")})`, false);
cleanup();
const failed = results_.filter((r) => !r).length;
console.log(`\n${results_.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
