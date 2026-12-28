// The Stack page as a scrolling page (docs/profile-v2-plan.md › Mobile space and scrolling, SP-1 to SP-4): it opens as
// before; scrolling moves the page and the card grows to its full length inside its frame; Back and ⋯ scroll away and
// the action bar is the card's bottom edge: pinned to the bottom of the screen at the top of the page, at the end of
// the card once you scroll down (SP-5).
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (sp.<run>.*@stack.test) and their data, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/stack-page.e2e.mjs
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
if (sql("select to_regprocedure('public.delete_stacks(uuid[],text,uuid)') is not null") !== "t") refuse("the bulk_delete migration isn't applied");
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
  const email = `sp.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Stack ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`s${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = () => page.waitForTimeout(600);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);




// Enough to scroll everywhere: 14 Public Stacks (the feed and Profile), 12 drafts, a follow and 28 likes and saves in the Inbox.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (let i = 1; i <= 14; i++)
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Feed ${i} ${RUN}', '[{"label":null,"lines":[${line("One")},${line("Two")},${line("Three")}]}]', 'published', 'public', 3, now() - interval '${i} minutes')`,
    false,
  );
for (let i = 1; i <= 12; i++) psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":2,"title":"Draft ${i} ${RUN}","sections":[]}', 'build')`, false);
const uidB = crypto.randomUUID();
created.push(`sp.${RUN}.b@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidB}', 'sp.${RUN}.b@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidB}', 's${RUN}b', 'Stack B') on conflict (id) do update set handle = excluded.handle`, false);
psql(`insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uid}')`, false);
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id, created_at) select '${uid}', '${uidB}', t, s.id, now() - interval '1 minute' from public.stacks s, unnest(array['like', 'save']) t where s.author_id = '${uid}'`,
  false,
);

const handle = `s${RUN}a`;
// A long Stack (15 picks with notes) and a one-pick Stack.
const longLines = Array.from({ length: 15 }, (_, i) => `{"id":"${crypto.randomUUID()}","text":"Spot ${i + 1}","note":"Order the cortado and sit by the window in the morning.","link":null,"format":"num"}`).join(",");
const longId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Long ${RUN}', '[{"label":null,"lines":[${longLines}]}]', 'published', 'public', 15, now()) returning id`,
  false,
).split("\n")[0];
const shortId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Short ${RUN}', '[{"label":null,"lines":[${line("Only one")}]}]', 'published', 'public', 1, now() - interval '1 hour') returning id`,
  false,
).split("\n")[0];

const measure = (pg) =>
  pg.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) };
    };
    const boxes = [...document.querySelectorAll("main *")].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 200);
    const back = [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Back");
    const bb = back?.getBoundingClientRect();
    return {
      y: Math.round(scrollY),
      room: document.documentElement.scrollHeight - innerHeight,
      innerBoxes: boxes.length,
      h: innerHeight,
      back: bb ? Math.round(bb.bottom) : null,
      band: r("[class*=pmCard] > [data-card-band]"),
      card: r("[class*=pmCard]"),
      bar: r("[class*=pmBar]"),
      meta: r("[class*=pmMeta]"),
    };
  });

// SP-1 and SP-2: the long Stack, at the top, scrolled, at the end.
await page.goto(APP + `/s/${longId}`);
await page.locator("[data-card-band]").waitFor();
await page.waitForTimeout(800);
const top = await measure(page);
await shot("sp-1-top");
// The dock (the bar and the frame below it): pinned at the top of the page; scrolled down, it waits at the end of the
// card ("attach", SP-5).
const barState = () =>
  page.evaluate(() => {
    const dock = document.querySelector("[class*=pmDock]"), cs = getComputedStyle(dock), b = dock.querySelector("[class*=pmBar]").getBoundingClientRect();
    return { attached: dock.hasAttribute("data-attached"), position: cs.position, top: Math.round(b.top), bottom: Math.round(innerHeight - b.bottom), opacity: cs.opacity, target: dock.style.opacity, transform: cs.transform };
  });
