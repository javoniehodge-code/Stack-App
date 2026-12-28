// Task 12c-1 (docs/party-mode-build-plan.md): deleting and removing comments, with Undo, and the 150-character limit
// (CD-1 to CD-5, CD-8, CD-9, CD-11, CD-12; CD-6 and CD-7 are in supabase/tests/comment_delete.test.sql, the
// database side of CD-11 in comment_delete_concurrency.sh). Your own comments, and every
// comment on your own Stack, have a trash button, on the Stack page and on cards; it asks first, the comment goes, and
// "Comment deleted · Undo" shows for 2 seconds (owner, Dec 13; was 5). A deleted comment with replies leaves "Comment deleted" over them.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (cdel.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/comment-delete.e2e.mjs
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-scroll.e2e.mjs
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
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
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
  const email = `cdel.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Del ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`cd${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

// A owns Stack S; B and C comment on it (C's is a reply to B's first). C owns Stack T, where B comments too.
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uidA = await signUp(pageA, "a");
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uidB = await signUp(page, "b");
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);
const handleB = sql(`select handle from public.profiles where id = '${uidB}'`);
const uidC = crypto.randomUUID(), handleC = `cd${RUN}c`.slice(0, 30);
created.push(`cdel.${RUN}.c@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidC}', 'cdel.${RUN}.c@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidC}', '${handleC}', 'Del C') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const addStack = (owner, title, slug) =>
  psql(`insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at) values ('${owner}', '${title}', '${slug}', '[{"label":null,"lines":[${line("One")}]}]', 'published', 'public', 1, now()) returning id`, false).split("\n")[0];
const sidS = addStack(uidA, `Delete S ${RUN}`, `del-s-${RUN}`);
const sidT = addStack(uidC, `Delete T ${RUN}`, `del-t-${RUN}`);
const ids = { b1: crypto.randomUUID(), c1: crypto.randomUUID(), a1: crypto.randomUUID(), b2: crypto.randomUUID(), bT: crypto.randomUUID() };
const comment = (id, stack, author, body, mins, parent = null) =>
  psql(`insert into public.comments (id, stack_id, author_id, body, parent_id, created_at) values ('${id}', '${stack}', '${author}', '${body}', ${parent ? `'${parent}'` : "null"}, now() - interval '${mins} minutes')`, false);
comment(ids.b1, sidS, uidB, `B first ${RUN}`, 9);
comment(ids.c1, sidS, uidC, `C replies ${RUN}`, 8, ids.b1);
comment(ids.a1, sidS, uidA, `A own ${RUN}`, 7);
comment(ids.b2, sidS, uidB, `B second ${RUN}`, 6);
comment(ids.bT, sidT, uidB, `B on T ${RUN}`, 5);
const pathS = `/${handleA}/del-s-${RUN}`, pathT = `/${handleC}/del-t-${RUN}`;

const settle = (pg, ms = 500) => pg.waitForTimeout(ms);
const sheet = (pg) => pg.getByRole("dialog", { name: "Comments" });
async function openStack(pg, path, count) {
  await pg.goto(APP + path);
  await pg.getByRole("button", { name: count === 1 ? "1 comment" : `${count} comments`, exact: true }).first().click();
  await sheet(pg).waitFor();
  await settle(pg);
}
// Which comments (by text) have a trash button in the open sheet, and its label.
const trashes = (pg) =>
  sheet(pg).evaluate((el, run) => {
    const out = {};
    for (const b of el.querySelectorAll("button[aria-label^='Delete your'], button[aria-label^='Remove @']")) {
      const row = b.closest("[id^='comment-']") ?? b.closest("[class*=fcComment]");
      const text = [...(row?.querySelectorAll("[class*=commentText], [class*=fcText]") ?? [])].map((t) => t.textContent).join(" ").replace(` ${run}`, "");
      out[text] = b.getAttribute("aria-label").replace(/@[^']+/, "@x");
    }
    return out;
  }, RUN);
const count = (pg) => pg.locator("[class*=pmDock], [class*=pmBar]").first().getByRole("button", { name: /comment/ }).first().getAttribute("aria-label");

// CD-1: who sees the trash. B on A's Stack: only B's two; A on A's Stack: all four; B on C's Stack: only B's.
await openStack(page, pathS, 4);
const bOnS = await trashes(page);
await openStack(pageA, pathS, 4);
const aOnS = await trashes(pageA);
await openStack(page, pathT, 1);
const bOnT = await trashes(page);
// The cards' sheet (search results): the same.
await page.goto(`${APP}/explore?q=${encodeURIComponent(`Delete S ${RUN}`)}`);
await page.getByRole("button", { name: "4 comments", exact: true }).first().click();
await sheet(page).getByText(`B second ${RUN}`).waitFor({ timeout: 8000 });
const bOnCard = await trashes(page);
check(
  "CD-1. The trash is on your own comments (B on A's Stack: B's two; B on C's Stack: B's), on every comment on your own Stack (A: all four), and the same on a card's sheet",
  JSON.stringify(Object.keys(bOnS).sort()) === JSON.stringify(["B first", "B second"]) && Object.values(bOnS).every((l) => l === "Delete your comment") &&
    Object.keys(aOnS).length === 4 && aOnS["A own"] === "Delete your comment" && aOnS["B first"] === "Remove @x's comment" &&
    JSON.stringify(Object.keys(bOnT)) === JSON.stringify(["B on T"]) &&
    JSON.stringify(Object.keys(bOnCard).sort()) === JSON.stringify(["B first", "B second"]),
  { bOnS, aOnS, bOnT, bOnCard },
);

// CD-2: the confirm's words; Cancel (and Escape) leave the comment as it was.
await openStack(pageA, pathS, 4);
await sheet(pageA).getByRole("button", { name: `Remove @${handleB}'s comment` }).nth(1).click();
const askA = await sheet(pageA).getByRole("group", { name: "Confirm" }).innerText();
if (SHOTS) await pageA.screenshot({ path: `${SHOTS}/cd-confirm.png` });
await sheet(pageA).getByRole("button", { name: "Cancel" }).click();
const afterCancel = await sheet(pageA).getByText(`B second ${RUN}`).isVisible();
await openStack(page, pathS, 4);
await sheet(page).getByRole("button", { name: "Delete your comment" }).nth(1).click();
const askB = await sheet(page).getByRole("group", { name: "Confirm" }).innerText();
await page.keyboard.press("Escape");
await settle(page, 300);
const afterEscape = { text: await sheet(page).getByText(`B second ${RUN}`).isVisible(), open: await sheet(page).isVisible(), confirm: await sheet(page).getByRole("group", { name: "Confirm" }).count() };
check(
  "CD-2. On your Stack: \"Remove @b's comment? They won't be notified. You can also report it.\" · Remove · Cancel; your own: \"Delete your comment?\" · Delete · Cancel; Cancel and Escape leave it as it was",
  askA.replace(/\s+/g, " ").trim() === `Remove @${handleB}'s comment? They won't be notified. You can also report it. Remove Cancel` &&
    askB.replace(/\s+/g, " ").trim() === "Delete your comment? Delete Cancel" && afterCancel && afterEscape.text && afterEscape.open && afterEscape.confirm === 0,
  { askA, askB, afterCancel, afterEscape },
);

