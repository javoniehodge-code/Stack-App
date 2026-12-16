// The Stack page's Select saving (docs/packs/stack-page/stack-page-spec.md, PR A: § 1–5, 7, 8): plain rows with no save
// buttons, Select in the bar, select mode (rows tick, links don't open, Select all / none, Cancel, Back), the bucket
// sheet with several buckets, the bookmarks in the bucket's colour, the toast with Undo, a saved pick's sheet, and
// ?choose=picks. Same test environment and cookie sign-in as sharing.e2e.mjs; it writes only the people it creates
// (select.<who>@stack.test) and their data, and removes them at the end (KEEP=1 keeps them).
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> [SCHEME=light|dark] \
//     node web/e2e/stack-select.e2e.mjs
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
const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^select\\.[a-z]+@stack\\.test$'`);
if (leftover) write(`delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover})`);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'select.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'select${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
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
const PAGE = `/selectstack/${slug}`;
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
  const email = `select.${uid.slice(0, 4)}@stack.test`;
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
  const bookmarks = p.locator("main article button[aria-label$=': in your bucket list']");
  const bar = p.locator("main [class*=pmBar]");

  // § 1: plain rows, no save buttons, Select in the bar.
  check("SP-1 five plain rows", (await rows.count()) === 5, await rows.count());
  check("SP-1 no save button on any pick", (await p.locator("main article button[aria-label*='bucket list']").count()) === 0);
  check("SP-1 the bar shows Select, no Save all", (await bar.getByRole("button", { name: "Select" }).isVisible()) && (await bar.getByRole("button", { name: "Save all" }).count()) === 0);
  const box = await p.locator("main article [class*=plSecCard]").first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return `${cs.borderTopWidth} ${cs.backgroundColor}`;
  });
  check("SP-1 no box around the picks", /^0px rgba\(0, 0, 0, 0\)$/.test(box), box);
  const lastBorder = await rows.last().evaluate((el) => getComputedStyle(el).borderBottomStyle);
  check("SP-1 no divider after the last pick", lastBorder === "none", lastBorder);
  await shot(p, "01-stack-page");
  // The bar's other buttons still work beside Select.
  await p.getByRole("button", { name: /comment/i }).first().click({ timeout: 5000 }).catch((e) => console.log(String(e.message).split("\n").slice(0, 8).join("\n")));
  check("SP-1 the bar's 💬 opens the comments", await p.getByRole("dialog").isVisible());
  await p.keyboard.press("Escape");
  await p.mouse.click(200, 100);
  await go(p, PAGE);

  // § 2: select mode.
  await bar.getByRole("button", { name: "Select" }).click();
  check("SP-2 the top reads Cancel · 0 selected · Select all", (await p.getByRole("button", { name: "Cancel" }).isVisible()) && (await p.getByText("0 selected").isVisible()) && (await p.getByRole("button", { name: "Select all" }).isVisible()));
  check("SP-2 back, share and ⋯ hide", (await p.getByRole("button", { name: "Back" }).count()) + (await p.getByRole("button", { name: "More options" }).count()) === 0);
  check("SP-2 compact head: no description or creator", (await p.getByText("Our favorite Google Map Saves").count()) === 0 && (await p.getByText("Travel & Places · 5 picks", { exact: false }).isVisible()));
  const saveN = p.getByRole("button", { name: /^Save \d+ to bucket…$/ });
  check("SP-2 Save 0 to bucket… is off", (await saveN.innerText()) === "Save 0 to bucket…" && (await saveN.isDisabled()));
  // A tap on the row's link ticks the row and opens nothing.
  const popups = [];
  p.context().on("page", (x) => popups.push(x));
  await rows.nth(0).getByRole("link").click();
  await rows.nth(1).getByText("Splendido Mare").click();
  await p.waitForTimeout(300);
  check("SP-2 tapping a link in select mode ticks the row, opens nothing", popups.length === 0 && new URL(p.url()).pathname === PAGE && (await p.getByText("2 selected").isVisible()), `${popups.length} ${p.url()}`);
  check("SP-2 two rows ticked", (await p.locator("main [role=checkbox][aria-checked=true]").count()) === 2);
  check("SP-2 Save 2 to bucket…", (await saveN.innerText()) === "Save 2 to bucket…" && !(await saveN.isDisabled()));
  await shot(p, "02-select");

  // Select all / Select none, then back to the two.
  await p.getByRole("button", { name: "Select all" }).click();
  check("SP-3 Select all ticks every pick and reads Select none", (await p.getByText("5 selected").isVisible()) && (await p.getByRole("button", { name: "Select none" }).isVisible()));
  await p.getByRole("button", { name: "Select none" }).click();
  check("SP-3 Select none clears", await p.getByText("0 selected").isVisible());
  await rows.nth(0).click();
  await rows.nth(1).click();

  // § 3: the bucket sheet, one bucket (one bucket per pick, Javonie Dec 16).
  await saveN.click();
  const sheet = p.getByRole("dialog");
  check("SP-4 sheet: Save 2 picks / Pick a bucket", (await sheet.getByRole("heading", { name: "Save 2 picks" }).isVisible()) && (await sheet.getByText("Pick a bucket").isVisible()));
  const names = await sheet.locator("[role=checkbox]").allInnerTexts();
  check("SP-4 every bucket listed, with New bucket", names.length === 4 && (await sheet.getByRole("button", { name: /New bucket/ }).isVisible()), names.join(" | "));
  const go2 = sheet.getByRole("button", { name: /^Save to/ });
  check("SP-4 Save to bucket is off until one is ticked", await go2.isDisabled());
  await sheet.getByRole("checkbox", { name: /Italy summer/ }).click();
  check("SP-4 one ticked: Save to bucket", (await go2.innerText()) === "Save to bucket" && !(await go2.isDisabled()));
  await sheet.getByRole("checkbox", { name: /Hotels to try/ }).click();
  check("SP-4 one bucket at a time: Hotels replaces Italy", (await sheet.getByRole("checkbox", { checked: true }).count()) === 1 && (await go2.innerText()) === "Save to bucket");
  await sheet.getByRole("checkbox", { name: /Italy summer/ }).click();
  check("SP-4 nothing saved before Save", inBucket(ITALY) === "" && inBucket(HOTELS) === "");
  await shot(p, "03-bucket-sheet");
  await go2.click();

  // § 4: saved.
  await p.getByText(/^Saved 2 to Italy summer$/).waitFor({ timeout: 5000 });
  const two = sorted([PICKS[0].id, PICKS[1].id]);
  check("SP-5 both picks in Italy summer only", inBucket(ITALY) === two && inBucket(HOTELS) === "", `${inBucket(ITALY)} / ${inBucket(HOTELS)}`);
  check("SP-5 select mode closes", (await bar.getByRole("button", { name: "Select" }).isVisible()) && (await p.getByRole("button", { name: "Cancel" }).count()) === 0);
  await bookmarks.nth(1).waitFor();
  check("SP-5 the two picks show a bookmark", (await bookmarks.count()) === 2);
  const colour = await bookmarks.first().evaluate((el) => getComputedStyle(el).color);
  check("SP-5 bookmark in Italy summer's colour", /0\.86 0\.13 85/.test(colour), colour);
  check("SP-5 toast has Undo", await p.getByRole("button", { name: "Undo" }).isVisible());
  await shot(p, "04-saved");
  await p.getByRole("button", { name: "Undo" }).click();
  await p.waitForTimeout(800);
  check("SP-6 Undo removes them", inBucket(ITALY) === "" && inBucket(HOTELS) === "", `${inBucket(ITALY)} / ${inBucket(HOTELS)}`);
  check("SP-6 bookmarks gone after Undo", (await bookmarks.count()) === 0);

  // A pick already in a bucket stays as it is (saved again with another).
  asMe(`select public.add_bucket_picks('${ITALY}', ${q(JSON.stringify([{ stack: STACK, pick: PICKS[2].id }]))})`);
  const before = sql(`select id from public.bucket_items where bucket_id = '${ITALY}' and pick_id = '${PICKS[2].id}'`);
  await go(p, PAGE);
  check("SP-7 a pick saved earlier shows its bookmark on load", (await bookmarks.count()) === 1);
  await bar.getByRole("button", { name: "Select" }).click();
  // Select shows saved picks with a filled check, not selected (Javonie, Dec 16): a tap clears it, a second selects it.
  const check2 = rows.nth(2).getByRole("checkbox");
  check("SP-7 a saved pick shows a filled check, not selected", (await p.getByText("0 selected").isVisible()) && (await check2.getAttribute("aria-checked")) === "true" && !(await rows.nth(2).getAttribute("data-selected")));
  await rows.nth(2).click();
  check("SP-7 one tap clears its check", (await p.getByText("0 selected").isVisible()) && (await check2.getAttribute("aria-checked")) === "false");
  await rows.nth(2).click();
  check("SP-7 a second tap selects it", (await p.getByText("1 selected").isVisible()) && (await rows.nth(2).getAttribute("data-selected")) === "true");
  await rows.nth(3).click();
  await saveN.click();
  await sheet.getByRole("checkbox", { name: /Italy summer/ }).click();
  await sheet.getByRole("button", { name: "Save to bucket" }).click();
  await p.getByText(/^Saved 2 to Italy summer$/).waitFor({ timeout: 5000 }); // one bucket: no "+ N more"
  check("SP-7 a pick already in the bucket is kept as it is", sql(`select id from public.bucket_items where bucket_id = '${ITALY}' and pick_id = '${PICKS[2].id}'`) === before);

  // § 5: a saved pick's bookmark.
  await p.waitForTimeout(5200);
  await bookmarks.first().click();
  check("SP-8 the pick's sheet: titled with its name", await sheet.getByRole("heading", { name: PICKS[2].text }).isVisible());
  check("SP-8 its bucket ticked", (await sheet.getByRole("checkbox", { name: /Italy summer/ }).getAttribute("aria-checked")) === "true");
  check("SP-8 the button reads Done", await sheet.getByRole("button", { name: "Done" }).isVisible());
  const copy2 = sql(`select id from public.bucket_items where pick_id = '${PICKS[2].id}'`);
  await sheet.getByRole("checkbox", { name: /Hotels to try/ }).click();
  await p.waitForTimeout(500);
  check("SP-8 another bucket moves it there (one bucket per pick)", inBucket(HOTELS).includes(PICKS[2].id) && !inBucket(ITALY).includes(PICKS[2].id), `${inBucket(ITALY)} / ${inBucket(HOTELS)}`);
  check("SP-8 the same copy moved", sql(`select string_agg(id::text, ',') from public.bucket_items where pick_id = '${PICKS[2].id}'`) === copy2);
  check("SP-8 one bucket ticked", (await sheet.getByRole("checkbox", { checked: true }).count()) === 1);
  await sheet.getByRole("checkbox", { name: /Hotels to try/ }).click();
  await p.waitForTimeout(500);
  check("SP-8 unticking removes", !inBucket(HOTELS).includes(PICKS[2].id) && !inBucket(ITALY).includes(PICKS[2].id));
  await sheet.getByRole("button", { name: "Done" }).click();
  check("SP-8 unticking the last removes the bookmark", (await p.locator(`main article button[aria-label='${PICKS[2].text}: in your bucket list']`).count()) === 0);

  // Cancel and Back leave select mode without saving.
  const n0 = sql(`select count(*) from public.bucket_items where owner_id = '${me}'`);
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(4).click();
  await p.getByRole("button", { name: "Cancel" }).click();
  check("SP-9 Cancel leaves select mode, nothing saved", (await bar.getByRole("button", { name: "Select" }).isVisible()) && sql(`select count(*) from public.bucket_items where owner_id = '${me}'`) === n0);
  await bar.getByRole("button", { name: "Select" }).click();
  await p.goBack();
  await p.waitForTimeout(300);
  check("SP-9 Back leaves select mode, stays on the page", (await bar.getByRole("button", { name: "Select" }).isVisible()) && new URL(p.url()).pathname === PAGE);

  // Undo removes only the copies this save made: a copy saved from another tab or device after this page loaded
  // (with its own done state) stays (Javonie, Dec 16; add_bucket_picks answers with the ids it made).
  await go(p, PAGE);
  asMe(`select public.add_bucket_picks('${HOTELS}', ${q(JSON.stringify([{ stack: STACK, pick: PICKS[4].id }]))})`);
  const elsewhere = sql(`select id from public.bucket_items where bucket_id = '${HOTELS}' and pick_id = '${PICKS[4].id}'`);
  asMe(`select public.set_bucket_item_done('${elsewhere}', true)`);
  const moved = sql(`select id from public.bucket_items where bucket_id = '${ITALY}' and pick_id = '${PICKS[3].id}'`);
  // Done on Dec 3: Undo must put back that date, not today's (Javonie, Dec 16).
  asMe(`select public.set_bucket_item_done('${moved}', true)`);
  write(`update public.bucket_items set done_at = '2026-12-03 15:00+00' where id = '${moved}'`);
  const doneAt = sql(`select done_at from public.bucket_items where id = '${moved}'`);
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(3).click();
  await rows.nth(3).click();
  await rows.nth(4).click();
  check("SP-13 the saved pick (cleared, then selected) and the one saved elsewhere are selected", await p.getByText("2 selected").isVisible());
  await saveN.click();
  await sheet.getByRole("checkbox", { name: /Hotels to try/ }).click();
  await sheet.getByRole("button", { name: "Save to bucket" }).click();
  await p.getByRole("button", { name: "Undo" }).click();
  await p.waitForTimeout(800);
  check("SP-13 Undo keeps the copy saved elsewhere, done and all", sql(`select id || ':' || (done_at is not null) from public.bucket_items where bucket_id = '${HOTELS}' and pick_id = '${PICKS[4].id}'`) === `${elsewhere}:true`);
  check("SP-13 Undo puts the moved pick back in Italy summer, done on Dec 3 as before", !inBucket(HOTELS).includes(PICKS[3].id) && sql(`select bucket_id || '|' || done_at from public.bucket_items where id = '${moved}'`) === `${ITALY}|${doneAt}`, inBucket(HOTELS));

  // Clearing a saved pick's check takes it out of its bucket (mass remove, Javonie Dec 16): "Remove N from buckets",
  // with Undo; nothing goes until the toast ends.
  await go(p, PAGE);
  const saved34 = () => sql(`select count(*) from public.bucket_items where owner_id = '${me}' and pick_id in ('${PICKS[3].id}', '${PICKS[4].id}')`);
  check("SP-14 set up: picks 4 and 5 are saved", saved34() === "2", saved34());
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(3).click();
  await rows.nth(4).click();
  const removeBtn = p.getByRole("button", { name: "Remove 2 from buckets" });
  check("SP-14 two cleared checks: Remove 2 from buckets", await removeBtn.isVisible());
  await removeBtn.click();
  check("SP-14 their bookmarks go at once", (await p.locator(`main article button[aria-label='${PICKS[3].text}: in your bucket list']`).count()) === 0);
  check("SP-14 nothing removed before the toast ends", saved34() === "2");
  await p.getByRole("button", { name: "Undo" }).click();
  await p.waitForTimeout(6000);
  check("SP-14 Undo keeps them", saved34() === "2" && (await p.locator(`main article button[aria-label='${PICKS[3].text}: in your bucket list']`).count()) === 1);
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(3).click();
  await p.getByRole("button", { name: "Remove 1 from bucket" }).click();
  await p.waitForTimeout(6000);
  check("SP-14 after the toast, the cleared pick is out of its bucket", sql(`select count(*) from public.bucket_items where pick_id = '${PICKS[3].id}'`) === "0" && sql(`select count(*) from public.bucket_items where pick_id = '${PICKS[4].id}'`) === "1");
  // Clear one and save another: both happen.
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(4).click();
  await rows.nth(0).click();
  await saveN.click();
  await sheet.getByRole("checkbox", { name: /Italy summer/ }).click();
  await sheet.getByRole("button", { name: "Save to bucket" }).click();
  await p.getByText(/^Saved 1 to Italy summer · removed 1$/).waitFor({ timeout: 5000 });
  await p.waitForTimeout(6000);
  check("SP-14 save + clear: one saved, the cleared one removed", inBucket(ITALY).includes(PICKS[0].id) && sql(`select count(*) from public.bucket_items where pick_id = '${PICKS[4].id}'`) === "0");
  // Leaving right after a removal still removes it.
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(0).click();
  await p.getByRole("button", { name: "Remove 1 from bucket" }).click();
  await go(p, "/");
  await p.waitForTimeout(1500);
  check("SP-14 leaving the page removes it at once", sql(`select count(*) from public.bucket_items where pick_id = '${PICKS[0].id}'`) === "0");
  await go(p, PAGE);

  // An unfinished pick moved by a save and undone stays unfinished (no done date appears).
  asMe(`select public.add_bucket_picks('${ITALY}', ${q(JSON.stringify([{ stack: STACK, pick: PICKS[1].id }]))})`);
  const open1 = sql(`select id from public.bucket_items where bucket_id = '${ITALY}' and pick_id = '${PICKS[1].id}'`);
  await go(p, PAGE);
  await bar.getByRole("button", { name: "Select" }).click();
  await rows.nth(1).click();
  await rows.nth(1).click();
  await saveN.click();
  await sheet.getByRole("checkbox", { name: /Hotels to try/ }).click();
  await sheet.getByRole("button", { name: "Save to bucket" }).click();
  await p.getByRole("button", { name: "Undo" }).click();
  await p.waitForTimeout(800);
  check("SP-15 Undo puts an unfinished pick back unfinished", sql(`select bucket_id || '|' || coalesce(done_at::text, 'null') from public.bucket_items where id = '${open1}'`) === `${ITALY}|null`);
  await go(p, PAGE);

  // A bucket: delete an item, open another through to its Stack, come Back: the deleted one stays gone (the router's
  // kept copy of the bucket page is read again; Javonie, Dec 16).
  asMe(`select public.add_bucket_picks('${ITALY}', ${q(JSON.stringify([PICKS[2], PICKS[3]].map((x) => ({ stack: STACK, pick: x.id }))))})`);
  const bkUrl = `/selectme/buckets/${sql(`select slug from public.buckets where id = '${ITALY}'`)}`;
  const bkSheet = p.locator("[data-bucket-item-sheet]");
  const itemRow = (text) => p.locator("[data-bucket-item]").filter({ hasText: text });
  await go(p, bkUrl);
  await itemRow(PICKS[2].text).locator("button[aria-haspopup=dialog]").click();
  await bkSheet.getByRole("button", { name: "Delete" }).click();
  await p.getByRole("button", { name: "Undo" }).waitFor();
  await itemRow(PICKS[3].text).locator("button[aria-haspopup=dialog]").click();
  await bkSheet.getByRole("link", { name: "Open" }).click();
  await p.waitForURL((u) => u.pathname === PAGE, { timeout: 10000 });
  await p.waitForTimeout(800);
  await p.goBack();
  await p.waitForURL((u) => u.pathname === bkUrl);
  await p.waitForTimeout(1500);
  check("SP-16 deleted, opened another, Back: the deleted item stays gone", (await itemRow(PICKS[2].text).count()) === 0 && (await itemRow(PICKS[3].text).count()) === 1);
  check("SP-16 and it's gone on the server", sql(`select count(*) from public.bucket_items where pick_id = '${PICKS[2].id}'`) === "0");
  // A save on the Stack page shows when you come Back to the bucket (it's read again).
  await itemRow(PICKS[3].text).locator("button[aria-haspopup=dialog]").click();
  await bkSheet.getByRole("link", { name: "Open" }).click();
  await p.waitForURL((u) => u.pathname === PAGE, { timeout: 10000 });
  asMe(`select public.add_bucket_picks('${ITALY}', ${q(JSON.stringify([{ stack: STACK, pick: PICKS[2].id }]))})`);
  await p.waitForTimeout(2500);
  await p.goBack();
  await p.waitForURL((u) => u.pathname === bkUrl);
  await itemRow(PICKS[2].text).waitFor({ timeout: 5000 }).catch(() => {});
  check("SP-16 Back after a save elsewhere shows the new item", (await itemRow(PICKS[2].text).count()) === 1);
  await go(p, PAGE);

  // The bar's bookmark saves the Stack straight away (Save all's sheet is gone).
  const saveBar = bar.getByRole("button", { name: "Save", exact: true });
  await saveBar.click();
  await p.waitForTimeout(500);
  check("SP-10 the bar's bookmark saves the Stack", sql(`select count(*) from public.saves where user_id = '${me}' and stack_id = '${STACK}'`) === "1");
  check("SP-10 no sheet opens", (await p.getByRole("dialog").count()) === 0);

  // § 7: ?choose=picks (the link page's button, after sign-in) lands in select mode with nothing ticked.
  await go(p, `${PAGE}?choose=picks`);
  check("SP-11 ?choose=picks: select mode, 0 selected", await p.getByText("0 selected").isVisible());
  check("SP-11 ?choose=picks leaves the address", !new URL(p.url()).searchParams.has("choose"));

  // Your own Stack: Select too.
  const own = await context(author);
  await go(own, PAGE);
  check("SP-12 your own Stack: Select in the bar", await own.locator("main [class*=pmBar]").getByRole("button", { name: "Select" }).isVisible());
  check("SP-12 no save buttons on your own Stack", (await own.locator("main article button[aria-label*='bucket list']").count()) === 0);
} finally {
  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  cleanup();
}
console.log(problems.length ? `${problems.length} failed` : "all passed");
process.exit(problems.length ? 1 : 0);
