// Swipe on the Stack page (docs/packs/stack-page/stack-page-spec.md § 6, PR B): left shows Save to… (a tap or a full
// swipe opens the pick's bucket sheet), right saves to the last bucket you saved to ("Saved to … · Change"), or opens
// the sheet when there's none; one row open at a time; nothing in select mode; the two one-time tips. Same environment
// and seed as stack-select.e2e.mjs; it writes only the people it creates (swipe.<who>@stack.test).
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> [SCHEME=light|dark] \
//     node web/e2e/stack-swipe.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SECRET = env("JWT_SECRET"),
  SHOTS = env("SHOTS");
const SCHEME = process.env.SCHEME || "";
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);
for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

// ---- Seed (the pack's Stack and buckets) ---------------------------------------------------------------------------
const created = [];
const cleanup = () => {
  if (!created.length || process.env.KEEP) return;
  const ids = created.map((u) => `'${u}'`).join(",");
  write(`delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
};
const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^swipe\\.[a-z]+@stack\\.test$'`);
if (leftover) write(`delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover})`);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'swipe.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'swipe${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  return id;
};
const author = person("stack", "Stack");
const me = person("me", "Sam Reader");
const pick = (text, link, linkName = "", tags = []) => ({ id: crypto.randomUUID(), text, note: "", links: [{ url: link, name: linkName }], format: "num", tags });
const PICKS = [
  pick("Borgo Egnazia in Puglia, Italy", "https://instagram.com/borgoegnazia", "", ["Must do", "$$$"]),
  pick("Splendido Mare in Portofino, Italy", "https://instagram.com/splendidomare", "", ["Book ahead"]),
  pick("Airelles Saint-Tropez in France", "https://airelles.com/saint-tropez", "Château de La Messardière"),
  pick("Torel 1884 in Porto, Portugal", "https://guide.michelin.com/torel", "Michelin Guide - Torel 1884"),
  pick("Manon Les Suites in Copenhagen, Denmark", "https://instagram.com/manonlessuites"),
];
const STACK = write(
  `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at, theme_emoji, theme_color, categories)
   values ('${author}', 'Europe Hotel Bucket List', 'Our favorite Google Map Saves', ${q(JSON.stringify([{ label: null, lines: PICKS }]))}, 'published', 'public', 5,
     now() - interval '2 days', '✈️', 'oklch(85% 0.1 160)', array['Travel & Places']) returning id`,
).split("\n")[0];
const slug = sql(`select slug from public.stacks where id = '${STACK}'`);
const PAGE = `/swipestack/${slug}`;
const asMe = (s) => write(`begin; set local "request.jwt.claims" = '{"sub":"${me}","role":"authenticated"}'; set local role authenticated; ${s}; commit;`);
const BUCKETS = [
  ["Tokyo eats", "🍜", "oklch(84% 0.12 40)"],
  ["Before 40", "✈️", "oklch(85% 0.1 160)"],
  ["Hotels to try", "🏨", "oklch(84% 0.09 260)"],
  ["Italy summer", "🇮🇹", "oklch(86% 0.13 85)"],
];
for (const [name, emoji, color] of BUCKETS) asMe(`select public.create_bucket(${q(name)}, ${q(emoji)}, ${q(color)})`);
const bucketId = (name) => sql(`select id from public.buckets where owner_id = '${me}' and name = ${q(name)}`);
const ITALY = bucketId("Italy summer"),
  HOTELS = bucketId("Hotels to try");
const inBucket = (b) => sql(`select coalesce(string_agg(pick_id::text, ',' order by pick_id), '') from public.bucket_items where bucket_id = '${b}' and stack_id = '${STACK}'`);
const sorted = (ids) => [...ids].sort().join(",");

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `swipe.${uid.slice(0, 4)}@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 420, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const url = (path) => {
  const u = new URL(path, APP);
  if (SCHEME) u.searchParams.set("scheme", SCHEME);
  return u.toString();
};
const errors = [];
const context = async (uid) => {
  const c = await browser.newContext(phone);
  if (uid) await c.addCookies([sessionCookie(uid)]);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  return p;
};
const go = (p, path) => p.goto(url(path), { waitUntil: "networkidle" });
const tag = SCHEME === "dark" ? "dark" : "light";
// `next dev`'s badge is left out of the pictures.
const shot = async (p, name) => {
  await p.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await p.screenshot({ path: `${SHOTS}/${name}-${tag}.png` });
};

try {
  const p = await context(me);
  await go(p, PAGE);
  const rows = p.locator("main article [data-pick]");
  const sheet = p.getByRole("dialog");
  const tip = p.locator("[data-swipe-tip]");
  // A drag across a row by dx (mouse pointer events, as useSwipe reads them); `hold` leaves the pointer down.
  const drag = async (i, dx, hold = false) => {
    const vh = await p.evaluate(() => innerHeight);
    const b0 = await rows.nth(i).boundingBox();
    // The point pressed must be on the row, not under the bar or a tip.
    const onRow = await rows.nth(i).evaluate((el, pt) => el.contains(document.elementFromPoint(pt.x, pt.y)), { x: b0.x + b0.width / 2, y: b0.y + 22 });
    if (!onRow || b0.y + 22 > vh) throw new Error(`row ${i + 1} is covered or out of view where the drag starts`);
    const b = b0;
    const y = b.y + 22, x0 = b.x + b.width / 2;
    await p.mouse.move(x0, y);
    await p.mouse.down();
    for (let k = 1; k <= 8; k++) await p.mouse.move(x0 + (dx * k) / 8, y);
    if (!hold) await p.mouse.up();
    await p.waitForTimeout(250);
  };
  const shifted = (i) => rows.nth(i).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);

  // The first tip.
  check("SW-1 first visit: Swipe left to pick buckets", (await tip.innerText()).startsWith("Swipe left to pick buckets"));
  // Swiped left, held: Save to… behind the row (picture 05).
  await drag(2, -110, true);
  check("SW-2 a left swipe shows Save to…", await p.getByRole("button", { name: "Save to…" }).isVisible());
  await shot(p, "05-swipe-left");
  await p.mouse.up();
  await p.waitForTimeout(250);
  check("SW-2 let go past half: Save to… stays open", (await shifted(2)) === -96, await shifted(2));
  // A tap elsewhere closes it (and does nothing more).
  await p.mouse.click(200, 300);
  await p.waitForTimeout(300);
  check("SW-3 a tap elsewhere closes it", (await shifted(2)) === 0 && (await sheet.count()) === 0);
  // Open again; Save to… opens the pick's sheet.
  await drag(2, -110);
  await p.getByRole("button", { name: "Save to…" }).click();
  check("SW-4 Save to… opens the sheet for that pick", await sheet.getByRole("heading", { name: PICKS[2].text }).isVisible());
  await sheet.getByRole("button", { name: "Done" }).click();
  await p.waitForTimeout(300);
  // A full swipe left opens it straight away.
  await drag(3, -380);
  check("SW-5 a full left swipe opens the sheet", await sheet.getByRole("heading", { name: PICKS[3].text }).isVisible());
  await sheet.getByRole("button", { name: "Done" }).click();
  await p.waitForTimeout(300);
  // No last bucket yet: right opens the sheet.
  await drag(0, 150);
  check("SW-6 right with no last bucket opens the sheet", await sheet.getByRole("heading", { name: PICKS[0].text }).isVisible());
  // Save it to Italy summer there: that's now the last bucket.
  await sheet.getByRole("checkbox", { name: /Italy summer/ }).click();
  await p.waitForTimeout(400);
  await sheet.getByRole("button", { name: "Done" }).click();
  await p.waitForTimeout(300);
  check("SW-6 saved from the sheet", inBucket(ITALY) === PICKS[0].id);
  await tip.getByRole("button", { name: "Got it" }).click();
  check("SW-1 Got it hides the tip", (await tip.count()) === 0);

  // A later visit: the second tip; swipe right saves to Italy summer.
  await go(p, PAGE);
  check("SW-1 a later visit: Swipe right saves to your last bucket", (await tip.innerText()).startsWith("Swipe right saves to your last bucket"));
  await drag(2, 110, true);
  const back = p.locator("main article [data-side=right]");
  check("SW-7 the right action names the last bucket", (await back.innerText()).includes("Italy summer"));
  const bg = await back.evaluate((el) => getComputedStyle(el).backgroundColor);
  check("SW-7 in its colour", /0\.86 0\.13 85/.test(bg), bg);
  await shot(p, "06-swipe-right");
  await p.mouse.up();
  await p.getByText("Saved to Italy summer").waitFor({ timeout: 5000 });
  await p.waitForTimeout(400);
  check("SW-7 right saves the pick to Italy summer", inBucket(ITALY) === sorted([PICKS[0].id, PICKS[2].id]), inBucket(ITALY));
  check("SW-7 the row springs back", (await shifted(2)) === 0, await shifted(2));
  await p.getByRole("button", { name: "Change" }).click();
  check("SW-8 Change opens the pick's sheet, Italy summer ticked", (await sheet.getByRole("checkbox", { name: /Italy summer/ }).getAttribute("aria-checked")) === "true");
  await sheet.getByRole("button", { name: "Done" }).click();
  await p.waitForTimeout(300);
  await tip.getByRole("button", { name: "Got it" }).click();
  await go(p, PAGE);
  check("SW-1 no tip after both", (await tip.count()) === 0);

  // One bucket per pick: a right swipe on a pick in another bucket moves it into the last bucket.
  asMe(`select public.add_bucket_picks('${HOTELS}', ${q(JSON.stringify([{ stack: STACK, pick: PICKS[1].id }]))})`);
  const copy1 = sql(`select id from public.bucket_items where pick_id = '${PICKS[1].id}'`);
  await go(p, PAGE);
  await drag(1, 160);
  await p.getByText("Saved to Italy summer").waitFor({ timeout: 5000 });
  check("SW-11 a right swipe moves a pick from another bucket", sql(`select bucket_id || '|' || id from public.bucket_items where pick_id = '${PICKS[1].id}'`) === `${ITALY}|${copy1}`);
  await go(p, PAGE);

  // One row open at a time (rows 4 and 5 in view first: a scroll closes an open row).
  await rows.nth(4).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(300);
  await drag(3, -110);
  // A touch on another row first closes the open one (that touch does nothing else, as in a bucket); the next opens it.
  await drag(4, -110);
  check("SW-9 a touch elsewhere closes the open row", (await shifted(3)) === 0 && (await shifted(4)) === 0, `${await shifted(3)} ${await shifted(4)}`);
  await drag(4, -110);
  check("SW-9 one row open at a time", (await shifted(3)) === 0 && (await shifted(4)) === -96, `${await shifted(3)} ${await shifted(4)}`);
  await p.mouse.click(200, 300);
  await p.waitForTimeout(300);
  // Scrolling closes an open row (a short window, so the page can scroll).
  const vp = p.viewportSize();
  await p.setViewportSize({ width: vp.width, height: 420 });
  await rows.nth(2).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(300);
  await drag(2, -110);
  check("SW-9 set up: a row open in a short window", (await shifted(2)) === -96, await shifted(2));
  await p.mouse.wheel(0, 120);
  await p.waitForTimeout(400);
  check("SW-9 scrolling closes it", (await shifted(2)) === 0, await shifted(2));
  await p.setViewportSize(vp);

  // Real touch input (CDP touch events, which go through the browser's touch-action handling, unlike the mouse drags
  // above): the rows must say pan-y before the first touch, or a phone can take the gesture as a scroll and cancel it.
  await go(p, PAGE);
  const actions = await rows.evaluateAll((els) => els.map((el) => getComputedStyle(el).touchAction));
  check("SW-12 every row is pan-y before any touch", actions.length > 0 && actions.every((a) => a === "pan-y"), actions.join(","));
  const cdp = await p.context().newCDPSession(p);
  await p.evaluate(() => {
    window.__cancels = 0;
    addEventListener("pointercancel", () => window.__cancels++, true);
  });
  const touchDrag = async (i, dx, dy = 0, hold = false) => {
    const b = await rows.nth(i).boundingBox();
    const x0 = b.x + b.width / 2, y0 = b.y + 22;
    const onRow = await rows.nth(i).evaluate((el, pt) => el.contains(document.elementFromPoint(pt.x, pt.y)), { x: x0, y: y0 });
    if (!onRow) throw new Error(`row ${i + 1} is covered or out of view where the touch starts`);
    const t = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await t("touchStart", x0, y0);
    for (let k = 1; k <= 10; k++) {
      await t("touchMove", x0 + (dx * k) / 10, y0 + (dy * k) / 10);
      await p.waitForTimeout(16);
    }
    if (!hold) await t("touchEnd");
    await p.waitForTimeout(300);
    return () => t("touchEnd");
  };
  // Left: Save to… stays open.
  const lift = await touchDrag(4, -120, 0, true);
  check("SW-13 a touch swipe left follows the finger", (await shifted(4)) < -90, await shifted(4));
  await lift();
  await p.waitForTimeout(300);
  check("SW-13 let go: Save to… stays open", (await shifted(4)) === -96 && (await p.getByRole("button", { name: "Save to…" }).isVisible()), await shifted(4));
  await p.mouse.click(200, 300);
  await p.waitForTimeout(300);
  // Right: saves to the last bucket.
  await touchDrag(3, 150);
  await p.getByText("Saved to Italy summer").waitFor({ timeout: 5000 });
  await p.waitForTimeout(400);
  check("SW-14 a touch swipe right saves to Italy summer", inBucket(ITALY).split(",").includes(PICKS[3].id), inBucket(ITALY));
  check("SW-14 no pointercancel during the touch swipes", (await p.evaluate(() => window.__cancels)) === 0, await p.evaluate(() => window.__cancels));
  // Vertical drags on a row still scroll the page (short window so it can scroll); the row doesn't move.
  const vp2 = p.viewportSize();
  await p.setViewportSize({ width: vp2.width, height: 420 });
  const first = 1;
  await rows.nth(first).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(300);
  const y0 = await p.evaluate(() => scrollY);
  await touchDrag(first, 0, -180);
  await p.waitForTimeout(400);
  const y1 = await p.evaluate(() => scrollY);
  check("SW-15 a vertical touch on a row scrolls the page", y1 > y0 + 50, `${y0} -> ${y1}`);
  check("SW-15 and the row doesn't slide", (await shifted(first)) === 0, await shifted(first));
  await p.setViewportSize(vp2);

  // Not in select mode.
  await go(p, PAGE);
  await p.locator("main [class*=pmBar]").getByRole("button", { name: "Select" }).click();
  await drag(1, -150);
  check("SW-10 no swipe in select mode (the drag doesn't move the row)", (await shifted(1)) === 0);
  check("SW-10 no tip in select mode", (await tip.count()) === 0);
} finally {
  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  cleanup();
}
console.log(problems.length ? `${problems.length} failed` : "all passed");
process.exit(problems.length ? 1 : 0);
