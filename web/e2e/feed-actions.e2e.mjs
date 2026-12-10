// The feed card and the Stack page after the handoff of Dec 4 (docs/profile-v2-plan.md › Feed card and Stack page,
// FA-1 to FA-7 and FA-9; FA-8, Finalize's preview, is in finalize-preview.e2e.mjs): the action bar, comments in a sheet, the
// height limit with "… See all →", one tag style with no "says", no date on the band, no profile tagline.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (fa.<run>.*@stack.test) and their data, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/feed-actions.e2e.mjs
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
  const email = `fa.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Feed ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`f${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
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
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Own ${i} ${RUN}', '[{"label":null,"lines":[${line("One")},${line("Two")},${line("Three")}]}]', 'published', 'public', 3, now() - interval '${i} minutes')`,
    false,
  );
for (let i = 1; i <= 12; i++) psql(`insert into public.drafts (id, owner_id, content, step) values ('${crypto.randomUUID()}', '${uid}', '{"v":2,"title":"Draft ${i} ${RUN}","sections":[]}', 'build')`, false);
const uidB = crypto.randomUUID();
created.push(`fa.${RUN}.b@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidB}', 'fa.${RUN}.b@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidB}', 'f${RUN}b', 'Feed B') on conflict (id) do update set handle = excluded.handle`, false);
psql(`insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uid}')`, false);
psql(
  `insert into public.notifications (recipient_id, actor_id, type, stack_id, created_at) select '${uid}', '${uidB}', t, s.id, now() - interval '1 minute' from public.stacks s, unnest(array['like', 'save']) t where s.author_id = '${uid}'`,
  false,
);

const handle = `f${RUN}a`;
// B's Stacks, newest in the feed: a long one (sections, notes, several tags, a link; over the height limit) and a short one.
const L = (t, note, tags = [], link = null) =>
  `{"id":"${crypto.randomUUID()}","text":"${t}","link":${link ? `"${link}"` : "null"},"format":"num"${note ? `,"note":"${note}"` : ""}${tags.length ? `,"tags":${JSON.stringify(tags)}` : ""}}`;
const longSecs = `[{"label":"Roma Norte","lines":[${[
  L("Licoreria Limantour", "No menu, just tell them what you like", ["Must-do", "$$", "Late night"], "https://limantour.tech"),
  L("Departamento", "Rooftop, arrive before 8pm or wait an hour", ["$$", "Date night"]),
  L("Baltra Bar", "Unmarked door, ring the bell twice", ["Hidden gem", "$$"]),
].join(",")}]},{"label":"Condesa","lines":[${[
  L("Bling Bling Bar", "Natural wine, seats six people max", ["Walk-in"]),
  L("Hanky Panky", "Speakeasy, book a week ahead", ["Book ahead"]),
  L("Mono", "Records on all night", ["Late night"]),
].join(",")}]}]`;
const longTitle = `Bars ${RUN}`;
const longId = psql(
  `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at) values ('${uidB}', '${longTitle}', 'Where I actually drink after three trips.', '${longSecs}', 'published', 'public', 6, now() + interval '2 minutes') returning id`,
  false,
).split("\n")[0];
const shortTitle = `Short ${RUN}`;
psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidB}', '${shortTitle}', '[{"label":null,"lines":[${L("Only pick", "Just one")}]}]', 'published', 'public', 1, now() + interval '1 minute')`,
  false,
);
psql(`insert into public.comments (stack_id, author_id, body) values ('${longId}', '${uidB}', 'Bring cash ${RUN}')`, false);

const feedCard = (pg, title) => pg.locator("article").filter({ has: pg.getByText(title, { exact: true }) }).first();
await page.goto(APP + "/");
const fc = feedCard(page, longTitle);
await fc.waitFor({ timeout: 15000 });
await page.waitForTimeout(1000);
await fc.scrollIntoViewIfNeeded();
await shot("fa-feed-card");

