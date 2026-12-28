// Fast typing in the editor (Dec 11, review: intermittent pauses while typing fast). Every keystroke schedules
// revealCaret(), which used to measure the caret with caretRect(): a hidden copy of the field added to <body> and read
// back, forcing a layout of the whole page. Now the measurement is skipped when the field being typed in fits fully
// inside the picks' visible area with the usual 12px room; the precise check stays near the top row and the keyboard.
//
// Checks (TY-1 to TY-3) and timings, with the CPU slowed 4× as on a phone:
//   TY-1. Typing fast in a fully visible pick: the text, the focus and the caret (at the end, and after typing in the
//         middle) are right and saved, and the hidden copy is never made.
//   TY-2. Typing fast in a subheading at the bottom of the visible area that wraps onto new lines: the text, focus and
//         caret are right, the picks scroll so the caret stays in view (12px room), and still no hidden copy is made:
//         a caret at the end of the text is read from the field's own box (Dec 24, iPhone freeze with the keyboard up).
//   TY-3. The timings are printed for both (how often caretRect runs and how long it takes, and the slowest frames).
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (ty.<run>.*@stack.test) and its draft, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/typing-perf.e2e.mjs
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
  const email = `ty.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Typing ${label}`);
  await page.getByLabel("Username").fill(`y${RUN}${label}`.slice(0, 30));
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
const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
// Counts caretRect()'s hidden copies (absolutely placed at left -9999px, hidden, added to <body>) and times each, from
// being added to being removed: that span is the forced layout. Also the gap from each keydown to the frame after it.
await ctx.addInitScript(() => {
  const m = (window.__ty = { copies: 0, copyMs: [], keyMs: [] });
  const isCopy = (n) => n instanceof HTMLElement && n.style.left === "-9999px" && n.style.visibility === "hidden";
  const add = Node.prototype.appendChild;
  Node.prototype.appendChild = function (n) {
    if (this === document.body && isCopy(n)) {
      m.copies++;
      n.__t = performance.now();
    }
    return add.call(this, n);
  };
  const rm = Element.prototype.remove;
  Element.prototype.remove = function () {
    if (this.__t !== undefined) m.copyMs.push(performance.now() - this.__t);
    return rm.call(this);
  };
  document.addEventListener(
    "keydown",
    () => {
      const t = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => m.keyMs.push(performance.now() - t)));
    },
    true,
  );
});
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (ms = 350) => page.waitForTimeout(ms);
const cdp = await ctx.newCDPSession(page);

