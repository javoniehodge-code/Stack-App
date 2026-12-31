// Profile tabs pack (Dec 31; TP-1 to TP-22): your profile's Stacks, Lists, Saved and Drafts tabs and their second rows,
// tab addresses and old links, swipe, Select with its dark bar (Make private / Make public, Remove, Undo repost, Delete),
// the one-time lock notes, empty tabs and first-time screens, someone else's Stacks, Lists and Reposts with Follow, the
// signed-out profile, what others can't open, the desktop boxes, and Back in Settings opened from your profile. Replaces the six-tab pill bar checks (P2, P3, P9).
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (tabs.<run>.*@stack.test) and their
// Stacks, lists, saves, reposts and drafts, and removes them at the end.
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
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const desk = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage(); // A, the owner, with a bit of everything
const uid = await signUp(page, "a");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, with nothing; visits A
const uidB = await signUp(pageB, "b");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const handleB = sql(`select handle from public.profiles where id = '${uidB}'`);
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (pg = page) => pg.waitForTimeout(700);
const tabs = (pg = page) => pg.getByRole("tablist", { name: "Profile" });
const tab = (name, pg = page) => tabs(pg).getByRole("tab", { name, exact: true });
const tabNames = async (pg = page) => (await tabs(pg).getByRole("tab").allInnerTexts()).map((t) => t.trim());
const selectedTab = async (pg = page) => (await tabs(pg).getByRole("tab", { selected: true }).innerText()).trim();
const segment = (name, pg = page) => pg.getByRole("button", { name, exact: true }).and(pg.locator("[aria-pressed]"));
const pressed = async (name, pg = page) => (await segment(name, pg).getAttribute("aria-pressed")) === "true";
const open = async (path, pg = page) => {
  await pg.goto(APP + path);
  await tabs(pg).waitFor();
  await settle(pg);
};
const seen = (text, pg = page) => pg.getByText(text, { exact: true }).first().isVisible().catch(() => false);
const dock = (pg = page) => pg.getByRole("region", { name: /selected$/ });

// A: a Public and a Private Stack, a public and a private list (the first with 1 of 2 ticked), B's Stack saved and
// reposted, and a draft. B gets one Public Stack of their own, for A to save and repost.
const line = () => `{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}`;
const stack = (owner, title, vis) =>
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) values ('${owner}', '${title}', '[{"label":null,"lines":[${line()}]}]', 'published', '${vis}', 1, '🍜', '#f6c45d') returning id`,
    false,
  ).split("\n")[0];
const pubA = `Pub A ${RUN}`, privA = `Priv A ${RUN}`, pubB = `Pub B ${RUN}`;
const pubAId = stack(uid, pubA, "public");
stack(uid, privA, "private");
const pubBId = stack(uidB, pubB, "public");
psql(`insert into public.saves (user_id, stack_id) values ('${uid}', '${pubBId}')`, false);
psql(`insert into public.reposts (user_id, stack_id) values ('${uid}', '${pubBId}')`, false);
const listPub = `Trip ${RUN}`.slice(0, 40), listPriv = `Gifts ${RUN}`.slice(0, 40);
const listPubId = psql(`insert into public.buckets (owner_id, name, emoji, color, visibility, slug) values ('${uid}', '${listPub}', '✈️', '#a9c7ff', 'public', 'trip-${RUN}') returning id`, false).split("\n")[0];
psql(`insert into public.buckets (owner_id, name, emoji, color, slug) values ('${uid}', '${listPriv}', '🎨', '#ff9ecb', 'gifts-${RUN}')`, false);
psql(`insert into public.bucket_items (owner_id, bucket_id, kind, copy, position, done_at) values ('${uid}', '${listPubId}', 'note', '{"heading":"Museum","note":null,"tags":[],"link":null,"stack_title":null,"author":null}', 0, now()), ('${uid}', '${listPubId}', 'note', '{"heading":"Tacos","note":null,"tags":[],"link":null,"stack_title":null,"author":null}', 1, null)`, false);
psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":1,"title":"Draft one ${RUN}","sections":[{"label":"","lines":[${line()}]}]}', 'build')`, false);

// TP-1: your four tabs, 38 tall on a phone, Stacks first; no counts; the open one black with a 3px line.
{
  await open("/profile");
  const names = await tabNames();
  const box = await tab("Stacks").evaluate((el) => {
    const c = getComputedStyle(el), after = getComputedStyle(el, "::after"), r = el.getBoundingClientRect();
    // The tap area: what's under a point 3px above and below the tab is still the tab.
    const hit = (y) => document.elementFromPoint(r.left + r.width / 2, y)?.closest('[role="tab"]') === el;
    return { h: Math.round(r.height), sel: el.getAttribute("aria-selected"), color: c.color, tapTop: hit(r.top - 2), tapBottom: hit(r.bottom + 2), line: after.height };
  });
  const other = await tab("Lists").evaluate((el) => getComputedStyle(el).color);
  const widths = await tabs().getByRole("tab").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  await shot(page, "tp-1-tabs");
  check(
    "TP-1. Your tabs are Stacks, Lists, Saved, Drafts with equal widths, Stacks open first; 38px tall with a taller tap area; the open one darker than the rest; no counts",
    names.join(",") === "Stacks,Lists,Saved,Drafts" && box.sel === "true" && box.h === 38 && (box.tapTop || box.tapBottom) && box.color !== other && Math.max(...widths) - Math.min(...widths) <= 1 && !names.some((n) => /\d/.test(n)),
    JSON.stringify({ names, box, other, widths }),
  );
}