// FA-1: the bar.
const bar = await fc.evaluate((a) => {
  const row = a.querySelector("[class*=barRow]");
  const items = [...row.children].map((el) => {
    const r = el.getBoundingClientRect();
    return { label: el.getAttribute("aria-label"), text: el.textContent.replace(/\s+/g, " ").trim(), w: Math.round(r.width), h: Math.round(r.height), x: r.left + r.width / 2, pressed: el.getAttribute("aria-pressed") };
  });
  const rr = row.getBoundingClientRect();
  return { items, rowH: Math.round(rr.height), rowL: rr.left, rowR: rr.right, below: !!a.querySelector("[class*=commentToggle], [class*=feedCommentsWrap]") || /View \d+ comment|Hide comments/.test(a.textContent) };
});
const b1 = bar.items;
const gaps = b1.slice(1).map((it, i) => it.x - b1[i].x);
check(
  "FA-1. The feed card's bar: 💬 · ♡ · 🔖 · ↻ · Share, evenly spaced, counts on all but Share (the arrow, no word); 44 px tall, 56 px wide (Share 44); Like and Save pressed-state buttons; 💬 labelled with its count; no comments row",
  b1.map((x) => x.label).join("|") === "1 comment|Like|Save|Repost|Share" && b1[0].text === "💬1" && b1[1].text === "♡0" && b1[2].text === "🔖0" && b1[3].text === "↻0" && b1[4].text === "" &&
    b1.every((x) => x.h >= 44) && b1.slice(0, 4).every((x) => x.w >= 56) && b1[4].w >= 44 && b1[1].pressed === "false" && b1[2].pressed === "false" &&
    bar.rowH === 52 && Math.max(...gaps) - Math.min(...gaps) < 24 && !bar.below,
  JSON.stringify({ bar, gaps: gaps.map(Math.round) }),
);

// FA-2: the comments sheet.
const fa2 = {};
const comments = page.getByRole("dialog", { name: "Comments" });
await fc.getByRole("button", { name: "1 comment", exact: true }).click();
await comments.waitFor();
fa2.look = await page.evaluate(() => {
  const d = document.querySelector("[role=dialog][aria-label], [role=dialog][aria-labelledby]");
  let scrim = d;
  while (scrim && getComputedStyle(scrim).position !== "fixed") scrim = scrim.parentElement;
  const r = scrim.getBoundingClientRect(), s = d.getBoundingClientRect();
  const nav = document.querySelector("nav[aria-label=Main]")?.getBoundingClientRect();
  const onNav = nav ? document.elementFromPoint(nav.left + nav.width / 2, nav.top + nav.height / 2) : null;
  return {
    cover: r.top === 0 && Math.round(r.bottom) === innerHeight,
    overNav: !!onNav && (scrim.contains(onNav) || onNav === scrim),
    height: Math.round(s.height),
    vh: innerHeight,
    bottomGap: Math.round(innerHeight - s.bottom),
    text: d.textContent,
  };
});
fa2.on = await comments.getByText(`on ${longTitle}`).isVisible();
fa2.done = await comments.getByRole("button", { name: "Done" }).isVisible();
fa2.existing = await comments.getByText(`Bring cash ${RUN}`).isVisible();
await shot("fa-comments");
// Enter posts; it lands at the bottom, scrolled to, and the card's count goes up.
await comments.getByLabel(`Comment on ${longTitle}`).fill(`Love this ${RUN}`);
await page.keyboard.press("Enter");
await comments.getByText(`Love this ${RUN}`).waitFor({ timeout: 8000 }).catch(() => {});
await page.waitForTimeout(400);
fa2.posted = await comments.evaluate((d) => {
  const items = [...d.querySelectorAll("[class*=fcComment]")];
  const list = d.querySelector("[class*=fcList]");
  return { last: items.at(-1)?.textContent.includes("Love this"), atEnd: Math.abs(list.scrollTop + list.clientHeight - list.scrollHeight) < 4 };
});
fa2.db = sql(`select count(*) from public.comments where stack_id = '${longId}' and author_id = '${uid}'`);
fa2.count = await fc.getByRole("button", { name: "2 comments", exact: true }).isVisible();
await comments.getByRole("button", { name: "Done" }).click();
await comments.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
fa2.doneCloses = (await comments.count()) === 0;
// Escape and Back close it too (Back stays on the feed).
await fc.getByRole("button", { name: "2 comments", exact: true }).click();
await comments.waitFor();
await page.keyboard.press("Escape");
await comments.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
fa2.escape = (await comments.count()) === 0;
await fc.getByRole("button", { name: "2 comments", exact: true }).click();
await comments.waitFor();
await page.goBack();
await comments.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
fa2.back = (await comments.count()) === 0 && new URL(page.url()).pathname === "/";
// Signed out: Post closes the sheet and opens sign-in.
const guest = await (await browser.newContext(phone)).newPage();
await guest.goto(APP + "/");
const gc = feedCard(guest, longTitle);
await gc.waitFor({ timeout: 15000 });
await gc.getByRole("button", { name: /comments?$/ }).click();
const gcomments = guest.getByRole("dialog", { name: "Comments" });
await gcomments.waitFor();
await gcomments.getByLabel(`Comment on ${longTitle}`).fill("Hello");
await gcomments.getByRole("button", { name: "Post", exact: true }).click();
await guest.getByText("Sign in to comment.").waitFor({ timeout: 5000 }).catch(() => {});
fa2.signedOut = (await gcomments.count()) === 0 && (await guest.getByText("Sign in to comment.").isVisible());
check(
  "FA-2. 💬 opens the Comments sheet over the feed and its bar (Done, \"on {title}\", the comments); Enter posts, the comment lands at the bottom scrolled to, the 💬 count goes up; Done, Escape and Back close it; signed out, Post closes it and opens sign-in",
  fa2.look.cover && fa2.look.overNav && fa2.look.height >= Math.max(300, Math.round(fa2.look.vh * 0.58)) - 2 && fa2.look.bottomGap === 26 && fa2.on && fa2.done && fa2.existing &&
    fa2.posted.last && fa2.posted.atEnd && fa2.db === "1" && fa2.count && fa2.doneCloses && fa2.escape && fa2.back && fa2.signedOut,
  JSON.stringify({ ...fa2, look: { ...fa2.look, text: undefined } }),
);