// Down, and in the middle going up and down: it stays away (at the end of the card, off the screen).
await page.evaluate(() => window.scrollTo(0, 300));
await page.waitForTimeout(500);
const down = await barState();
await page.evaluate(() => window.scrollTo(0, 560));
await page.waitForTimeout(200);
await page.evaluate(() => window.scrollTo(0, 500));
await page.waitForTimeout(500);
const mid = await measure(page);
const midBar = await barState();
await shot("sp-2-mid");
// At the end: the card's bottom edge, 14 px from the bottom of the screen, and it works (Like).
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(400);
const end = await measure(page);
const endBar = await barState();
await shot("sp-2-end");
await page.getByRole("button", { name: "Like", exact: true }).click();
await page.getByRole("button", { name: "Like", exact: true, pressed: true }).waitFor({ timeout: 5000 }).catch(() => {});
const liked = await page.getByRole("button", { name: "Like", exact: true, pressed: true }).isVisible();
// Behind the bar's rounded bottom corners: the dock (frame-coloured), not the card.
const cornerFrame = await page.evaluate(() => {
  const bar = document.querySelector("[class*=pmBar]").getBoundingClientRect();
  const el = document.elementFromPoint(bar.left + 3, bar.bottom - 3);
  const dock = document.querySelector("[class*=pmDock]");
  return !!el?.closest("[class*=pmDock]") && !el.closest("[class*=pmBar]") && getComputedStyle(dock).boxShadow.includes(getComputedStyle(document.querySelector("[class*=pmScreen]")).backgroundColor);
});
// Up from the end to the middle: it goes with the card (stays away); back at the very top: pinned again, as at first.
await page.evaluate(() => window.scrollTo(0, 400));
await page.waitForTimeout(400);
const upMid = await barState();
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
const backTop = await barState();
await shot("sp-5-back-top");
check(
  "SP-1. A long Stack opens as before: Back above the card, the band at its top, and the action bar on the card's bottom edge 14 px above the bottom of the screen",
  top.y === 0 && top.back > 0 && top.band && top.band.top > top.back && top.bar.bottom === top.h - 14 && top.room > 400,
  JSON.stringify(top),
);
check(
  "SP-2. Scrolling moves the page (no box inside it scrolls); Back and the band scroll away; at the end the date sits above the bar, the bar is the card's bottom edge and works, and the frame shows under its corners",
  mid.y === 500 && mid.innerBoxes === 0 && mid.back < 0 && mid.band.bottom < 0 && liked &&
    end.y === end.room && end.bar.bottom === end.h - 14 && end.meta.bottom <= end.bar.top && cornerFrame,
  JSON.stringify({ mid, end, liked, cornerFrame }),
);

// Reduce Motion: it fades out and in instead of sliding.
await page.emulateMedia({ reducedMotion: "reduce" });
await page.evaluate(() => window.scrollTo(0, 200));
await page.waitForTimeout(100);
const fading = await barState();
await page.waitForTimeout(400);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(400);
const reducedTop = await barState();
await page.emulateMedia({ reducedMotion: "no-preference" });
check(
  "SP-5. Scrolled down, the action bar leaves the screen and waits at the end of the card; in the middle, up or down, it stays away; at the end it's the card's bottom edge; back at the very top it's pinned at the bottom of the screen again, as at first; with Reduce Motion it fades instead of sliding",
  down.attached && down.position === "relative" && down.top > down.bottom + 400 && midBar.attached && midBar.top > top.h && endBar.attached && endBar.bottom === 14 &&
    upMid.attached && upMid.top > top.h && !backTop.attached && backTop.position === "sticky" && backTop.bottom === 14 && backTop.transform === "none" &&
    fading.target === "0" && fading.transform === "none" && !reducedTop.attached && reducedTop.opacity === "1",
  JSON.stringify({ down, midBar, endBar, upMid, backTop, fading, reducedTop }),
);

