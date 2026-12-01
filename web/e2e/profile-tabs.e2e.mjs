// Profile v2, P2 + P3 (docs/profile-v2-plan.md, checks P2-1 to P2-6 and P3-1 to P3-3): your profile's six tabs in a
// sideways-scrolling pill bar, Back (P2-7), (Stacks, Buckets "coming soon", Saved, Reposts, Drafts, Connect), its ‹ › arrows, Reduce
// Motion, the Connect tab and Edit links (with P3b's other links, L-1 to L-4), and a visitor's unchanged Connect ▾.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (tabs.<run>.*@stack.test) and their
// Stacks and drafts, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN EXISTING_EMAIL [SHOTS=<dir>]  node web/e2e/profile-tabs.e2e.mjs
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
  const email = `tabs.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Tabs ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`t${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage(); // A, the owner, with links
const uid = await signUp(page, "a");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, with no links; visits A
const uidB = await signUp(pageB, "b");
const handleB = sql(`select handle from public.profiles where id = '${uidB}'`);
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (pg = page) => pg.waitForTimeout(700);
const tabs = (pg = page) => pg.getByRole("tablist", { name: "Profile" });
const tab = (name, pg = page) => tabs(pg).getByRole("tab", { name, exact: true });
const right = (pg = page) => pg.getByRole("button", { name: "Show more tabs" });
const left = (pg = page) => pg.getByRole("button", { name: "Show earlier tabs" });
const scrollLeft = (pg = page) => tabs(pg).evaluate((el) => Math.round(el.scrollLeft));
// The gap between the row's ends and its first and last tabs (0 when the row stops flush at that end).
const gaps = (pg = page) =>
  tabs(pg).evaluate((el) => {
    const box = el.getBoundingClientRect(), first = el.firstElementChild.getBoundingClientRect(), last = el.lastElementChild.getBoundingClientRect();
    return { start: Math.round(first.left - box.left), end: Math.round(box.right - last.right) };
  });
// Whether a tab is wholly inside the visible part of the row.
const inView = (name, pg = page) =>
  tab(name, pg).evaluate((el) => {
    const r = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect();
    return r.left >= row.left - 1 && r.right <= row.right + 1;
  });

// A: one Public Stack, one draft, a website, Instagram and email.
const line = `{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}`;
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${uid}', 'Pub one ${RUN}', '[{"label":null,"lines":[${line}]}]', 'published', 'public', 1, '🌮', 'oklch(86% 0.13 85)')`,
  false,
);
psql(`insert into public.saves (user_id, stack_id) select '${uid}', id from public.stacks where author_id = '${uid}'`, false);
psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"Draft one ${RUN}","sections":[{"label":"","lines":[${line}]}]}', 'build')`, false);
psql(
  `update public.profiles set featured_link_label = 'Website', featured_link_url = 'https://example.com/me', socials = '{"instagram":"@tacoqueen","email":"me@example.com"}' where id = '${uid}'`,
  false,
);
await page.goto(APP + "/profile");
await tabs().waitFor();
await settle();