// FA-3: the height limit and "… See all →".
const fa3 = await fc.evaluate((a) => {
  const clip = a.querySelector("[class*=pmClip]");
  const content = clip.firstElementChild;
  const c = clip.getBoundingClientRect(), top = content.getBoundingClientRect().top;
  const see = a.querySelector("[class*=seeAll]");
  const s = see?.getBoundingClientRect();
  // Every line of text (a pill as one box) is either wholly shown or wholly cut off.
  const boxes = [];
  const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim()) continue;
    const host = n.parentElement.closest("[class*=pmTag], a");
    if (host && getComputedStyle(host).display !== "inline") {
      boxes.push(host.getBoundingClientRect());
      continue;
    }
    range.selectNodeContents(n);
    boxes.push(...[...range.getClientRects()].filter((r) => r.height > 0));
  }
  const cutThrough = boxes.filter((r) => r.top < c.bottom - 0.5 && r.bottom > c.bottom + 0.5).length;
  // The line "… See all" sits on: some text whose bottom matches it.
  const onLine = s ? boxes.some((r) => Math.abs(r.bottom - s.bottom) < 1.5 && r.right < s.right - 40) : false;
  return {
    shown: Math.round(c.height),
    full: Math.round(content.getBoundingClientRect().height),
    capOk: c.bottom - top <= 283.5,
    see: see?.textContent.trim(),
    seeColor: see && getComputedStyle(see).color,
    seeSize: see && getComputedStyle(see).fontSize,
    cutThrough,
    onLine,
    old: !!a.querySelector("[class*=pmFade], [class*=pmSeeAll]") || /See all \d+ lines/.test(a.textContent),
  };
});
const sc = feedCard(page, shortTitle);
const shortSee = await sc.locator("[class*=seeAll]").count();
await fc.getByText("… See all").click();
await page.waitForURL((u) => u.pathname !== "/", { timeout: 10000 }).catch(() => {});
const opened = new URL(page.url()).pathname;
check(
  "FA-3. A long card stops on its last whole line within 280 px (Dec 10; was 515) (no line cut through) with … See all at that line's end (pink, 14.5 px); no fade or See all bar; tapping it opens the Stack page; a card that fits has none",
  fa3.full > 280 && fa3.capOk && fa3.cutThrough === 0 && fa3.onLine && fa3.see === "… See all" && fa3.seeSize === "14.5px" && !fa3.old && shortSee === 0 && opened !== "/",
  JSON.stringify({ ...fa3, shortSee, opened }),
);

