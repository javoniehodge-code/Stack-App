// Dates and times on picks, published (docs/party-mode-build-plan.md › 10g, PR A; checks DT-2 to DT-7): the date range
// under the description; a stamp on the first pick of a day, a dotted line on later ones, the time under the name;
// undated picks keep their number in a 40px column (pack sizes); Add to calendar (Stack page only) downloads an .ics; the same on
// the feed card, the link page, the share images and Finalize's preview; the editor carries dates through; bad dates
// never break a page; a Stack with no dates is as before.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (dt.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/pick-dates.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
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

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}

/** A new account (email code, then name and username), signed in on `page`. Returns its user id. */
async function signUp(page, label) {
  const email = `dt.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Dates ${label.toUpperCase()}`);
  await page.getByLabel("Username").fill(`d${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const SHOTS = process.env.SHOTS || "";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uidA = await signUp(pageA, "a");
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await signUp(page, "b");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const uuid = () => sql("select gen_random_uuid()");
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);

// A's dated Stack: Saturday (two picks the same day), Sunday (all day, then a time; an undated pick; a bad date the
// database drops), Monday.
const lines = [
  { id: uuid(), text: "Russ & Daughters Café", note: "Get the Super Heebster.", link: null, format: "num", when: { date: "2026-12-19", start: "09:00" } },
  { id: uuid(), text: "Jazz at Dizzy's", note: "Window tables if you get there early.", link: null, format: "num", when: { date: "2026-12-19", start: "19:30", end: "21:00" } },
  { id: uuid(), text: "The Met", note: "Rooftop garden closes at 4.", link: null, format: "num", when: { date: "2026-12-20" } },
  { id: uuid(), text: "Pizza at Lucali", link: null, format: "num", when: { date: "2026-12-20", start: "18:00" } },
  { id: uuid(), text: "Undated pick", link: null, format: "num" },
  { id: uuid(), text: "Bad date pick", link: null, format: "num", when: { date: "2026-13-45", start: "10:00" } },
  { id: uuid(), text: "Breakfast at Sunday", link: null, format: "num", when: { date: "2026-12-21", start: "09:30" } },
];
const sections = [
  { label: "Saturday", lines: lines.slice(0, 2) },
  { label: "Sunday", lines: lines.slice(2, 6) },
  { label: "Monday", lines: lines.slice(6) },
];
const title = `NY weekend ${RUN}`;
const ins = (t, secs, n) =>
  psql(
    `insert into public.stacks (author_id, title, description, sections, status, published_at, line_count, visibility, theme_emoji, theme_color, categories) values ('${uidA}', '${t}', 'Three days, way too much walking.', '${JSON.stringify(secs).replace(/'/g, "''")}', 'published', now(), ${n}, 'public', '🍜', '#f6c45d', '{}') returning id`,
    false,
  ).split("\n")[0];
const sid = ins(title, sections, 7);
const saved = JSON.parse(sql(`select sections from public.stacks where id = '${sid}'`)).flatMap((s) => s.lines);
const plain = ins(`Undated ${RUN}`, [{ label: null, lines: [{ id: uuid(), text: "One", link: null, format: "num" }, { id: uuid(), text: "Two", link: null, format: "bullet" }] }], 2);

/** What each pick shows for its date: the column (stamp "DEC 19", the dotted line "|", or its number), its time line,
 *  where its name starts, whether it has Add to calendar, and the column and row heights. */
const rowsOf = (pg, root) =>
  pg.evaluate((root) => {
    const scope = document.querySelector(root);
    return [...scope.querySelectorAll("[class*=pmLine], [class*=mLine]")]
      .filter((r) => r.querySelector("[class*=pmLineBody], [class*=mBody]"))
      .map((r) => {
        const g = r.querySelector("[data-date-gutter]");
        const body = r.querySelector("[class*=pmLineBody], [class*=mBody]");
        const run = g?.querySelector("[data-dots]");
        return {
          col: !g ? "none" : g.dataset.dateGutter === "stamp" ? [...g.querySelectorAll("[class*=stampMonth], [class*=stampDay]")].map((x) => x.textContent.trim()).filter(Boolean).join(" ") : g.dataset.dateGutter === "run" ? "|" : g.textContent.trim() || "•",
          time: r.querySelector("[data-pick-time]")?.textContent.trim() ?? "",
          name: (body.firstElementChild?.textContent ?? "").trim(),
          left: Math.round(body.getBoundingClientRect().left),
          cal: !!r.querySelector("[data-add-calendar]"),
          gutterW: g ? Math.round(g.getBoundingClientRect().width) : 0,
          runFull: run ? run.getBoundingClientRect().height >= r.getBoundingClientRect().height - 1 : null,
        };
      });
  }, root);