// TP-2: each tab is its own address, Back goes to the tab before; old links open the matching place.
{
  await tab("Lists").click();
  await settle();
  const lists = new URL(page.url()).searchParams.get("tab");
  await tab("Saved").click();
  await settle();
  const saved = new URL(page.url()).searchParams.get("tab");
  await page.goBack();
  await settle();
  const backTo = await selectedTab();
  const old = {};
  await open("/profile?tab=reposts");
  old.reposts = (await selectedTab()) === "Saved" && (await pressed("Reposts"));
  await open("/profile?list=private");
  old.private = (await selectedTab()) === "Stacks" && (await pressed("Private"));
  await open("/profile?tab=buckets");
  old.buckets = (await selectedTab()) === "Lists";
  await open("/profile?tab=connect");
  old.connect = (await selectedTab()) === "Stacks";
  check(
    "TP-2. Tapping Lists and Saved changes the address (?tab=lists, ?tab=saved) and Back returns to Lists; ?tab=reposts opens Saved › Reposts, ?list=private Stacks › Private, ?tab=buckets Lists, ?tab=connect Stacks",
    lists === "lists" && saved === "saved" && backTo === "Lists" && Object.values(old).every(Boolean),
    JSON.stringify({ lists, saved, backTo, old }),
  );
}

