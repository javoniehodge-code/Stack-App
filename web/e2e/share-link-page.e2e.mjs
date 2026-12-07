// The link page (docs/party-mode-build-plan.md › Task 25b, PR 2; checks S-7, S-8, S-8b, S-9, S-14 to S-21): what someone who
// isn't signed in sees at a Stack's link (Dec 6 sharing handoff § 5, project/party-mode/sharing-dec6): the Stack fully
// expanded with link arrows and its comments collapsed, then "Save these picks to your bucket list" (sign in, then
// choosing picks) and "made with stack."; signed in, the normal Stack page.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (link.<run>.*@stack.test) and its Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/share-link-page.e2e.mjs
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
async function signUp(page, tag, name) {
  const email = `link.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`l${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uid = await signUp(pageA, "a", "Renata Díaz");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);

const pick = (text, note, tags, link) => ({ id: crypto.randomUUID(), text, note, tags, format: "num", links: link ? [{ url: link, name: "" }] : [] });
const q = (s) => s.replace(/'/g, "''");
const insert = (title, slug, sections, visibility = "public") =>
  psql(
    `insert into public.stacks (author_id, title, slug, description, sections, status, visibility, line_count, published_at, theme_emoji, theme_color)
     values ('${uid}', '${q(title)}', '${slug}', 'Where I actually drink after three trips.', '${q(JSON.stringify(sections))}', 'published', '${visibility}', ${sections.flatMap((s) => s.lines).length}, now() - interval '2 days', '🍸', 'oklch(86% 0.13 85)') returning id`,
    false,
  ).split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l));
const MEX = [
  { label: "Roma Norte", lines: [
    pick("Licorería Limantour", "No menu, just tell them what you like", ["Must-do", "$$", "Late night"], "https://limantour.com.mx"),
    pick("Departamento", "Rooftop, arrive before 8pm or wait an hour", ["$$", "Date night", "Go early"], "https://departamento.mx/reservas"),
    pick("Baltra Bar", "Unmarked door, ring the bell twice", ["Hidden gem", "$$", "Walk-in"]),
  ] },
  { label: "Centro", lines: [pick("Salón Cielito Lindo", "Cheap micheladas, plastic chairs, perfect", ["$", "Groups", "Cash only"])] },
];
const sid = insert(`Mexico City Bars ${RUN}`, "mexico-city-bars", MEX);
const quiet = insert(`Quiet ${RUN}`, "quiet", [{ label: null, lines: [pick("One", "", [])] }]);
const priv = insert(`Private ${RUN}`, "private-one", [{ label: null, lines: [pick("Secret", "", [])] }], "private");
for (const body of ["Baltra Bar is no joke, bring cash.", "Went to Limantour off this list."])
  psql(`insert into public.comments (stack_id, author_id, body) values ('${sid}', '${uid}', '${q(body)}')`, false);
const link = `/${handle}/mexico-city-bars`;
const extra = [];
/** The Stack with 1,003 comments (S-15; S-18 previews it signed in). */
let busyId = null;

const ctxOut = await browser.newContext(phone);
const out = await ctxOut.newPage();
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