// The range line, spaced the way it reads: "Dec 19 – 21 · 3 days" (the plain look adds the days, Dec 15).
const rangeOf = (pg, root) => pg.evaluate((root) => (document.querySelector(`${root} [data-date-range]`)?.textContent ?? "").replace(/\s*·\s*/g, " · ").trim(), root);
const RANGE = "Dec 19 – 21 · 3 days";
/** The share image's picks (the dense image, Dec 17): each pick's number and its time line, read from the picks'
 *  measuring column; the date range is after the creator in the head ("· Dec 19 – 21"). */
const shareRowsOf = (pg) =>
  pg.evaluate(() =>
    [...document.querySelectorAll("[data-share-measure] [data-piece^='pick-']")].map((r) => ({
      col: r.querySelector("[class*=__marker]")?.textContent.trim() ?? "",
      time: r.querySelector("[class*=__time]")?.textContent.trim() ?? "",
      cal: false,
    })),
  );
const shareRangeOf = (pg) => pg.evaluate(() => (document.querySelector("[data-share-measure] [class*=__when]")?.textContent ?? "").replace(/^·\s*/, "").trim());

// DT-2: the Stack page.
await page.goto(APP + `/s/${sid}`);
await page.getByText("Russ & Daughters Café").waitFor({ timeout: 15000 });
await shot(page, "dt-stack-page");
const sp = await rowsOf(page, "[class*=pmCard]");
const range = await rangeOf(page, "[class*=pmCard]");
const want = [
  ["DEC 19", "Sat · 9:00 AM"],
  ["|", "7:30 – 9:00 PM"],
  ["DEC 20", "Sun · All day"],
  ["|", "6:00 PM"],
  ["05", ""],
  ["06", ""],
  ["DEC 21", "Mon · 9:30 AM"],
];
check(
  "DT-2. Stack page: \"Dec 19 – 21 · 3 days\" under the description (plain look adds the days, Dec 15); the first pick of a day has the stamp and \"Sat · 9:00 AM\" (\"Sun · All day\" when all day); a later pick that day has the dotted line (the row's full height) and only its time; undated picks keep their number; every name starts at the same place (a 40px column, pack sizes)",
  range === RANGE && JSON.stringify(sp.map((r) => [r.col, r.time])) === JSON.stringify(want) && new Set(sp.map((r) => r.left)).size === 1 && sp.every((r) => r.gutterW === 40) &&
    sp.filter((r) => r.runFull !== null).every((r) => r.runFull),
  JSON.stringify({ range, sp }),
);
check(
  "DT-7a. A bad date from the API is dropped by the database (the pick shows its number, no time) and the page doesn't break",
  !saved[5].when && sp[5].col === "06" && saved[1].when?.date === "2026-12-19" && saved[1].when?.start === "19:30" && saved[1].when?.end === "21:00",
  JSON.stringify(saved.map((l) => l.when ?? null)),
);

// DT-5: Add to calendar on every dated pick (not the undated ones); the files.
const download = async (click) => {
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), click()]);
  const { readFileSync } = await import("node:fs");
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), "utf8") };
};
const jazz = await download(() => page.locator("[class*=pmLine]", { hasText: "Jazz at Dizzy's" }).locator("[data-add-calendar]").click());
const met = await download(() => page.getByRole("button", { name: "Add The Met to your calendar" }).click());
const field = (ics, k) => ics.split("\r\n").find((l) => l.startsWith(k)) ?? "";
check(
  "DT-5. Add to calendar is on each dated pick (5) and no undated one; Jazz downloads a valid .ics with 19:30 to 21:00 floating local time, its name, note and the Stack's link; tapping The Met's stamp downloads an all-day event (the next day as its end)",
  sp.filter((r) => r.cal).length === 5 && !sp[4].cal && !sp[5].cal &&
    jazz.name === "Jazz at Dizzy's.ics" && jazz.text.startsWith("BEGIN:VCALENDAR\r\n") && jazz.text.includes("BEGIN:VEVENT") && field(jazz.text, "DTSTART") === "DTSTART:20261219T193000" && field(jazz.text, "DTEND") === "DTEND:20261219T210000" &&
    field(jazz.text, "SUMMARY") === "SUMMARY:Jazz at Dizzy's" && jazz.text.includes("Window tables if you get there early.") && jazz.text.replace(/\r\n /g, "").includes(`URL:${new URL(APP).origin}/${handleA}/`) &&
    field(met.text, "DTSTART") === "DTSTART;VALUE=DATE:20261220" && field(met.text, "DTEND") === "DTEND;VALUE=DATE:20261221",
  JSON.stringify({ jazz, met: met.text.split("\r\n").filter((l) => l.startsWith("DT")) }),
);

