// Duplicate an item (docs/party-mode-build-plan.md › Editor additions, Dec 12, C; checks DU-1 to DU-3): the open
// pick's Duplicate (an icon at the far left, under its number), copies it right below with a new id, opened with the caret at the end of its
// heading; one Undo removes the copy; at the item limit it adds nothing.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (du.<run>.*@stack.test) and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/duplicate-item.e2e.mjs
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
  const email = `du.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Dup ${label}`);
  await page.getByLabel("Username").fill(`d${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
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
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (ms = 350) => page.waitForTimeout(ms);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A draft of these picks, opened in the editor. */
async function openDraft(title, lines) {
  const id = sql("select gen_random_uuid()");
  const c = { v: 2, title, description: "", sections: [{ label: "", lines }] };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.getByText(lines[0].text, { exact: true }).waitFor({ timeout: 10000 });
  await settle(600);
  return id;
}
const saved = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`)).sections.flatMap((x) => x.lines);
async function until(id, test) {
  for (let i = 0; i < 40; i++) {
    if (test(saved(id))) return true;
    await settle(250);
  }
  return false;
}
const dup = () => page.locator("[data-pick-card]").getByRole("button", { name: "Duplicate item", exact: true });

// DU-1: a full pick, duplicated.
const orig = {
  id: sql("select gen_random_uuid()"),
  text: "Fuunji",
  note: "Tsukemen, go before noon",
  links: [{ url: "https://fuunji.example", name: "Menu" }, { url: "https://maps.example/fuunji", name: "" }],
  tags: ["Must do", "$$"],
  format: "bullet",
};
const other = { id: sql("select gen_random_uuid()"), text: "Nagi", note: "", links: [], tags: [], format: "bullet" };
const id1 = await openDraft(`Dup ${RUN}`, [orig, other]);
await page.getByText("Fuunji", { exact: true }).click();
await settle();
const place = await page.evaluate(() => {
  const card = document.querySelector("[data-pick-card]").getBoundingClientRect();
  const btn = document.querySelector("[data-pick-card] button[aria-label='Duplicate item']");
  const b = btn.getBoundingClientRect();
  const done = [...document.querySelectorAll("[data-pick-card] button")].find((x) => x.textContent.trim() === "Done").getBoundingClientRect();
  return { iconOnly: btn.textContent.trim() === "" && !!btn.querySelector("svg"), underNumber: (() => { const num = document.querySelector("[data-pick-card] [class*=__num], [data-pick-card] [class*=__bullet]").getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - (num.left + num.width / 2)) <= 6; })(), size: Math.round(b.width), sameRow: Math.abs(b.top - done.top) < 4, doneRight: Math.round(card.right - done.right), h: Math.round(b.height) };
});
await shot("du-open");
await dup().click();
await settle(400);
const f1 = await page.evaluate(() => ({ label: document.activeElement?.getAttribute("aria-label"), value: document.activeElement?.value, caret: document.activeElement?.selectionStart }));
const ok1 = await until(id1, (ls) => ls.length === 3);
const s1 = saved(id1);
const copy = s1[1];
await shot("du-copied");
check(
  "DU-1. Duplicate (an icon, no word, at the far left of the open pick's bottom row, under its number, on Done's row) adds a pick right below with the same heading, subheading, links, tags and format and a new id; the copy is open with the caret at the end of its heading, and it saves",
  ok1 && place.sameRow && place.iconOnly && place.underNumber && place.size >= 34 && s1.map((l) => l.text).join("|") === "Fuunji|Fuunji|Nagi" && s1[0].id === orig.id && UUID.test(copy.id) && copy.id !== orig.id &&
    copy.note === orig.note && JSON.stringify(copy.textLinks) === JSON.stringify(s1[0].textLinks) && copy.textLinks.length === 2 && copy.tags.join() === "Must do,$$" && copy.format === "bullet" &&
    f1.label === "Item heading" && f1.value === "Fuunji" && f1.caret === 6,
  JSON.stringify({ place, f1, s1: s1.map((l) => [l.id.slice(0, 8), l.text, l.note, l.textLinks?.length, l.tags?.join(), l.format]) }),
);

// DU-2: one Undo removes the copy, Redo brings it back.
await page.getByRole("button", { name: "Undo", exact: true }).click();
const undone = await until(id1, (ls) => ls.length === 2);
const u = saved(id1);
// Redo is in Undo's ⌄ menu (Dec 13).
await page.getByRole("button", { name: "More: Redo" }).click();
await page.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
const redone = await until(id1, (ls) => ls.length === 3);
check(
  "DU-2. One Undo removes the copy and leaves the original as it was; Redo brings the copy back",
  undone && u.map((l) => l.id).join() === `${orig.id},${other.id}` && u[0].note === orig.note && u[0].tags.join() === "Must do,$$" && redone && saved(id1)[1].text === "Fuunji",
  JSON.stringify(u.map((l) => l.text)),
);

// DU-3: at the item limit, Duplicate is off and adds nothing.
const many = Array.from({ length: 20 }, (_, i) => ({ id: sql("select gen_random_uuid()"), text: `Pick ${i + 1}`, note: "", links: [], tags: [], format: "num" }));
const id3 = await openDraft(`Full ${RUN}`, many);
await page.getByText("Pick 1", { exact: true }).click();
await settle();
const off = { disabled: await dup().getAttribute("aria-disabled"), title: await dup().getAttribute("title") };
await dup().click({ force: true });
await settle(1200);
check(
  "DU-3. At the item limit Duplicate is faded (aria-disabled), says the limit, and adds nothing",
  off.disabled === "true" && /^\d+ of \d+ items · remove one to add another$/.test(off.title ?? "") && saved(id3).length === 20,
  JSON.stringify({ off, n: saved(id3).length }),
);
check("DU-0. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