// S-7: signed out, the link page.
await out.goto(APP + link);
await out.getByRole("heading", { level: 1, name: `Mexico City Bars ${RUN}` }).waitFor({ timeout: 15000 });
await shot(out, "s7-link-page");
{
  const r = {};
  const text = (await out.locator("main").innerText()).replace(/\s+/g, " ");
  r.band = /🍸\s*4 picks/.test(text) && text.includes("2d");
  r.author = text.includes("Renata Díaz") && text.includes(`@${handle}`) && (await out.getByRole("button", { name: /^Follow/ }).count()) === 0;
  r.picks = ["Licorería Limantour", "Departamento", "Baltra Bar", "Salón Cielito Lindo"].every((t) => text.includes(t)) && ["Must-do", "Late night", "Walk-in", "Cash only"].every((t) => text.includes(t));
  r.arrows = await out.locator('a[target="_blank"][rel="nofollow noopener noreferrer ugc"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  r.collapsed = !(await out.getByText("Baltra Bar is no joke, bring cash.").isVisible()) && (await out.getByRole("button", { name: /View 2 comments/ }).getAttribute("aria-expanded")) === "false";
  await out.getByRole("button", { name: /View 2 comments/ }).click();
  // The thread is read when opened (S-15).
  r.opened = (await out.getByText("Baltra Bar is no joke, bring cash.").waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) && (await out.getByText(`@${handle}`).count()) >= 2 && (await out.getByRole("button", { name: /Hide comments/ }).getAttribute("aria-expanded")) === "true";
  r.readOnly = (await out.getByRole("textbox").count()) === 0;
  r.cta = await out.getByRole("button", { name: /Save these picks to your bucket list/ }).isVisible();
  r.made = text.includes("made with stack.");
  r.noAppBits = (await out.getByRole("button", { name: "Share", exact: true }).count()) === 0 && (await out.locator("nav[aria-label=Main]").count()) === 0;
  await shot(out, "s7-comments-open");
  check(
    "S-7. Signed out, the link shows the link page: the band (🍸 4 picks, 2d), the author without Follow, every pick with its tags, an arrow (new tab, nofollow noopener noreferrer ugc) on each pick with a link, \"View 2 comments\" collapsed then shown read only (\"Hide comments\"), the bucket-list button and \"made with stack.\"; no action bar or bottom bar",
    r.band && r.author && r.picks && r.arrows.join("|") === "https://limantour.com.mx|https://departamento.mx/reservas" && r.collapsed && r.opened && r.readOnly && r.cta && r.made && r.noAppBits,
    JSON.stringify(r),
  );
}
{
  await out.goto(`${APP}/${handle}/quiet`);
  await out.getByRole("heading", { level: 1, name: `Quiet ${RUN}` }).waitFor({ timeout: 15000 });
  const none = await out.getByText("No comments yet").isVisible();
  await out.goto(`${APP}/${handle}/private-one`);
  await out.waitForLoadState("networkidle");
  const gone = (await out.locator("main").innerText()).replace(/\s+/g, " ");
  check(
    "S-14. A Stack with no comments says \"No comments yet\"; a Private Stack's link, signed out, shows the not-available page (no link page)",
    none && /Nothing here/.test(gone) && !gone.includes("made with stack."),
    JSON.stringify({ none, gone: gone.slice(0, 80) }),
  );
}

// S-15: a Stack with 1,003 visible comments (more than the API's 1,000-row limit): the page comes with only the count;
// opening reads the thread page by page (a failed first read offers Try again), and the last comment is there.
{
  const busy = (busyId = insert(`Busy ${RUN}`, "busy", [{ label: null, lines: [pick("One", "", [])] }]));
  extra.push(busy);
  psql(`insert into public.comments (stack_id, author_id, body, created_at) select '${busy}', '${uid}', 'Note ' || g || ' ${RUN}', now() - ((2000 - g) || ' seconds')::interval from generate_series(1, 1003) g`, false);
  const r = {};
  r.capped = (await (await fetch(`${API}/rest/v1/comments?select=id&stack_id=eq.${busy}`, { headers: { apikey: process.env.ANON_KEY } })).json()).length;
  const html = await (await fetch(`${APP}/${handle}/busy`)).text();
  r.noBodiesInPage = !html.includes(`Note 1 ${RUN}`) && !html.includes(`Note 1003 ${RUN}`);
  const reads = [];
  let failNext = true;
  await out.route(`**/rest/v1/comments?**stack_id=eq.${busy}**`, (route) => {
    if (route.request().method() !== "GET") return route.continue();
    reads.push(route.request().url());
    if (failNext) {
      failNext = false;
      return route.fulfill({ status: 500, body: "{}" });
    }
    return route.continue();
  });
  await out.goto(`${APP}/${handle}/busy`);
  await out.getByRole("heading", { level: 1, name: `Busy ${RUN}` }).waitFor({ timeout: 15000 });
  await out.waitForTimeout(800);
  r.label = (await out.getByRole("button", { name: /comments$/ }).innerText()).replace(/\s+/g, " ").trim();
  r.readsBefore = reads.length;
  await out.getByRole("button", { name: "View 1003 comments" }).click();
  r.failed = await out.getByText("Couldn't load comments.").waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await out.getByRole("button", { name: "Try again" }).click();
  // Each comment reads "@handle {text}".
  r.first = await out.getByText(`Note 1 ${RUN}`).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const last = out.getByText(`Note 1003 ${RUN}`);
  r.last = await last.waitFor({ state: "attached", timeout: 15000 }).then(() => true).catch(() => false);
  if (r.last) {
    await last.scrollIntoViewIfNeeded();
    r.lastVisible = await last.isVisible();
  }
  r.shown = await out.locator("main li").count();
  r.reads = reads.length;
  await out.unroute(`**/rest/v1/comments?**stack_id=eq.${busy}**`);
  await shot(out, "s15-busy-open");
  check(
    "S-15. With 1,003 visible comments (API capped at 1,000 rows): the page holds no comment text and reads none before opening; the row says \"View 1003 comments\"; a failed first read offers Try again, which reads them all page by page, the last one reachable",
    r.capped === 1000 && r.noBodiesInPage && r.readsBefore === 0 && r.label === "💬 View 1003 comments" && r.failed && r.first && r.last && r.lastVisible && r.shown === 1003 && r.reads >= 3,
    JSON.stringify(r),
  );
}

// S-8: the bucket-list button asks to sign in, then opens the Stack choosing picks.
{
  await out.goto(APP + link);
  await out.getByRole("button", { name: /Save these picks to your bucket list/ }).click();
  const r = {};
  r.asked = await out.getByText("Sign in or create a free account to save these picks to your bucket list.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  const email = `link.${RUN}.b@stack.test`;
  created.push(email);
  await out.getByRole("button", { name: "Continue with email" }).click();
  await out.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await out.getByRole("button", { name: "Send code" }).click();
  await out.getByLabel("6-digit code").fill(await latestCode(email, after));
  await out.getByRole("heading", { name: "Make it yours" }).waitFor();
  await out.getByLabel("Display name").fill("Visitor B");
  await out.getByLabel("Username").fill(`l${RUN}b`.slice(0, 30));
  await out.getByText("✓ Available").waitFor();
  await out.getByRole("button", { name: "Create account", exact: true }).click();
  r.choosing = await out.getByRole("status").filter({ hasText: "Tap picks" }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  r.stackPage = (await out.getByText("made with stack.").count()) === 0;
  r.url = new URL(out.url()).pathname + new URL(out.url()).search;
  await shot(out, "s8-choosing");
  check(
    "S-8. Signed out, Save these picks to your bucket list asks to sign in or create a free account (\"Sign in or create a free account to save these picks to your bucket list.\"); once a new account is made (email code) the Stack page opens choosing picks (\"Tap picks\"), and the address loses ?choose",
    r.asked && r.choosing && r.stackPage && r.url === link,
    JSON.stringify(r),
  );
}

// S-8b: back from Google (the saved action), the same: choosing picks.
{
  await pageA.goto(APP + link);
  await pageA.getByRole("button", { name: "Share", exact: true }).first().waitFor({ timeout: 15000 });
  await pageA.evaluate(({ id, link }) => sessionStorage.setItem("stack-pending-sign-in", JSON.stringify({ path: link, message: "Sign in or create a free account to save these picks to your bucket list.", resume: `bucketchoose:${id}`, state: null, at: Date.now() })), { id: sid, link });
  await pageA.goto(APP + link + "?signin=google");
  const choosing = await pageA.getByRole("status").filter({ hasText: "Tap picks" }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check("S-8b. Back from a Google sign-in started by the bucket-list button, the Stack page opens choosing picks", choosing);
}

// S-19, S-20 (owner, Dec 7): signed out, the author (avatar, name, @handle) links to their profile, and "made with
// stack." to the feed. A fresh signed-out browser (the one above signed in for S-8b).
{
  const r = {};
  const ctxFresh = await browser.newContext(phone);
  const out = await ctxFresh.newPage();
  await out.goto(APP + link);
  await out.getByRole("heading", { level: 1, name: `Mexico City Bars ${RUN}` }).waitFor({ timeout: 15000 });
  r.linkPage = (await out.getByText("made with stack.").count()) === 1;
  const author = out.locator("main article a", { hasText: "Renata Díaz" });
  r.authorHref = (await author.count()) === 1 ? await author.getAttribute("href") : null;
  r.authorHolds = r.authorHref ? (await author.innerText()).replace(/\s+/g, " ").includes(`@${handle}`) : false;
  if (r.authorHref) {
    await author.click();
    await out.waitForURL((u) => u.pathname === `/${handle}`, { timeout: 10000 }).catch(() => {});
    r.profile = new URL(out.url()).pathname === `/${handle}` && (await out.getByRole("tablist", { name: "Profile" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
    await out.goto(APP + link);
    await out.getByRole("heading", { level: 1, name: `Mexico City Bars ${RUN}` }).waitFor({ timeout: 15000 });
  }
  check(
    "S-19. Signed out, the link page's author (avatar, name and @handle) is a link to /{username}, which opens their profile",
    r.linkPage && r.authorHref === `/${handle}` && r.authorHolds && r.profile,
    JSON.stringify(r),
  );
  const made = out.getByRole("link", { name: "made with stack." });
  const m = { href: (await made.count()) === 1 ? await made.getAttribute("href") : null };
  if (m.href) {
    await made.click();
    await out.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
    m.feed = new URL(out.url()).pathname === "/" && (await out.getByRole("tablist", { name: "Feed" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  }
  check("S-20. \"made with stack.\" is a link to the feed (/), which opens signed out", m.href === "/" && m.feed, JSON.stringify(m));
  await ctxFresh.close();
}

// S-16, S-17: the share sheet's Link tab previews the link page in a browser frame, signed in too (PR 3).
{
  const r = {};
  await pageA.goto(APP + link);
  await pageA.getByRole("button", { name: "Share", exact: true }).first().click();
  const sheetA = pageA.getByRole("dialog", { name: "Share stack" });
  await sheetA.waitFor();
  const h0 = await pageA.evaluate(() => history.length);
  await pageA.getByRole("tab", { name: /Link/ }).click();
  const frameEl = pageA.locator('iframe[title="Link page preview"]');
  await frameEl.waitFor({ timeout: 10000 });
  const frame = pageA.frameLocator('iframe[title="Link page preview"]');
  r.page = await frame.getByRole("heading", { level: 1, name: `Mexico City Bars ${RUN}` }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  r.made = await frame.getByText("made with stack.").count();
  // S-21: in the preview neither the author nor "made with stack." is a link (the preview stays put).
  const s21 = { links: await frame.locator("main a").evaluateAll((as) => as.filter((x) => !x.target).map((x) => x.getAttribute("href"))) };
  r.bar = (await pageA.locator("[class*=browserBar]").innerText()).replace(/\s+/g, " ").trim();
  r.src = await frameEl.getAttribute("src");
  r.scale = await frameEl.evaluate((el) => getComputedStyle(el).transform);
  r.scrolls = await frameEl.evaluate((el) => {
    const d = el.contentDocument.scrollingElement;
    const before = d.scrollTop;
    d.scrollTop = 400;
    const moved = d.scrollTop > before;
    d.scrollTop = 0;
    return moved && d.scrollHeight > d.clientHeight;
  });
  r.controls = (await sheetA.getByRole("button", { name: "Copy", exact: true }).isVisible()) && (await sheetA.getByRole("button", { name: "Open page" }).isVisible());
  await shot(pageA, "s16-link-preview");
  check(
    "S-16. Signed in, Share › Link shows a browser bar (🔒 and the short address) over the link page at 77% (the signed-out page, ?preview=link), which scrolls; Copy and Open page are under it",
    r.page && r.made === 1 && r.bar === `🔒 ${new URL(APP).host}${link}` && r.src === `${link}?preview=link` && /matrix\(0\.77, 0, 0, 0\.77/.test(r.scale) && r.scrolls && r.controls,
    JSON.stringify(r),
  );
  check("S-21. In the Link tab's preview neither the author nor \"made with stack.\" is a link", s21.links.length === 0, JSON.stringify(s21));
  const s17 = {};
  await frame.getByRole("button", { name: /Save these picks to your bucket list/ }).click({ force: true });
  await pageA.waitForTimeout(800);
  s17.noSignIn = (await frame.getByText(/Sign in or create a free account/).count()) === 0;
  s17.stayed = (await frameEl.evaluate((el) => el.contentWindow.location.pathname + el.contentWindow.location.search)) === `${link}?preview=link`;
  s17.steps = (await pageA.evaluate(() => history.length)) - h0;
  await pageA.keyboard.press("Escape");
  await sheetA.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  s17.closed = (await sheetA.count()) === 0 && new URL(pageA.url()).pathname === link;
  check(
    "S-17. In the preview the bucket-list button does nothing (no sign-in, the preview stays put) and the preview adds no history step; Escape closes the sheet on the Stack",
    s17.noSignIn && s17.stayed && s17.steps === 0 && s17.closed,
    JSON.stringify(s17),
  );
}

// S-18: the signed-in preview (?preview=link) comes with only the count too; the thread loads when it's opened there.
{
  const r = {};
  const html = await (await pageA.request.get(`${APP}/${handle}/busy?preview=link`)).text();
  r.noBodiesInPage = !html.includes(`Note 1 ${RUN}`) && !html.includes(`Note 1003 ${RUN}`);
  r.countInPage = html.includes("View 1003 comments");
  const reads = [];
  const onReq = (q) => q.method() === "GET" && q.url().includes("/rest/v1/comments?") && q.url().includes(busyId) && reads.push(q.url());
  pageA.on("request", onReq);
  await pageA.goto(`${APP}/${handle}/busy`);
  await pageA.getByRole("button", { name: "Share", exact: true }).first().click();
  await pageA.getByRole("dialog", { name: "Share stack" }).waitFor();
  await pageA.getByRole("tab", { name: /Link/ }).click();
  const frame = pageA.frameLocator('iframe[title="Link page preview"]');
  const toggle = frame.getByRole("button", { name: "View 1003 comments" });
  r.label = await toggle.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  await pageA.waitForTimeout(800);
  r.readsBefore = reads.length;
  await toggle.click();
  r.first = await frame.getByText(`Note 1 ${RUN}`).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const last = frame.getByText(`Note 1003 ${RUN}`);
  r.last = await last.waitFor({ state: "attached", timeout: 15000 }).then(() => true).catch(() => false);
  if (r.last) {
    await last.scrollIntoViewIfNeeded();
    r.lastVisible = await last.isVisible();
  }
  r.shown = await frame.locator("main li").count();
  r.reads = reads.length;
  pageA.off("request", onReq);
  await shot(pageA, "s18-preview-busy");
  await pageA.keyboard.press("Escape");
  check(
    "S-18. Signed in, the Link tab's preview of a Stack with 1,003 comments comes with only the count (\"View 1003 comments\", no comment text in its page, no reads before opening); opening reads them page by page and reaches comment 1,003",
    r.noBodiesInPage && r.countInPage && r.label && r.readsBefore === 0 && r.first && r.last && r.lastVisible && r.shown === 1003 && r.reads >= 3,
    JSON.stringify(r),
  );
}

// S-9: signed in, the same link shows the normal Stack page.
{
  const ctxC = await browser.newContext(phone);
  const pc = await ctxC.newPage();
  await signUp(pc, "c", "Third Person");
  await pc.goto(APP + link);
  await pc.getByRole("button", { name: "Share", exact: true }).first().waitFor({ timeout: 15000 });
  const text = await pc.locator("body").innerText();
  const r = { share: true, noLinkPage: !text.includes("made with stack.") && !text.includes("Save these picks to your bucket list"), notChoosing: (await pc.getByText("Tap picks").count()) === 0 };
  await shot(pc, "s9-signed-in");
  check("S-9. Signed in, opening the same link shows the normal Stack page (its action bar), not the link page", Object.values(r).every(Boolean), JSON.stringify(r));
  await ctxC.close();
}

await browser.close();
psql(`delete from public.stacks where id in (${[sid, quiet, priv, ...extra].map((i) => `'${i}'`).join(",")})`, false);
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
