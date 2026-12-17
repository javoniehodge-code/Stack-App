// Reports and the moderation inbox (reports MVP, Dec 17): Report from a Stack's ⋯, a comment and a profile's ⋯ (also signed out, through Google and back); the
// thank-you (a repeat says the same and saves nothing); ordinary accounts and signed out get Not found at /admin/reports;
// a reviewer's inbox, a case (reports grouped, reporter shown, status, reviewer, note), Hide with a reason, the Stack gone
// for others (page, link preview title, profile, search) but still there for its author, Restore. Same test environment
// and cookie sign-in as stack-select.e2e.mjs; it writes only the people it creates (reports.<who>@stack.test) and
// their data, and removes them at the end (KEEP=1 keeps them).
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> node web/e2e/reports.e2e.mjs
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
  TOKEN = env("TEST_ENV_TOKEN"),
  ANON = env("ANON_KEY");
const SECRET = env("JWT_SECRET"),
  SHOTS = env("SHOTS");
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

// ---- Seed ----------------------------------------------------------------------------------------------------------
const created = [];
const cleanup = () => {
  if (!created.length || process.env.KEEP) return;
  const ids = created.map((u) => `'${u}'`).join(",");
  write(`delete from private.report_cases where target_owner_id in (${ids}); delete from private.moderators where user_id in (${ids});
         delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids}); delete from public.profiles where id in (${ids})`);
};
const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^reports\\.[a-z]+@stack\\.test$'`);
if (leftover)
  write(`delete from private.report_cases where target_owner_id in (${leftover}); delete from private.moderators where user_id in (${leftover});
         delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover}); delete from public.profiles where id in (${leftover})`);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'reports.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'reports${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  return id;
};
const author = person("author", "Ana Author");
const reporter = person("reporter", "Rae Reporter");
const reviewer = person("reviewer", "Rev Reviewer");
const googler = person("googler", "Gus Googler");
write(`select private.add_moderator('reportsreviewer')`);
const PICKS = [1, 2, 3].map((i) => ({ id: crypto.randomUUID(), text: `Quokka pick ${i}`, note: "", links: [], format: "num" }));
const STACK = write(
  `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at, categories)
   values ('${author}', 'Quokka spots', 'Where to see them', ${q(JSON.stringify([{ label: null, lines: PICKS }]))}, 'published', 'public', 3, now(), array['Travel']) returning id`,
).split("\n")[0];
const slug = sql(`select slug from public.stacks where id = '${STACK}'`);
const PAGE = `/reportsauthor/${slug}`;
const COMMENT = write(`insert into public.comments (stack_id, author_id, body) values ('${STACK}', '${author}', 'Buy followers at my site') returning id`).split("\n")[0];
const reportsBy = (who) => sql(`select count(*) from private.reports where reporter_id = '${who}'`);

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `reports.${uid.slice(0, 4)}@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const errors = [];
const context = async (uid) => {
  const c = await browser.newContext(phone);
  if (uid) await c.addCookies([sessionCookie(uid)]);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  return p;
};
const go = (p, path) => p.goto(new URL(path, APP).toString(), { waitUntil: "networkidle" });
const shot = async (p, name) => {
  await p.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};
const rest = (path, token = ANON) => fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const rpc = (fn, args, token) =>
  fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(args) }).then(async (r) => ({
    status: r.status,
    body: await r.json().catch(() => null),
  }));
const tokenOf = (uid) => sign({ sub: uid, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
const sheet = (p) => p.locator("[data-report-sheet]");

try {
  // RP-1: a Stack's ⋯ → Report Stack; a reason is needed; the thank-you.
  const b = await context(reporter);
  await go(b, PAGE);
  await b.getByRole("button", { name: "More options" }).click();
  await b.getByRole("button", { name: "Report Stack" }).click();
  await sheet(b).waitFor();
  const send = sheet(b).getByRole("button", { name: "Send report" });
  check("RP-1 Send is off until a reason is picked", await send.isDisabled());
  const reasons = await sheet(b).getByRole("radio").allInnerTexts();
  check("RP-1 the six reasons", reasons.join("|") === "Spam or scam|Harassment|Inappropriate content|Impersonation|Dangerous content|Other", reasons.join("|"));
  await sheet(b).getByRole("radio", { name: "Spam or scam" }).click();
  await sheet(b).getByLabel("Add details (optional)").fill("Fake giveaway links");
  await shot(b, "01-report-sheet");
  await send.click();
  await sheet(b).getByText("Thanks for letting us know").waitFor();
  await shot(b, "02-report-thanks");
  check("RP-1 the report is saved with its reason and details", sql(`select reason || ':' || details from private.reports where reporter_id = '${reporter}' and target_id = '${STACK}'`) === "spam:Fake giveaway links");
  check("RP-1 the thank-you says nothing about moderation", !(await sheet(b).innerText()).match(/review(er)?s? (will|decide)|removed|hidden|count/i));
  await sheet(b).getByRole("button", { name: "Done" }).click();

  // RP-2: the same again: the same thank-you, no second report.
  await b.getByRole("button", { name: "More options" }).click();
  await b.getByRole("button", { name: "Report Stack" }).click();
  await sheet(b).getByRole("radio", { name: "Harassment" }).click();
  await sheet(b).getByRole("button", { name: "Send report" }).click();
  await sheet(b).getByText("Thanks for letting us know").waitFor();
  check("RP-2 a repeat report isn't saved twice", reportsBy(reporter) === "1", reportsBy(reporter));
  await sheet(b).getByRole("button", { name: "Done" }).click();

  // RP-3: a comment's Report (none on your own) and a profile's ⋯ → Report.
  await b.getByRole("button", { name: /comment/i }).first().click();
  await b.getByText("Buy followers at my site").waitFor();
  await b.getByRole("button", { name: "Report", exact: true }).click();
  await sheet(b).getByRole("radio", { name: "Spam or scam" }).click();
  await sheet(b).getByRole("button", { name: "Send report" }).click();
  await sheet(b).getByText("Thanks for letting us know").waitFor();
  check("RP-3 the comment is reported", sql(`select count(*) from private.reports where reporter_id = '${reporter}' and target_type = 'comment' and target_id = '${COMMENT}'`) === "1");
  await sheet(b).getByRole("button", { name: "Done" }).click();
  await go(b, "/reportsauthor");
  await b.getByRole("button", { name: "More options" }).click();
  await b.getByRole("button", { name: "Report", exact: true }).click();
  await sheet(b).getByRole("radio", { name: "Impersonation" }).click();
  await sheet(b).getByRole("button", { name: "Send report" }).click();
  await sheet(b).getByText("Thanks for letting us know").waitFor();
  check("RP-3 the profile is reported", sql(`select count(*) from private.reports where reporter_id = '${reporter}' and target_type = 'profile' and target_id = '${author}'`) === "1");

  // RP-9: signed out, Report → Continue with Google → back on the same page signed in, the report sheet opens on the
  // same comment, and sends. Google and Auth's callback are played here: the authorize request is
  // answered with the callback's redirect (?signin=google) after giving the context Gus's session cookie.
  // Signed out, a Stack's and a profile's link pages have no ⋯ and the Stack page's comments ask to sign in first, so
  // the way in is a comment's Report in the feed.
  for (const [what, path, start, type, id] of [
    ["feed comment", "/", async (p) => (await p.locator("article", { hasText: "Quokka spots" }).getByRole("button", { name: /comment/i }).first().click(), await p.getByText("Buy followers at my site").waitFor(), await p.getByRole("button", { name: "Report", exact: true }).click()), "comment", COMMENT],
  ]) {
    const g = await context(null);
    const c = g.context();
    await c.route(`${API}/auth/v1/authorize**`, async (route) => {
      const to = new URL(route.request().url()).searchParams.get("redirect_to");
      const back = new URL(new URL(to).searchParams.get("next"), APP);
      back.searchParams.set("signin", "google");
      await c.addCookies([sessionCookie(googler)]);
      await route.fulfill({ status: 302, headers: { location: back.href } });
    });
    await go(g, path);
    await start(g);
    await g.getByText("Sign in to report.").waitFor();
    check(`RP-9 ${what}: signed out, no report sheet before signing in`, (await sheet(g).count()) === 0);
    await g.getByRole("button", { name: /Continue with Google/ }).click();
    await g.waitForURL((u) => !u.searchParams.has("signin") && u.pathname === path, { timeout: 15000 });
    await sheet(g).waitFor({ timeout: 10000 }).catch(() => {});
    check(`RP-9 ${what}: back from Google, the report sheet is open`, (await sheet(g).getAttribute("data-report-sheet").catch(() => null)) === type);
    await sheet(g).getByRole("radio", { name: "Other" }).click();
    await sheet(g).getByRole("button", { name: "Send report" }).click();
    await sheet(g).getByText("Thanks for letting us know").waitFor();
    check(`RP-9 ${what}: the report is saved for the right target`, sql(`select count(*) from private.reports where reporter_id = '${googler}' and target_type = '${type}' and target_id = '${id}'`) === "1");
    write(`delete from private.reports where reporter_id = '${googler}'`);
    await c.close();
  }

  // The same return for a Stack's and a profile's Report (reached signed in once a session has lapsed): the saved
  // action (as Continue with Google leaves it) and ?signin=google open the sheet on that Stack or profile.
  for (const [what, path, type, id, name] of [
    ["Stack", PAGE, "stack", STACK, "Quokka spots"],
    ["profile", "/reportsauthor", "profile", author, "@reportsauthor"],
  ]) {
    const g = await context(googler);
    await go(g, path);
    await g.evaluate(({ path, type, id, name }) => sessionStorage.setItem("stack-pending-sign-in", JSON.stringify({ path, message: "Sign in to report.", resume: `report:${type}:${id}`, state: { name }, at: Date.now() })), { path, type, id, name });
    await go(g, `${path}?signin=google`);
    await sheet(g).waitFor({ timeout: 10000 }).catch(() => {});
    check(`RP-9 ${what}: back from Google, the report sheet is open on it`, (await sheet(g).getAttribute("data-report-sheet").catch(() => null)) === type && (await sheet(g).innerText()).includes(name));
    await g.context().close();
  }
  // A saved action for a made-up target opens nothing.
  {
    const g = await context(googler);
    await go(g, PAGE);
    await g.evaluate((path) => sessionStorage.setItem("stack-pending-sign-in", JSON.stringify({ path, message: "Sign in to report.", resume: "report:user:not-an-id", state: null, at: Date.now() })), PAGE);
    await go(g, `${PAGE}?signin=google`);
    await g.waitForTimeout(800);
    check("RP-9 a made-up target opens no report sheet", (await sheet(g).count()) === 0);
    await g.context().close();
  }

  // RP-4: ordinary accounts and signed out: no inbox page, no inbox data, no actions, no settings link.
  const own = await context(author);
  await go(own, PAGE);
  await own.getByRole("button", { name: /comment/i }).first().click();
  await own.getByText("Buy followers at my site").waitFor();
  check("RP-4 no Report on your own comment", (await own.getByRole("button", { name: "Report", exact: true }).count()) === 0);
  for (const [who, p] of [
    ["the reporter", b],
    ["the reported", own],
    ["signed out", await context(null)],
  ]) {
    const r = await go(p, "/admin/reports");
    check(`RP-4 ${who}: /admin/reports is Not found`, r.status() === 404 && !(await p.getByText("Quokka").count()), r.status());
  }
  const caseId = sql(`select id from private.report_cases where target_id = '${STACK}'`);
  for (const [who, t] of [
    ["the reporter", tokenOf(reporter)],
    ["the reported", tokenOf(author)],
    ["signed out", ANON],
  ]) {
    const list = await rpc("mod_cases", {}, t);
    const status = await rpc("mod_set_status", { p_case: caseId, p_status: "dismissed" }, t);
    const hide = await rpc("mod_set_hidden", { p_case: caseId, p_hidden: true, p_reason: "nope" }, t);
    const table = await rest("reports?select=*", t);
    check(`RP-4 ${who}: the API refuses the inbox, its actions and the tables`, [list, status, hide].every((x) => x.status === 401 || x.status === 403) && table.status === 404, [list.status, status.status, hide.status, table.status].join(","));
  }
  check("RP-4 nothing changed", sql(`select k.status || ',' || (s.hidden_at is null) from private.report_cases k join public.stacks s on s.id = k.target_id where k.id = '${caseId}'`) === "new,true");
  await go(b, "/settings");
  check("RP-4 no Reports inbox in an ordinary account's Settings", (await b.getByText("Reports inbox").count()) === 0);
  await go(b, "/profile");
  await b.getByRole("button", { name: "Profile menu" }).click();
  await b.waitForTimeout(500);
  check("RP-4 no Reports inbox in an ordinary account's profile ⋯", (await b.getByText("Reports inbox").count()) === 0);

  // RP-5: the reviewer: Settings link, the inbox (three cases), one case with its report and reporter.
  const m = await context(reviewer);
  await go(m, "/settings");
  await m.getByText("Reports inbox").waitFor({ timeout: 5000 }).catch(() => {});
  check("RP-5 a reviewer's Settings links to the inbox", await m.getByRole("link", { name: "Reports inbox" }).isVisible());
  await go(m, "/profile");
  await m.getByRole("button", { name: "Profile menu" }).click();
  await m.getByRole("button", { name: "Reports inbox" }).click();
  await m.waitForURL(/\/admin\/reports$/);
  check("RP-5 your profile's ⋯ opens the inbox", new URL(m.url()).pathname === "/admin/reports");
  await go(m, "/admin/reports");
  check("RP-5 the inbox lists the Stack, comment and profile", (await m.getByText("Quokka spots").count()) === 1 && (await m.getByText("Buy followers at my site", { exact: false }).count()) === 1 && (await m.getByText("@reportsauthor", { exact: false }).count()) >= 1);
  await shot(m, "03-inbox");
  await m.getByText("Quokka spots").click();
  await m.waitForURL(/\/admin\/reports\/[0-9a-f-]{36}$/);
  check("RP-5 the case shows the reason, details, reporter and account", (await m.getByText("Fake giveaway links").isVisible()) && (await m.getByText("From @reportsreporter").isVisible()) && (await m.getByText("Ana Author @reportsauthor").isVisible()));
  check("RP-5 the case links to the Stack", (await m.getByRole("link", { name: PAGE }).count()) === 1);

  // RP-6: status, reviewer, note; Hide needs a reason.
  await m.getByRole("button", { name: "In review" }).click();
  await m.waitForFunction(() => document.querySelector('[aria-pressed="true"]')?.textContent === "In review");
  await m.getByLabel("Reviewer").selectOption(reviewer);
  await m.waitForTimeout(800);
  await m.getByLabel("New note").fill("Same links as last week's spam");
  await m.getByRole("button", { name: "Add note" }).click();
  await m.getByText("Same links as last week's spam").nth(0).waitFor();
  check("RP-6 status, reviewer and note saved", sql(`select status || ',' || (assignee_id = '${reviewer}') from private.report_cases where id = '${caseId}'`) === "in_review,true" && sql(`select count(*) from private.case_notes where case_id = '${caseId}'`) === "1");
  check("RP-6 Hide is off without a reason", await m.getByRole("button", { name: "Hide this Stack" }).isDisabled());
  await m.getByLabel("Reason (required, kept in the history)").fill("Spam: fake giveaway");
  await m.getByRole("button", { name: "Hide this Stack" }).click();
  await m.getByRole("button", { name: "Restore this Stack" }).waitFor();
  check("RP-6 the hide is logged with who and why", sql(`select count(*) from private.moderation_actions where case_id = '${caseId}' and action = 'hide' and actor_id = '${reviewer}' and reason = 'Spam: fake giveaway'`) === "1");
  await shot(m, "04-case-hidden");

  // RP-7: hidden: Not found for others (signed out too), its link preview says so, off the author's profile and
  // search; the author still sees it, with the note.
  const out = await context(null);
  const r1 = await go(out, PAGE);
  check("RP-7 signed out: the Stack is Not found", r1.status() === 404, r1.status());
  check("RP-7 its preview title no longer names it", !(await out.title()).includes("Quokka"), await out.title());
  const r2 = await go(b, PAGE);
  check("RP-7 the reporter: Not found", r2.status() === 404, r2.status());
  await go(b, "/reportsauthor");
  check("RP-7 gone from the author's profile for others", (await b.getByText("Quokka spots").count()) === 0);
  const search = await rpc("search_stacks", { q: "Quokka" }, tokenOf(reporter));
  check("RP-7 gone from search", Array.isArray(search.body) && search.body.length === 0, JSON.stringify(search.body));
  await go(own, PAGE);
  check("RP-7 the author still sees it, with a note", (await own.getByText("Quokka spots").count()) > 0 && (await own.getByText("Hidden after a review: only you can see this Stack.").isVisible()));
  await shot(own, "05-author-hidden-note");

  // RP-8: Restore brings it back for everyone.
  await m.getByLabel("Reason (required, kept in the history)").fill("Seller verified");
  await m.getByRole("button", { name: "Restore this Stack" }).click();
  await m.getByRole("button", { name: "Hide this Stack" }).waitFor();
  const r3 = await go(out, PAGE);
  check("RP-8 restored: open again signed out", r3.status() === 200 && (await out.getByText("Quokka spots").count()) > 0, r3.status());
  check("RP-8 the restore is logged", sql(`select string_agg(action, ',' order by id) from private.moderation_actions where case_id = '${caseId}' and action in ('hide', 'restore')`) === "hide,restore");
} finally {
  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  cleanup();
}
console.log(problems.length ? `${problems.length} failed` : "all passed");
process.exit(problems.length ? 1 : 0);