// A draft with 30 picks, each with a subheading: more than the screen shows, about a full Stack.
const id = sql("select gen_random_uuid()");
const picks = Array.from({ length: 30 }, (_, i) => ({ id: sql("select gen_random_uuid()"), text: `Pick ${String(i + 1).padStart(2, "0")}`, note: i % 2 ? "" : "Open late, cash only, ask for the salsa verde", links: [], tags: [], format: "num" }));
const content = { v: 2, title: `Typing ${RUN}`, description: "", sections: [{ label: "", lines: picks }] };
psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(content).replace(/'/g, "''")}', 'build')`, false);
const saved = () => JSON.parse(sql(`select content from public.drafts where id = '${id}'`)).sections[0].lines;
async function untilSaved(test) {
  for (let i = 0; i < 40; i++) {
    if (test(saved())) return true;
    await settle(250);
  }
  return false;
}
await page.goto(APP + `/drafts/${id}`);
await page.getByText("Pick 01", { exact: true }).waitFor({ timeout: 10000 });
await settle(800);

const reset = () => page.evaluate(() => Object.assign(window.__ty, { copies: 0, copyMs: [], keyMs: [] }));
const stats = () =>
  page.evaluate(() => {
    const { copies, copyMs, keyMs } = window.__ty;
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
    const r = (x) => Math.round(x * 10) / 10;
    return { keys: keyMs.length, caretRect: copies, caretRectTotalMs: r(sum(copyMs)), caretRectAvgMs: r(copyMs.length ? sum(copyMs) / copyMs.length : 0), frameAfterKeyP50: r(pct(keyMs, 0.5)), frameAfterKeyP95: r(pct(keyMs, 0.95)), frameAfterKeyMax: r(Math.max(0, ...keyMs)) };
  });
const fieldState = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el instanceof HTMLTextAreaElement ? { label: el.getAttribute("aria-label"), value: el.value, caret: el.selectionStart, end: el.selectionEnd } : { label: el?.tagName };
  });
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

// TY-1: a fully visible pick near the top.
const typed1 = " tacos al pastor, suadero and campechano, open late";
await page.getByText("Pick 02", { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).press("End");
await settle(500);
await reset();
await page.keyboard.type(typed1, { delay: 12 });
const s1 = await stats();
// In the middle: back 6, type 3, so the caret is in the text, not at its end.
for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
await page.keyboard.type("XYZ", { delay: 12 });
const want1 = `Pick 02${typed1.slice(0, -6)}XYZ${typed1.slice(-6)}`;
const f1 = await fieldState();
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
const saved1 = await untilSaved((ls) => ls[1]?.text === want1);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
check(
  "TY-1. Typing fast in a fully visible pick: the text, the focus and the caret (after typing at the end, and in the middle) are right and saved",
  f1.label === "Item heading" && f1.value === want1 && f1.caret === want1.length - 6 && f1.end === f1.caret && saved1,
  JSON.stringify({ f1, saved1 }),
);
check("TY-1b. While the field fits in view, the caret isn't measured (no hidden copy of the field)", s1.caretRect === 0, JSON.stringify(s1));
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await settle(600);

// TY-2: the subheading of the last pick that fits at the bottom of the visible area, typed until it wraps past it.
const last = await page.evaluate(() => {
  const sc = document.querySelector("[data-row-id]").closest("[class*=__scroll]");
  const box = sc.getBoundingClientRect();
  const rows = [...document.querySelectorAll("[data-row-id]")].filter((r) => r.getBoundingClientRect().bottom <= box.bottom - 4);
  return rows.at(-1)?.querySelector("[class*=__head]")?.textContent.trim();
});
await page.getByText(last, { exact: true }).click();
await page.getByRole("textbox", { name: "Item heading" }).press("Enter");
await settle(500);
const sub = page.getByRole("textbox", { name: "Item subheading" });
const geometry = () =>
  sub.evaluate((el) => {
    const sc = el.closest("[class*=__scroll]");
    const box = sc.getBoundingClientRect(), r = el.getBoundingClientRect();
    return { scrollTop: Math.round(sc.scrollTop), boxBottom: Math.round(box.bottom), fieldBottom: Math.round(r.bottom), fieldTop: Math.round(r.top) };
  });
await sub.fill(""); // (every other pick has a subheading already)
await settle(500);
const g0 = await geometry();
const typed2 = "Go on a weekday before noon, sit at the counter, order the trompo and the gringa, and ask for the green salsa they keep behind the bar";
await reset();
await page.keyboard.type(typed2, { delay: 12 });
await settle(400);
const s2 = await stats();
const g1 = await geometry();
const f2 = await fieldState();
await shot("ty-bottom");
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
const idx = picks.findIndex((p) => p.text === last);
const saved2 = await untilSaved((ls) => ls[idx]?.note === typed2);
check(
  "TY-2. Typing fast in a subheading at the bottom that wraps past it: the text, focus and caret are right and saved, the picks scroll so the field (and its caret, on its last line) stays in view, with no hidden copy of the field",
  f2.label === "Item subheading" && f2.value === typed2 && f2.caret === typed2.length && f2.end === f2.caret && saved2 &&
    g1.scrollTop > g0.scrollTop && g1.fieldBottom <= g1.boxBottom && s2.caretRect === 0,
  JSON.stringify({ last, g0, g1, f2: { ...f2, value: f2.value?.length }, saved2, caretRect: s2.caretRect }),
);
console.log(`TY-3 timings (CPU 4× slower) · visible pick: ${JSON.stringify(s1)}`);
console.log(`TY-3 timings (CPU 4× slower) · bottom, wrapping: ${JSON.stringify(s2)}`);

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