// P2-1: the six tabs, the pill bar and no Connect ▾ in the header.
{
  const names = await tabs().getByRole("tab").allInnerTexts();
  const bar = await tabs().evaluate((el) => getComputedStyle(el.parentElement).borderTopWidth + " " + getComputedStyle(el.parentElement).borderTopLeftRadius);
  const sel = await tab("Stacks").evaluate((el) => {
    const c = getComputedStyle(el);
    return { h: Math.round(el.getBoundingClientRect().height), bg: c.backgroundColor, fg: c.color, on: el.getAttribute("aria-selected") };
  });
  const other = await tab("Saved").evaluate((el) => getComputedStyle(el).backgroundColor);
  const connectButton = await page.getByRole("button", { name: /^Connect/ }).count();
  // Dark ink pill with light text: lightness from oklch()/lab() or rgb().
  const light = (c) => { const m = c.match(/^oklch\(([\d.]+)/); if (m) return +m[1] * (m[1] > 1 ? 0.01 : 1); const l = c.match(/^lab\(([\d.]+)/); if (l) return +l[1] / 100; const r = c.match(/\d+/g).map(Number); return (r[0] + r[1] + r[2]) / 765; };
  await shot(page, "p2-1-tabs");
  check(
    "P2-1. Your tabs read Stacks, Buckets, Saved, Reposts, Drafts, Connect (Drafts with no number) in a pill bar with a 2 px border; the selected tab is a 30 px dark pill with light text; no Connect ▾ in the header",
    names.join(",") === "Stacks,Buckets,Saved,Reposts,Drafts,Connect" && bar.startsWith("2px") && sel.h === 30 && sel.on === "true" && light(sel.bg) < 0.35 && light(sel.fg) > 0.85 && /rgba\(0, 0, 0, 0\)|transparent/.test(other) && connectButton === 0,
    JSON.stringify({ names, bar, sel, other, connectButton }),
  );
}

// P2-2: the arrows at 390 px, and Reduce Motion.
{
  const before = { r: await right().isVisible(), l: await left().isVisible().catch(() => false), at: await scrollLeft() };
  const width = await tabs().evaluate((el) => el.clientWidth);
  await right().click();
  const mid = await scrollLeft(); // a smooth slide hasn't finished yet
  await settle();
  const after = { at: await scrollLeft(), l: await left().isVisible(), gap: (await gaps()).end };
  await shot(page, "p2-2-slid");
  await left().click();
  await settle();
  const back = await scrollLeft();
  const backGap = (await gaps()).start;
  check(
    "P2-2. At 390 px only › shows; › slides the row about 60% of its width (smoothly), at most to Connect, flush with the end, and ‹ appears; ‹ slides back, Stacks flush with the start",
    before.r && !before.l && before.at === 0 && after.l && after.at > 0 && (Math.abs(after.at - Math.round(width * 0.6)) <= 2 || after.at === (await tabs().evaluate((el) => el.scrollWidth - el.clientWidth))) && mid < after.at && back === 0 && after.gap === 0 && backGap === 0,
    JSON.stringify({ before, width, mid, after, back, backGap }),
  );

  const ctxR = await browser.newContext({ ...phone, reducedMotion: "reduce", storageState: await ctx.storageState() });
  const pr = await ctxR.newPage();
  await pr.goto(APP + "/profile");
  await tabs(pr).waitFor();
  await settle(pr);
  await right(pr).click();
  const at = await scrollLeft(pr);
  await settle(pr);
  const end = await scrollLeft(pr);
  check("P2-2b. With Reduce Motion, › jumps (the row is already in place right after the tap)", at > 0 && at === end, JSON.stringify({ at, end }));
  await ctxR.close();
}

// P2-3: a partly hidden tab slides fully into view when chosen; the same on the left.
{
  const hidden = !(await inView("Connect"));
  await tab("Connect").click();
  await settle();
  const shown = (await inView("Connect")) && (await tab("Connect").getAttribute("aria-selected")) === "true" && (await gaps()).end === 0;
  const leftHidden = !(await inView("Stacks"));
  await tab("Stacks").click({ force: true }); // under the ‹ zone's fade, as a finger would tap through the label
  await settle();
  const leftShown = (await inView("Stacks")) && (await tab("Stacks").getAttribute("aria-selected")) === "true" && (await gaps()).start === 0;
  check("P2-3. Tapping the partly hidden Connect selects it and brings it into view, flush with the end (no gap after it); the same for Stacks on the left", hidden && shown && leftHidden && leftShown, JSON.stringify({ hidden, shown, leftHidden, leftShown }));
}

// P2-4: each tab's content, ?tab= addresses, and the bottom navigation staying put.
{
  const nav = () => page.getByRole("navigation", { name: "Main" }).evaluate((el) => Math.round(el.getBoundingClientRect().top));
  const seen = {};
  const navTops = new Set();
  for (const [name, text] of [
    ["Stacks", `Pub one ${RUN}`],
    ["Buckets", "Buckets are coming soon"],
    ["Saved", `Pub one ${RUN}`],
    ["Reposts", "No reposts yet"],
    ["Drafts", `Draft one ${RUN}`],
    ["Connect", "Edit links"],
  ]) {
    await tab(name).click();
    await settle();
    seen[name] = await page.getByText(text).first().isVisible();
    navTops.add(await nav());
  }
  await shot(page, "p2-4-buckets-before-url");
  const urls = {};
  for (const [q, name] of [["buckets", "Buckets"], ["connect", "Connect"]]) {
    await page.goto(APP + `/profile?tab=${q}`);
    await tabs().waitFor();
    await settle();
    urls[q] = (await tab(name).getAttribute("aria-selected")) === "true" && (await inView(name));
    if (q === "buckets") await shot(page, "p2-4-buckets");
  }
  check(
    "P2-4. Each tab shows its content (Buckets says coming soon); ?tab=buckets and ?tab=connect open those tabs, in view; the bottom navigation doesn't move",
    Object.values(seen).every(Boolean) && Object.values(urls).every(Boolean) && navTops.size === 1,
    JSON.stringify({ seen, urls, navTops: [...navTops] }),
  );
}

// P3-1: Connect lists every link, opens them safely, and Edit links opens the sheet.
{
  await page.goto(APP + "/profile?tab=connect");
  await tabs().waitFor();
  await settle();
  const rows = await page.locator("main a[href]").evaluateAll((as) =>
    as
      .filter((a) => /example\.com|instagram|mailto/.test(a.href))
      .map((a) => ({ text: a.innerText.replace(/\s+/g, " ").trim(), href: a.getAttribute("href"), target: a.target, rel: a.rel, h: Math.round(a.getBoundingClientRect().height) })),
  );
  const message = await page.getByRole("button", { name: /message/i }).count();
  await shot(page, "p3-1-connect");
  // Socials, then email, then other links (P3b); the older single link shows as its kind (Website).
  const want = [
    ["Instagram", "https://instagram.com/tacoqueen", "_blank"],
    ["Email", "mailto:me@example.com", ""],
    ["Website", "https://example.com/me", "_blank"],
  ];
  const okRows =
    rows.length === 3 &&
    want.every(([t, h, tg], i) => rows[i].text.includes(` ${t} `) && rows[i].href === h && rows[i].target === tg && rows[i].text.endsWith("↗") && rows[i].h >= 60 && (tg ? /noopener/.test(rows[i].rel) : true));
  const subs = rows.map((r) => r.text);
  await page.getByRole("button", { name: "Edit links" }).click();
  const sheet = await page.getByRole("dialog", { name: "Edit links" }).isVisible();
  check(
    "P3-1. Connect lists Instagram, email, then the website (name, handle or address, ↗; 60 px rows); web links open in a new tab with noopener, email with mailto; Edit links opens the Edit links sheet; no Message button",
    okRows && subs[0].includes("@tacoqueen") && subs[1].includes("me@example.com") && sheet && message === 0,
    JSON.stringify({ rows, sheet, message }),
  );

  // P3-3: a link added in Edit links shows straight away.
  await page.getByPlaceholder("@handle").nth(2).fill("@tacotok"); // TikTok
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Edit links" }).waitFor({ state: "detached" });
  await settle();
  const tiktok = await page.locator('main a[href="https://tiktok.com/@tacotok"]').isVisible();
  check("P3-3. A TikTok handle added in Edit links shows in Connect straight away", tiktok);
  const moved = sql(`select coalesce(featured_link_url, '-') || ' ' || links::text from public.profiles where id = '${uid}'`);
  check("L-4. Saving Edit links moved the older single link (Website) into the list once and cleared it", moved === '- [{"url": "https://example.com/me", "kind": "website"}]', moved);
}

// P3-2: no links.
{
  await pageB.goto(APP + "/profile?tab=connect");
  await tabs(pageB).waitFor();
  await settle(pageB);
  const none = await pageB.getByText("No links yet").isVisible();
  const edit = await pageB.getByRole("button", { name: "Edit links" }).isVisible();
  await shot(pageB, "p3-2-none");
  check("P3-2. With no links, Connect says No links yet and shows Edit links", none && edit);
}

// Someone else's profile is unchanged (P9): Connect ▾ lists A's links; no tab bar from P2.
{
  await pageB.goto(APP + `/u/${handle}`);
  const connect = pageB.getByRole("button", { name: /^Connect/ });
  await connect.waitFor();
  await connect.click();
  await settle(pageB);
  const listed = await pageB.getByText("tacoqueen").first().isVisible();
  const pill = await tabs(pageB).count();
  const buckets = await pageB.getByText("Buckets").count();
  check("V. A visitor's view of A keeps Connect ▾ (it lists A's links) and has no Buckets tab", listed && pill === 0 && buckets === 0, JSON.stringify({ listed, pill, buckets }));
}

// P3b: Edit links (L-1 to L-3), as B.
{
  const pg = pageB;
  const sheetB = () => pg.getByRole("dialog", { name: "Edit links" });
  const chip = (n) => sheetB().getByRole("button", { name: new RegExp(`^[+✓] ${n}$`) });
  const linksOf = () => sql(`select links::text from public.profiles where id = '${uidB}'`);
  await pg.goto(APP + "/profile?tab=connect");
  await tabs(pg).waitFor();
  await pg.getByRole("button", { name: "Edit links" }).click();
  await sheetB().waitFor();
  const socialNames = await sheetB().locator("[class*=socialName]").allInnerTexts();
  const other = await sheetB().getByText("Other links").count();
  await shot(pg, "l-1-edit-links");
  check(
    "L-1. Edit links has one Social links group (X, Instagram, TikTok, Facebook, YouTube, Email) and no Other links heading",
    socialNames.slice(0, 6).map((t) => t.toLowerCase()).join(",") === "x,instagram,tiktok,facebook,youtube,email" && other === 0,
    JSON.stringify({ socialNames, other }),
  );

  // L-2: Newsletter, then Website; Newsletter can't be added twice.
  await chip("Newsletter").click();
  await settle(pg);
  const focused = await pg.evaluate(() => document.activeElement?.id);
  const pressed = await chip("Newsletter").getAttribute("aria-pressed");
  await chip("Newsletter").click();
  await settle(pg);
  const fields = await sheetB().locator("#link-newsletter").count();
  const refocused = await pg.evaluate(() => document.activeElement?.id); // tapping an added kind goes back to its field
  await pg.keyboard.type("news.example.com");
  await chip("Website").click();
  await settle(pg);
  await pg.keyboard.type("example.org/me");
  await shot(pg, "l-2-two-links");
  await sheetB().getByRole("button", { name: "Save" }).click();
  await sheetB().waitFor({ state: "detached" });
  await settle(pg);
  const rows = await pg.locator("main a[href]").evaluateAll((as) => as.filter((a) => /example\.(com|org)/.test(a.href)).map((a) => [a.getAttribute("href"), a.target]));
  const saved = linksOf();
  await shot(pg, "l-2-connect");
  await page.goto(APP + `/u/${handleB}`);
  await page.getByRole("button", { name: /^Connect/ }).click();
  const visitor = await page.getByRole("menu", { name: "Connect" }).innerText();
  check(
    "L-2. Tapping Newsletter adds a focused Newsletter field once (shown as added); Newsletter then Website saves both, in that order, on Connect (new tab) and in a visitor's Connect ▾",
    focused === "link-newsletter" && pressed === "true" && fields === 1 && refocused === "link-newsletter" &&
      JSON.stringify(rows) === JSON.stringify([["https://news.example.com", "_blank"], ["https://example.org/me", "_blank"]]) &&
      saved === '[{"url": "https://news.example.com", "kind": "newsletter"}, {"url": "https://example.org/me", "kind": "website"}]' &&
      /Newsletter[\s\S]*Website/.test(visitor),
    JSON.stringify({ focused, pressed, fields, refocused, rows, saved, visitor }),
  );

  // L-3: ✕ removes; an empty field isn't saved; a non-address shows a message and saves nothing.
  await pg.getByRole("button", { name: "Edit links" }).click();
  await sheetB().waitFor();
  await sheetB().getByRole("button", { name: "Remove Newsletter link" }).click();
  await chip("Podcast").click();
  await settle(pg);
  await pg.keyboard.type("not a link");
  await sheetB().getByRole("button", { name: "Save" }).click();
  await settle(pg);
  const message = await sheetB().getByText("Check the Podcast link").isVisible().catch(() => false);
  const unchanged = linksOf() === saved;
  await shot(pg, "l-3-message");
  await sheetB().locator("#link-podcast").fill("");
  await sheetB().getByRole("button", { name: "Save" }).click();
  await sheetB().waitFor({ state: "detached" });
  await settle(pg);
  const after = linksOf();
  const shown = await pg.locator("main a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")).filter((h) => /example\.(com|org)/.test(h)));
  check(
    "L-3. A link that isn't a web address shows a message and saves nothing; ✕ removes a link and an empty one isn't saved (Connect shows only Website)",
    message && unchanged && after === '[{"url": "https://example.org/me", "kind": "website"}]' && JSON.stringify(shown) === '["https://example.org/me"]',
    JSON.stringify({ message, unchanged, after, shown }),
  );
}