// SP-8: in the middle of a long Stack (bar away), the card's bottom edge (outline, rounded corners) with the frame below
// stays at the bottom of the screen; at the top and at the end the bar sits exactly over it.
const edgeAt = () =>
  page.evaluate(() => {
    const e = document.querySelector("[class*=pmEdge]"), a = getComputedStyle(e, "::after"), r = e.getBoundingClientRect();
    const bar = document.querySelector("[class*=pmBar]").getBoundingClientRect();
    const lipBottom = Math.round(r.bottom - parseFloat(a.bottom));
    // What's at the screen bottom-left, just inside the edge's outline: the edge (pointer-events off, so not the hit
    // element) or the bar? Read the colour under it instead: the edge's outline is ink.
    return {
      lipBottom: Math.round(innerHeight - lipBottom),
      border: a.borderBottomWidth + " " + a.borderBottomStyle,
      radius: a.borderBottomLeftRadius,
      barBottom: Math.round(innerHeight - bar.bottom),
      barOnScreen: bar.top < innerHeight,
      frame: getComputedStyle(e, "::before").backgroundColor === getComputedStyle(document.querySelector("[class*=pmScreen]")).backgroundColor,
      // The pinned dock's own colour (what Safari samples for the space around its bottom toolbar): the Stack's.
      dockFrame: getComputedStyle(document.querySelector("[class*=pmDock]")).backgroundColor === getComputedStyle(document.querySelector("[class*=pmScreen]")).backgroundColor,
    };
  });
await page.goto(APP + `/s/${longId}`);
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(600);
const e8top = await edgeAt();
await page.evaluate(() => window.scrollTo(0, 450));
await page.waitForTimeout(600);
const e8mid = await edgeAt();
await shot("sp-8-mid");
await page.evaluate(() => window.scrollTo(0, 200));
await page.waitForTimeout(400);
const e8up = await edgeAt();
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(600);
const e8end = await edgeAt();
check(
  "SP-8. In the middle of a long Stack, scrolling down or back up (bar away), the card's bottom edge (outline, rounded corners) with the frame below stays 14 px up from the bottom of the screen; at the top and at the end the bar sits exactly over it, on the Stack's colour (not cream)",
  e8mid.lipBottom === 14 && !e8mid.barOnScreen && e8mid.border === "2px solid" && e8mid.radius === "24px" && e8mid.frame &&
    e8up.lipBottom === 14 && !e8up.barOnScreen && e8top.barBottom === 14 && e8top.lipBottom === 14 && e8top.dockFrame && e8end.barBottom === 14 && e8end.lipBottom === 14,
  JSON.stringify({ e8top, e8mid, e8up, e8end }),
);

// SP-3: a one-pick Stack ends after its content (owner, Dec 4), the bar right under it, nothing to scroll.
await page.goto(APP + `/s/${shortId}`);
await page.locator("[data-card-band]").waitFor();
await page.waitForTimeout(800);
const short = await measure(page);
await shot("sp-3-short");
check(
  "SP-3. A short Stack ends after its content: the bar right under the date, the Stack's colour below it to the bottom of the screen, nothing to scroll",
  short.room <= 0 && short.bar.top - short.meta.bottom < 60 && short.bar.bottom < short.h - 200 && short.card.top > 0,
  JSON.stringify(short),
);

// SP-4: Comments over a scrolled Stack; Back to the feed's place; 320 px; the editor unchanged (page-scroll PS-4).
const sp4 = {};
await page.goto(APP + `/s/${longId}`);
await page.locator("[data-card-band]").waitFor();
// At the end, where the bar is (SP-5).
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(500);
await page.locator("[class*=pmDock]").getByRole("button", { name: /comment/i }).click();
const comments = page.getByRole("dialog");
await comments.waitFor();
await page.waitForTimeout(300);
sp4.before = await page.evaluate(() => Math.round(scrollY));
sp4.cover = await page.evaluate(() => {
  let el = document.querySelector("[role=dialog][aria-modal=true]");
  while (el && getComputedStyle(el).position !== "fixed") el = el.parentElement;
  const r = el?.getBoundingClientRect();
  return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom - innerHeight) } : null;
});
await page.mouse.wheel(0, -500);
await page.waitForTimeout(300);
sp4.afterWheel = await page.evaluate(() => Math.round(scrollY));
await page.getByRole("button", { name: "Hide" }).click().catch(() => page.keyboard.press("Escape"));
await page.waitForTimeout(300);
// Feed → this Stack → Back: the feed's place.
await page.goto(APP + "/");
await page.locator("article [class*=pmTitle]").first().waitFor();
await page.evaluate(() => window.scrollTo(0, 900));
await page.waitForTimeout(300);
const visible = page.locator("article [class*=pmTitle]").filter({ visible: true });
const pick = await page.evaluate(() => {
  const t = [...document.querySelectorAll("article [class*=pmTitle]")].find((el) => el.getBoundingClientRect().top > 120 && el.getBoundingClientRect().bottom < innerHeight - 150);
  return t?.textContent.trim();
});
sp4.feedBefore = await page.evaluate(() => Math.round(scrollY));
await visible.filter({ hasText: pick }).first().click();
await page.getByRole("heading", { name: pick }).waitFor({ timeout: 10000 });
await page.evaluate(() => window.scrollTo(0, 300));
await page.getByRole("button", { name: "Back", exact: true }).click({ force: true }).catch(() => page.goBack());
await page.waitForURL((u) => u.pathname === "/");
await page.locator("article [class*=pmTitle]").first().waitFor();
await page.waitForTimeout(500);
sp4.feedAfter = await page.evaluate(() => Math.round(scrollY));
// Signed in (the same session): signed out, a Stack's link is the link page since Dec 6 (share-link-page.e2e.mjs).
const narrow = await (await browser.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })).newPage();
await narrow.goto(APP + `/s/${longId}`);
await narrow.waitForTimeout(1200);
sp4.wide = await narrow.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
check(
  "SP-4. Scrolled down, Comments covers the screen and the page behind stays still; Back from a Stack returns to the same place on the feed; nothing scrolls sideways at 320 px",
  sp4.cover && sp4.cover.top === 0 && sp4.cover.bottom === 0 && sp4.afterWheel === sp4.before && sp4.before > 300 && Math.abs(sp4.feedAfter - sp4.feedBefore) <= 2 && sp4.feedBefore > 300 && !sp4.wide,
  JSON.stringify({ ...sp4, pick }),
);

