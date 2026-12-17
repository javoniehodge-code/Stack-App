// Profile v2, P2 + P3, P3b, P1c, P4a, P5b, P8 (Drafts ▾) and P12 (docs/profile-v2-plan.md): the header theme and counts switch (H-, C-), the tiles (T-), the menus and search (M-, S-), your profile's six tabs in a
// sideways-scrolling pill bar, Back (P2-7), (Stacks, Buckets (its tiles; buckets-page.e2e.mjs has the rest), Saved, Reposts, Drafts, Connect), its ‹ › arrows, Reduce
// Motion, the Connect tab, the Edit links sheet (P3b, EL-1 to EL-15), and a visitor's Connect tab (P9).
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
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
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
// Until the tab row has stopped moving (a smooth slide can outlast a fixed wait on a busy machine): its scroll
// position the same for 3 readings in a row, 100 ms apart, within 4 s.
const settleScroll = async (pg = page) => {
  await pg.waitForTimeout(150);
  let last = null, same = 0;
  for (let i = 0; i < 40 && same < 3; i++) {
    const now = await tabs(pg).evaluate((el) => el.scrollLeft);
    same = now === last ? same + 1 : 0;
    last = now;
    await pg.waitForTimeout(100);
  }
};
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
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${uid}', 'Pub one ${RUN}', '[{"label":null,"lines":[${line}]}]', 'published', 'public', 1, '🍜', '#f6c45d')`,
  false,
);
psql(`insert into public.saves (user_id, stack_id) select '${uid}', id from public.stacks where author_id = '${uid}'`, false);
psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"Draft one ${RUN}","sections":[{"label":"","lines":[${line}]}]}', 'build')`, false);
psql(
  `update public.profiles set links = '[{"type":"website","heading":"Website","url":"example.com/me"}]', socials = '{"instagram":"tacoqueen","email":"me@example.com"}' where id = '${uid}'`,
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
  await settleScroll();
  const after = { at: await scrollLeft(), l: await left().isVisible(), gap: (await gaps()).end };
  await shot(page, "p2-2-slid");
  await left().click();
  await settleScroll();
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
  await settleScroll();
  const shown = (await inView("Connect")) && (await tab("Connect").getAttribute("aria-selected")) === "true" && (await gaps()).end === 0;
  const leftHidden = !(await inView("Stacks"));
  await tab("Stacks").click({ force: true }); // under the ‹ zone's fade, as a finger would tap through the label
  await settleScroll();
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
    ["Buckets", "New bucket"],
    ["Saved", `Pub one ${RUN}`],
    ["Reposts", "No reposts yet"],
    ["Drafts", `Draft one ${RUN}`],
    ["Connect", "Edit links"],
  ]) {
    // Only when switching: tapping the selected Stacks tab opens Stacks ▾ (P5b).
    if ((await tab(name).getAttribute("aria-selected")) !== "true") await tab(name).click();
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
    "P2-4. Each tab shows its content (Buckets: the New bucket tile); ?tab=buckets and ?tab=connect open those tabs, in view; the bottom navigation doesn't move",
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
    want.every(([t, h, tg], i) => new RegExp(`(^| )${t} `).test(rows[i].text) && rows[i].href === h && rows[i].target === tg && rows[i].text.endsWith("↗") && rows[i].h >= 60 && (tg ? /noopener/.test(rows[i].rel) : true));
  const subs = rows.map((r) => r.text);
  await page.getByRole("button", { name: "Edit links" }).click();
  const sheet = await page.getByRole("dialog", { name: "Edit links" }).isVisible();
  check(
    "P3-1. Connect lists Instagram, email, then the website (name, handle or address, ↗; 60 px rows); web links open in a new tab with noopener, email with mailto; Edit links opens the Edit links sheet; no Message button",
    okRows && subs[0].includes("@tacoqueen") && subs[1].includes("me@example.com") && sheet && message === 0,
    JSON.stringify({ rows, sheet, message }),
  );

  // P3-3: a link added in Edit links shows straight away.
  await page.getByLabel("TikTok username").fill("@tacotok");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Edit links" }).waitFor({ state: "detached" });
  await settle();
  const tiktok = await page.locator('main a[href="https://tiktok.com/@tacotok"]').isVisible();
  check("P3-3. A TikTok handle added in Edit links shows in Connect straight away", tiktok);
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

// Someone else's profile (P9): the tabs are Stacks and Connect; Connect lists A's links; no Buckets.
{
  await pageB.goto(APP + `/u/${handle}`);
  const connect = pageB.getByRole("tab", { name: "Connect" });
  await connect.waitFor();
  await connect.click();
  await settle(pageB);
  const listed = await pageB.getByText("tacoqueen").first().isVisible();
  const names = await pageB.getByRole("tab").allInnerTexts();
  const buckets = await pageB.getByText("Buckets").count();
  check("V. A visitor's view of A has the tabs Stacks and Connect; Connect lists A's links; no Buckets", listed && JSON.stringify(names) === '["Stacks","Connect"]' && buckets === 0, JSON.stringify({ listed, names, buckets }));
}

// P3b: the Edit links sheet (EL-1 to EL-15; the Dec 1 handoff's acceptance checks are EL-1 to EL-8), as B.
{
  const pg = pageB;
  const sheetB = () => pg.getByRole("dialog", { name: "Edit links" });
  const open = async () => {
    await pg.getByRole("button", { name: "Edit links" }).click();
    await sheetB().waitFor();
    await settle(pg);
  };
  const addField = () => sheetB().getByLabel("Link address");
  const typeSelect = () => sheetB().getByLabel("Link type");
  const free = () => typeSelect().locator("option").evaluateAll((os) => os.map((o) => o.value));
  const addBtn = () => sheetB().getByRole("button", { name: "＋ Add" });
  const linksOf = () => sql(`select links::text from public.profiles where id = '${uidB}'`);
  const socialsOf = () => sql(`select socials::text from public.profiles where id = '${uidB}'`);
  const connect = () =>
    pg.locator("main a[href]").evaluateAll((as) => as.filter((a) => a.closest("[class*=card]")).map((a) => a.innerText.replace(/\s+/g, " ").replace(" ↗", "").trim().replace(/^[^\p{L}@]+/u, "")));
  await pg.goto(APP + "/profile?tab=connect");
  await tabs(pg).waitFor();
  await open();

  // EL-1: one LINKS card, in order, like Connect's card.
  const order = await sheetB().locator("input[aria-label$=' username'], input[aria-label='Contact email']").evaluateAll((is) => is.map((i) => i.getAttribute("aria-label")));
  const head = await sheetB().evaluate((el) => [...el.querySelectorAll("button, span")].slice(0, 3).map((x) => x.textContent.trim()));
  const card = await sheetB().locator("[class*=card]").first().evaluate((el) => { const c = getComputedStyle(el); return c.borderTopWidth + " " + c.borderTopLeftRadius + " " + (c.boxShadow !== "none"); });
  await shot(pg, "el-1-open");
  check(
    "EL-1. Edit links: Cancel · Edit links · Save, one LINKS card (2 px border, 20 px radius, shadow) in the order Instagram, TikTok, X, YouTube, Facebook, Email",
    order.join(",") === "Instagram username,TikTok username,X username,YouTube username,Facebook username,Contact email" && head.join("|") === "Cancel|Edit links|Save" && card === "2px 20px true",
    JSON.stringify({ order, head, card }),
  );

  // EL-2: a pasted profile link becomes the handle when the field loses focus.
  await sheetB().getByLabel("X username").fill("https://x.com/you_stacks");
  await pg.keyboard.press("Tab");
  const handleNow = await sheetB().getByLabel("X username").inputValue();
  check("EL-2. Pasting https://x.com/you_stacks into X and leaving the field shows @you_stacks", handleNow === "you_stacks", handleNow);

  // EL-3: typing guesses the type; Add appends the row, clears the field and removes the type from the dropdown.
  const startType = await typeSelect().inputValue();
  await addField().fill("you.substack.com");
  const guessed = await typeSelect().inputValue();
  await shot(pg, "el-3-guess");
  await addBtn().click();
  const row3 = await sheetB().getByLabel("Newsletter heading").inputValue().catch(() => null);
  const cleared = await addField().inputValue();
  const free3 = await free();
  check(
    "EL-3. The type starts as Website; typing you.substack.com switches it to Newsletter; ＋ Add adds a Newsletter row, clears the field and Newsletter leaves the dropdown",
    startType === "website" && guessed === "newsletter" && row3 === "Newsletter" && cleared === "" && !free3.includes("newsletter") && free3.length === 5,
    JSON.stringify({ startType, guessed, row3, cleared, free3 }),
  );

  // EL-4: pick Shop, paste, Enter.
  await typeSelect().selectOption("shop");
  await addField().fill("etsy.com/shop/you");
  await addField().press("Enter");
  const shop = await sheetB().getByLabel("Shop address").inputValue().catch(() => null);
  check("EL-4. Picking Shop, pasting etsy.com/shop/you and pressing Enter adds a Shop row", shop === "etsy.com/shop/you", String(shop));

  // EL-9: a bad address shows a message and adds nothing.
  await addField().fill("not a link");
  const readyBad = await addBtn().getAttribute("aria-disabled");
  await addBtn().click({ force: true }); // faded (aria-disabled) but still tappable, to explain why
  const msg = await sheetB().getByText("Paste a web address, like yoursite.com").isVisible();
  const rowsNow = await sheetB().locator("input[aria-label$=' heading']").count();
  await addField().fill("");
  check("EL-9. A bad address leaves ＋ Add faded; tapping it shows Paste a web address, like yoursite.com and adds nothing", readyBad === "true" && msg && rowsNow === 2, JSON.stringify({ readyBad, msg, rowsNow }));

  // EL-5: add Website, rename Newsletter, clear Website, Save.
  await typeSelect().selectOption("website");
  await addField().fill("you.com");
  await addBtn().click();
  await sheetB().getByLabel("Newsletter heading").fill("The Sunday Stack");
  await sheetB().getByLabel("Website address").fill("");
  await shot(pg, "el-5-before-save");
  await sheetB().getByRole("button", { name: "Save" }).click();
  await sheetB().waitFor({ state: "detached" });
  const toasted = await pg.getByText("Links updated").isVisible();
  await settle(pg);
  const shown5 = await connect();
  const saved5 = linksOf();
  await shot(pg, "el-5-connect");
  check(
    "EL-5. Renaming Newsletter to The Sunday Stack and clearing Website, Save: Links updated; Connect shows X, The Sunday Stack and Shop, no Website",
    toasted && JSON.stringify(shown5) === JSON.stringify(["X @you_stacks", "The Sunday Stack you.substack.com", "Shop etsy.com/shop/you"]) &&
      saved5 === '[{"url": "you.substack.com", "type": "newsletter", "heading": "The Sunday Stack"}, {"url": "etsy.com/shop/you", "type": "shop", "heading": "Shop"}]' &&
      socialsOf() === '{"x": "you_stacks"}',
    JSON.stringify({ toasted, shown5, saved5, socials: socialsOf() }),
  );

  // EL-6: a bad email: inline error and the toast; nothing saved.
  await open();
  await sheetB().getByLabel("Contact email").fill("not-an-email");
  await sheetB().getByRole("button", { name: "Save" }).click();
  const inline = await sheetB().getByText("Enter an email like you@example.com").isVisible();
  // On top of the sheet, not just present.
  const toast6 = await pg.getByText("Check the highlighted links").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).catch(() => false);
  const still = await sheetB().isVisible();
  await shot(pg, "el-6-email");
  check("EL-6. not-an-email: an inline error and Check the highlighted links; the sheet stays and nothing is saved", inline && toast6 && still && socialsOf() === '{"x": "you_stacks"}', JSON.stringify({ inline, toast6, still }));

  // EL-8: Cancel after edits, and Back after edits, change nothing.
  await sheetB().getByLabel("Newsletter heading").fill("Changed");
  await sheetB().getByRole("button", { name: "Cancel" }).click();
  await sheetB().waitFor({ state: "detached" });
  await settle(pg);
  const afterCancel = await connect();
  await open();
  await sheetB().getByLabel("Shop address").fill("");
  await pg.goBack({ waitUntil: "commit" });
  await settle(pg);
  const closedByBack = !(await sheetB().isVisible().catch(() => false));
  const at = new URL(pg.url()).pathname + new URL(pg.url()).search;
  const afterBack = await connect();
  check(
    "EL-8. Cancel after edits leaves Connect unchanged; so does Back, which closes the sheet and stays on Connect",
    JSON.stringify(afterCancel) === JSON.stringify(shown5) && closedByBack && at === "/profile?tab=connect" && JSON.stringify(afterBack) === JSON.stringify(shown5) && linksOf() === saved5,
    JSON.stringify({ afterCancel, closedByBack, at, afterBack }),
  );

  // EL-7: all six types: the add box gives way to the note.
  await open();
  for (const [type, url] of [["website", "you.com"], ["bookings", "calendly.com/you"], ["podcast", "open.spotify.com/show/you"], ["portfolio", "behance.net/you"]]) {
    await typeSelect().selectOption(type);
    await addField().fill(url);
    await addBtn().click();
  }
  const allUsed = await sheetB().getByText("You've added one of each link type.").isVisible();
  const boxGone = (await typeSelect().count()) === 0;
  await shot(pg, "el-7-all");
  await sheetB().getByRole("button", { name: "Cancel" }).click();
  await sheetB().waitFor({ state: "detached" });
  check("EL-7. With all six types added, the add box is replaced by You've added one of each link type.", allUsed && boxGone, JSON.stringify({ allUsed, boxGone }));

  // EL-11: a visitor's Connect tab (P9) shows the custom headings.
  await page.goto(APP + `/u/${handleB}`);
  await page.getByRole("tab", { name: "Connect" }).click();
  await page.waitForTimeout(400);
  const visitor = (await page.locator("main a[target=_blank]").allInnerTexts()).join("\n");
  check("EL-11. A visitor's Connect tab lists X, The Sunday Stack and Shop", /X[\s\S]*The Sunday Stack[\s\S]*Shop/.test(visitor) && !/Website/.test(visitor), JSON.stringify(visitor));

  // EL-12 (review fix): handles come from the path, never the query or fragment; links without a handle are kept.
  await pg.goto(APP + "/profile?tab=connect");
  await tabs(pg).waitFor();
  await open();
  const pasted = {};
  for (const [label, v] of [
    ["Instagram username", "https://www.instagram.com/you.stacks/?igsh=abc123"],
    ["TikTok username", "https://www.tiktok.com/@you/video/123?lang=en"],
    ["YouTube username", "youtube.com/@you/videos#top"],
    ["Facebook username", "https://facebook.com/profile.php?id=42"],
  ]) {
    await sheetB().getByLabel(label).fill(v);
    await pg.keyboard.press("Tab");
    pasted[label.split(" ")[0]] = await sheetB().getByLabel(label).inputValue();
  }
  check(
    "EL-12. Pasted profile links keep only the handle from the path (no ?igsh=, ?lang=, #top); a Facebook profile.php?id= link is kept whole",
    JSON.stringify(pasted) === JSON.stringify({ Instagram: "you.stacks", TikTok: "you", YouTube: "you", Facebook: "https://facebook.com/profile.php?id=42" }),
    JSON.stringify(pasted),
  );

  // EL-13 (review fix): custom links keep their destination: query, fragment and an explicit http://.
  await typeSelect().selectOption("website");
  await addField().fill("https://you.com/page/?ref=stack#top");
  await addBtn().click();
  await typeSelect().selectOption("bookings");
  await addField().fill("http://calendly.com/you/");
  await addBtn().click();
  await sheetB().getByRole("button", { name: "Save" }).click();
  await sheetB().waitFor({ state: "detached" });
  await settle(pg);
  const stored = sql(`select string_agg(l ->> 'url', ' ' order by o) from public.profiles, jsonb_array_elements(links) with ordinality as x(l, o) where id = '${uidB}'`);
  const hrefs = await pg.locator("main a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")).filter((h) => /you\.com|calendly|facebook/.test(h)));
  check(
    "EL-13. Saved custom links keep their query, fragment and explicit http:// (stored and linked), and the kept Facebook link opens as typed",
    stored === "you.substack.com etsy.com/shop/you you.com/page/?ref=stack#top http://calendly.com/you" &&
      JSON.stringify(hrefs) === JSON.stringify(["https://facebook.com/profile.php?id=42", "https://you.com/page/?ref=stack#top", "http://calendly.com/you"]),
    JSON.stringify({ stored, hrefs }),
  );

  // EL-14 (review fix): focus starts in the sheet, Tab and Shift+Tab stay inside, and it returns to Edit links.
  await pg.getByRole("button", { name: "Edit links" }).focus();
  await pg.keyboard.press("Enter");
  await sheetB().waitFor();
  await settle(pg);
  const inSheet = () => pg.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
  const focusName = () => pg.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim());
  const first = await focusName();
  await pg.keyboard.press("Shift+Tab");
  const wrapped = await focusName();
  const backInside = await inSheet();
  await pg.keyboard.press("Tab");
  const toFirst = await focusName();
  let stayed = true;
  for (let i = 0; i < 40; i++) {
    await pg.keyboard.press("Tab");
    if (!(await inSheet())) stayed = false;
  }
  await pg.keyboard.press("Escape");
  await sheetB().waitFor({ state: "detached" });
  await settle(pg);
  const returned = await focusName();
  check(
    "EL-14. Edit links opens with focus on Cancel; Shift+Tab wraps to the last control and Tab back to Cancel; 40 Tabs stay inside; Escape returns focus to Edit links",
    first === "Cancel" && wrapped === "＋ Add" && backInside && toFirst === "Cancel" && stayed && returned === "Edit links",
    JSON.stringify({ first, wrapped, backInside, toFirst, stayed, returned }),
  );

  // EL-15 (review fix): a save that finishes after the sheet has gone and you've logged out changes nothing: you stay
  // logged out, with no "Links updated" and no extra navigation.
  let release;
  const held = new Promise((r) => (release = r));
  let caught = false;
  await pg.route("**/rest/v1/profiles*", async (route) => {
    if (route.request().method() === "PATCH" && !caught) {
      caught = true;
      await held;
    }
    await route.continue().catch(() => {});
  });
  await open();
  await sheetB().getByLabel("X username").fill("later");
  await sheetB().getByRole("button", { name: "Save" }).click();
  await pg.waitForTimeout(300);
  await pg.goBack({ waitUntil: "commit" }); // the sheet goes away while the save is held
  await settle(pg);
  const goneWhileHeld = !(await sheetB().isVisible().catch(() => false));
  await pg.getByRole("button", { name: "Profile menu" }).click();
  await pg.getByRole("button", { name: "Log out" }).click();
  await pg.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
  await settle(pg);
  const before = pg.url();
  release();
  // Watch for the stale completion's toast while it lands (a toast only stays a couple of seconds).
  const toast15 = await pg.getByText("Links updated").waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await settle(pg);
  const after = pg.url();
  // Still signed out on this page, without reloading: Create asks you to sign in instead of opening the editor.
  await pg.getByRole("link", { name: "Create a stack" }).click();
  const signedOut = await pg.getByText("Sign in or create an account to start a stack.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await pg.unroute("**/rest/v1/profiles*");
  check(
    "EL-15. A save held until after the sheet closed and you logged out: you stay logged out, no Links updated, and the page doesn't move",
    caught && goneWhileHeld && !toast15 && before === after && signedOut,
    JSON.stringify({ caught, goneWhileHeld, toast15, before, after, signedOut }),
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
  await page.getByLabel("X username").fill("@tacox");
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

// P1c: the header theme (H-1 to H-3) and the counts switch (C-1 to C-3), as A.
{
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const style = (sel) =>
    page.locator(sel).first().evaluate((el) => {
      const c = getComputedStyle(el);
      return { font: c.fontFamily.toLowerCase().includes("outfit"), size: c.fontSize, weight: c.fontWeight, color: c.color, bg: c.backgroundColor, border: c.borderBottomWidth, w: Math.round(el.getBoundingClientRect().width), shadow: c.boxShadow, ring: c.borderTopWidth };
    });
  const light = (c) => { const m = c.match(/^oklch\(([\d.]+)/); if (m) return +m[1] * (m[1] > 1 ? 0.01 : 1); const l = c.match(/^lab\(([\d.]+)/); if (l) return +l[1] / 100; const r = c.match(/\d+/g).map(Number); return (r[0] + r[1] + r[2]) / 765; };
  const bar = await style("main > header");
  const word = await style("[class*=wordmark]");
  const dot = await style("[class*=wordmarkDot]");
  const avatar = await style("[class*=heroAvatar]");
  const name = await style("h1");
  const handleEl = await style("[class*=heroHandle]");
  await shot(page, "p1c-header-off");
  check(
    "H-1. The top bar is cream with a 2 px ink rule; stack. is Outfit 19/800 with a pink dot",
    light(bar.bg) > 0.9 && bar.border === "2px" && word.font && word.size === "19px" && word.weight === "800" && /lab\(|oklch\(|rgb\(/.test(dot.color) && dot.color !== word.color,
    JSON.stringify({ bar, word, dot: dot.color }),
  );
  // H-4: the page is the design's cream throughout: behind the header, the tabs and the empty space below the content.
  const pageBg = await page.evaluate(() => {
    const at = (x, y) => {
      let el = document.elementFromPoint(x, y);
      while (el && getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)") el = el.parentElement;
      return el ? getComputedStyle(el).backgroundColor : "none";
    };
    return { hero: at(370, 100), tabsRow: at(5, 178), empty: at(195, 700), bar: getComputedStyle(document.querySelector("main > header")).backgroundColor };
  });
  check(
    "H-4. The page background is the design's cream everywhere (behind the header, the tab row and the empty space), the same as the top bar",
    pageBg.hero === pageBg.bar && pageBg.tabsRow === pageBg.bar && pageBg.empty === pageBg.bar,
    JSON.stringify(pageBg),
  );
  check(
    "H-2. The avatar is a 64 px ink circle with a cream initial, a 3 px cream border, the ring and offset shadow; the name is Outfit 18/800 and the handle 12.5 px",
    avatar.w === 64 && light(avatar.bg) < 0.3 && light(avatar.color) > 0.9 && avatar.ring === "3px" && /,/.test(avatar.shadow) && avatar.font && name.font && name.size === "18px" && name.weight === "800" && handleEl.size === "12.5px",
    JSON.stringify({ avatar, name, handle: handleEl.size }),
  );

  // C-1: the switch is in the ⋯ menu, off for a new account; Edit profile has none.
  const menu = () => page.getByRole("dialog", { name: "Profile menu" });
  const sw = () => menu().getByRole("switch", { name: "Show stack and follower counts" });
  const countsShown = async (pg) => /\d+\s*Stacks?\b/.test(await pg.locator("main").first().innerText()) || (await pg.getByText("Followers").count()) > 0;
  await page.getByRole("button", { name: "Profile menu" }).click();
  await menu().waitFor();
  const order = await menu().getByRole("switch").evaluateAll((ss) => ss.map((x) => x.textContent.trim()));
  const off = (await sw().getAttribute("aria-checked")) === "false";
  await menu().getByRole("button", { name: /Edit profile/ }).click();
  await page.getByLabel("Name", { exact: true }).waitFor();
  const inEdit = await page.getByRole("dialog").getByRole("switch").count();
  await page.getByRole("button", { name: "Cancel" }).click();
  await settle();
  check(
    "C-1. The ⋯ menu's Privacy group has Show stack and follower counts (off for a new account) and no remix switch (retired Dec 5); Edit profile has no counts switch",
    JSON.stringify(order) === JSON.stringify(["🔢Show stack and follower counts"]) && off && inEdit === 0,
    JSON.stringify({ order, off, inEdit }),
  );

  // C-2: off hides all three from the owner and a visitor; on shows them on both, kept after a refresh.
  const ctxV = await browser.newContext(phone);
  const visitor = await ctxV.newPage();
  const visit = async () => {
    await visitor.goto(APP + `/${handle}`);
    await visitor.getByRole("heading", { level: 1 }).waitFor();
  };
  await visit();
  const vAvatar = await visitor.locator("[class*=heroAvatar]").first().evaluate((el) => { const c = getComputedStyle(el); return { w: Math.round(el.getBoundingClientRect().width), ring: c.borderTopWidth, shadow: c.boxShadow.includes(",") }; });
  const vBar = await visitor.locator("main > header").first().evaluate((el) => getComputedStyle(el).borderBottomWidth);
  check("H-3. Someone else's profile has the same top bar (2 px ink rule) and avatar (64 px, ring and offset shadow)", vAvatar.w === 64 && vAvatar.ring === "3px" && vAvatar.shadow && vBar === "2px", JSON.stringify({ vAvatar, vBar }));
  const offOwner = await countsShown(page), offVisitor = await countsShown(visitor);
  await shot(visitor, "p1c-visitor-off");
  await page.getByRole("button", { name: "Profile menu" }).click();
  await menu().waitFor();
  await sw().click();
  await settle();
  const saved = sql(`select show_follow_counts from public.profiles where id = '${uid}'`);
  await page.keyboard.press("Escape");
  await page.reload();
  await tabs().waitFor();
  await settle();
  const text = await page.locator("main").first().innerText();
  const onOwner = /1\s*Stack\b/.test(text) && /0\s*Followers/.test(text) && /0\s*Following/.test(text);
  await shot(page, "p1c-header-on");
  await visit();
  const onVisitor = /1\s*Stack\b/.test(await visitor.locator("main").first().innerText());
  await visitor.getByRole("link", { name: /Followers/ }).click();
  const list = await visitor.waitForURL(/\/followers/, { timeout: 10000 }).then(() => true).catch(() => false);
  await ctxV.close();
  check(
    "C-2. Off: no Stacks, Followers or Following for the owner or a visitor. On (saved, kept after a refresh): all three for both, and Followers opens the list",
    !offOwner && !offVisitor && saved === "t" && onOwner && onVisitor && list,
    JSON.stringify({ offOwner, offVisitor, saved, onOwner, onVisitor, list }),
  );

  // C-3: a failed save puts the switch back and says so inside the menu.
  await page.route("**/rest/v1/profiles*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Profile menu" }).click();
  await menu().waitFor();
  await sw().click();
  await settle();
  const back = (await sw().getAttribute("aria-checked")) === "true";
  const said = await menu().getByText("Couldn't save. Try again.").isVisible();
  await page.unroute("**/rest/v1/profiles*");
  await page.keyboard.press("Escape");
  check("C-3. A failed save puts the switch back (still on) and says Couldn't save. Try again. inside the menu", back && said && sql(`select show_follow_counts from public.profiles where id = '${uid}'`) === "t", JSON.stringify({ back, said }));
  // Back to the default for the checks after this.
  psql(`update public.profiles set show_follow_counts = false where id = '${uid}'`, false);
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

// P4a: profile tiles (T-1 to T-5), as A.
{
  await page.setViewportSize({ width: 390, height: 844 });
  const lineOf = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
  const addStack = (author, title, vis, lines, extra = "") =>
    psql(
      `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color${extra ? ", published_at" : ""}) values ('${author}', '${title}', '[{"label":null,"lines":[${lines.map(lineOf).join(",")}]}]', 'published', '${vis}', ${lines.length}, '🍜', '#f6c45d'${extra})`,
      false,
    );
  const tileOf = (title) => page.locator("[class*=gridCard]", { hasText: title }).first();
  const metaOf = async (title) => (await tileOf(title).locator("[class*=gridMeta]").innerText().catch(() => "")).trim();

  // T-4 (genuine empty) before A has any reposts.
  await page.goto(APP + "/profile?tab=reposts");
  await tabs().waitFor();
  const emptyReposts = await page.getByText("No reposts yet").isVisible();

  addStack(uid, `Secret ${RUN}`, "private", ["Hidden"]);
  addStack(uid, `Link only ${RUN}`, "unlisted", ["Shared"]);
  addStack(uid, `Long title that keeps wrapping past two lines here ${RUN}`, "public", ["A link https://example.com/a/really/long/path/overflowing", "Two", "Three", "Four"]);
  addStack(uidB, `B pick ${RUN}`, "public", ["Uno", "Dos"]);
  const bId = sql(`select id from public.stacks where title = 'B pick ${RUN}'`);
  psql(`insert into public.saves (user_id, stack_id) values ('${uid}', '${bId}')`, false);
  psql(`insert into public.reposts (user_id, stack_id, note) values ('${uid}', '${bId}', 'My repost note ${RUN}')`, false);
  const themed = crypto.randomUUID(), untitled = crypto.randomUUID();
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${themed}', '${uid}', '{"v":1,"title":"Gift ideas ${RUN}","theme":{"emoji":"🎁","color":"oklch(86% 0.1 340)"},"sections":[{"label":"","lines":[${lineOf("Leatherman")}]}]}', 'build'), ('${untitled}', '${uid}', '{"v":1,"title":"","sections":[{"label":"","lines":[]}]}', 'build')`, false);
  const pubDate = sql(`select to_char(published_at at time zone 'UTC', 'Mon FMDD') from public.stacks where title = 'Pub one ${RUN}'`);

  // T-1: the tile's shape, on Stacks.
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const shape = await tileOf(`Pub one ${RUN}`).evaluate((el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el), band = el.querySelector("[class*=gridStrip]").getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), radius: c.borderTopLeftRadius, border: c.borderTopWidth, shadow: c.boxShadow !== "none", band: Math.round(band.height) };
  });
  const cols = await page.locator("[class*=gridCard]").evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().left)))]);
  const gap = cols.length === 2 ? Math.abs(cols[1] - cols[0]) - shape.w : null;
  const num = await tileOf(`Pub one ${RUN}`).locator("[class*=gridNum]").first().evaluate((el) => getComputedStyle(el).color);
  await shot(page, "p4a-stacks");
  check(
    "T-1. Tiles are square (radius 20, 2 px border, shadow, a 46 px band), two per row 14 px apart, with pink line numbers",
    Math.abs(shape.w - shape.h) <= 1 && shape.radius === "20px" && shape.border === "2px" && shape.shadow && shape.band === 46 && cols.length === 2 && gap === 14 && num !== "rgb(0, 0, 0)",
    JSON.stringify({ shape, cols, gap, num }),
  );

  // T-2: the meta and badges on each tab.
  const pink = async (title) => (await tileOf(title).locator("[class*=gridMeta]").getAttribute("data-pink")) !== null;
  const m = { pub: await metaOf(`Pub one ${RUN}`) };
  m.pinkPub = await pink(`Pub one ${RUN}`);
  // Private and Invite Only Stacks are in Stacks ▾ › Private & Invite Only (P5b).
  await tab("Stacks").click();
  await page.getByRole("menuitemradio", { name: /Private & Invite Only/ }).click();
  await settle();
  m.priv = await metaOf(`Secret ${RUN}`);
  m.link = await metaOf(`Link only ${RUN}`);
  m.pinkPriv = await pink(`Secret ${RUN}`);
  await tab("Saved").click();
  await settle();
  m.saved = await metaOf(`B pick ${RUN}`);
  const bookmark = tileOf(`B pick ${RUN}`).getByRole("button", { name: `Unsave B pick ${RUN}` });
  m.bookmark = await bookmark.isVisible();
  await bookmark.click();
  m.toast = await page.getByText("Removed from Saved").waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await settle();
  m.unsaved = sql(`select count(*) from public.saves where user_id = '${uid}' and stack_id = '${bId}'`) === "0" && new URL(page.url()).pathname === "/profile";
  // P12: the tile goes (it used to fade, with Save to undo).
  m.gone = (await tileOf(`B pick ${RUN}`).count()) === 0;
  psql(`insert into public.saves (user_id, stack_id) values ('${uid}', '${bId}')`, false);
  await page.reload();
  await tabs().waitFor();
  await settle();
  await shot(page, "p4a-saved");
  await tab("Reposts").click();
  await settle();
  m.repost = await metaOf(`B pick ${RUN}`);
  m.noNote = !(await page.getByText(`My repost note ${RUN}`).isVisible().catch(() => false)) && sql(`select note from public.reposts where user_id = '${uid}' and stack_id = '${bId}'`) === `My repost note ${RUN}`;
  await shot(page, "p4a-reposts");
  await tab("Drafts").click();
  await settle();
  m.draftMeta = await metaOf(`Gift ideas ${RUN}`);
  m.draftBadge = (await tileOf(`Gift ideas ${RUN}`).locator("[data-kind]").innerText()).trim();
  m.draftBand = await tileOf(`Gift ideas ${RUN}`).locator("[class*=gridStrip]").evaluate((el) => el.textContent.includes("🎁"));
  m.untitled = (await tileOf("Untitled Stack").locator("[class*=gridEmpty]").innerText().catch(() => "")).trim();
  await shot(page, "p4a-drafts");
  check(
    "T-2. Meta: the first-published date on Public Stacks, 🔒 Private and 🔗 Invite Only in pink, @handle on Saved and Reposts, Edited … on drafts; Saved's bookmark unsaves without opening, and the tile goes with Removed from Saved; Reposts show no note (kept); drafts show a dashed Draft badge and their theme",
    m.pub === pubDate && m.priv === "🔒 Private" && m.link === "🔗 Invite Only" && m.pinkPriv && !m.pinkPub &&
      m.saved === `@${handleB}` && m.bookmark && m.unsaved && m.toast && m.gone && m.repost === `@${handleB}` && m.noNote &&
      /^Edited (just now|\d+m ago)$/.test(m.draftMeta) && m.draftBadge === "Draft" && m.draftBand && m.untitled === "No items yet",
    JSON.stringify({ ...m, pubDate }),
  );

  // T-3: opening, and long text staying inside.
  await tileOf(`Gift ideas ${RUN}`).click();
  const toDraft = await page.waitForURL(new RegExp(`/drafts/${themed}`), { timeout: 10000 }).then(() => true).catch(() => false);
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  await tileOf(`Pub one ${RUN}`).focus();
  await page.keyboard.press("Enter");
  const byKey = await page.waitForURL((u) => !u.pathname.startsWith("/profile"), { timeout: 10000 }).then(() => true).catch(() => false);
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const long = await tileOf("Long title that keeps wrapping").evaluate((el) => {
    const title = el.querySelector("[class*=gridTitle]"), line = el.querySelector("[class*=lineClip]");
    return { titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)), inside: el.scrollWidth <= el.clientWidth + 1, text: line.textContent, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height };
  });
  check(
    "T-3. A draft tile opens the draft in the editor; Enter on a focused tile opens the Stack; a long title stays at 2 lines and long lines (with a web address) stay inside the square tile",
    toDraft && byKey && long.titleLines <= 2 && long.inside && Math.abs(long.w - long.h) <= 1,
    JSON.stringify({ toDraft, byKey, long }),
  );

  // T-4: a failed read says so (never the empty message); a genuinely empty tab says it's empty.
  let failedRead = false, noEmpty = false;
  try {
    psql("revoke select on public.saves from authenticated", false);
    await page.goto(APP + "/profile?tab=saved");
    await tabs().waitFor();
    failedRead = await page.getByText("Couldn't load your saved stacks.").isVisible();
    noEmpty = !(await page.getByText("Nothing saved yet.").isVisible());
    await shot(page, "p4a-failed");
  } finally {
    psql("grant select on public.saves to authenticated", false);
  }
  await page.getByRole("button", { name: "Try again" }).click();
  const recovered = await tileOf(`B pick ${RUN}`).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  check(
    "T-4. With the saves read failing, Saved says Couldn't load your saved stacks. (not Nothing saved yet.), and Try again loads it once the read works; an empty Reposts says No reposts yet",
    failedRead && noEmpty && recovered && emptyReposts,
    JSON.stringify({ failedRead, noEmpty, recovered, emptyReposts }),
  );

  // T-5: widths: two per row and nothing sideways.
  const widths = {};
  for (const w of [320, 430, 1280]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto(APP + "/profile");
    await tabs().waitFor();
    widths[w] = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll("[class*=gridCard]")];
      // Each title is whole (not cut part-way) and its first preview line shows inside the tile.
      const whole = tiles.every((t) => {
        const title = t.querySelector("[class*=gridTitle]"), line = t.querySelector("[class*=lineClip]"), box = t.getBoundingClientRect();
        const lineIn = !line || line.getBoundingClientRect().bottom <= Math.min(box.bottom, t.querySelector("[class*=gridStats]").getBoundingClientRect().top) + 1;
        // Whole lines (a long title ends in "…" after 2, by design), above the footer.
        const tr = title.getBoundingClientRect(), lines = tr.height / parseFloat(getComputedStyle(title).lineHeight);
        return Math.abs(lines - Math.round(lines)) < 0.1 && tr.bottom <= t.querySelector("[class*=gridStats]").getBoundingClientRect().top && lineIn;
      });
      return { cols: new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().left))).size, sideways: document.scrollingElement.scrollWidth > innerWidth, inside: tiles.every((t) => t.scrollWidth <= t.clientWidth + 1), whole };
    });
    if (w === 320) await shot(page, "p4a-320");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  check("T-5. At 320, 430 and 1280 px: two tiles per row, nothing sideways, text inside every tile, whole titles and the first line showing", Object.values(widths).every((x) => x.cols === 2 && !x.sideways && x.inside && x.whole), JSON.stringify(widths));
}