// FC-2, FC-3 (Dec 10, docs/party-mode-build-plan.md › Shorter feed cards): at 402 px wide, the seeded Mexico City Bars
// (same title and picks, no description) stops after Departamento; a 2-pick Stack with no description shows in full.
{
  const mcb = `[{"label":"Roma Norte","lines":[{"id":"${crypto.randomUUID()}","text":"Licorería Limantour — no menu, just tell them what you like","link":"https://limantour.com.mx"},{"id":"${crypto.randomUUID()}","text":"Departamento — rooftop, arrive before 8pm or wait an hour","link":"https://departamento.mx"},{"id":"${crypto.randomUUID()}","text":"Baltra Bar — unmarked door, ring the bell twice"}]},{"label":"Condesa","lines":[{"id":"${crypto.randomUUID()}","text":"Bling Bling Bar — natural wine, seats six people max"},{"id":"${crypto.randomUUID()}","text":"Mono — mezcal flights, go on a Tuesday"}]},{"label":"Centro","lines":[{"id":"${crypto.randomUUID()}","text":"Hanky Panky — speakeasy behind a taxidermy shop"},{"id":"${crypto.randomUUID()}","text":"Salón Cielito Lindo — cheap micheladas, plastic chairs, perfect"}]}]`;
  psql(`insert into public.stacks (author_id, title, style, sections, status, visibility, line_count, published_at) values ('${uidB}', 'Mexico City Bars', 'numbered', '${mcb}', 'published', 'public', 7, now() + interval '5 minutes')`, false);
  const pairTitle = `Pair ${RUN}`;
  psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidB}', '${pairTitle}', '[{"label":null,"lines":[${L("First pick", "A note")},${L("Second pick", "Another note")}]}]', 'published', 'public', 2, now() + interval '4 minutes')`, false);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 402, height: 874 });
  await page.goto(APP + "/");
  const m = page.locator("article").filter({ has: page.getByText("Mexico City Bars", { exact: true }) }).filter({ hasText: "Feed B" }).first();
  await m.waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
  await m.scrollIntoViewIfNeeded();
  SHOTS && (await page.screenshot({ path: `${SHOTS}/fc-mexico.png` }));
  const fc2 = await m.evaluate((a) => {
    const clip = a.querySelector("[class*=pmClip]").getBoundingClientRect();
    const shown = (re) => {
      const el = [...a.querySelectorAll("[class*=pmClip] *")].find((e) => e.children.length === 0 && re.test(e.textContent));
      if (!el) return "missing";
      const r = el.getBoundingClientRect();
      return r.bottom <= clip.bottom + 0.5 ? "shown" : r.top >= clip.bottom - 0.5 ? "hidden" : "cut";
    };
    const see = a.querySelector("[class*=seeAll]")?.getBoundingClientRect();
    const dep = [...a.querySelectorAll("[class*=pmClip] *")].find((e) => e.children.length === 0 && /^Departamento/.test(e.textContent));
    const range = document.createRange();
    if (dep) range.selectNodeContents(dep);
    const depLast = dep ? [...range.getClientRects()].pop() : null;
    return {
      width: Math.round(a.getBoundingClientRect().width),
      card: Math.round(a.getBoundingClientRect().height),
      body: Math.round(clip.height),
      lim: shown(/^Licorería/), dep: shown(/^Departamento/), baltra: shown(/^Baltra/),
      seeOnDep: !!(see && depLast && Math.abs(see.bottom - depLast.bottom) < 1.5),
    };
  });
  check(
    "FC-2. At 402 px wide, Mexico City Bars shows picks 1–2 and nothing of Baltra Bar, with … See all on Departamento's last line; the body is within 283 px and the card 430–467 px",
    fc2.lim === "shown" && fc2.dep === "shown" && fc2.baltra === "hidden" && fc2.seeOnDep && fc2.body <= 283 && fc2.card >= 430 && fc2.card <= 467,
    JSON.stringify(fc2),
  );
  const p = page.locator("article").filter({ has: page.getByText(pairTitle, { exact: true }) }).first();
  await p.scrollIntoViewIfNeeded();
  const fc3 = { see: await p.locator("[class*=seeAll]").count(), card: Math.round((await p.boundingBox()).height), body: await p.locator("[class*=pmClip]").evaluate((c) => Math.round(c.scrollHeight - c.clientHeight)) };
  check("FC-3. At 402 px wide, a 2-pick Stack with no description shows in full with no See all", fc3.see === 0 && fc3.body === 0, JSON.stringify(fc3));
  await page.evaluate(() => scrollTo(0, 0));
  SHOTS && (await page.screenshot({ path: `${SHOTS}/fc-feed-top.png` }));
  await page.close();
}