// CD-3: B deletes B's second: it goes, the count drops, "Comment deleted · Undo"; Undo brings it back (no new
// notification for A).
const notesBefore = sql(`select count(*) from public.notifications where recipient_id = '${uidA}'`);
await sheet(page).getByRole("button", { name: "Delete your comment" }).nth(1).click();
await sheet(page).getByRole("button", { name: "Delete", exact: true }).click();
await settle(page, 600);
const gone = { text: await sheet(page).getByText(`B second ${RUN}`).count(), bar: await sheet(page).getByRole("status").innerText().catch(() => ""), count: await count(page) };
if (SHOTS) await page.screenshot({ path: `${SHOTS}/cd-undo.png` });
await sheet(page).getByRole("button", { name: "Undo" }).click();
await settle(page, 800);
const back = { text: await sheet(page).getByText(`B second ${RUN}`).isVisible(), count: await count(page), row: sql(`select count(*) from public.comments where id = '${ids.b2}'`) };
const notesAfter = sql(`select count(*) from public.notifications where recipient_id = '${uidA}'`);
check(
  "CD-3. Deleting your comment: it goes, the 💬 count drops (4 → 3), \"Comment deleted · Undo\" shows; Undo brings it back in place and the count to 4, with no new notification",
  gone.text === 0 && gone.bar.replace(/\s+/g, " ").trim() === "Comment deleted Undo" && gone.count === "3 comments" && back.text && back.count === "4 comments" && back.row === "1" && notesAfter === notesBefore,
  { gone, back, notesBefore, notesAfter },
);

