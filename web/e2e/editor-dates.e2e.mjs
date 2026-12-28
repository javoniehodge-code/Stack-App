// Dates in the editor (docs/party-mode-build-plan.md › 10h, PR B; checks DB-1 to DB-6): the toolbar (Sec, Style, Move,
// Link, Date, Tags, Undo with Redo in its menu) on one row; the Date panel (quick days, the calendar, a time and an end,
// Remove date); the chip on an open pick and the line on a closed one; Undo and Redo; and the dates through a reload
// and publishing.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners. It writes only to the account it creates (edates.<run>.*@stack.test) and removes it.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/editor-dates.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

/** Opens the first empty pick (Dec 10: a new Stack opens with nothing open; its empty pick is a row to tap). */
async function openPick(pg) {
  if (await pg.getByRole("textbox", { name: "Item heading" }).count()) return;
  await pg.getByText("Empty line \u2014 tap to write").first().click();
  await pg.getByRole("textbox", { name: "Item heading" }).first().waitFor();
}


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
if (sql("select to_regproc('public.one_line') is not null") !== "t") refuse("the pick_model migration isn't applied to the test database");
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

/** Picks Food & Drink when no category is picked, and answers No to the place question when the city is empty, so the
 *  Stacks below are published as they were when categories and the city were required (Task 3; optional since Nov 27). */
async function readyToPublish(page) {
  // Categories are in Finalize's Category panel since V6: open it, pick one, close it.
  const catTab = page.locator("[data-fz-tab=category]");
  await catTab.waitFor({ timeout: 5000 }).catch(() => {});
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
  // The panel can stay open (Escape after a toast): close it with its Done.
  const panelDone = page.locator("#fz-panel").getByRole("button", { name: "Done", exact: true });
  if (await panelDone.isVisible().catch(() => false)) await panelDone.click();
  const city = page.getByLabel("City");
  if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await page.getByRole("radio", { name: "No" }).click();
}

/** A published Stack's readable address, /{username}/{slug} (agreed Nov 27). */
const readableOf = (sid) => sql(`select '/' || p.handle || '/' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${sid}'`);
/** Waits for the address bar to show the Stack's address: its readable one (it starts as /s/{id} and moves). */
const atStack = async (pg, sid) => {
  await pg.waitForURL((u) => u.pathname === readableOf(sid), { timeout: 10000 }).catch(() => {});
  return new URL(pg.url()).pathname === readableOf(sid);
};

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