// FA-4 and FA-5 on the Stack page, which is open now; then FA-4 on the feed.
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(600);
const pill = (pg, root) =>
  pg.evaluate((root) => {
    const r = document.querySelector(root);
    const tags = [...r.querySelectorAll("[class*=pmTags]")];
    const t = r.querySelector("span[class*=pmTag]:not([class*=pmTags])");
    const cs = getComputedStyle(t);
    const sub = tags[0].parentElement.querySelector("[class*=pmSub]");
    return {
      style: [Math.round(t.getBoundingClientRect().height), cs.borderTopWidth, cs.borderTopStyle, cs.borderRadius, cs.fontSize, cs.fontWeight].join("|"),
      says: /\bsays?\b/i.test(r.textContent) || !!r.querySelector("[class*=pmYouSay]"),
      perPick: tags.map((g) => g.querySelectorAll("span[class*=pmTag]").length),
      ownRow: tags[0].getBoundingClientRect().top >= sub.getBoundingClientRect().bottom,
      buttons: r.querySelectorAll("[class*=pmTags] button, [class*=pmTags] a").length,
    };
  }, root);
const pageTags = await pill(page, "[class*=pmCard]");
const sendButtons = await page.getByRole("button", { name: "Send this pick" }).count();
const pageBar = await page.evaluate(() =>
  [...document.querySelector("[class*=pmBar]").children].map((el) => ({ label: el.getAttribute("aria-label")?.replace(/, \d+$/, ""), text: el.textContent.replace(/\s+/g, " ").trim() })),
);
await shot("fa-stack-page");
await page.goto(APP + "/");
await feedCard(page, longTitle).waitFor();
const feedTags = await pill(page, `article:has([class*=pmTags])`);
const feedTagsLong = await feedCard(page, longTitle).evaluate((a) => [...a.querySelectorAll("[class*=pmTags]")].map((g) => g.querySelectorAll("span[class*=pmTag]").length));
// The border is 1.5 px; at 1× zoom (this test's screen) Chrome reports it as 1 px, at 2× as 1.5 px.
const pillOk = (p) => /^22\|1(\.5)?px\|solid\|999px\|11px\|800$/.test(p.style) && !p.says && p.ownRow && p.buttons === 0;
check(
  "FA-4. Tags: no \"___ says\"; one pill on the feed and the Stack page (22 px, 1.5 px ink border, rounded, 11 px at 800); their own row under the note; the feed shows each pick's first tag, the Stack page all; display only",
  pillOk(pageTags) && pillOk(feedTags) && feedTagsLong.every((n) => n === 1) && pageTags.perPick.join() === "3,2,2,1,1,1",
  JSON.stringify({ pageTags, feedTags, feedTagsLong }),
);
check(
  "FA-5. The Stack page's bar: 💬 · ♡ · 🔖 · ↻ · Share, with counts, Share icon only (no Remix since Dec 5); no Send button on its picks (Dec 4)",
  pageBar.map((x) => x.label).join("|") === "2 comments|Like|Save|Repost|Share" && pageBar[4].text === "" && pageBar[0].text === "💬2" && pageBar[1].text === "♡0" && sendButtons === 0,
  JSON.stringify({ pageBar, sendButtons }),
);