// SP-6: Share and Repost from the action bar cover the whole screen (not just the bar: the bar moves, and a moving
// box would frame a pinned sheet inside it) and their controls work, at the top of a long Stack (bar pinned) and at
// its end (bar at the end of the card). Share keeps Back and Escape. Repost needs someone else's Stack: B's.
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(APP).origin });
const otherId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidB}', 'Other ${RUN}', '[{"label":null,"lines":[${longLines}]}]', 'published', 'public', 15, now() - interval '2 hours') returning id`,
  false,
).split("\n")[0];
const dockButton = (name) => page.locator("[class*=pmDock]").getByRole("button", { name, exact: true });
const covers = (name) =>
  page.evaluate((name) => {
    const d = document.querySelector(`[role=dialog][aria-modal=true][aria-label="${name}"]`);
    if (!d) return null;
    let scrim = d;
    while (scrim && getComputedStyle(scrim).position !== "fixed") scrim = scrim.parentElement;
    const r = scrim.getBoundingClientRect(), b = d.getBoundingClientRect();
    return {
      top: Math.round(r.top), bottom: Math.round(innerHeight - r.bottom), width: Math.round(r.width), vw: innerWidth,
      inDock: !!scrim.closest("[class*=pmDock]"), sheetOnScreen: b.top >= 0 && b.bottom <= innerHeight + 1,
    };
  }, name);