// DT-3: the feed card, the link page (signed out) and the share images: the same, without Add to calendar.
await page.goto(APP + "/");
const fc = page.locator("article").filter({ has: page.getByText(title, { exact: true }) }).first();
await fc.waitFor({ timeout: 15000 });
await fc.scrollIntoViewIfNeeded();
await shot(page, "dt-feed");
const feedSel = `article:has([data-date-range])`;
const feed = await rowsOf(page, feedSel);
const feedRange = await rangeOf(page, feedSel);
const out = await (await browser.newContext(phone)).newPage();
await out.goto(APP + `/${handleA}/${sql(`select slug from public.stacks where id = '${sid}'`)}`);
await out.getByText("Russ & Daughters Café").waitFor({ timeout: 15000 });
await shot(out, "dt-link-page");
const lp = await rowsOf(out, "main article");
const lpRange = await rangeOf(out, "main article");
await pageA.goto(APP + `/s/${sid}`);
await pageA.getByText("Russ & Daughters Café").waitFor({ timeout: 15000 });
await pageA.getByRole("button", { name: "Share", exact: true }).first().click();
await pageA.locator("[data-share-measure]").first().waitFor({ state: "attached", timeout: 10000 });
await pageA.waitForTimeout(800);
const img = await shareRowsOf(pageA);
const imgRange = await shareRangeOf(pageA);
await shot(pageA, "dt-share");
await pageA.keyboard.press("Escape");
// Saturday and Monday are one-day sections (every pick dated that day): only times. Sunday has undated picks, so its
// dated picks keep their day ("Sun · All day") or, later that day, just the time.
const wantImg = [["01", "9:00 AM"], ["02", "7:30 – 9:00 PM"], ["03", "Sun · All day"], ["04", "6:00 PM"], ["05", ""], ["06", ""], ["07", "9:30 AM"]];
const firstN = (rows, n) => JSON.stringify(rows.slice(0, n).map((r) => [r.col, r.time]));
check(
  "DT-3. The feed card and the link page show the range, the stamps, the dotted line and the times as the Stack page does, with no Add to calendar; the share image (dense, Dec 17) has the range after the creator and each pick's number with its time (only the time under a one-day section)",
  feedRange === RANGE && feed.length >= 2 && firstN(feed, feed.length) === JSON.stringify(want.slice(0, feed.length)) && feed.every((r) => !r.cal) &&
    lpRange === RANGE && firstN(lp, 7) === JSON.stringify(want) && lp.every((r) => !r.cal) &&
    imgRange === "Dec 19 – 21" && firstN(img, 7) === JSON.stringify(wantImg),
  JSON.stringify({ feedRange, feed: feed.map((r) => [r.col, r.time]), lpRange, lp: lp.map((r) => [r.col, r.time]), imgRange, img: img.map((r) => [r.col, r.time]) }),
);

// DT-4: a Stack with no dates: no date column, range or times; numbers as before (20px).
await page.goto(APP + `/s/${plain}`);
await page.getByText("One", { exact: true }).waitFor({ timeout: 15000 });
const undated = await page.evaluate(() => ({
  gutters: document.querySelectorAll("[data-date-gutter], [data-date-range], [data-pick-time], [data-add-calendar]").length,
  numW: Math.round(document.querySelector("[class*=pmNum]").getBoundingClientRect().width),
}));
check("DT-4. A Stack with no dates has no date column, range, times or Add to calendar, and its numbers are as before (20px)", undated.gutters === 0 && undated.numW === 20, JSON.stringify(undated));