// FA-6: the band (Explore's Trending band is the same since Dec 6, explore.e2e.mjs TR-1).
const fa6 = await feedCard(page, longTitle).evaluate((a) => {
  const b = a.querySelector("[class*=pmBand]"), p = b.querySelector("[class*=pmPicks]").getBoundingClientRect(), r = b.getBoundingClientRect();
  return { text: b.textContent.replace(/\s+/g, " ").trim(), right: Math.round(r.right - p.right), split: b.hasAttribute("data-split") };
});
check(
  "FA-6. The feed card's band has no date, and \"N picks\" sits on the right",
  /6 picks$/.test(fa6.text) && !/\d+[mhd]\b|ago|Just now/.test(fa6.text.replace(/6 picks/, "")) && fa6.right <= 24 && !fa6.split,
  JSON.stringify(fa6),
);

// FA-9: your own Private Stack: the bar's Share asks to change who can see it (the visibility prompt), not the Share
// sheet; once it's Invite Only, Share opens the Share sheet. Your Public Stack shares straight away.
const fa9 = {};
const privId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Private ${RUN}', '[{"label":null,"lines":[${L("Secret spot", "Only for me")}]}]', 'published', 'private', 1, now() - interval '1 day') returning id`,
  false,
).split("\n")[0];
const pubId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Mine ${RUN}', '[{"label":null,"lines":[${L("Open spot", "For everyone")}]}]', 'published', 'public', 1, now() - interval '1 day') returning id`,
  false,
).split("\n")[0];
const dockShare = () => page.locator("[class*=pmDock]").getByRole("button", { name: "Share", exact: true });
const shareSheet = page.getByRole("dialog", { name: "Share stack" });
const visSheet = page.locator("[role=dialog][aria-labelledby=vis-title]");
await page.goto(APP + `/s/${privId}`);
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(500);
await dockShare().click();
await visSheet.waitFor({ timeout: 5000 }).catch(() => {});
fa9.prompt = (await visSheet.isVisible()) && (await page.getByText("This stack is private. Make it public or invite only to share it.").isVisible());
fa9.noShare = (await shareSheet.count()) === 0;
await shot("fa-9-private-share");
// (Without the prompt, the Share sheet opened instead: close it and record the failure.)
if (fa9.prompt) await visSheet.getByRole("button", { name: /^Invite Only/ }).first().click();
else await page.keyboard.press("Escape");
for (let i = 0; i < 40 && fa9.prompt && sql(`select visibility from public.stacks where id = '${privId}'`) !== "unlisted"; i++) await page.waitForTimeout(250);
fa9.db = sql(`select visibility from public.stacks where id = '${privId}'`);
await visSheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
await page.waitForTimeout(2500);
await dockShare().click();
await shareSheet.waitFor({ timeout: 5000 }).catch(() => {});
fa9.sharesAfter = (await shareSheet.isVisible()) && (await visSheet.count()) === 0;
await page.keyboard.press("Escape");
await page.goto(APP + `/s/${pubId}`);
await page.locator("[class*=pmScreen]").waitFor();
await page.waitForTimeout(500);
await dockShare().click();
await shareSheet.waitFor({ timeout: 5000 }).catch(() => {});
fa9.publicShares = (await shareSheet.isVisible()) && (await visSheet.count()) === 0;
await page.keyboard.press("Escape");
check(
  "FA-9. Your own Private Stack: the bar's Share opens the visibility prompt (\"This stack is private…\"), not the Share sheet; after choosing Invite Only, Share opens the Share sheet; your Public Stack shares straight away",
  fa9.prompt && fa9.noShare && fa9.db === "unlisted" && fa9.sharesAfter && fa9.publicShares,
  JSON.stringify(fa9),
);

// FA-7: no tagline on profiles.
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
const ownTag = await page.getByText(/curated by people/i).count();
await guest.goto(APP + `/${handle}`);
await guest.getByRole("tablist", { name: "Profile" }).waitFor();
const visitorTag = await guest.getByText(/curated by people/i).count();
check("FA-7. No \"Explore the internet, curated by people\" on your profile or anyone else's", ownTag === 0 && visitorTag === 0, JSON.stringify({ ownTag, visitorTag }));

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