// CD-4: deleted again and left: after 5 seconds the bar goes and it's gone for good (a reload, another account, and
// the database's Undo store).
await sheet(page).getByRole("button", { name: "Delete your comment" }).nth(1).click();
await sheet(page).getByRole("button", { name: "Delete", exact: true }).click();
await page.waitForTimeout(6000);
const barLeft = await sheet(page).getByRole("status").count();
await page.reload();
await page.getByRole("button", { name: "3 comments", exact: true }).first().waitFor();
const forGood = { reload: true, row: sql(`select count(*) from public.comments where id = '${ids.b2}'`), kept: psql(`select count(*) from private.comment_trash where comment_id = '${ids.b2}'`, true) };
await openStack(pageA, pathS, 3);
forGood.other = await sheet(pageA).getByText(`B second ${RUN}`).count();
check(
  "CD-4. Left for 2 seconds (5 until Dec 13), the Undo bar goes and the comment is gone for good: after a reload (💬 3), for the Stack's author, and from the Undo store",
  barLeft === 0 && forGood.row === "0" && forGood.kept === "0" && forGood.other === 0,
  { barLeft, forGood },
);

// CD-5: A removes B's first, which has C's reply: "Comment deleted" stays over the reply; its text and author can't be
// read (the page, the API). Removing the reply takes the line too.
await sheet(pageA).getByRole("button", { name: `Remove @${handleB}'s comment` }).first().click();
await sheet(pageA).getByRole("button", { name: "Remove", exact: true }).click();
await settle(pageA, 600);
const removed = { bar: await sheet(pageA).getByRole("status").innerText().catch(() => "") };
await pageA.waitForTimeout(5500);
await pageA.reload();
await pageA.getByRole("button", { name: "2 comments", exact: true }).first().click();
await sheet(pageA).waitFor();
await settle(pageA);
const listText = (pg) => sheet(pg).locator("[class*=commentList]").innerText();
removed.list = (await listText(pageA)).replace(/\s+/g, " ");
removed.line = removed.list.includes("Comment deleted") && removed.list.includes(`C replies ${RUN}`) && removed.list.indexOf("Comment deleted") < removed.list.indexOf(`C replies ${RUN}`);
removed.noText = !removed.list.includes(`B first ${RUN}`);
const api = await (await fetch(`${API}/rest/v1/comments?select=id,body,author_id&stack_id=eq.${sidS}`, { headers: { apikey: process.env.ANON_KEY } })).json();
removed.api = api.some((c) => c.id === ids.b1 || c.body.includes("B first"));
if (SHOTS) await pageA.screenshot({ path: `${SHOTS}/cd-deleted-line.png` });
await sheet(pageA).getByRole("button", { name: `Remove @${handleC}'s comment` }).click();
await sheet(pageA).getByRole("button", { name: "Remove", exact: true }).click();
await settle(pageA, 600);
removed.after = (await listText(pageA)).replace(/\s+/g, " ");
check(
  "CD-5. Removing a comment with a reply leaves \"Comment deleted\" over the reply (\"Comment removed · Undo\" first); its text and author can't be read on the page or from the API; removing the reply takes the line too",
  removed.bar.replace(/\s+/g, " ").trim() === "Comment removed Undo" && removed.line && removed.noText && !removed.api && !removed.after.includes("Comment deleted") && !removed.after.includes("C replies"),
  removed,
);

// CD-8: 150 characters: the box stops at 150 and says "N left" from 120 (the Stack page and a card's sheet).
const typeIn = async (pg, box, n) => {
  await box.fill("x".repeat(n));
  await settle(pg, 200);
};
await openStack(page, pathT, 1);
const box = sheet(page).getByRole("textbox", { name: "Comment" });
await typeIn(page, box, 119);
const at119 = await sheet(page).getByText(/ left$/).count();
await typeIn(page, box, 130);
const at130 = await sheet(page).getByText(/ left$/).innerText();
await box.fill("");
await box.pressSequentially("y".repeat(160), { delay: 0 });
const stopped = (await box.inputValue()).length;
const zero = await sheet(page).getByText(/ left$/).innerText();
await page.goto(`${APP}/explore?q=${encodeURIComponent(`Delete T ${RUN}`)}`);
await page.getByRole("button", { name: "1 comment", exact: true }).first().click();
await sheet(page).waitFor();
const cardBox = sheet(page).getByRole("textbox");
await cardBox.pressSequentially("z".repeat(160), { delay: 0 });
const cardStopped = (await cardBox.inputValue()).length;
const cardLeft = await sheet(page).getByText(/ left$/).innerText().catch(() => "");
check(
  "CD-8. A comment stops at 150 characters: no count under 120, \"20 left\" at 130, \"0 left\" at 150, on the Stack page and a card's sheet",
  at119 === 0 && at130 === "20 left" && stopped === 150 && zero === "0 left" && cardStopped === 150 && cardLeft === "0 left",
  { at119, at130, stopped, zero, cardStopped, cardLeft },
);

