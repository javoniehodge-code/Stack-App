// Buckets, PR 2 (docs/party-mode-build-plan.md › Phase 4, checks BP-1 to BP-10): Profile › Buckets (the owner's grid
// and New bucket), the visitor's Buckets tab, a bucket's page (ticking, removing, what visitors see), Edit bucket
// (order, removals, who can see it, Delete bucket) and the copy link. Picks are added with add_bucket_picks as the
// owner (the Stack page's buttons come in PR 3).
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (bucket.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/buckets-page.e2e.mjs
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
if (sql("select to_regprocedure('public.bucket_page(text,text)') is not null") !== "t") refuse("the buckets migration isn't applied");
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
  const email = `bucket.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Username").fill(`b${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxO = await browser.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const pageO = await ctxO.newPage();
const uidO = await signUp(pageO, "o", "Alex Rivera");
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
const ctxV = await browser.newContext(phone);
const pageV = await ctxV.newPage();
const uidV = await signUp(pageV, "v", "Visit V");
const ctxS = await browser.newContext(phone);
const pageS = await ctxS.newPage();
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const toast = (pg, text) => pg.getByText(text, { exact: true }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
const where = (pg) => new URL(pg.url()).pathname + new URL(pg.url()).search;

// Stacks: O's "Mexico City Bars" (picks A–D), O's Stack titled "Buckets" (its address is /{handle}/buckets), and O2's
// "Oaxaca Trail" (pick T, made Private later) and "Gone Soon" (pick E, deleted later). Pick ids are fixed per run.
const pid = (n) => `b0c0e700-0000-4000-8000-${RUN.padStart(9, "0").slice(-9)}${String(n).padStart(3, "0")}`.replace(/[^0-9a-f-]/g, "0");
const line = (n, text, extra = "") => `{"id":"${pid(n)}","text":"${text}","link":null,"format":"num"${extra}}`;
const addStack = (owner, title, lines, vis = "public") =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${owner}', '${title}', '[{"label":null,"lines":[${lines.join(",")}]}]', 'published', '${vis}', ${lines.length}, now()) returning id`,
    false,
  ).split("\n")[0];
const S1 = addStack(uidO, `Mexico City Bars ${RUN}`, [line(1, "Hanky Panky", ',"note":"Speakeasy","tags":["$$"]'), line(2, "Baltra Bar"), line(3, "Licorería Limantour"), line(4, "Mono")]);
addStack(uidO, "Buckets", [line(9, "Not a bucket")]);
const uidO2 = crypto.randomUUID(), handleO2 = `b${RUN}o2`.slice(0, 30);
created.push(`bucket.${RUN}.o2@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidO2}', 'bucket.${RUN}.o2@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidO2}', '${handleO2}', 'Luis Otro') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
const T = addStack(uidO2, `Oaxaca Trail ${RUN}`, [line(5, "Mezcalería Gota", ',"note":"Secret note ' + RUN + '"')]);
const E = addStack(uidO2, `Gone Soon ${RUN}`, [line(6, "Ex Spot")]);
const asOwner = (q) =>
  psql(`begin; set local "request.jwt.claims" = '{"sub":"${uidO}","role":"authenticated"}'; set local role authenticated; ${q}; commit;`, false);

// ── BP-1 / BP-2: the owner's Buckets tab, New bucket. ──
const bp12 = {};
await pageO.goto(APP + "/profile?tab=buckets");
const newTile = pageO.getByRole("button", { name: "New bucket" });
await newTile.waitFor();
bp12.empty = { tiles: await pageO.locator("a[aria-label$=' done']").count(), newTile: await newTile.count() };
await newTile.click();
const dlg = pageO.getByRole("dialog", { name: "New bucket" });
await dlg.waitFor();
const sheetState = async () => ({
  placeholder: await dlg.getByLabel("Bucket name").getAttribute("placeholder"),
  checked: await dlg.getByRole("radio", { checked: true }).innerText(),
  create: await dlg.getByRole("button", { name: "Create bucket" }).isDisabled(),
  emoji: await dlg.getByRole("group", { name: "Emoji" }).getByRole("button").count(),
  colors: await dlg.getByRole("group", { name: "Color" }).getByRole("button").count(),
  color: await dlg.getByRole("group", { name: "Color" }).getByRole("button", { pressed: true }).getAttribute("aria-label"),
});
bp12.fresh = await sheetState();
await shot(pageO, "bp-2-new");
await dlg.getByLabel("Bucket name").fill("Throwaway");
bp12.enabled = !(await dlg.getByRole("button", { name: "Create bucket" }).isDisabled());
await pageO.goBack();
await dlg.waitFor({ state: "detached" });
bp12.afterBack = { at: where(pageO), rows: sql(`select count(*) from public.buckets where owner_id = '${uidO}'`) };
async function create(name, emoji, who) {
  await newTile.click();
  await dlg.waitFor();
  await dlg.getByLabel("Bucket name").fill(name);
  if (emoji) await dlg.getByRole("button", { name: emoji, exact: true }).click();
  if (who) await dlg.getByRole("radio", { name: new RegExp(`^${who}`) }).click();
  await dlg.getByRole("button", { name: "Create bucket" }).click();
  await dlg.waitFor({ state: "detached" });
  return toast(pageO, "Bucket created");
}
bp12.made = [await create("Mexico City trip", "🍜", "Public"), await create("Hidden gems", "🎨", "Invite Only"), await create("Secret plans", null, null)];
await pageO.locator("a[aria-label^='Secret plans']").waitFor();
const tiles = async (pg) =>
  pg.locator("a[aria-label$=' done']").evaluateAll((els) => els.map((el) => ({ label: el.getAttribute("aria-label"), top: Math.round(el.getBoundingClientRect().top), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) })));
bp12.tiles = await tiles(pageO);
bp12.newTop = Math.round((await newTile.boundingBox()).y);
bp12.rows = sql(`select string_agg(name || ':' || visibility || ':' || emoji || ':' || slug, ',' order by created_at) from public.buckets where owner_id = '${uidO}'`);
bp12.colors = sql(`select string_agg(color, '|' order by created_at) from public.buckets where owner_id = '${uidO}'`).split("|");
await shot(pageO, "bp-1-grid");
const THEME = ["#f6c45d", "#ffb199", "#a9c7ff"];
check(
  "BP-1. Profile › Buckets: no buckets shows only ＋ New bucket; after three, a 3-column grid of square tiles, newest first, each with its name and \"0 left · 0 done\", New bucket last on the next row",
  bp12.empty.tiles === 0 && bp12.empty.newTile === 1 &&
    JSON.stringify(bp12.tiles.map((t) => t.label)) === JSON.stringify(["Secret plans: 0 left, 0 done", "Hidden gems: 0 left, 0 done", "Mexico City trip: 0 left, 0 done"]) &&
    new Set(bp12.tiles.map((t) => t.top)).size === 1 && bp12.tiles.every((t) => Math.abs(t.w - t.h) <= 1) && bp12.newTop > bp12.tiles[0].top,
  JSON.stringify({ empty: bp12.empty, tiles: bp12.tiles, newTop: bp12.newTop }),
);
check(
  "BP-2. New bucket: \"Name your bucket\", Private chosen, 16 emoji, 6 colours, Create faded until there's a name; Back closes it with nothing created; each bucket is created as chosen (Private by default), with a slug from its name and the next colour in turn",
  bp12.fresh.placeholder === "Name your bucket" && /^🔒\nPrivate\n/.test(bp12.fresh.checked) && bp12.fresh.create && bp12.fresh.emoji === 16 && bp12.fresh.colors === 6 && bp12.fresh.color === "Yellow" &&
    bp12.enabled && bp12.afterBack.rows === "0" && bp12.afterBack.at === "/profile?tab=buckets" && bp12.made.every(Boolean) &&
    bp12.rows === "Mexico City trip:public:🍜:mexico-city-trip,Hidden gems:unlisted:🎨:hidden-gems,Secret plans:private:✨:secret-plans" && JSON.stringify(bp12.colors) === JSON.stringify(THEME),
  JSON.stringify({ fresh: bp12.fresh, enabled: bp12.enabled, afterBack: bp12.afterBack, made: bp12.made, rows: bp12.rows, colors: bp12.colors }),
);

// Picks into Mexico City trip: A–D, then T and E (O2's).
const MEX = sql(`select id from public.buckets where owner_id = '${uidO}' and slug = 'mexico-city-trip'`);
const picks = (stack, ns) => JSON.stringify(ns.map((n) => ({ stack, pick: pid(n) })));
asOwner(`select public.add_bucket_picks('${MEX}', '${picks(T, [5])}')`);
asOwner(`select public.add_bucket_picks('${MEX}', '${picks(S1, [1, 2, 3, 4])}')`);
asOwner(`select public.add_bucket_picks('${MEX}', '${picks(E, [6])}')`);
const mexPath = `/${handleO}/buckets/mexico-city-trip`;

// ── BP-4: the page. ──
const bp4 = {};
await pageO.locator(`a[aria-label^='Mexico City trip']`).click();
await pageO.getByRole("heading", { level: 1, name: "Mexico City trip" }).waitFor();
const pageView = async (pg) => ({
  at: new URL(pg.url()).pathname,
  kicker: await pg.getByText("✅ Bucket list").count(),
  owner: await pg.getByRole("link", { name: new RegExp(`@${handleO}`) }).count(),
  progress: (await pg.getByText(/\d+ to do · \d+ done/).allInnerTexts())[0] ?? null,
  sections: await pg.getByRole("heading", { level: 2 }).allInnerTexts(),
  todo: await pg.locator("section", { has: pg.getByRole("heading", { name: /^To do/i }) }).locator("li").allInnerTexts(),
  done: await pg.locator("section", { has: pg.getByRole("heading", { name: /^Done/i }) }).locator("li").allInnerTexts(),
  nav: await pg.getByRole("link", { name: /^Explore/ }).count(),
  edit: await pg.getByRole("button", { name: /· Edit bucket$/ }).count(),
  copy: await pg.getByRole("button", { name: "Copy link" }).count(),
  removes: await pg.getByRole("button", { name: /^Remove / }).count(),
  ticks: await pg.getByRole("button", { name: /^Done: / }).count(),
  readTicks: await pg.getByRole("img", { name: /^(Done|To do)$/ }).count(),
  foot: (await pg.locator("p").allInnerTexts()).join(" | "),
});
bp4.owner = await pageView(pageO);
await shot(pageO, "bp-4-page");
await pageO.goto(APP + `/${handleO}/buckets`);
bp4.stackAtBuckets = (await pageO.getByText("Not a bucket").count()) > 0;
await pageO.goto(APP + mexPath);
await pageO.getByRole("heading", { level: 1 }).waitFor();
check(
  "BP-4. The bucket page at /{handle}/buckets/{slug}: ✅ Bucket list, the name, the owner, \"6 to do · 0 done\", TO DO · 6 in the order added, no Done section and no tab bar; /{handle}/buckets is still a Stack's address",
  bp4.owner.at === mexPath && bp4.owner.kicker === 1 && bp4.owner.owner === 1 && bp4.owner.progress === "6 to do · 0 done" &&
    JSON.stringify(bp4.owner.sections.map((s) => s.toLowerCase())) === '["to do · 6"]' && bp4.owner.todo.length === 6 && /^Mezcalería Gota/.test(bp4.owner.todo[0]) &&
    bp4.owner.nav === 0 && bp4.stackAtBuckets,
  JSON.stringify(bp4),
);

// ── BP-5: tick, untick, remove; it all stays after a reload and on the tile. ──
const bp5 = {};
await pageO.getByRole("button", { name: "Done: Hanky Panky" }).click();
await pageO.getByText("5 to do · 1 done").waitFor();
bp5.afterTick = await pageView(pageO);
await pageO.getByRole("button", { name: "Done: Baltra Bar" }).click();
await pageO.getByText("4 to do · 2 done").waitFor();
await pageO.getByRole("button", { name: "Done: Baltra Bar" }).click();
await pageO.getByText("5 to do · 1 done").waitFor();
await pageO.getByRole("button", { name: "Remove Mono" }).click();
bp5.toast = await toast(pageO, "Removed from your bucket list");
await pageO.waitForTimeout(500);
await pageO.reload();
await pageO.getByRole("heading", { level: 1 }).waitFor();
bp5.reloaded = await pageView(pageO);
bp5.db = sql(`select string_agg(copy->>'heading' || ':' || (done_at is not null), ',' order by position) from public.bucket_items where bucket_id = '${MEX}'`);
await pageO.goto(APP + "/profile?tab=buckets");
await pageO.locator("a[aria-label^='Mexico City trip']").waitFor();
bp5.tile = await pageO.locator("a[aria-label^='Mexico City trip']").getAttribute("aria-label");
bp5.tileText = await pageO.locator("a[aria-label^='Mexico City trip']").innerText();
check(
  "BP-5. Ticking moves a row to Done and updates both counts and the bar; unticking moves it back; ✕ removes it with \"Removed from your bucket list\"; after a reload it's the same, and the tile says \"4 left · 1 done\"",
  bp5.afterTick.sections.join("|").toLowerCase() === "to do · 5|done · 1" && /^Hanky Panky/.test(bp5.afterTick.done[0] ?? "") && bp5.toast &&
    bp5.reloaded.progress === "4 to do · 1 done" && bp5.reloaded.todo.length === 4 && bp5.reloaded.done.length === 1 && !bp5.reloaded.todo.some((t) => t.startsWith("Mono")) &&
    bp5.db === "Mezcalería Gota:false,Hanky Panky:true,Baltra Bar:false,Licorería Limantour:false,Ex Spot:false" && bp5.tile === "Mexico City trip: 4 left, 1 done" && /4 left · 1 done/.test(bp5.tileText),
  JSON.stringify(bp5),
);

// ── BP-7 (owner): a deleted Stack, a removed pick, a Stack made Private. ──
psql(`delete from public.stacks where id = '${E}'`, false);
psql(`update public.stacks set sections = jsonb_set(sections, '{0,lines}', (select jsonb_agg(l) from jsonb_array_elements(sections->0->'lines') l where l->>'id' <> '${pid(3)}')) where id = '${S1}'`, false);
psql(`update public.stacks set visibility = 'private' where id = '${T}'`, false);
await pageO.goto(APP + mexPath);
await pageO.getByRole("heading", { level: 1 }).waitFor();
const rowText = (pg, h) => pg.locator("li", { hasText: h }).first().innerText();
const rowLinks = (pg, h) => pg.locator("li", { hasText: h }).first().getByRole("link").count();
const bp7 = {
  gone: await rowText(pageO, "Ex Spot"),
  goneLinks: await rowLinks(pageO, "Ex Spot"),
  removed: await rowText(pageO, "Licorería Limantour"),
  removedLinks: await rowLinks(pageO, "Licorería Limantour"),
  hidden: await rowText(pageO, "Mezcalería Gota"),
  ok: await rowText(pageO, "Baltra Bar"),
  okHref: await pageO.locator("li", { hasText: "Baltra Bar" }).getByRole("link").getAttribute("href"),
};
await shot(pageO, "bp-7-owner");

// ── BP-6: visitors (signed in, signed out): read-only; Invite Only by link; Private, Unsorted and unknown: Not available. ──
const bp6 = {};
await pageV.goto(APP + mexPath);
await pageV.getByRole("heading", { level: 1 }).waitFor();
bp6.v = await pageView(pageV);
await pageS.goto(APP + mexPath);
await pageS.getByRole("heading", { level: 1 }).waitFor();
bp6.s = await pageView(pageS);
bp7.visitorHidden = await rowText(pageS, "Mezcalería Gota");
bp7.visitorHiddenLinks = await rowLinks(pageS, "Mezcalería Gota");
const html = await (await ctxS.request.get(APP + mexPath)).text();
bp7.leaks = [`Oaxaca Trail ${RUN}`, `Secret note ${RUN}`, "Luis", T].filter((x) => html.includes(x));
await shot(pageS, "bp-6-visitor");
bp6.okRow = await pageS.locator("li", { hasText: "Baltra Bar" }).getByRole("link").innerText();
await pageS.locator("li", { hasText: "Baltra Bar" }).getByRole("link").click();
await pageS.waitForURL((u) => u.pathname !== mexPath);
bp6.opened = await pageS.getByText("Baltra Bar").first().isVisible();
const notAvailable = async (path) => {
  await pageS.goto(APP + path);
  await pageS.getByRole("heading", { level: 1 }).waitFor();
  return (await pageS.getByRole("heading", { level: 1 }).innerText()) === "Not available" && (await pageS.getByText("This bucket is private or was deleted.").count()) === 1;
};
await pageS.goto(APP + `/${handleO}/buckets/hidden-gems`);
bp6.inviteOnly = await pageS.getByRole("heading", { level: 1 }).innerText();
bp6.private = await notAvailable(`/${handleO}/buckets/secret-plans`);
bp6.unsorted = await notAvailable(`/${handleO}/buckets/unsorted`);
bp6.unknown = await notAvailable(`/${handleO}/buckets/nope-${RUN}`);
const readOnly = (v) => v.edit === 0 && v.copy === 0 && v.removes === 0 && v.ticks === 0 && v.readTicks === 5 && v.progress === "4 to do · 1 done" && /Tap a pick to open its Stack\./.test(v.foot);
check(
  "BP-6. A visitor, signed in or out, sees a Public bucket read-only (no Edit, copy link or ✕; the ticks only show); a row from a Stack they can open has › and opens it; an Invite Only bucket opens by its link; Private, someone else's Unsorted and an unknown bucket say Not available",
  readOnly(bp6.v) && readOnly(bp6.s) && /›/.test(bp6.okRow) && bp6.opened && bp6.inviteOnly === "Hidden gems" && bp6.private && bp6.unsorted && bp6.unknown,
  JSON.stringify(bp6),
);
check(
  "BP-7. A deleted Stack's item keeps its copy with \"Stack no longer available\" and no link; a removed pick says \"No longer in this Stack\"; the owner still sees their copy of a Stack made Private; a visitor sees only its heading, and nothing of that Stack reaches the page",
  /from Gone Soon .* · Luis · Stack no longer available/.test(bp7.gone) && bp7.goneLinks === 0 && /No longer in this Stack/.test(bp7.removed) &&
    /from Oaxaca Trail .* · Luis · Stack no longer available/.test(bp7.hidden) && /^Baltra Bar\nfrom Mexico City Bars .* · You\n✕$/.test(bp7.ok.trim()) && bp7.okHref === `/${handleO}/${sql(`select slug from public.stacks where id = '${S1}'`)}` &&
    bp7.visitorHidden.trim() === "Mezcalería Gota\nStack no longer available" && bp7.visitorHiddenLinks === 0 && bp7.leaks.length === 0,
  JSON.stringify(bp7),
);

// ── BP-3: the visitor's Buckets tab. ──
const bp3 = {};
const tabsOf = async (pg, handle) => {
  await pg.goto(APP + "/" + handle);
  await pg.getByRole("tablist", { name: "Profile" }).waitFor();
  return pg.getByRole("tab").allInnerTexts();
};
bp3.v = await tabsOf(pageV, handleO);
await pageV.getByRole("tab", { name: "Buckets" }).click();
bp3.vTiles = (await tiles(pageV)).map((t) => t.label);
bp3.vNew = await pageV.getByRole("button", { name: "New bucket" }).count();
await shot(pageV, "bp-3-visitor-tab");
bp3.s = await tabsOf(pageS, handleO);
bp3.none = await tabsOf(pageS, handleO2);
check(
  "BP-3. A visitor's profile shows Stacks · Buckets · Connect when the owner has Public buckets, with only those (no Invite Only, Private or New bucket); signed out the same; someone with none keeps Stacks · Connect",
  bp3.v.join("|") === "Stacks|Buckets|Connect" && JSON.stringify(bp3.vTiles) === '["Mexico City trip: 4 left, 1 done"]' && bp3.vNew === 0 && bp3.s.join("|") === "Stacks|Buckets|Connect" && bp3.none.join("|") === "Stacks|Connect",
  JSON.stringify(bp3),
);

// ── BP-10: copy link and the footnote. ──
const bp10 = {};
await pageO.goto(APP + mexPath);
await pageO.getByRole("heading", { level: 1 }).waitFor();
await pageO.getByRole("button", { name: "Copy link" }).click();
bp10.toast = await toast(pageO, "Link copied");
bp10.clip = await pageO.evaluate(() => navigator.clipboard.readText());
bp10.public = (await pageView(pageO)).foot;
await pageO.goto(APP + `/${handleO}/buckets/hidden-gems`);
await pageO.getByRole("heading", { level: 1 }).waitFor();
bp10.invite = (await pageView(pageO)).foot;
bp10.invitePill = await pageO.getByRole("button", { name: /· Edit bucket$/ }).innerText();
await pageO.goto(APP + `/${handleO}/buckets/secret-plans`);
await pageO.getByRole("heading", { level: 1 }).waitFor();
bp10.private = (await pageView(pageO)).foot;
bp10.empty = await pageO.getByText("Nothing in this bucket yet.").count();
const host = new URL(APP).host;
check(
  "BP-10. Copy link copies the bucket's address (\"Link copied\"); the footnote is \"This is what visitors see…\" (Public), \"Only people with the link can see this.\" (Invite Only, its pill says Invite Only) or \"Only you can see this bucket.\" (Private), with the address under it unless Private; an empty bucket says \"Nothing in this bucket yet.\"",
  bp10.toast && bp10.clip === APP + mexPath && bp10.public === `This is what visitors see. Unsorted stays private. | 🔗 ${host}${mexPath}` &&
    bp10.invite === `Only people with the link can see this. | 🔗 ${host}/${handleO}/buckets/hidden-gems` && /Invite Only/.test(bp10.invitePill) &&
    bp10.private === "Only you can see this bucket." && bp10.empty === 1,
  JSON.stringify(bp10),
);

// ── BP-8: Edit bucket: Back discards; Save keeps name, colour, who can see it, the order and removals. ──
const bp8 = {};
await pageO.goto(APP + mexPath);
await pageO.getByRole("heading", { level: 1 }).waitFor();
const openEdit = async () => {
  await pageO.getByRole("button", { name: /· Edit bucket$/ }).click();
  const d = pageO.getByRole("dialog", { name: "Edit bucket" });
  await d.waitFor();
  return d;
};
let ed = await openEdit();
bp8.filled = {
  name: await ed.getByLabel("Bucket name").inputValue(),
  who: await ed.getByRole("radio", { checked: true }).innerText(),
  emoji: await ed.getByRole("group", { name: "Emoji" }).getByRole("button", { pressed: true }).getAttribute("aria-label"),
  items: await ed.getByText(/^Items · \d+$/).textContent(),
  rows: (await ed.locator("li").allInnerTexts()).map((t) => t.split("\n")[0]),
  done: await ed.getByText("Done", { exact: true }).count(),
  firstUp: await ed.getByRole("button", { name: "Move Mezcalería Gota up" }).isDisabled(),
};
await shot(pageO, "bp-8-edit");
await ed.getByRole("button", { name: "Remove Baltra Bar" }).click();
bp8.note = await ed.getByRole("status").innerText();
await pageO.goBack();
await ed.waitFor({ state: "detached" });
bp8.afterBack = sql(`select count(*) from public.bucket_items where bucket_id = '${MEX}'`);
ed = await openEdit();
await ed.getByLabel("Bucket name").fill("Mexico City 2027");
await ed.getByRole("button", { name: "Blue" }).click();
await ed.getByRole("radio", { name: /^Invite Only/ }).click();
await ed.getByRole("button", { name: "Move Baltra Bar up" }).click();
await ed.getByRole("button", { name: "Remove Mezcalería Gota" }).click();
await ed.getByRole("button", { name: "Save" }).click();
bp8.toast = await toast(pageO, "Saved");
await pageO.getByRole("heading", { level: 1, name: "Mexico City 2027" }).waitFor();
bp8.after = await pageView(pageO);
bp8.pill = await pageO.getByRole("button", { name: /· Edit bucket$/ }).innerText();
bp8.db = sql(`select name || ':' || color || ':' || visibility || ':' || slug from public.buckets where id = '${MEX}'`);
check(
  "BP-8. Edit bucket opens filled in (name, emoji, who can see it, Items · 5, To do then Done, the first ↑ off); ✕ says \"1 removed · saved when you tap Save\" and Back discards it; Save keeps the new name, colour, Invite Only, the order and the removal, and the address stays the same",
  bp8.filled.name === "Mexico City trip" && /^🌐\nPublic\n/.test(bp8.filled.who) && bp8.filled.emoji === "🍜" && bp8.filled.items === "Items · 5" &&
    JSON.stringify(bp8.filled.rows) === JSON.stringify(["Mezcalería Gota", "Baltra Bar", "Licorería Limantour", "Ex Spot", "Hanky Panky"]) && bp8.filled.done === 1 && bp8.filled.firstUp &&
    bp8.note === "1 removed · saved when you tap Save" && bp8.afterBack === "5" && bp8.toast && bp8.after.at === mexPath &&
    JSON.stringify(bp8.after.todo.map((t) => t.split("\n")[0])) === JSON.stringify(["Baltra Bar", "Licorería Limantour", "Ex Spot"]) && /Invite Only/.test(bp8.pill) &&
    bp8.db === `Mexico City 2027:${THEME[2]}:unlisted:mexico-city-trip`,
  JSON.stringify(bp8),
);

// ── BP-8b: a Save that half went through (the removal saved, then the rename refused). ──
const bp8b = {};
const calls = { remove_bucket_items: 0, update_bucket: 0, set_bucket_order: 0 };
pageO.on("request", (r) => {
  const m = r.url().match(/\/rest\/v1\/rpc\/(remove_bucket_items|update_bucket|set_bucket_order)\b/);
  if (m && r.method() === "POST") calls[m[1]]++;
});
// The next rename fails once (as a server error would), everything else goes through.
let failNext = 0;
await pageO.route("**/rest/v1/rpc/update_bucket", (route) =>
  failNext-- > 0 ? route.fulfill({ status: 500, contentType: "application/json", body: '{"code":"XX000","message":"forced by the test"}' }) : route.continue(),
);
const nameOf = () => sql(`select name from public.buckets where id = '${MEX}'`);
const has = (h) => sql(`select count(*) from public.bucket_items where bucket_id = '${MEX}' and copy->>'heading' = '${h}'`);
const failedState = async (d, name) => ({
  open: await d.isVisible(),
  error: (await d.getByRole("alert").allInnerTexts()).join(" "),
  name: await d.getByLabel("Bucket name").inputValue({ timeout: 2000 }).catch(() => null),
  note: (await d.getByRole("status").allInnerTexts()).join(" "),
  rows: (await d.locator("li").allInnerTexts()).map((t) => t.split("\n")[0]),
  dbName: nameOf(),
  want: name,
});
const failedOk = (f, gone) =>
  f.open && f.error === "Couldn't save all your changes. Tap Save to try again." && f.name === f.want && f.note === "1 removed · saved when you tap Save" && !f.rows.includes(gone) && f.dbName === "Mexico City 2027";

// Any step that can't happen (the sheet gone after the failure) fails the check instead of stopping the run.
try {
// Closed after the failure: the page shows what was saved (the item gone, the old name).
ed = await openEdit();
await ed.getByRole("button", { name: "Remove Ex Spot" }).click();
await ed.getByLabel("Bucket name").fill("Mexico Dismissed");
failNext = 1;
await ed.getByRole("button", { name: "Save" }).click();
await ed.getByRole("alert").waitFor();
await pageO.waitForTimeout(600);
bp8b.dismiss = { ...(await failedState(ed, "Mexico Dismissed")), removedInDb: has("Ex Spot") };
await shot(pageO, "bp-8b-failed");
await pageO.goBack();
await ed.waitFor({ state: "detached" });
await pageO.locator("li", { hasText: "Ex Spot" }).waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
bp8b.afterClose = { h1: await pageO.getByRole("heading", { level: 1 }).innerText(), exSpot: await pageO.locator("li", { hasText: "Ex Spot" }).count(), progress: (await pageView(pageO)).progress };

// Saved again after the failure: only the rename is sent again, and the page shows both changes.
Object.keys(calls).forEach((k) => (calls[k] = 0));
ed = await openEdit();
await ed.getByRole("button", { name: "Remove Licorería Limantour" }).click();
await ed.getByLabel("Bucket name").fill("Mexico City 2028");
failNext = 1;
await ed.getByRole("button", { name: "Save" }).click();
await ed.getByRole("alert").waitFor();
await pageO.waitForTimeout(600);
bp8b.retry = { ...(await failedState(ed, "Mexico City 2028")), removedInDb: has("Licorería Limantour"), calls: { ...calls } };
await ed.getByRole("button", { name: "Save" }).click();
bp8b.toast = await toast(pageO, "Saved");
await pageO.getByRole("heading", { level: 1, name: "Mexico City 2028" }).waitFor({ timeout: 8000 }).catch(() => {});
bp8b.after = {
  closed: (await pageO.getByRole("dialog", { name: "Edit bucket" }).count()) === 0,
  h1: await pageO.getByRole("heading", { level: 1 }).innerText(),
  rows: (await pageView(pageO)).todo.map((t) => t.split("\n")[0]),
  progress: (await pageView(pageO)).progress,
  calls: { ...calls },
  db: nameOf() + ":" + sql(`select count(*) from public.bucket_items where bucket_id = '${MEX}'`),
};
} catch (e) {
  bp8b.error = String(e.message || e).split("\n")[0];
  await pageO.goto(APP + mexPath);
}
await pageO.unroute("**/rest/v1/rpc/update_bucket");
check(
  "BP-8b. When the removal saves but the rename fails, Edit bucket stays open with the error, the new name and \"1 removed\"; closing it then shows what was saved (item gone, old name); Save again sends only the rename (the removal once), closes with \"Saved\" and the page shows the new name without the item",
  !bp8b.error && failedOk(bp8b.dismiss, "Ex Spot") && bp8b.dismiss.removedInDb === "0" &&
    bp8b.afterClose.h1 === "Mexico City 2027" && bp8b.afterClose.exSpot === 0 && bp8b.afterClose.progress === "2 to do · 1 done" &&
    failedOk(bp8b.retry, "Licorería Limantour") && bp8b.retry.removedInDb === "0" && JSON.stringify(bp8b.retry.calls) === '{"remove_bucket_items":1,"update_bucket":1,"set_bucket_order":0}' &&
    bp8b.toast && bp8b.after.closed && bp8b.after.h1 === "Mexico City 2028" && JSON.stringify(bp8b.after.rows) === '["Baltra Bar"]' && bp8b.after.progress === "1 to do · 1 done" &&
    JSON.stringify(bp8b.after.calls) === '{"remove_bucket_items":1,"update_bucket":2,"set_bucket_order":0}' && bp8b.after.db === "Mexico City 2028:2",
  JSON.stringify(bp8b),
);

// ── BP-8c: Back while a Save is on its way, then Edit again: the late answer leaves the new sheet alone. ──
const bp8c = {};
let releaseHeld = () => {};
let holdNext = false;
let heldSeen = false;
await pageO.route("**/rest/v1/rpc/update_bucket", async (route) => {
  if (!holdNext) return route.continue();
  holdNext = false;
  heldSeen = true;
  await new Promise((r) => (releaseHeld = r));
  await route.continue();
});
try {
  ed = await openEdit();
  await ed.getByLabel("Bucket name").fill("Mexico Slow");
  holdNext = true;
  await ed.getByRole("button", { name: "Save" }).click();
  for (let i = 0; i < 50 && !heldSeen; i++) await pageO.waitForTimeout(100);
  bp8c.held = heldSeen;
  await pageO.goBack();
  await ed.waitFor({ state: "detached" });
  ed = await openEdit();
  await ed.getByLabel("Bucket name").fill("Mexico Second");
  // BP-8b's own "Saved" toast gone first, so any toast after this comes from the late answer.
  await pageO.getByText("Saved", { exact: true }).waitFor({ state: "detached", timeout: 6000 }).catch(() => {});
  const settled = pageO.waitForResponse((r) => r.url().includes("/rest/v1/rpc/update_bucket"), { timeout: 10000 });
  releaseHeld();
  bp8c.status = (await settled).status();
  let lateToast = 0;
  for (let i = 0; i < 15; i++) {
    lateToast += await pageO.getByText("Saved", { exact: true }).count();
    await pageO.waitForTimeout(100);
  }
  // The page behind shows what the first Save committed; the new sheet stays as it was.
  await pageO.getByRole("heading", { level: 1, name: "Mexico Slow" }).waitFor({ timeout: 8000 }).catch(() => {});
  await pageO.waitForTimeout(800);
  bp8c.after = {
    open: await pageO.getByRole("dialog", { name: "Edit bucket" }).isVisible(),
    name: await pageO.getByRole("dialog", { name: "Edit bucket" }).getByLabel("Bucket name").inputValue({ timeout: 2000 }).catch(() => null),
    error: await pageO.getByRole("dialog", { name: "Edit bucket" }).getByRole("alert").count(),
    savedToast: lateToast,
    h1: await pageO.getByRole("heading", { level: 1 }).innerText(),
    db: nameOf(),
    at: where(pageO),
  };
  await ed.getByRole("button", { name: "Save" }).click();
  bp8c.toast = await toast(pageO, "Saved");
  await pageO.getByRole("heading", { level: 1, name: "Mexico Second" }).waitFor({ timeout: 8000 }).catch(() => {});
  bp8c.final = { closed: (await pageO.getByRole("dialog", { name: "Edit bucket" }).count()) === 0, h1: await pageO.getByRole("heading", { level: 1 }).innerText(), db: nameOf(), at: where(pageO) };
  // Back from here leaves the bucket page (no stray sheet entry left behind).
} catch (e) {
  bp8c.error = String(e.message || e).split("\n")[0];
  releaseHeld();
  await pageO.goto(APP + mexPath);
}
await pageO.unroute("**/rest/v1/rpc/update_bucket");
check(
  "BP-8c. Back while a rename is on its way, then Edit again and type: when the first Save finishes it doesn't close the new sheet or change its text (no toast, no error); the page behind shows the committed name; the new sheet then saves normally",
  !bp8c.error && bp8c.held && bp8c.status === 200 && bp8c.after.open && bp8c.after.name === "Mexico Second" && bp8c.after.error === 0 && bp8c.after.savedToast === 0 &&
    bp8c.after.h1 === "Mexico Slow" && bp8c.after.db === "Mexico Slow" && bp8c.after.at === mexPath &&
    bp8c.toast && bp8c.final.closed && bp8c.final.h1 === "Mexico Second" && bp8c.final.db === "Mexico Second" && bp8c.final.at === mexPath,
  JSON.stringify(bp8c),
);

// ── BP-9b: a Delete still on its way when the sheet closes: only the bucket's own page is left for Profile. ──
const bp9b = {};
let releaseDelete = () => {};
let holdDelete = false;
let deleteSeen = false;
await pageO.route("**/rest/v1/rpc/delete_bucket", async (route) => {
  if (!holdDelete) return route.continue();
  holdDelete = false;
  deleteSeen = true;
  await new Promise((r) => (releaseDelete = r));
  await route.continue();
});
const lateDelete = async (slug, then) => {
  await pageO.goto(APP + `/${handleO}/buckets/${slug}`);
  await pageO.getByRole("heading", { level: 1 }).waitFor();
  const d = await openEdit();
  await d.getByRole("button", { name: "Delete bucket" }).click();
  holdDelete = true;
  deleteSeen = false;
  await d.getByRole("button", { name: "Tap again to delete" }).click();
  for (let i = 0; i < 50 && !deleteSeen; i++) await pageO.waitForTimeout(100);
  await pageO.goBack();
  await d.waitFor({ state: "detached" });
  await then();
  const before = where(pageO);
  const settled = pageO.waitForResponse((r) => r.url().includes("/rest/v1/rpc/delete_bucket"), { timeout: 10000 });
  releaseDelete();
  const status = (await settled).status();
  await pageO.waitForTimeout(1500);
  return { held: deleteSeen, status, before, after: where(pageO), rows: sql(`select count(*) from public.buckets where owner_id = '${uidO}' and slug = '${slug}'`) };
};
try {
  asOwner(`select public.create_bucket('Late delete one', '⭐', '${THEME[0]}')`);
  asOwner(`select public.create_bucket('Late delete two', '⭐', '${THEME[0]}')`);
  // Moved on inside the app (the owner link, then Explore) while it was on its way: that page stays.
  bp9b.away = await lateDelete("late-delete-one", async () => {
    await pageO.getByRole("link", { name: new RegExp(`@${handleO}`) }).click();
    await pageO.waitForURL("**/profile");
    await pageO.getByRole("link", { name: /^Explore/ }).click();
    await pageO.waitForURL("**/explore");
  });
  bp9b.awayExplore = await pageO.getByRole("link", { name: /^Explore/ }).getAttribute("aria-current");
  // Still on the bucket's page: it leaves for Profile › Buckets as before.
  bp9b.stayed = await lateDelete("late-delete-two", async () => {});
} catch (e) {
  bp9b.error = String(e.message || e).split("\n")[0];
  releaseDelete();
}
await pageO.unroute("**/rest/v1/rpc/delete_bucket");
await pageO.goto(APP + mexPath);
await pageO.getByRole("heading", { level: 1 }).waitFor();
check(
  "BP-9b. A Delete still on its way when Edit bucket closes deletes the bucket all the same; a page opened since (Explore) stays open; still on the bucket's page, it lands on Profile › Buckets",
  !bp9b.error && bp9b.away.held && bp9b.away.status === 200 && bp9b.away.rows === "0" && bp9b.away.before === "/explore" && bp9b.away.after === "/explore" &&
    bp9b.stayed.held && bp9b.stayed.status === 200 && bp9b.stayed.rows === "0" && bp9b.stayed.before === `/${handleO}/buckets/late-delete-two` && bp9b.stayed.after === "/profile?tab=buckets",
  JSON.stringify(bp9b),
);

// ── BP-9: Delete bucket moves its items to Unsorted, which shows as a tile. ──
const bp9 = {};
ed = await openEdit();
await ed.getByRole("button", { name: "Delete bucket" }).click();
bp9.confirm = await ed.getByRole("button", { name: "Tap again to delete" }).count();
bp9.still = sql(`select count(*) from public.buckets where id = '${MEX}'`);
await ed.getByRole("button", { name: "Tap again to delete" }).click();
bp9.toast = await toast(pageO, "Bucket deleted. Its picks moved to Unsorted.");
await pageO.waitForURL("**/profile?tab=buckets");
await pageO.locator("a[aria-label^='Unsorted']").waitFor();
bp9.tiles = (await tiles(pageO)).map((t) => t.label);
bp9.db = sql(`select count(*) filter (where bucket_id is null) || '/' || count(*) from public.bucket_items where owner_id = '${uidO}'`);
await shot(pageO, "bp-9-unsorted");
await pageO.locator("a[aria-label^='Unsorted']").click();
await pageO.getByRole("heading", { level: 1, name: "Unsorted" }).waitFor();
bp9.unsorted = { at: new URL(pageO.url()).pathname, edit: await pageO.getByRole("button", { name: /· Edit bucket$/ }).count(), foot: (await pageView(pageO)).foot };
check(
  "BP-9. Delete bucket asks \"Tap again to delete\" first; then the bucket goes with \"Bucket deleted. Its picks moved to Unsorted.\", its 2 items are in Unsorted, which shows as a tile last and opens its own Private page (no Edit)",
  bp9.confirm === 1 && bp9.still === "1" && bp9.toast && JSON.stringify(bp9.tiles) === '["Secret plans: 0 left, 0 done","Hidden gems: 0 left, 0 done","Unsorted: 1 left, 1 done"]' &&
    bp9.db === "2/2" && bp9.unsorted.at === `/${handleO}/buckets/unsorted` && bp9.unsorted.edit === 0 && bp9.unsorted.foot === "Only you can see this bucket.",
  JSON.stringify(bp9),
);

// BP-4 (end): an old username forwards to the current one.
psql(`update public.profiles set handle = '${handleO}x' where id = '${uidO}'`, false);
await pageS.goto(APP + `/${handleO}/buckets/hidden-gems`);
await pageS.getByRole("heading", { level: 1 }).waitFor();
const moved = new URL(pageS.url()).pathname;
check("BP-4b. A bucket's address under an old username forwards to the current one", moved === `/${handleO}x/buckets/hidden-gems`, moved);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