// P2-7 (Back, Q8): Back closes the Edit links and Edit profile sheets and stays on the tab; a Stack opened from a tab
// comes back to it; switching tabs adds no Back steps.
{
  const path = () => new URL(page.url()).pathname + new URL(page.url()).search;
  const sheetOpen = (name) => page.getByRole("dialog", { name }).isVisible().catch(() => false);
  const selected = (name) => tab(name).getAttribute("aria-selected").then((v) => v === "true").catch(() => false);
  const back = async () => {
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await settle();
  };
  const fromFeed = async (q = "") => {
    await page.goto(APP + "/");
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Profile" }).click();
    await tabs().waitFor();
    await settle();
    if (q) {
      await tab(q).click();
      await settle();
    }
  };

  // a. Edit links, then Back: the sheet closes on Connect; Back again goes to the feed.
  await fromFeed("Connect");
  await page.getByRole("button", { name: "Edit links" }).click();
  await page.getByRole("dialog", { name: "Edit links" }).waitFor();
  await back();
  const a = { closed: !(await sheetOpen("Edit links")), at: path(), connect: await selected("Connect") };
  await back();
  a.then = path();
  // b. Edit links, Cancel, then Back: the feed (no step left behind by the sheet). The same after Save.
  await fromFeed("Connect");
  await page.getByRole("button", { name: "Edit links" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await settle();
  await back();
  const b = { cancel: path() };
  await fromFeed("Connect");
  await page.getByRole("button", { name: "Edit links" }).click();
  await page.getByPlaceholder("@handle").nth(0).fill("@tacox"); // X
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Edit links" }).waitFor({ state: "detached" });
  await settle();
  b.savedShows = await page.locator('main a[href="https://x.com/tacox"]').isVisible();
  b.savedAt = path();
  await back();
  b.save = path();
  // c. Edit profile from ⋯, then Back: the sheet closes and you're still on your profile.
  await fromFeed();
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.getByRole("dialog", { name: "Edit profile" }).waitFor();
  await back();
  const c = { closed: !(await sheetOpen("Edit profile")), at: path() };
  // d. Saved › a Stack › Back: Saved again. Then switching tabs four times and one Back: the feed.
  await fromFeed("Saved");
  await page.getByText(`Pub one ${RUN}`).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/profile"));
  await settle();
  await back();
  const d = { at: path(), saved: await selected("Saved") };
  for (const n of ["Buckets", "Drafts", "Connect", "Reposts"]) await tab(n).click();
  await settle();
  d.address = path();
  await back();
  d.then = path();
  check(
    "P2-7. Back closes Edit links on Connect (then Back goes to the feed); after Cancel or Save, Back goes to the feed; Back closes Edit profile on your profile; Back from a Stack opened in Saved returns to Saved; switching tabs adds no Back steps",
    a.closed && a.at === "/profile?tab=connect" && a.connect && a.then === "/" &&
      b.cancel === "/" && b.savedShows && b.savedAt === "/profile?tab=connect" && b.save === "/" &&
      c.closed && c.at === "/profile" &&
      d.at === "/profile?tab=saved" && d.saved && d.address === "/profile?tab=reposts" && d.then === "/",
    JSON.stringify({ a, b, c, d }),
  );
}

// P2-6: keyboard.
{
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  await tab("Stacks").focus();
  for (let i = 0; i < 5 && (await page.evaluate(() => document.activeElement?.textContent)) !== "Connect"; i++) await page.keyboard.press("Tab");
  const reached = (await page.evaluate(() => document.activeElement?.textContent)) === "Connect";
  await page.keyboard.press("Enter");
  await settle();
  const selected = (await tab("Connect").getAttribute("aria-selected")) === "true" && (await inView("Connect"));
  const labels = (await left().count()) + (await right().count()) >= 1;
  check("P2-6. Tab reaches Connect, Enter selects it and brings it into view; the arrows have labels", reached && selected && labels, JSON.stringify({ reached, selected, labels }));
}

// P2-5: widths.
{
  const out = {};
  for (const w of [320, 390, 430, 1280]) {
    await page.setViewportSize({ width: w, height: w === 1280 ? 800 : 844 });
    await page.goto(APP + "/profile");
    await tabs().waitFor();
    await settle();
    out[w] = await page.evaluate(() => ({ sideways: document.scrollingElement.scrollWidth > innerWidth }));
    out[w].arrows = (await left().count()) + (await right().count());
    out[w].fits = await tabs().evaluate((el) => el.scrollWidth <= el.clientWidth);
    await shot(page, `p2-5-${w}`);
  }
  check(
    "P2-5. At 320, 390, 430 and 1280 px nothing scrolls sideways outside the bar; the bar overflows to a › at each (the app is one 440 px column on a desktop too, so Q12's no-arrow desktop waits for its design pass)",
    Object.values(out).every((o) => !o.sideways && o.arrows === 1 && !o.fits),
    JSON.stringify(out),
  );
}

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