// DT-6 + DT-3 (Finalize's preview): editing the published Stack keeps the dates through a draft save and publishing;
// a new item added under Jazz with + (Dec 28; it replaced Duplicate) has no date.
await pageA.goto(APP + `/create?edit=${sid}`);
await pageA.getByText("Jazz at Dizzy's").first().waitFor({ timeout: 15000 });
await pageA.getByText("Jazz at Dizzy's").first().click();
await pageA.locator("[data-pick-card]").getByRole("button", { name: "Add an item", exact: true }).click();
await pageA.keyboard.type("Late set");
await pageA.getByRole("button", { name: "Done", exact: true }).first().click();
await pageA.getByRole("button", { name: "Finalize" }).click();
await pageA.locator("[data-preview-card]").waitFor({ timeout: 15000 });
await pageA.getByRole("button", { name: /Show all/ }).first().click().catch(() => {});
await pageA.waitForTimeout(400);
const pv = await rowsOf(pageA, "[data-preview-card]");
const pvRange = await rangeOf(pageA, "[data-preview-card]");
// The edit's draft, once autosave has written it (it waits a moment after the last change).
const draftDates = () =>
  JSON.parse(sql(`select coalesce(content->'sections', '[]') from public.drafts where edit_of = '${sid}' order by updated_at desc limit 1`) || "[]")
    .flatMap((s) => s.lines)
    .map((l) => l.when?.date ?? null);
let draftWhen = [];
for (let i = 0; i < 40 && draftWhen.length !== 8; i++) {
  draftWhen = draftDates();
  if (draftWhen.length !== 8) await pageA.waitForTimeout(250);
}
await pageA.getByRole("button", { name: "Publish", exact: true }).click();
await pageA.getByText(/Your Stack is live|Published|Saved/).first().waitFor({ timeout: 15000 }).catch(() => {});
await pageA.waitForTimeout(800);
const after = JSON.parse(sql(`select sections from public.stacks where id = '${sid}'`)).flatMap((s) => s.lines);
check(
  "DT-6. Opening the published Stack to edit keeps every date (and its saved draft has them); a new item added under Jazz with + has none; Finalize's preview shows them; publishing the edit keeps them all",
  pvRange === RANGE && JSON.stringify(pv.slice(0, 2).map((r) => [r.col, r.time])) === JSON.stringify([want[0], want[1]]) &&
    draftWhen.join() === "2026-12-19,2026-12-19,,2026-12-20,2026-12-20,,,2026-12-21" &&
    after.length === 8 && after[2].text === "Late set" && !after[2].when &&
    after.map((l) => l.when?.date ?? null).join() === "2026-12-19,2026-12-19,,2026-12-20,2026-12-20,,,2026-12-21",
  JSON.stringify({ pvRange, pv: pv.map((r) => [r.col, r.time]), draftWhen, after: after.map((l) => [l.text, l.when]) }),
);

// DT-7b: a draft with a partial or broken `when` (drafts aren't checked by the database): the preview shows what's
// good and nothing breaks.
const did = uuid();
const bad = [
  { id: uuid(), text: "Partial time", link: null, format: "num", when: { date: "2026-12-19", start: "7pm" } },
  { id: uuid(), text: "No date", link: null, format: "num", when: { start: "10:00" } },
  { id: uuid(), text: "Not an object", link: null, format: "num", when: "tomorrow" },
];
psql(`insert into public.drafts (id, owner_id, content, step) values ('${did}', '${uidA}', '${JSON.stringify({ v: 2, title: `Broken ${RUN}`, description: "", sections: [{ label: "", lines: bad }] }).replace(/'/g, "''")}', 'review')`, false);
const errA = [];
pageA.on("pageerror", (e) => errA.push(e.message));
await pageA.goto(APP + `/drafts/${did}`);
await pageA.locator("[data-preview-card]").waitFor({ timeout: 15000 });
const pvBad = await rowsOf(pageA, "[data-preview-card]");
check(
  "DT-7b. A draft's partial or broken dates never break a page: a bad time is left out (\"Sat · All day\"), a date-less or non-object `when` is ignored (numbers)",
  JSON.stringify(pvBad.map((r) => [r.col, r.time])) === JSON.stringify([["DEC 19", "Sat · All day"], ["02", ""], ["03", ""]]) && errA.length === 0,
  JSON.stringify({ pvBad: pvBad.map((r) => [r.col, r.time]), errA }),
);
check("DT-0. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