// P5b, P8's Drafts ▾ and P12: the menus (M-1 to M-4) and search (S-1, S-2), as A.
{
  await page.setViewportSize({ width: 390, height: 844 });
  const lineOf = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
  // Five more Public Stacks (7 in all), all saved by A (7 saved with Pub one and B pick).
  for (const [i, words] of [["1", "Tostones"], ["2", "Mofongo"], ["3", "Churros con chocolate"], ["4", "Arepas"], ["5", "Pupusas"]])
    psql(
      `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${uid}', 'Pad ${i} ${RUN}', '[{"label":null,"lines":[${lineOf(words)}]}]', 'published', 'public', 1, '🍜', '#f6c45d')`,
      false,
    );
  psql(`insert into public.saves (user_id, stack_id) select '${uid}', id from public.stacks where author_id = '${uid}' and title like 'Pad % ${RUN}'`, false);
  const pubId = sql(`select id from public.stacks where title = 'Pub one ${RUN}'`);
  psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${pubId}', 1)`, false);
  const visBefore = sql(`select string_agg(visibility::text, ',' order by id) from public.stacks where author_id = '${uid}'`);
  const tiles = () => page.locator("[class*=gridCard]");
  const rows = () => page.locator("[class*=tileRow][role=link]");
  const titles = async () => (await page.locator("[class*=gridTitle], [class*=tileRowTitle]").allInnerTexts()).map((t) => t.trim());
  const menuBox = () => page.getByRole("menu");
  const search = (name) => page.getByRole("searchbox", { name });

  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();

  // M-1: ▾ on the selected Stacks tab; tapping it opens the menu; tapping it again, outside, Escape and Back close it.
  const m1 = {};
  m1.caret = (await tab("Stacks").locator("svg").count()) === 1 && (await tab("Saved").locator("svg").count()) === 0;
  await tab("Stacks").click();
  m1.open = await menuBox().isVisible();
  m1.expanded = await tab("Stacks").getAttribute("aria-expanded");
  m1.box = await menuBox().evaluate((el) => {
    const c = getComputedStyle(el), r = el.getBoundingClientRect(), bar = document.querySelector("[role=tablist]").getBoundingClientRect();
    return { w: Math.round(r.width), rowH: Math.max(...[...el.querySelectorAll("[role^=menuitem]")].map((x) => Math.round(x.getBoundingClientRect().height))), radius: c.borderTopLeftRadius, border: c.borderTopWidth, shadow: c.boxShadow !== "none", below: r.top >= bar.bottom };
  });
  m1.focus = await page.evaluate(() => document.activeElement?.getAttribute("role"));
  await shot(page, "m-1-stacks-menu");
  await tab("Stacks").click({ force: true });
  m1.closedByTab = !(await menuBox().isVisible());
  await tab("Stacks").click();
  await page.mouse.click(200, 760);
  await settle();
  m1.closedOutside = !(await menuBox().isVisible()) && new URL(page.url()).pathname === "/profile";
  await tab("Stacks").click();
  await page.keyboard.press("Escape");
  m1.closedEscape = !(await menuBox().isVisible());
  await settle();
  await tab("Stacks").click();
  await page.goBack();
  await settle();
  m1.closedBack = !(await menuBox().isVisible()) && new URL(page.url()).pathname === "/profile";
  // Saved isn't a menu tab: tapping it again does nothing.
  await tab("Saved").click();
  await tab("Saved").click();
  m1.savedNoMenu = (await menuBox().count()) === 0;
  await tab("Stacks").click();
  m1.switchNoMenu = (await menuBox().count()) === 0;
  check(
    "M-1. The selected Stacks tab has ▾; tapping it opens a menu at least 250 px wide (one line per row) under the bar (radius 20, 2 px border, shadow; focus on its first row); tapping the tab again, outside, Escape or Back closes it and stays on the profile; Saved has no menu",
    m1.caret && m1.open && m1.expanded === "true" && m1.box.w >= 250 && m1.box.rowH === 44 && m1.box.radius === "20px" && m1.box.border === "2px" && m1.box.shadow && m1.box.below &&
      /menuitem/.test(m1.focus ?? "") && m1.closedByTab && m1.closedOutside && m1.closedEscape && m1.closedBack && m1.savedNoMenu && m1.switchNoMenu,
    JSON.stringify(m1),
  );

  // M-2: the rows and counts.
  await tab("Stacks").click();
  const names = await menuBox().locator("[role^=menuitem]").allInnerTexts();
  const pubRow = menuBox().getByRole("menuitemradio", { name: /Public/ });
  const m2 = {
    names: names.map((t) => t.replace(/\s+/g, " ").trim()),
    pubChecked: await pubRow.getAttribute("aria-checked"),
    db: sql(`select count(*) filter (where visibility = 'public') || ' ' || count(*) filter (where visibility <> 'public') from public.stacks where author_id = '${uid}' and status = 'published'`),
  };
  await page.keyboard.press("Escape");
  check(
    "M-2. Stacks ▾: 🌐 Public (its count, ✓) · 🔒 Private & Invite Only (its count) · Show as list · Select stacks (P7); no Reorder or Manage; counts match the database",
    m2.names.length === 4 && m2.names[0] === `🌐 Public ${m2.db.split(" ")[0]}` && m2.names[1] === `🔒 Private & Invite Only ${m2.db.split(" ")[1]}` && m2.names[2].endsWith("Show as list") &&
      m2.names[3] === "Select stacks" && m2.pubChecked === "true" && !m2.names.some((n) => /Reorder|Manage/.test(n)),
    JSON.stringify(m2),
  );

  // M-3: Private & Invite Only, and back to Public; no visibility changes.
  await settle();
  await tab("Stacks").click();
  await menuBox().getByRole("menuitemradio", { name: /Private & Invite Only/ }).click();
  await settle();
  const m3 = {
    tab: await tabs().getByRole("tab", { selected: true }).innerText(),
    note: await page.getByText("🔒 Only you see this list. Invite Only stacks open for anyone with the link.").isVisible(),
    hidden: (await titles()).sort(),
    noSearch: (await search("Search your stacks").count()) === 0,
    noPin: (await page.locator("[data-kind=pinned]").count()) === 0,
  };
  await shot(page, "m-3-private");
  await tab("🔒 Private").click();
  await menuBox().getByRole("menuitemradio", { name: /Public/ }).click();
  await settle();
  m3.back = (await tabs().getByRole("tab", { selected: true }).innerText()).trim();
  m3.pub = (await titles()).length;
  m3.noNote = !(await page.getByText("Only you see this list").isVisible());
  m3.unchanged = sql(`select string_agg(visibility::text, ',' order by id) from public.stacks where author_id = '${uid}'`) === visBefore;
  check(
    "M-3. Private & Invite Only shows only those Stacks (no search at 2, no pin), names the tab 🔒 Private and shows the note; Public goes back; no Stack's visibility changes",
    m3.tab.trim() === "🔒 Private" && m3.note && JSON.stringify(m3.hidden) === JSON.stringify([`Link only ${RUN}`, `Secret ${RUN}`]) && m3.noSearch && m3.noPin &&
      m3.back === "Stacks" && m3.pub === 7 && m3.noNote && m3.unchanged,
    JSON.stringify(m3),
  );

  // M-4: Show as list / grid, remembered per tab, device and account.
  await tab("Stacks").click();
  await menuBox().getByRole("menuitem", { name: "Show as list" }).click();
  await settle();
  const m4 = {
    rows: await rows().count(),
    tiles: await tiles().count(),
    row: await rows().first().evaluate((el) => {
      const sq = el.firstElementChild.getBoundingClientRect(), t = el.querySelector("[class*=tileRowTitle]");
      return { sq: Math.round(sq.width) + "x" + Math.round(sq.height), title: getComputedStyle(t).fontSize + "/" + getComputedStyle(t).fontWeight, text: el.innerText.replace("⋯", "").replace(/\s+/g, " ").trim() };
    }),
  };
  await shot(page, "m-4-stacks-list");
  await page.reload();
  await tabs().waitFor();
  await settle();
  m4.afterReload = await rows().count();
  await tab("Drafts").click();
  await settle();
  m4.draftsGrid = (await tiles().count()) > 0 && (await rows().count()) === 0;
  await tab("Drafts").click();
  m4.draftItems = (await menuBox().locator("[role^=menuitem]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  await shot(page, "m-4-drafts-menu");
  await menuBox().getByRole("menuitem", { name: "Show as list" }).click();
  await settle();
  m4.draftRows = await rows().count();
  m4.draftRow = (await rows().filter({ hasText: `Gift ideas ${RUN}` }).innerText()).replace("⋯", "").replace(/\s+/g, " ").trim(); // the keyboard ⋯ (P8) is hidden until focused
  await shot(page, "m-4-drafts-list");
  m4.keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("stack:profile-layout:")).sort());
  // Rows open like tiles: Enter on a focused row.
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  await rows().first().focus();
  await page.keyboard.press("Enter");
  m4.enter = await page.waitForURL((u) => !u.pathname.startsWith("/profile"), { timeout: 10000 }).then(() => true).catch(() => false);
  // Back to grid on both, for the rest of the run.
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await tab("Stacks").click();
  await menuBox().getByRole("menuitem", { name: "Show as grid" }).click();
  await settle();
  m4.gridAgain = (await tiles().count()) === 7 && (await rows().count()) === 0;
  await page.evaluate(() => localStorage.clear());
  check(
    "M-4. Show as list shows rows (42 px theme square, title 14.5/600, N lines · date, 📌 Pinned tag), kept after a reload; Drafts keeps its own choice (grid, then list; its menu has Show as list and Select drafts); the choice is stored per account and tab; Enter opens a row; Show as grid goes back",
    m4.rows === 7 && m4.tiles === 0 && m4.row.sq === "42x42" && m4.row.title === "14.5px/600" && /^🍜 Pub one .+ 1 line · \w{3} \d+ 📌 Pinned$/.test(m4.row.text) &&
      m4.afterReload === 7 && m4.draftsGrid && JSON.stringify(m4.draftItems) === JSON.stringify(["Show as list", "Select drafts"]) && m4.draftRows === 3 &&
      /^🎁 Gift ideas .+ 1 line · Edited (just now|\d+m ago) Draft$/.test(m4.draftRow) &&
      JSON.stringify(m4.keys) === JSON.stringify([`stack:profile-layout:${uid}:drafts`, `stack:profile-layout:${uid}:mine`]) && m4.enter && m4.gridAgain,
    JSON.stringify(m4),
  );

  // S-1: search on Stacks from 7: titles and lines, ✕, no match, cleared by switching tabs.
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const s1 = { box: await search("Search your stacks").isVisible() };
  s1.style = await page.locator("label:has(input[type=search])").evaluate((el) => {
    const c = getComputedStyle(el);
    return { h: Math.round(el.getBoundingClientRect().height), radius: c.borderTopLeftRadius, border: c.borderTopWidth };
  });
  await search("Search your stacks").fill("CHURROS");
  await settle();
  s1.byLine = await titles();
  await shot(page, "s-1-search");
  await search("Search your stacks").fill("pad 4");
  await settle();
  s1.byTitle = await titles();
  await search("Search your stacks").fill("zzqx");
  await settle();
  s1.none = await page.getByText("Nothing matches “zzqx”.").isVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  s1.cleared = (await search("Search your stacks").inputValue()) === "" && (await tiles().count()) === 7;
  await search("Search your stacks").fill("pad");
  await tab("Saved").click();
  await tab("Stacks").click();
  await settle();
  s1.reset = (await search("Search your stacks").inputValue()) === "" && (await tiles().count()) === 7;
  // At 6: Pad 5 made Private in the database.
  psql(`update public.stacks set visibility = 'private' where title = 'Pad 5 ${RUN}'`, false);
  await page.reload();
  await tabs().waitFor();
  await settle();
  s1.hiddenAt6 = (await search("Search your stacks").count()) === 0 && (await tiles().count()) === 6;
  psql(`update public.stacks set visibility = 'public' where title = 'Pad 5 ${RUN}'`, false);
  check(
    "S-1. With 7 Public Stacks, Search your stacks (a 40 px pill, 2 px border) matches lines (any case) and titles, says Nothing matches “…”. with no match, ✕ clears, switching tabs clears it; at 6 there's no search",
    s1.box && s1.style.h === 40 && s1.style.radius === "999px" && s1.style.border === "2px" &&
      JSON.stringify(s1.byLine) === JSON.stringify([`Pad 3 ${RUN}`]) && JSON.stringify(s1.byTitle) === JSON.stringify([`Pad 4 ${RUN}`]) && s1.none && s1.cleared && s1.reset && s1.hiddenAt6,
    JSON.stringify(s1),
  );

  // S-2: Saved: search from 7; a failed unsave puts the tile back; unsaving to 6 hides the search.
  await page.goto(APP + "/profile?tab=saved");
  await tabs().waitFor();
  await settle();
  const s2 = { count: await tiles().count(), box: await search("Search saved stacks").isVisible() };
  await search("Search saved stacks").fill("mofongo");
  await settle();
  s2.match = await titles();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.route("**/rest/v1/saves**", (r) => (r.request().method() === "DELETE" ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
  await tiles().filter({ hasText: `Pad 1 ${RUN}` }).getByRole("button", { name: `Unsave Pad 1 ${RUN}` }).click();
  s2.failToast = await page.getByText("Something went wrong. Try again.").waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
  await settle();
  s2.back = (await tiles().filter({ hasText: `Pad 1 ${RUN}` }).count()) === 1 && (await tiles().count()) === 7;
  await page.unroute("**/rest/v1/saves**");
  await tiles().filter({ hasText: `Pad 2 ${RUN}` }).getByRole("button", { name: `Unsave Pad 2 ${RUN}` }).click();
  s2.toast = await page.getByText("Removed from Saved").waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await settle();
  s2.after = { tiles: await tiles().count(), search: await search("Search saved stacks").count() };
  await shot(page, "s-2-unsaved");
  s2.db = sql(`select count(*) from public.saves s join public.stacks t on t.id = s.stack_id where s.user_id = '${uid}' and t.title = 'Pad 2 ${RUN}'`);
  check(
    "S-2. Saved with 7: Search saved stacks finds by line; a failed unsave keeps the tile (with the error toast); an unsave removes the tile with Removed from Saved, and at 6 the search goes",
    s2.count === 7 && s2.box && JSON.stringify(s2.match) === JSON.stringify([`Pad 2 ${RUN}`]) && s2.failToast && s2.back && s2.toast && s2.after.tiles === 6 && s2.after.search === 0 && s2.db === "0",
    JSON.stringify(s2),
  );

  // U-1: the Private list is in the address (?list=private) without a Back step; Back from a Stack opened there and a
  // refresh both come back to it.
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const u1 = { len: await page.evaluate(() => navigation.currentEntry.index) };
  await tab("Stacks").click();
  await menuBox().getByRole("menuitemradio", { name: /Private & Invite Only/ }).click();
  await settle();
  u1.url = new URL(page.url()).search;
  u1.lenAfter = await page.evaluate(() => navigation.currentEntry.index);
  await tiles().filter({ hasText: `Secret ${RUN}` }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/profile"), { timeout: 10000 });
  await page.goBack();
  await tabs().waitFor();
  await settle();
  const privateShown = async () => ({
    url: new URL(page.url()).search,
    tab: (await tabs().getByRole("tab", { selected: true }).innerText()).trim(),
    titles: (await titles()).sort().join("|"),
  });
  u1.back = await privateShown();
  await page.reload();
  await tabs().waitFor();
  await settle();
  u1.reload = await privateShown();
  const want = { url: "?list=private", tab: "🔒 Private", titles: `Link only ${RUN}|Secret ${RUN}` };
  check(
    "U-1. Private & Invite Only sets ?list=private without adding a Back step; Private → Stack → Back and a refresh both show the Private list",
    u1.url === "?list=private" && u1.lenAfter === u1.len && JSON.stringify(u1.back) === JSON.stringify(want) && JSON.stringify(u1.reload) === JSON.stringify(want),
    JSON.stringify(u1),
  );

  // U-2: the search is in the address (?q=) without Back steps; search → Stack → Back and a refresh keep it; switching
  // tabs or lists clears it. The same on Saved.
  // Back to 7 saved (S-2 unsaved Pad 2), so Saved has its search.
  psql(`insert into public.saves (user_id, stack_id) select '${uid}', id from public.stacks where title = 'Pad 2 ${RUN}'`, false);
  await page.goto(APP + "/profile");
  await tabs().waitFor();
  await settle();
  const u2 = { len: await page.evaluate(() => navigation.currentEntry.index) };
  await search("Search your stacks").fill("pad 4");
  await settle();
  u2.url = new URL(page.url()).search;
  u2.lenAfter = await page.evaluate(() => navigation.currentEntry.index);
  await tiles().filter({ hasText: `Pad 4 ${RUN}` }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/profile"), { timeout: 10000 });
  await page.goBack();
  await tabs().waitFor();
  await settle();
  const searched = async (name) => ({ value: await search(name).inputValue(), titles: (await titles()).join("|") });
  u2.back = await searched("Search your stacks");
  await page.reload();
  await tabs().waitFor();
  await settle();
  u2.reload = await searched("Search your stacks");
  await tab("Saved").click();
  await settle();
  u2.tabClears = { url: new URL(page.url()).search, value: await search("Search saved stacks").inputValue() };
  await search("Search saved stacks").fill("tostones");
  await settle();
  await tiles().filter({ hasText: `Pad 1 ${RUN}` }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/profile"), { timeout: 10000 });
  await page.goBack();
  await tabs().waitFor();
  await settle();
  u2.savedBack = await searched("Search saved stacks");
  await tab("Stacks").click();
  await settle();
  await search("Search your stacks").fill("pad");
  await settle();
  await tab("Stacks").click();
  await menuBox().getByRole("menuitemradio", { name: /Private & Invite Only/ }).click();
  await settle();
  u2.listClears = new URL(page.url()).search;
  check(
    "U-2. Search sets ?q= without adding Back steps; search → Stack → Back and a refresh keep the query and its results (Stacks and Saved); switching tabs or lists clears it",
    u2.url === "?q=pad+4" && u2.lenAfter === u2.len && u2.back.value === "pad 4" && u2.back.titles === `Pad 4 ${RUN}` && u2.reload.value === "pad 4" && u2.reload.titles === `Pad 4 ${RUN}` &&
      u2.tabClears.url === "?tab=saved" && u2.tabClears.value === "" && u2.savedBack.value === "tostones" && u2.savedBack.titles === `Pad 1 ${RUN}` && u2.listClears === "?list=private",
    JSON.stringify(u2),
  );

  // D-1: deleting a draft from Profile without typing an address (since P7, Select drafts replaces the Manage stacks
  // link): Drafts ▾ › Select drafts, pick it, Delete 1 draft, confirm; it's gone and you stay on Profile › Drafts.
  await page.goto(APP + "/profile?tab=drafts");
  await tabs().waitFor();
  await settle();
  const before = sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
  await tab("Drafts").click();
  const d1 = { noLink: (await menuBox().getByRole("menuitem", { name: /Delete drafts/ }).count()) === 0 };
  await menuBox().getByRole("menuitem", { name: "Select drafts" }).click();
  await page.locator("[data-tile-id]", { hasText: `Gift ideas ${RUN}` }).first().click();
  await page.getByRole("button", { name: "Delete 1 draft" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 draft" }).click();
  d1.toast = await page.getByText("Draft deleted").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await settle();
  d1.db = `${before}→${sql(`select count(*) from public.drafts where owner_id = '${uid}'`)}`;
  d1.at = new URL(page.url()).pathname + new URL(page.url()).search;
  d1.gone = (await page.getByText(`Gift ideas ${RUN}`).count()) === 0;
  check(
    "D-1. Drafts ▾ › Select drafts (no Manage stacks link any more): pick a draft, Delete 1 draft, confirm: Draft deleted, it's gone, still on Profile › Drafts",
    d1.noLink && d1.toast && d1.db === `${before}→${Number(before) - 1}` && d1.at === "/profile?tab=drafts" && d1.gone,
    JSON.stringify(d1),
  );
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