async function signUp(page, tag = "a") {
  const email = `edates.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(tag === "a" ? "Dates Editor" : "Dates Visitor");
  await page.getByLabel("Username").fill(`ed${RUN}${tag === "a" ? "" : tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const lines = (id) => JSON.parse(sql(`select coalesce(content->'sections', '[]') from public.drafts where id = '${id}'`) || "[]").flatMap((s) => s.lines);
/** Waits until the draft's saved content passes `ok`. */
async function until(page, id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(lines(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
const draftIdOf = (page) => (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Puts a draft for this account straight into the drafts table (it's this run's own account) and opens it. */
async function seed(page, uid, content) {
  const id = sql("select gen_random_uuid()");
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify({ v: 1, ...content }).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${id}`);
  return id;
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uid = await signUp(page);
void uid;

// Expected days, worked out here as the app does (the browser and this runner share the machine's clock and zone).
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
const plus = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
const wd = now.getDay();
const TODAY = plus(0), TOMORROW = plus(1), SAT = plus((6 - wd + 7) % 7 || 7), NEXT_MON = plus((8 - wd) % 7 || 7);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const label = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${MON[m - 1]} ${d}`;
};

const toolbar = () => page.locator("[role=toolbar][aria-label=Format]");
const heading = () => page.getByRole("textbox", { name: "Item heading" });
const dateBtn = () => toolbar().getByRole("button", { name: "Date" });
const panel = () => page.getByRole("dialog", { name: "Date" });
const chip = () => page.locator("[data-date-chip]");
const when0 = (id) => lines(id)[0]?.when ?? null;
const undoBtn = () => toolbar().getByRole("button", { name: "Undo", exact: true });
async function redoFromMenu() {
  await toolbar().getByRole("button", { name: "More: Redo" }).click();
  await page.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
}

await page.goto(APP + "/new");
await page.getByLabel("Title").fill(`Dates ${RUN}`);
await openPick(page);
await heading().fill("Jazz at Dizzy's");
const did = await page.waitForURL(/\/drafts\//).then(() => draftIdOf(page));

// DB-1: the toolbar, one row, at 390 and 320 wide.
const bar = async () =>
  toolbar().evaluate((el) => ({
    labels: [...el.querySelectorAll("button")].map((b) => (b.querySelector("[class*=toolLabel]")?.textContent ?? "").replace(/\s+/g, " ").trim() || b.getAttribute("aria-label")),
    fits: el.scrollWidth <= el.clientWidth + 1,
    list: el.querySelector("[aria-haspopup=menu][aria-label^='Style']")?.getAttribute("aria-label"),
  }));
const b390 = await bar();
await page.setViewportSize({ width: 320, height: 700 });
await page.waitForTimeout(300);
const b320 = await bar();
await shot(page, "db-toolbar-320");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
check(
  "DB-1. The toolbar reads Sec, Style, Move, Link, Date, Tags, Tips, Undo with Redo in Undo's ⌄ menu, on one row at 390 and 320 wide (the list button says \"Style: Numbered\" to screen readers)",
  b390.labels.join("|") === "Sec|Style|Move|Link|Date|Tags|Tips|Undo|More: Redo" && b390.fits && b320.fits && b390.list === "Style: Numbered",
  JSON.stringify({ b390, b320 }),
);

// Opening Date closes Tags, and the other way round. Opening it on a pick with no date picks today (Dec 23).
const before0 = when0(did) ?? null;
await toolbar().getByRole("button", { name: /^Tags/ }).click();
const tagsOpen = await page.getByRole("menu", { name: "Tags" }).isVisible();
await dateBtn().click();
const today0 = await until(page, did, (ls) => ls[0]?.when?.date === TODAY);
const todayOn = await panel().getByRole("button", { name: "Today", exact: true }).getAttribute("data-on");
const timeReady = await panel().getByRole("switch", { name: "Add a time" }).isEnabled();
check(
  "DB-1a. Opening Date on a pick with no date picks today: Today is on, the time switch is ready, and it's saved",
  before0 === null && today0 && !!todayOn && timeReady,
  JSON.stringify({ before0, today0, todayOn, timeReady, TODAY }),
);
const swap1 = { tags: await page.getByRole("menu", { name: "Tags" }).count(), date: await panel().isVisible(), ring: await dateBtn().getAttribute("data-open") };
await toolbar().getByRole("button", { name: /^Tags/ }).click();
const swap2 = { tags: await page.getByRole("menu", { name: "Tags" }).isVisible(), date: await panel().count() };
await toolbar().getByRole("button", { name: /^Tags/ }).click();
check("DB-1b. Opening Date closes Tags (Date pink with its ring), and opening Tags closes Date", tagsOpen && swap1.tags === 0 && swap1.date && !!swap1.ring && swap2.tags && swap2.date === 0, JSON.stringify({ tagsOpen, swap1, swap2 }));

// DB-2: Date → Sat.
await dateBtn().click();
const title = (await panel().innerText()).split("\n")[0].trim();
await panel().getByRole("button", { name: "Sat", exact: true }).click();
await until(page, did, (ls) => ls[0]?.when?.date === SAT);
const chosen = await panel().getByRole("button", { name: "Sat", exact: true }).getAttribute("data-on");
const chip2 = (await chip().innerText()).replace(/\s+/g, " ").trim();
await shot(page, "db-panel");
await panel().getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
const closed2 = (await page.locator("[data-date-line]").first().innerText()).trim();
const offNoPick = await dateBtn().isDisabled().catch(() => true);
check(
  "DB-2. Date → Sat gives the pick the next Saturday (the pill turns yellow); the chip reads it, and closed, the pick shows the pink line; with no pick open Date is off",
  title === "📅 Date for “Jazz at Dizzy's”" && !!chosen && JSON.stringify(when0(did)) === JSON.stringify({ date: SAT }) && chip2.startsWith(label(SAT)) && closed2 === label(SAT) && offNoPick,
  JSON.stringify({ title, chosen, when: when0(did), chip2, closed2, SAT, offNoPick }),
);

// DB-3: a time, the end, the label; the whole field opens the picker; the time off.
await page.getByText("Jazz at Dizzy's").first().click();
await dateBtn().click();
await panel().getByRole("switch", { name: "Add a time" }).click();
await until(page, did, (ls) => ls[0]?.when?.start === "19:00");
const start = panel().getByLabel("Start time");
const startVal = await start.inputValue();
// The browser's picker button covers the whole field, invisible, so a tap on the numbers opens it.
// (Read from the page's own stylesheet: a phone-sized test browser doesn't draw the picker button at all.)
const cover = await start.evaluate((el) => {
  const cls = [...el.classList].find((c) => /timeField/.test(c));
  for (const sh of document.styleSheets) {
    let rules;
    try {
      rules = sh.cssRules;
    } catch {
      continue;
    }
    for (const r of rules) {
      if (r.selectorText === `.${cls}::-webkit-calendar-picker-indicator`) {
        const st = r.style;
        return { position: st.position, opacity: st.opacity, inset: st.inset || [st.top, st.right, st.bottom, st.left].join(" ") };
      }
    }
  }
  return null;
});
await panel().getByRole("button", { name: "+ End time" }).click();
await until(page, did, (ls) => ls[0]?.when?.end === "21:00");
const chip3 = (await chip().innerText()).replace(/\s+/g, " ").trim();
await start.fill("11:00");
await until(page, did, (ls) => ls[0]?.when?.start === "11:00");
const chip3b = (await chip().innerText()).replace(/\s+/g, " ").trim();
await shot(page, "db-times");
await panel().getByRole("switch", { name: "Add a time" }).click();
await until(page, did, (ls) => ls[0]?.when && !ls[0].when.start);
const offWhen = when0(did);
check(
  "DB-3. \"Add a time\" sets 7:00 PM; the picker button covers the whole field (a tap on the numbers opens it); \"+ End time\" sets 9:00 PM (\"7:00 – 9:00 PM\"); a start in the morning keeps both AM and PM; turning the time off removes both",
  startVal === "19:00" && cover?.position === "absolute" && cover.opacity === "0" && /^0(px)?( 0(px)?){0,3}$/.test(cover.inset) &&
    chip3 === `${label(SAT)} · 7:00 – 9:00 PM ✕` && chip3b === `${label(SAT)} · 11:00 AM – 9:00 PM ✕` && JSON.stringify(offWhen) === JSON.stringify({ date: SAT }),
  JSON.stringify({ startVal, cover, chip3, chip3b, offWhen }),
);

// DB-4: removing the date (the chip's ✕, then Remove date) and Undo / Redo.
await panel().getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Remove the date" }).click();
const gone1 = await until(page, did, (ls) => !ls[0]?.when);
await undoBtn().click();
const back1 = await until(page, did, (ls) => ls[0]?.when?.date === SAT);
await dateBtn().click();
await panel().getByRole("button", { name: "Remove date" }).click();
const gone2 = await until(page, did, (ls) => !ls[0]?.when);
const hint = await panel().getByText("Pick a day").isVisible();
await undoBtn().click();
const back2 = await until(page, did, (ls) => ls[0]?.when?.date === SAT);
await redoFromMenu();
const redone = await until(page, did, (ls) => !ls[0]?.when);
await undoBtn().click();
const back3 = await until(page, did, (ls) => ls[0]?.when?.date === SAT);
check(
  "DB-4. The chip's ✕ and Remove date each remove the date (the panel then says \"Pick a day\"), and one Undo brings it back; Redo from Undo's ⌄ menu removes it again",
  gone1 && back1 && gone2 && hint && back2 && redone && back3,
  JSON.stringify({ gone1, back1, gone2, hint, back2, redone, back3 }),
);

// DB-5: the calendar and the quick days.
if (!(await panel().count())) await dateBtn().click();
const monthTitle = async () => (await panel().locator("[aria-live=polite]").innerText()).trim();
const t0 = await monthTitle();
const ringed = await panel().locator("[data-today]").getAttribute("data-date");
await panel().getByRole("button", { name: "Next month" }).click();
const t1 = await monthTitle();
const faded = panel().locator("[data-out]").last();
const fadedDate = await faded.getAttribute("data-date");
await faded.click();
await until(page, did, (ls) => ls[0]?.when?.date === fadedDate);
const t2 = await monthTitle();
const quick = {};
for (const [name, want] of [["Today", TODAY], ["Tomorrow", TOMORROW], ["Next week", NEXT_MON]]) {
  await panel().getByRole("button", { name, exact: true }).click();
  quick[name] = (await until(page, did, (ls) => ls[0]?.when?.date === want)) ? want : when0(did)?.date;
}
check(
  "DB-5. The calendar opens on the pick's month; › shows the next; a faded day from the month after picks that day (and the calendar moves to it); today is ringed; Today, Tomorrow and Next week (next Monday) pick the right days",
  t0 !== t1 && !!fadedDate && t2 !== t1 && ringed === TODAY && quick.Today === TODAY && quick.Tomorrow === TOMORROW && quick["Next week"] === NEXT_MON,
  JSON.stringify({ t0, t1, fadedDate, t2, ringed, quick }),
);

// DB-6: a time again, then reload and publish: the date and times survive and show on the Stack page.
await panel().getByRole("button", { name: "Sat", exact: true }).click();
await panel().getByRole("switch", { name: "Add a time" }).click();
await panel().getByRole("button", { name: "+ End time" }).click();
await until(page, did, (ls) => ls[0]?.when?.end === "21:00" && ls[0].when.date === SAT);
await panel().getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Done", exact: true }).first().click();

// DB-3c (owner, Dec 13): "+ End time" late at night goes past midnight (23:30 → 1:30 AM, the next day), and the end
// time's ✕ sits well apart from the field.
await page.getByRole("button", { name: "Add item" }).click();
await heading().fill("Late show");
await dateBtn().click();
await panel().getByRole("button", { name: "Sat", exact: true }).click();
await panel().getByRole("switch", { name: "Add a time" }).click();
await until(page, did, (ls) => ls[1]?.when?.start === "19:00");
await panel().getByLabel("Start time").fill("23:30");
await until(page, did, (ls) => ls[1]?.when?.start === "23:30");
await panel().getByRole("button", { name: "+ End time" }).click();
await until(page, did, (ls) => ls[1]?.when?.end === "01:30");
const lateWhen = lines(did)[1]?.when;
const lateChip = (await chip().innerText()).replace(/\s+/g, " ").trim();
const xGap = await panel().evaluate((el) => {
  const end = el.querySelector("input[aria-label='End time']").getBoundingClientRect();
  const x = el.querySelector("button[aria-label='Remove end time']").getBoundingClientRect();
  return Math.round(x.left - end.right);
});
await shot(page, "db-overnight");
await panel().getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.reload();
await page.getByText("Jazz at Dizzy's").first().waitFor({ timeout: 15000 });
const reloaded = (await page.locator("[data-date-line]").first().innerText()).trim();
await page.getByRole("button", { name: "Finalize" }).click();
await readyToPublish(page);
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
const pub = JSON.parse(sql(`select sections from public.stacks where id = '${did}'`) || "[]").flatMap((x) => x.lines)[0];
await page.goto(APP + `/s/${did}`);
await page.getByText("Jazz at Dizzy's").first().waitFor({ timeout: 15000 });
const stamp = await page.locator("[data-date-gutter=stamp]").first().innerText();
const time = (await page.locator("[data-pick-time]").first().innerText()).trim();
// The late show's time on the Stack page, and its calendar event ending the next day.
const lateTime = (await page.locator("[class*=pmLine]", { hasText: "Late show" }).locator("[data-pick-time]").innerText()).trim();
const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.locator("[class*=pmLine]", { hasText: "Late show" }).locator("[data-add-calendar]").click()]);
const { readFileSync } = await import("node:fs");
const ics = readFileSync(await dl.path(), "utf8").split("\r\n").filter((l) => /^DT(START|END)/.test(l));
const nextDay = (() => {
  const [y, m, d] = SAT.split("-").map(Number);
  return iso(new Date(y, m - 1, d + 1)).replace(/-/g, "");
})();
check(
  "DB-3c. \"+ End time\" at 23:30 sets 1:30 AM (past midnight): the chip reads \"11:30 PM – 1:30 AM\", the end's ✕ is at least 14px from the field, the Stack page shows \"11:30 PM – 1:30 AM\", and the downloaded event ends at 01:30 the next day",
  lateWhen?.start === "23:30" && lateWhen.end === "01:30" && lateChip === `${label(SAT)} · 11:30 PM – 1:30 AM ✕` && xGap >= 14 &&
    lateTime === "11:30 PM – 1:30 AM" && JSON.stringify(ics) === JSON.stringify([`DTSTART:${SAT.replace(/-/g, "")}T233000`, `DTEND:${nextDay}T013000`]),
  JSON.stringify({ lateWhen, lateChip, xGap, lateTime, ics, nextDay }),
);
await shot(page, "db-published");
check(
  "DB-6. After a reload the closed pick reads \"Sat, … · 7:00 – 9:00 PM\"; published, the date and times are kept and the Stack page shows the stamp and \"Sat · 7:00 – 9:00 PM\"",
  reloaded === `${label(SAT)} · 7:00 – 9:00 PM` && pub?.when?.date === SAT && pub.when.start === "19:00" && pub.when.end === "21:00" &&
    stamp.replace(/\s+/g, " ").trim() === `${MON[Number(SAT.slice(5, 7)) - 1].toUpperCase()} ${Number(SAT.slice(8))}` && time === "Sat · 7:00 – 9:00 PM",
  JSON.stringify({ reloaded, pub: pub?.when, stamp, time }),
);

check("DB-0. No page errors", errors.length === 0, errors.join(" | "));
await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