const coverOk = (c) => !!c && c.top === 0 && c.bottom === 0 && c.width === c.vw && !c.inDock && c.sheetOnScreen;
const toastText = () => page.locator("[class*=toast]").first().innerText({ timeout: 3000 }).catch(() => "");
const sp6 = {};
for (const where of ["top", "end"]) {
  const r = (sp6[where] = {});
  await page.goto(APP + `/s/${otherId}`);
  await page.locator("[data-card-band]").waitFor();
  await page.waitForTimeout(600);
  if (where === "end") {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(600);
  }
  r.y = await page.evaluate(() => Math.round(scrollY));
  // The Stack's own address (/s/<id> forwards to /{handle}/{slug}).
  const at = new URL(page.url()).pathname;
  const shareDlg = page.getByRole("dialog", { name: "Share stack" });
  // Share: covers the screen; Escape closes it and focus goes back to Share.
  await dockButton("Share").click();
  await shareDlg.waitFor();
  r.share = await covers("Share stack");
  await shot(`sp-6-share-${where}`);
  await page.keyboard.press("Escape");
  await shareDlg.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  r.escape = (await shareDlg.count()) === 0 && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Share";
  // Back closes it and stays on the Stack, where it was.
  await dockButton("Share").click();
  await shareDlg.waitFor();
  await page.goBack();
  await shareDlg.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(300);
  r.backDetail = { open: await shareDlg.count(), path: new URL(page.url()).pathname, y: await page.evaluate(() => Math.round(scrollY)) };
  r.back = r.backDetail.open === 0 && r.backDetail.path === at && r.backDetail.y === r.y;
  // Copy works.
  await dockButton("Share").click();
  await shareDlg.waitFor();
  // Copy link (profile share pack, Dec 22) shows "✓ Link copied" above the buttons and leaves the sheet open.
  await shareDlg.getByRole("button", { name: "Copy link" }).click();
  r.copy = await shareDlg.getByRole("status").filter({ hasText: "Link copied" }).isVisible();
  await page.keyboard.press("Escape");
  await shareDlg.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  r.copy = r.copy && (await shareDlg.count()) === 0;
  await page.waitForTimeout(2200);
  // Repost: covers the screen; Repost, then Reposted (Repost or Remix since Dec 13, 10i), both work.
  const repostDlg = page.getByRole("dialog", { name: "Repost or remix" });
  await dockButton("Repost").click();
  await repostDlg.waitFor();
  r.repost = await covers("Repost or remix");
  await shot(`sp-6-repost-${where}`);
  await repostDlg.getByRole("button", { name: /^Repost Share it/ }).click();
  r.reposted = (await toastText()).includes("Reposted to your profile");
  await repostDlg.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(2200);
  await dockButton("Reposted").click();
  await repostDlg.waitFor();
  await repostDlg.getByRole("button", { name: /^Reposted/ }).click();
  // (The "Reposted" toast has Undo now, so it stays 5 s: wait for the next one.)
  r.undone = await page.locator("[class*=toast]", { hasText: "Repost removed" }).waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(2200);
  r.db = sql(`select count(*) from public.reposts where stack_id = '${otherId}'`);
}
const sp6ok = (r) => coverOk(r.share) && r.escape && r.back && r.copy && coverOk(r.repost) && r.reposted && r.undone && r.db === "0";
check(
  "SP-6. At the top and at the end of a long Stack, Share and Repost from the action bar cover the whole screen (outside the moving bar) and work: Share copies, closes with Escape (focus back on Share) and with Back (same Stack, same place); Repost reposts and undoes",
  sp6.top.y === 0 && sp6.end.y > 400 && sp6ok(sp6.top) && sp6ok(sp6.end),
  JSON.stringify(sp6),
);

// SP-7: the Stack's colour to every edge: the page's base background and the browser's theme colour; back on the feed,
// cream again; another Stack, its own colour.
const edges = () =>
  page.evaluate(() => {
    const hex = (c) => {
      const x = document.createElement("canvas").getContext("2d");
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      return "#" + [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, "0")).join("");
    };
    const screen = document.querySelector("[class*=pmScreen]");
    return {
      html: hex(getComputedStyle(document.documentElement).backgroundColor),
      body: hex(getComputedStyle(document.body).backgroundColor),
      theme: document.querySelector('meta[name="theme-color"]')?.content,
      stack: screen ? hex(getComputedStyle(screen).backgroundColor) : null,
    };
  });
const sp7 = {};
await page.goto(APP + "/");
await page.locator("article [class*=pmTitle]").first().waitFor();
await page.waitForTimeout(500);
sp7.feedFirst = await edges();
await page.locator("article [class*=pmTitle]", { hasText: `Long ${RUN}` }).first().click();
await page.waitForURL((u) => u.pathname !== "/");
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(600);
sp7.stack = await edges();
await shot("sp-7-stack-top");
await page.getByRole("button", { name: "Back", exact: true }).click();
await page.waitForURL((u) => u.pathname === "/");
await page.waitForTimeout(600);
sp7.feed = await edges();
await page.goto(APP + `/s/${otherId}`);
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(600);
sp7.other = await edges();
const onStack = (e) => !!e.stack && e.html === e.stack && e.body === e.stack && e.theme === e.stack;
const cream = (e) => e.theme === "#fcf9ea" && e.html === e.body && e.html !== sp7.stack.stack;
check(
  "SP-7. On a Stack, the page's base background and the browser's theme colour are the Stack's colour (so the space under the card and at the top match it); back on the feed they're cream again; another Stack takes its own colour",
  cream(sp7.feedFirst) && onStack(sp7.stack) && cream(sp7.feed) && onStack(sp7.other) && sp7.other.stack !== sp7.stack.stack,
  JSON.stringify(sp7),
);