// CD-11 (review, Dec 8): the comment's author (B) and the Stack's author (A) delete the same comment from their own
// sessions, A's request slowed so B's lands first. Both screens settle on it gone with the right count (💬 1): B with
// its Undo, A with nothing to undo and no error; the count drops once.
const sidU = addStack(uidA, `Delete U ${RUN}`, `del-u-${RUN}`);
const pathU = `/${handleA}/del-u-${RUN}`;
const k = { K: crypto.randomUUID(), L: crypto.randomUUID() };
comment(k.K, sidU, uidB, `B both ${RUN}`, 3);
comment(k.L, sidU, uidC, `C stays ${RUN}`, 2);
const slow = (pg, delays) => {
  const answered = [];
  return pg
    .route("**/rest/v1/rpc/delete_comment", async (route) => {
      const wait = delays.shift() ?? 0;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const res = await route.fetch();
      answered.push(Date.now());
      await route.fulfill({ response: res });
    })
    .then(() => answered);
};
{
  await openStack(pageA, pathU, 2);
  await openStack(page, pathU, 2);
  await slow(pageA, [1500]);
  await sheet(pageA).getByRole("button", { name: `Remove @${handleB}'s comment` }).click();
  await sheet(pageA).getByRole("button", { name: "Remove", exact: true }).click();
  await sheet(page).getByRole("button", { name: "Delete your comment" }).click();
  await sheet(page).getByRole("button", { name: "Delete", exact: true }).click();
  // B's Undo bar, read while it's up (2 s since Dec 13).
  const bBar = await sheet(page).getByRole("status").innerText({ timeout: 1500 }).catch(() => "");
  await pageA.waitForTimeout(2500);
  const r = {
    b: { gone: await sheet(page).getByText(`B both ${RUN}`).count(), bar: bBar, count: await count(page) },
    a: {
      gone: await sheet(pageA).getByText(`B both ${RUN}`).count(),
      bar: await sheet(pageA).getByRole("status").count(),
      error: await pageA.getByText(/Couldn't (remove|delete)/).count(),
      count: await count(pageA),
    },
    row: sql(`select count(*) from public.comments where id = '${k.K}'`),
    stackCount: sql(`select comments_count from public.stacks where id = '${sidU}'`),
  };
  await pageA.unroute("**/rest/v1/rpc/delete_comment");
  await page.waitForTimeout(5500);
  for (const pg of [page, pageA]) await pg.reload();
  r.after = [await page.getByRole("button", { name: "1 comment", exact: true }).first().isVisible(), await pageA.getByRole("button", { name: "1 comment", exact: true }).first().isVisible()];
  check(
    "CD-11. Author and Stack owner delete the same comment from their own sessions: both screens settle on it gone with 💬 1 (B with \"Comment deleted · Undo\", A with no Undo and no error), the count drops once, and a reload agrees",
    r.b.gone === 0 && r.b.bar.replace(/\s+/g, " ").trim() === "Comment deleted Undo" && r.b.count === "1 comment" &&
      r.a.gone === 0 && r.a.bar === 0 && r.a.error === 0 && r.a.count === "1 comment" && r.row === "0" && r.stackCount === "1" && r.after.every(Boolean),
    r,
  );
}

// CD-12 (review, Dec 8): two deletes overlap on a slow connection. Round 1: X starts first and its answer comes first;
// Y starts before that answer and its own comes later. The bar is Y's for its whole 5 seconds (X's timer doesn't end
// it). Round 2: X starts first but its answer comes after Y's; Undo then puts back Y (the latest), not X; X stays
// gone and can't be brought back.
{
  const ids2 = { X1: crypto.randomUUID(), Y1: crypto.randomUUID(), X2: crypto.randomUUID(), Y2: crypto.randomUUID() };
  comment(ids2.X1, sidU, uidB, `X one ${RUN}`, 1);
  comment(ids2.Y1, sidU, uidB, `Y one ${RUN}`, 0.9);
  comment(ids2.X2, sidU, uidB, `X two ${RUN}`, 0.8);
  comment(ids2.Y2, sidU, uidB, `Y two ${RUN}`, 0.7);
  // By the comment's id (its text gives way to the confirm).
  const del = async (id) => {
    const row = sheet(page).locator(`[id='comment-${id}']`);
    await row.getByRole("button", { name: "Delete your comment" }).click();
    await row.getByRole("button", { name: "Delete", exact: true }).click();
  };
  // Records, in the page, when the Undo bar shows and goes.
  const watchBar = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const spans = [];
          let on = null;
          const t0 = Date.now();
          const tick = () => {
            const shown = !!document.querySelector("[role=dialog] [role=status]");
            if (shown && on === null) on = Date.now();
            if (!shown && on !== null) {
              spans.push([on, Date.now()]);
              on = null;
            }
            if (Date.now() - t0 > 11000) {
              if (on !== null) spans.push([on, Date.now()]);
              return done(spans);
            }
            setTimeout(tick, 50);
          };
          tick();
        }),
    );

  // Round 1.
  await openStack(page, pathU, 5);
  const answered1 = await slow(page, [800, 2500]);
  const watching = watchBar();
  await del(ids2.X1);
  await del(ids2.Y1);
  const spans = await watching;
  await page.unroute("**/rest/v1/rpc/delete_comment");
  const yAnswer = answered1[1];
  const lasting = spans.filter(([, end]) => end > yAnswer).map(([start, end]) => end - Math.max(start, yAnswer));
  const r1 = {
    answers: answered1.length,
    spans: spans.map(([a, b]) => b - a),
    afterY: lasting,
    gone: sql(`select count(*) from public.comments where id in ('${ids2.X1}', '${ids2.Y1}')`),
    kept: psql(`select count(*) from private.comment_trash where comment_id in ('${ids2.X1}', '${ids2.Y1}')`, true),
  };
  // Round 2.
  await openStack(page, pathU, 3);
  // X's answer comes while Y's 2 s bar is still up (2.5 s before the bar went from 5 s to 2 s, Dec 13).
  const answered2 = await slow(page, [1200, 0]);
  await del(ids2.X2);
  await del(ids2.Y2);
  while (answered2.length < 2) await page.waitForTimeout(100);
  await page.waitForTimeout(300);
  const r2 = { bar: await sheet(page).getByRole("status").innerText().catch(() => "") };
  await sheet(page).getByRole("button", { name: "Undo" }).click().catch(() => {});
  await page.waitForTimeout(1200);
  await page.unroute("**/rest/v1/rpc/delete_comment");
  r2.shown = { X: await sheet(page).getByText(`X two ${RUN}`).count(), Y: await sheet(page).getByText(`Y two ${RUN}`).count() };
  r2.db = { X: sql(`select count(*) from public.comments where id = '${ids2.X2}'`), Y: sql(`select count(*) from public.comments where id = '${ids2.Y2}'`) };
  r2.xKept = psql(`select count(*) from private.comment_trash where comment_id = '${ids2.X2}'`, true);
  check(
    "CD-12. Overlapping deletes on a slow connection: the Undo bar is the latest deletion's for its full 2 seconds (5 until Dec 13) (an earlier one's answer or timer doesn't end it), and Undo puts back the latest (Y), not the earlier (X), which stays gone and can't be brought back",
    r1.answers === 2 && r1.afterY.length === 1 && r1.afterY[0] >= 1800 && r1.afterY[0] <= 3500 && r1.gone === "0" && r1.kept === "0" &&
      r2.bar.replace(/\s+/g, " ").trim() === "Comment deleted Undo" && r2.shown.X === 0 && r2.shown.Y === 1 && r2.db.X === "0" && r2.db.Y === "1" && r2.xKept === "0",
    { r1, r2 },
  );
}

// CD-9: at 320 px the confirm and the Undo bar fit (nothing sideways).
const ctxN = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, storageState: await ctx.storageState() });
const pageN = await ctxN.newPage();
comment(crypto.randomUUID(), sidT, uidB, `B narrow ${RUN}`, 1);
await openStack(pageN, pathT, 2);
await sheet(pageN).getByRole("button", { name: "Delete your comment" }).last().click();
const fitConfirm = await sheet(pageN).getByRole("group", { name: "Confirm" }).evaluate((el) => el.getBoundingClientRect().right <= 320 && el.scrollWidth <= el.clientWidth + 1);
if (SHOTS) await pageN.screenshot({ path: `${SHOTS}/cd-320-confirm.png` });
await sheet(pageN).getByRole("button", { name: "Delete", exact: true }).click();
await settle(pageN, 500);
const fitBar = await sheet(pageN).getByRole("status").evaluate((el) => el.getBoundingClientRect().right <= 320 && el.getBoundingClientRect().left >= 0);
const wide = await pageN.evaluate(() => document.documentElement.scrollWidth);
check("CD-9. At 320 px the confirm and the Undo bar fit, and nothing scrolls sideways", fitConfirm && fitBar && wide <= 320, { fitConfirm, fitBar, wide });

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