// TP-3: Stacks' second row: Public and Private, then View and Select (and Search, left of View, once there are 7);
// each shows its own Stacks.
{
  await open("/profile");
  const buttons = {};
  for (const n of ["Show as list", "Select"]) buttons[n] = await page.getByRole("button", { name: n, exact: true }).isVisible();
  const fewNoSearch = (await page.getByRole("button", { name: "Search", exact: true }).count()) === 0;
  const publicShows = (await seen(pubA)) && !(await seen(privA));
  await segment("Private").click();
  await settle();
  const privateShows = (await seen(privA)) && !(await seen(pubA)) && new URL(page.url()).searchParams.get("list") === "private";
  await shot(page, "tp-3-private");
  psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color) select '${uid}', 'More ' || g || ' ${RUN}', '[{"label":null,"lines":[${line()}]}]', 'published', 'public', 1, '🍜', '#f6c45d' from generate_series(1, 6) g`, false);
  await open("/profile");
  const order = await page.evaluate(() => {
    const x = (n) => document.querySelector(`button[aria-label="${n}"]`)?.getBoundingClientRect().left ?? -1;
    return x("Search") >= 0 && x("Search") < x("Show as list") && x("Show as list") < x("Select");
  });
  check(
    "TP-3. Stacks has Public and Private (?list=private), then Show as list and Select; Search appears left of View from 7 Stacks; Public shows only the Public Stack, Private only the Private one",
    Object.values(buttons).every(Boolean) && fewNoSearch && publicShows && privateShows && order,
    JSON.stringify({ buttons, fewNoSearch, publicShows, privateShows, order }),
  );
}

// TP-4: on a phone, a sideways swipe changes tabs; a short or mostly up-and-down one doesn't.
{
  await open("/profile");
  const swipe = (dx, dy) =>
    page.evaluate(
      ([dx, dy]) =>
        new Promise((done) => {
          const el = document.getElementById("profile-tab-panel");
          const r = el.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + 120;
          const t = (cx, cy) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy });
          el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(x, y)], changedTouches: [t(x, y)] }));
          setTimeout(() => {
            el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(x + dx, y + dy)] }));
            setTimeout(done, 400);
          }, 150);
        }),
      [dx, dy],
    );
  await swipe(-150, 10);
  const left = await selectedTab();
  await swipe(150, 0);
  const right = await selectedTab();
  await swipe(-40, 0);
  const short = await selectedTab();
  await swipe(-120, 160);
  const steep = await selectedTab();
  check("TP-4. Swiping left opens Lists, right goes back to Stacks; a short swipe or a mostly vertical one does nothing", left === "Lists" && right === "Stacks" && short === "Stacks" && steep === "Stacks", JSON.stringify({ left, right, short, steep }));
}

// TP-5: Select on Stacks: Cancel in place of the buttons, a circle on each, the dark bar with Make private and Delete
// once something is picked, replacing the bottom bar; Make private moves it; changing tabs ends Select.
{
  await open("/profile");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await settle();
  const cancel = await page.getByRole("button", { name: "Cancel" }).isVisible();
  const noButtons = !(await page.getByRole("button", { name: "Search", exact: true }).isVisible().catch(() => false));
  const circles = await page.locator("[class*=tileCheck]").count();
  const barBefore = await dock().count();
  await page.getByText(pubA, { exact: true }).click();
  await settle();
  const bar = { text: (await dock().innerText()).replace(/\s+/g, " "), nav: await page.getByRole("navigation", { name: "Main" }).count() };
  const actions = { priv: await dock().getByRole("button", { name: "Make private" }).isVisible(), del: await dock().getByRole("button", { name: /^Delete 1/ }).isVisible() };
  await shot(page, "tp-5-select");
  await dock().getByRole("button", { name: "Make private" }).click();
  await dock().waitFor({ state: "detached" });
  await settle();
  const vis = sql(`select visibility from public.stacks where id = '${pubAId}'`);
  const ended = await page.getByRole("button", { name: "Select", exact: true }).isVisible();
  // Changing tabs ends Select.
  await segment("Private").click();
  await settle();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await settle();
  await tab("Lists").click();
  await settle();
  await tab("Stacks").click();
  await settle();
  const endedByTab = !(await page.getByRole("button", { name: "Cancel" }).isVisible().catch(() => false));
  // Put it back for the visitor checks.
  psql(`update public.stacks set visibility = 'public' where id = '${pubAId}'`, false);
  check(
    "TP-5. Select shows Cancel in place of Search/View/Select and a circle on each Stack; picking one brings the dark bar (1 selected, Make private, Delete) in place of the bottom bar; Make private makes it private and ends Select; changing tabs ends Select",
    cancel && noButtons && circles >= 1 && barBefore === 0 && /1 selected/.test(bar.text) && bar.nav === 0 && actions.priv && actions.del && vis === "private" && ended && endedByTab,
    JSON.stringify({ cancel, noButtons, circles, barBefore, bar, actions, vis, ended, endedByTab }),
  );
}

// TP-6: Lists: public and private lists apart, the progress bar, Make public from Private.
{
  await open("/profile?tab=lists");
  // Create a list: black with a white + (light with a dark + in dark mode); Select stays grey (Javonie, Dec 31).
  const colours = async () => page.evaluate(() => {
    const c = (n) => { const el = document.querySelector(`button[aria-label="${n}"]`); const st = getComputedStyle(el); return [st.backgroundColor, st.color, Math.round(el.getBoundingClientRect().width)]; };
    return { create: c("Create a list"), select: c("Select") };
  });
  const light = await colours();
  await page.evaluate(() => document.documentElement.setAttribute("data-scheme", "dark"));
  const dark = await colours();
  await shot(page, "tp-6-create-dark");
  await page.evaluate(() => document.documentElement.setAttribute("data-scheme", "light"));
  const plusOk = light.create[0] === "rgb(23, 19, 31)" && light.create[1] === "rgb(255, 255, 255)" && dark.create[0] === "rgb(244, 241, 248)" && dark.create[1] === "rgb(23, 19, 31)" && light.create[2] === light.select[2] && light.select[0] !== light.create[0];
  const pub = (await seen(listPub)) && !(await seen(listPriv));
  const barW = await page.locator("[class*=plTileBar] > span").first().evaluate((el) => el.style.width || getComputedStyle(el).width);
  await segment("Private").click();
  await settle();
  const priv = (await seen(listPriv)) && !(await seen(listPub));
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await settle();
  await page.getByText(listPriv, { exact: true }).click();
  const make = dock().getByRole("button", { name: "Make public" });
  const offered = await make.isVisible();
  await make.click();
  await dock().waitFor({ state: "detached" });
  await settle();
  const vis = sql(`select visibility from public.buckets where owner_id = '${uid}' and name = '${listPriv}'`);
  await shot(page, "tp-6-lists");
  check(
    "TP-6. Create a list is black with a white + (light with a dark + in dark mode), as big as the grey Select; Lists › Public shows the public list (with its progress bar) and not the private one, Private the other way round; Select › Make public makes the private list public",
    pub && /50%/.test(barW) && priv && offered && vis === "public" && plusOk,
    JSON.stringify({ light, dark, pub, barW, priv, offered, vis }),
  );
  psql(`update public.buckets set visibility = 'private' where owner_id = '${uid}' and name = '${listPriv}'`, false);
}

// TP-7: Saved: the one-time lock line, gone for good once closed; Saved and Reposts; Remove and Undo repost.
{
  // TP-2 already opened Saved once on this device, so its line was used up then; start again as a first visit.
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("tundra:note:")).forEach((k) => localStorage.removeItem(k)));
  await open("/profile?tab=saved");
  const note = page.getByRole("note");
  const text = await note.innerText().catch(() => "");
  await note.getByRole("button", { name: "Close" }).click();
  await settle();
  await open("/profile?tab=saved");
  const gone = (await page.getByRole("note").count()) === 0;
  const savedShows = await seen(pubB);
  await segment("Reposts").click();
  await settle();
  const repostShows = await seen(pubB);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByText(pubB, { exact: true }).click();
  const undo = dock().getByRole("button", { name: "Undo repost" });
  const undoShown = await undo.isVisible();
  await undo.click();
  await dock().waitFor({ state: "detached" });
  await settle();
  const reposts = sql(`select count(*) from public.reposts where user_id = '${uid}'`);
  await segment("Saved").click();
  await settle();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await settle();
  // In Select the bookmark gives way to the check circle: a tap on that corner picks the tile, it doesn't unsave it
  // (Javonie, Dec 31), the same as Reposts.
  const bookmarks = await page.getByRole("button", { name: /^Unsave / }).count();
  const card = page.locator("[data-tile-id]", { hasText: pubB }).first();
  const b = await card.boundingBox();
  await page.mouse.click(b.x + b.width - 24, b.y + 24);
  await settle();
  const corner = { picked: await card.getAttribute("aria-checked"), stillSaved: sql(`select count(*) from public.saves where user_id = '${uid}'`) };
  await shot(page, "tp-7-saved-select");
  const remove = dock().getByRole("button", { name: "Remove" });
  const removeShown = await remove.isVisible();
  await remove.click();
  await dock().waitFor({ state: "detached" });
  await settle();
  const saves = sql(`select count(*) from public.saves where user_id = '${uid}'`);
  const empty = await seen("No Saves Yet");
  check(
    "TP-7. Saved shows \"Only you see what you save. Your reposts are public.\" once (closed, it stays gone); Saved and Reposts each list B's Stack; in Select a Saved tile's corner picks it (no bookmark to unsave); Undo repost and Remove take them away; then \"No Saves Yet\"",
    text.includes("Only you see what you save. Your reposts are public.") && gone && bookmarks === 0 && corner.picked === "true" && corner.stillSaved === "1" && savedShows && repostShows && undoShown && reposts === "0" && removeShown && saves === "0" && empty,
    JSON.stringify({ text, gone, bookmarks, corner, savedShows, repostShows, undoShown, reposts, removeShown, saves, empty }),
  );
  // Back for the visitor's Reposts tab.
  psql(`insert into public.reposts (user_id, stack_id) values ('${uid}', '${pubBId}')`, false);
}

// TP-8: Drafts: its lock line, the draft, Select › Delete asks first (the confirm stays).
{
  await open("/profile?tab=drafts");
  const text = await page.getByRole("note").innerText().catch(() => "");
  const draft = await seen(`Draft one ${RUN}`);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByText(`Draft one ${RUN}`, { exact: true }).click();
  const actions = await dock().getByRole("button").allInnerTexts();
  await dock().getByRole("button", { name: /^Delete 1/ }).click();
  const confirm = await page.getByRole("alertdialog").isVisible();
  await page.keyboard.press("Escape");
  await settle();
  const kept = sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
  check("TP-8. Drafts shows \"Only you see your drafts.\" and the draft; its dark bar has only Delete, which asks first", text.includes("Only you see your drafts.") && draft && actions.filter((t) => t.trim()).length === 0 && confirm && kept === "1", JSON.stringify({ text, draft, actions, confirm, kept }));
}

// TP-9: C, a new account with nothing yet: the first-time screens (character, gradient button, no second row) and the empty tabs.
{
  const ctxC = await browser.newContext(phone);
  const pageC = await ctxC.newPage();
  await signUp(pageC, "c");
  await open("/profile", pageC);
  const stacks = { heading: await seen("I’m feeling a little empty", pageC), button: await pageC.locator("main").getByRole("button", { name: "Create a Stack" }).isVisible(), row: await pageC.getByRole("button", { name: "Select", exact: true }).count(), art: await pageC.locator("main svg").filter({ has: pageC.locator("path") }).count() };
  const grad = await pageC.locator("main").getByRole("button", { name: "Create a Stack" }).evaluate((el) => getComputedStyle(el).backgroundImage);
  await shot(pageC, "tp-9-first-stacks");
  await tab("Lists", pageC).click();
  await settle(pageC);
  const lists = (await seen("Got plans for me?", pageC)) && (await pageC.locator("main").getByRole("button", { name: "Create a list" }).isVisible());
  await tab("Saved", pageC).click();
  await settle(pageC);
  const saved = await seen("No Saves Yet", pageC);
  await segment("Reposts", pageC).click();
  await settle(pageC);
  const reposts = await seen("No Reposts Yet", pageC);
  await tab("Drafts", pageC).click();
  await settle(pageC);
  const drafts = await seen("No Drafts Yet", pageC);
  const dimmed = await pageC.getByRole("button", { name: "Select", exact: true }).isDisabled();
  await ctxC.close();
  check(
    "TP-9. With nothing yet: Stacks shows the first-time screen (\"I’m feeling a little empty\", gradient Create a Stack, no second row), Lists \"Got plans for me?\" with Create a list; Saved, Reposts and Drafts say No Saves / Reposts / Drafts Yet with Select dimmed",
    stacks.heading && stacks.button && stacks.row === 0 && /gradient/.test(grad) && lists && saved && reposts && drafts && dimmed,
    JSON.stringify({ stacks, grad, lists, saved, reposts, drafts, dimmed }),
  );
}

// TP-10: B visits A: Stacks, Lists, Reposts; only public things; read-only list progress; Follow solid, then Following.
{
  await open(`/${handle}`, pageB);
  const names = await tabNames(pageB);
  const stacks = (await seen(pubA, pageB)) && !(await seen(privA, pageB));
  await tab("Lists", pageB).click();
  await settle(pageB);
  const lists = (await seen(listPub, pageB)) && !(await seen(listPriv, pageB));
  await tab("Reposts", pageB).click();
  await settle(pageB);
  const reposts = await seen(pubB, pageB);
  const follow = pageB.getByRole("button", { name: "Follow", exact: true });
  const solid = await follow.evaluate((el) => getComputedStyle(el).backgroundColor);
  await follow.click();
  await pageB.getByRole("button", { name: "Following", exact: true }).waitFor();
  const grey = await pageB.getByRole("button", { name: "Following", exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
  await shot(pageB, "tp-10-visitor");
  // The list page: progress shows, but there's nothing to tick.
  await pageB.goto(APP + `/${handle}/lists/trip-${RUN}`);
  await pageB.getByText("Museum").first().waitFor();
  const ticks = await pageB.getByRole("checkbox").count();
  check(
    "TP-10. A visitor sees Stacks, Lists, Reposts; only A's Public Stack and public list; A's repost; Follow is solid and turns grey Following; the public list opens with nothing to tick",
    names.join(",") === "Stacks,Lists,Reposts" && stacks && lists && reposts && solid !== grey && ticks === 0,
    JSON.stringify({ names, stacks, lists, reposts, solid, grey, ticks }),
  );
}

// TP-11: A visits B: every empty tab says so.
{
  await open(`/${handleB}`);
  const st = (await tab("Stacks").isVisible()) && (await seen(pubB));
  await tab("Lists").click();
  await settle();
  const li = await seen("No Lists Yet");
  psql(`delete from public.reposts where user_id = '${uidB}'`, false);
  await tab("Reposts").click();
  await settle();
  const re = await seen("No Reposts Yet");
  await shot(page, "tp-11-empty-visitor");
  check("TP-11. On B's profile, Lists says \"No Lists Yet\" and Reposts \"No Reposts Yet\"", st && li && re, JSON.stringify({ st, li, re }));
}

// TP-12: signed out: the same three tabs, the logo and Sign in, only public things.
{
  const ctxO = await browser.newContext(phone);
  const po = await ctxO.newPage();
  await open(`/${handle}`, po);
  const names = await tabNames(po);
  const signIn = await po.getByRole("link", { name: "Sign in" }).or(po.getByRole("button", { name: "Sign in" })).first().isVisible();
  const stacks = (await seen(pubA, po)) && !(await seen(privA, po));
  await tab("Lists", po).click();
  await settle(po);
  const lists = (await seen(listPub, po)) && !(await seen(listPriv, po));
  await tab("Reposts", po).click();
  await settle(po);
  const reposts = await seen(pubB, po);
  await shot(po, "tp-12-signed-out");
  check("TP-12. Signed out, A's profile has Stacks, Lists, Reposts and Sign in, and shows only public things", names.join(",") === "Stacks,Lists,Reposts" && signIn && stacks && lists && reposts, JSON.stringify({ names, signIn, stacks, lists, reposts }));
  await ctxO.close();
}

// TP-13: what others can't open: A's private Stack, Saved and Drafts, even by address or through the API.
{
  const privId = sql(`select id from public.stacks where author_id = '${uid}' and visibility = 'private'`);
  const slug = sql(`select slug from public.stacks where id = '${privId}'`);
  await pageB.goto(APP + `/${handle}/${slug}`);
  await settle(pageB);
  const stackHidden = !(await seen(privA, pageB));
  const tokB = await pageB.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.includes("auth-token"));
    if (k) return JSON.parse(localStorage.getItem(k)).access_token;
    const c = document.cookie.split("; ").filter((x) => x.includes("auth-token")).map((x) => x.split("=").slice(1).join("=")).join("");
    return c.startsWith("base64-") ? JSON.parse(atob(c.slice(7).replace(/-/g, "+").replace(/_/g, "/"))).access_token : null;
  });
  const api = async (path, token) => (await (await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: process.env.ANON_KEY, authorization: `Bearer ${token || process.env.ANON_KEY}` } })).json());
  const asB = { saves: await api(`saves?user_id=eq.${uid}&select=stack_id`, tokB), drafts: await api(`drafts?owner_id=eq.${uid}&select=id`, tokB), priv: await api(`stacks?id=eq.${privId}&select=id`, tokB), privList: await api(`buckets?owner_id=eq.${uid}&visibility=eq.private&select=id`, tokB) };
  const asAnon = { saves: await api(`saves?user_id=eq.${uid}&select=stack_id`), drafts: await api(`drafts?owner_id=eq.${uid}&select=id`), priv: await api(`stacks?id=eq.${privId}&select=id`), privList: await api(`buckets?owner_id=eq.${uid}&visibility=eq.private&select=id`) };
  // Nothing comes back: an empty list, or a refusal (signed out can't read drafts at all).
  const none = (o) => Object.values(o).every((v) => (Array.isArray(v) && v.length === 0) || v?.code === "42501");
  check("TP-13. Signed in as B and signed out, A's private Stack doesn't open by its address, and the API returns none of A's saves, drafts, private Stack or private lists", stackHidden && tokB && none(asB) && none(asAnon), JSON.stringify({ stackHidden, tok: !!tokB, asB, asAnon }));
}

// TP-14: lists start private, and the feed never shows one.
{
  const def = sql(`select column_default from information_schema.columns where table_schema = 'public' and table_name = 'buckets' and column_name = 'visibility'`);
  await open("/profile?tab=lists");
  await page.getByRole("button", { name: "Create a list" }).first().click();
  const nameField = page.getByRole("dialog").getByRole("textbox").first();
  await nameField.fill(`New ${RUN}`.slice(0, 40));
  await page.getByRole("dialog").getByRole("button", { name: /^(Create|Save|Done)/ }).last().click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await settle();
  const made = sql(`select visibility from public.buckets where owner_id = '${uid}' and name = 'New ${RUN}'`);
  // Someone else's feed (B follows A since TP-10): none of A's lists, public or private.
  await pageB.goto(APP + "/");
  await settle(pageB);
  for (const t of ["For you", "Following"]) {
    const b = pageB.getByRole("button", { name: t, exact: true }).or(pageB.getByRole("tab", { name: t, exact: true })).first();
    if (await b.isVisible().catch(() => false)) await b.click();
    await settle(pageB);
    if ((await seen(listPub, pageB)) || (await seen(listPriv, pageB))) break;
  }
  const inFeed = (await seen(listPub, pageB)) || (await seen(listPriv, pageB));
  check("TP-14. A new list starts private (and so does the column's default), and none of A's lists shows in B's feed", /'private'/.test(def) && made === "private" && !inFeed, JSON.stringify({ def, made, inFeed }));
}

// TP-15: the keyboard: arrows move between tabs and open them.
{
  await open("/profile");
  await tab("Stacks").focus();
  await page.keyboard.press("ArrowRight");
  await settle();
  const next = await selectedTab();
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("End");
  await settle();
  const end = await selectedTab();
  check("TP-15. With the keyboard, → on Stacks opens Lists (and focuses it); End opens Drafts", next === "Lists" && focused === "Lists" && end === "Drafts", JSON.stringify({ next, focused, end }));
}

// TP-16: Feedback centred in the top row on a phone, clear of Back, Share and ⋯ at 375.
{
  await page.setViewportSize({ width: 375, height: 812 });
  await open("/profile");
  const r = await page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const f = box(document.querySelector("[data-feedback-button]"));
    const others = [...document.querySelectorAll('[aria-label="Back"], [data-bar="share"], [data-bar="more"]')].map(box);
    return { mid: Math.round(f.left + f.width / 2), overlap: others.some((o) => o.left < f.right && o.right > f.left && o.top < f.bottom && o.bottom > f.top) };
  });
  check("TP-16. On a 375px phone, Feedback sits in the middle of the top row and overlaps nothing", Math.abs(r.mid - 187.5) <= 2 && !r.overlap, JSON.stringify(r));
  await page.setViewportSize(phone.viewport);
}

// TP-17 to TP-19: the desktop boxes.
{
  const ctxD = await browser.newContext({ ...desk, storageState: await ctx.storageState() });
  const pd = await ctxD.newPage();
  await open("/profile", pd);
  const m = await pd.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const left = r("[class*=profileBox]"), right = r("[class*=tabsBox]"), main = document.querySelector("main");
    const tab = document.querySelector('[role="tab"]').getBoundingClientRect();
    const fb = r("[data-feedback-button]"), back = r('[aria-label="Back"]');
    const edit = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit profile")?.getBoundingClientRect();
    const share = r('[data-bar="share"]'), more = r('[data-bar="more"]');
    const tiles = [...document.querySelectorAll("[class*=tileGrid] > *")].map((t) => Math.round(t.getBoundingClientRect().top));
    return {
      bg: getComputedStyle(main).backgroundColor,
      leftW: Math.round(left.width), gap: Math.round(right.left - left.right), top: Math.round(left.top - main.getBoundingClientRect().top),
      tabH: Math.round(tab.height), fbRight: Math.round(left.right - fb.right), fbLevel: Math.abs(fb.top + fb.height / 2 - (back.top + back.height / 2)) <= 2,
      shareUnder: share.top > edit.bottom && more.top > edit.bottom && Math.abs(share.top - more.top) <= 1, shareLabel: document.querySelector('[data-bar="share"]').innerText.trim(), moreLabel: document.querySelector('[data-bar="more"]').innerText.trim(),
      perRow: tiles.filter((t) => t === tiles[0]).length, editH: Math.round(edit.height),
    };
  });
  await shot(pd, "tp-17-desktop");
  check(
    "TP-17. On a desktop your profile is two boxes on #f4f3f5, 24px apart and from the top: the left 320 wide with Feedback top right level with Back, Share and Settings under Edit profile (38 tall); the right with 50px tabs (about 70% of the pack's 72, Javonie Dec 31)",
    m.bg === "rgb(244, 243, 245)" && m.leftW === 320 && m.gap === 24 && m.top === 24 && m.tabH === 50 && m.fbRight === 16 && m.fbLevel && m.shareUnder && m.shareLabel === "Share" && m.moreLabel === "Settings" && m.editH === 38,
    JSON.stringify(m),
  );
  // Three across (two when tight).
  const across = async () => pd.evaluate(() => { const t = [...document.querySelectorAll("[class*=tileGrid] > *")].map((x) => Math.round(x.getBoundingClientRect().top)); return t.filter((y) => y === t[0]).length; });
  const wide = await across();
  await pd.setViewportSize({ width: 1000, height: 900 });
  await settle(pd);
  const tight = await across();
  check("TP-18. Stacks sit three across on a wide window and two across when the box is narrower", wide === 3 && tight === 2, JSON.stringify({ wide, tight }));
  await pd.setViewportSize(desk.viewport);
  await settle(pd);
  // Select's bar sits at the bottom of the right box; the tabs stay put when the box scrolls.
  await pd.getByRole("button", { name: "Select", exact: true }).click();
  await pd.getByText(pubA, { exact: true }).click();
  await settle(pd);
  const d = await pd.evaluate(() => {
    const box = document.querySelector("[class*=tabsBox]").getBoundingClientRect(), bar = document.querySelector('[role="region"][aria-label$="selected"]').getBoundingClientRect();
    return { inside: bar.left >= box.left && bar.right <= box.right && bar.bottom <= box.bottom && box.bottom - bar.bottom <= 24 };
  });
  await shot(pd, "tp-19-desktop-select");
  await pd.getByRole("button", { name: "Cancel" }).click();
  const sticky = await pd.evaluate(async () => {
    const box = document.querySelector("[class*=tabsBox]");
    const tabs = document.querySelector("[data-profile-tabs]");
    const before = tabs.getBoundingClientRect().top;
    box.scrollTop = 200;
    await new Promise((r) => setTimeout(r, 100));
    return { before: Math.round(before), after: Math.round(tabs.getBoundingClientRect().top), page: Math.round(window.scrollY) };
  });
  check("TP-19. On a desktop the Select bar sits at the bottom of the right box, and the tabs stay put while the box scrolls", d.inside && sticky.before === sticky.after && sticky.page === 0, JSON.stringify({ d, sticky }));

  // TP-20: someone else's and the signed-out profile get the boxes too; Share and More under Follow and Connect.
  const ctxDB = await browser.newContext({ ...desk, storageState: await ctxB.storageState() });
  const pdb = await ctxDB.newPage();
  await open(`/${handle}`, pdb);
  const v = await pdb.evaluate(() => ({ boxes: !!document.querySelector("[class*=profileBox]") && getComputedStyle(document.querySelector("[class*=profileBox]")).display === "grid", more: document.querySelector('[data-bar="more"]')?.innerText.trim(), tabs: [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim()).join(",") }));
  const ctxDO = await browser.newContext(desk);
  const pdo = await ctxDO.newPage();
  await open(`/${handle}`, pdo);
  const o = await pdo.evaluate(() => ({ boxes: getComputedStyle(document.querySelector("[class*=profileBox]")).display === "grid", signIn: [...document.querySelectorAll("[class*=profileBox] a, [class*=profileBox] button")].some((b) => b.textContent.trim() === "Sign in") }));
  await shot(pdo, "tp-20-desktop-signed-out");
  check("TP-20. On a desktop, a visitor and a signed-out reader get the same boxes (More under Follow; Sign in in the profile box) and the three tabs", v.boxes && v.more === "More" && v.tabs === "Stacks,Lists,Reposts" && o.boxes && o.signIn, JSON.stringify({ v, o }));

  // TP-21: Create a Stack's round + on your Stacks tab, only while the sidebar shows its words.
  const plus = pd.getByRole("button", { name: "Create a Stack", exact: true });
  const shownAt = {};
  for (const w of [390, 1000, 1023, 1024, 1440]) {
    await pd.setViewportSize({ width: w, height: 900 });
    await open("/profile", pd);
    shownAt[w] = await plus.isVisible();
    await shot(pd, `tp-21-${w}`);
  }
  await pd.setViewportSize({ width: 1024, height: 900 });
  await settle(pd);
  const look = await pd.evaluate(() => {
    const at = (n) => document.querySelector(`button[aria-label="${n}"]`);
    const c = (el) => [getComputedStyle(el).backgroundImage, getComputedStyle(el).color].join(" ");
    const b = at("Create a Stack"), sel = at("Select").getBoundingClientRect(), r = b.getBoundingClientRect();
    const row = b.closest("[class*=row]:not([class*=rowRight])"), box = document.querySelector("[class*=tabsBox]");
    return { same: c(b) === c(document.querySelector('[data-sidebar] a[href="/new"]')), beside: sel.left > r.right && sel.left - r.right < 20 && sel.top === r.top, size: r.width === sel.width && r.height === sel.height, fits: row.scrollWidth <= row.clientWidth && sel.right <= box.getBoundingClientRect().right };
  });
  await pd.evaluate(() => document.documentElement.setAttribute("data-scheme", "dark"));
  await shot(pd, "tp-21-dark");
  await pd.evaluate(() => document.documentElement.setAttribute("data-scheme", "light"));
  await segment("Private", pd).click();
  await settle(pd);
  const onPrivate = await plus.isVisible();
  await pd.getByRole("button", { name: "Select", exact: true }).click();
  await settle(pd);
  const inSelect = await plus.isVisible();
  await pd.getByRole("button", { name: "Cancel" }).click();
  await settle(pd);
  await plus.click();
  await pd.waitForURL((u) => u.pathname === "/new", { timeout: 15000 }).catch(() => {});
  const opened = new URL(pd.url()).pathname;
  // Changing your mind: Exit returns to the same place, from the + and from the sidebar's button.
  const exits = [];
  for (const again of [true, false]) {
    await pd.getByLabel("Title", { exact: true }).waitFor();
    await settle(pd);
    await pd.getByRole("button", { name: "Exit" }).click();
    await pd.waitForURL((u) => u.pathname !== "/new", { timeout: 15000 }).catch(() => {});
    await settle(pd);
    exits.push(new URL(pd.url()).pathname + new URL(pd.url()).search);
    if (again) await pd.locator('[data-sidebar] a[href="/new"]').click();
  }
  const visitorHas = await pdb.getByRole("button", { name: "Create a Stack", exact: true }).count();
  check(
    "TP-21. From 1024 wide (the sidebar with its words) your Stacks tab has a round Create a Stack left of Select, in the sidebar button's colours and Select's size, under Public and Private, gone in Select, opening the editor (and Exit from there, or from the sidebar's button, returns to the same tab); none on narrower screens or for a visitor",
    !shownAt[390] && !shownAt[1000] && !shownAt[1023] && shownAt[1024] && shownAt[1440] && Object.values(look).every(Boolean) && onPrivate && !inSelect && opened === "/new" && exits.every((x) => x === "/profile?list=private") && visitorHas === 0,
    JSON.stringify({ shownAt, look, onPrivate, inSelect, opened, exits, visitorHas }),
  );

  // TP-22: on a desktop, Settings opened from your profile has Back beside its title, straight to the profile.
  await pd.setViewportSize(desk.viewport);
  const listBack = pd.locator("main").getByRole("button", { name: "Back", exact: true });
  const title = pd.getByRole("heading", { name: "Settings", exact: true });
  const panelTop = () => pd.locator("[class*=pane]").first().evaluate((el) => Math.round(el.getBoundingClientRect().top));
  const settingsFrom = async (path) => {
    await pd.goto(APP + path);
    await settle(pd);
    await pd.locator("[data-sidebar]").getByRole("link", { name: "Settings" }).click();
    await title.waitFor();
    await settle(pd);
    return { back: await listBack.isVisible(), top: await panelTop() };
  };
  const fromExplore = await settingsFrom("/explore");
  await open("/profile?tab=lists", pd);
  await pd.locator('[data-bar="more"]').click();
  await title.waitFor();
  await settle(pd);
  const fromProfile = { back: await listBack.isVisible(), top: await panelTop() };
  const mid = (l) => l.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
  const level = Math.abs((await mid(listBack)) - (await mid(title))) <= 1;
  await shot(pd, "tp-22-settings");
  await pd.locator("main").getByRole("link", { name: "Notifications" }).click();
  await pd.waitForURL("**/settings/notifications");
  await pd.locator("main").getByRole("link", { name: "Help center" }).click();
  await pd.waitForURL("**/settings/help");
  await settle(pd);
  await pd.reload();
  await settle(pd);
  const deeper = await listBack.isVisible();
  await listBack.click();
  await pd.waitForURL((u) => u.pathname === "/profile", { timeout: 15000 }).catch(() => {});
  await settle(pd);
  const landed = new URL(pd.url()).pathname + new URL(pd.url()).search;
  check(
    "TP-22. On a desktop, Settings opened from your profile has Back beside its title without moving the panel; after opening two settings (and a reload) it goes straight back to the profile tab you left; opened from Explore there's no Back",
    !fromExplore.back && fromProfile.back && fromExplore.top === fromProfile.top && level && deeper && landed === "/profile?tab=lists",
    JSON.stringify({ fromExplore, fromProfile, level, deeper, landed }),
  );
  await ctxD.close();
  await ctxDB.close();
  await ctxDO.close();
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