// SP-9: only very long Stacks (over 1,400 px unfolded) slide the bar away. On a phone screen with Safari's bars, a
// 4-pick Stack (like "Where I'd Get My Next Coffee Table Book", 700 px) and a 12-pick one (about 1,050 px) keep it
// pinned at the bottom the whole time, scrolled to the end and back; the 15-pick one with notes still slides it.
const pickLines = (n) => Array.from({ length: n }, (_, i) => line(`Pick ${i + 1}`)).join(",");
// The Coffee Table Book Stack's own picks (two lines each at this width), so it's 700 px unfolded like the real one.
const bookLines = ["Francois Halard - Artist personal website", "L Artierre Edizoni - Independent publishing house in Italy", "Skinnerboox - Avant-garde photo books", "Twelve Books - Art, design, fashion and film books"].map(line).join(",");
const fourId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, is_place, location, categories) values ('${uid}', 'Where I Would Get My Next Coffee Table Book', '[{"label":null,"lines":[${bookLines}]}]', 'published', 'public', 4, now() - interval '3 hours', true, '', '{"Art & Design"}') returning id`,
  false,
).split("\n")[0];
const twelveId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Twelve ${RUN}', '[{"label":null,"lines":[${pickLines(12)}]}]', 'published', 'public', 12, now() - interval '4 hours') returning id`,
  false,
).split("\n")[0];
const small = await (await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })).newPage();
async function ride(id) {
  await small.goto(APP + `/s/${id}`);
  await small.locator("[class*=pmScreen]").waitFor();
  await small.waitForTimeout(800);
  const info = await small.evaluate(() => {
    const wrap = document.querySelector("[class*=pmCardWrap]");
    return { unfolded: Math.round(wrap.getBoundingClientRect().bottom + scrollY), room: document.documentElement.scrollHeight - innerHeight };
  });
  const seen = [];
  const at = async () =>
    small.evaluate(() => {
      const d = document.querySelector("[class*=pmDock]"), bar = d.querySelector("[class*=pmBar]").getBoundingClientRect();
      return { y: Math.round(scrollY), attached: d.hasAttribute("data-attached"), transform: getComputedStyle(d).transform, barBottom: Math.round(innerHeight - bar.bottom) };
    });
  const steps = info.room > 0 ? [...Array(6).keys()].map((i) => Math.round(((i + 1) * info.room) / 6)) : [];
  for (const y of [...steps, ...steps.slice(0, -1).reverse(), 0]) {
    await small.evaluate((y) => window.scrollTo(0, y), y);
    await small.waitForTimeout(150);
    seen.push(await at());
  }
  await small.waitForTimeout(400);
  seen.push(await at());
  return { ...info, seen };
}
const sp9 = { four: await ride(fourId), twelve: await ride(twelveId), long: await ride(longId) };
// Pinned the whole way: never attached, never moved, the bar 14 px up at every step (at the end too, where it's the
// card's own bottom).
// (Since Dec 12 the 4-pick Stack, without its creator row, fits this screen: nothing scrolls, and the bar stays put at
// the card's end.)
const pinned = (r) =>
  r.unfolded <= 1400 && (r.room > 0 ? r.seen.every((x) => !x.attached && x.transform === "none" && x.barBottom === 14) : r.seen.every((x) => !x.attached && x.transform === "none"));
check(
  "SP-9. Only very long Stacks slide the bar away: on a 390 × 664 screen a 4-pick Stack (700 px unfolded) and a 12-pick one keep it pinned at the bottom the whole time, scrolled to the end and back; the 15-pick one with notes (over 1,400 px) still slides it away",
  pinned(sp9.four) && pinned(sp9.twelve) && sp9.long.unfolded > 1400 && sp9.long.seen.some((x) => x.attached),
  JSON.stringify({ four: { unfolded: sp9.four.unfolded, room: sp9.four.room, moved: sp9.four.seen.filter((x) => x.attached || x.barBottom !== 14).length }, twelve: { unfolded: sp9.twelve.unfolded, room: sp9.twelve.room, moved: sp9.twelve.seen.filter((x) => x.attached || x.barBottom !== 14).length }, long: { unfolded: sp9.long.unfolded, attached: sp9.long.seen.filter((x) => x.attached).length } }),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
