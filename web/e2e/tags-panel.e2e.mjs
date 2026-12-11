// The tags panel (docs/party-mode-build-plan.md › Edit screen, Dec 10, ED-E; handoff project/party-mode/editor-dec10
// § 8; checks TP-1 to TP-3): it drops down from the top toolbar over the page, says whose tags they are, opens short
// with More tags, and works as before. Runs only against the disposable test environment (web/e2e/README.md), after the
// same read-only target checks as the other runners. It writes only to the account it creates (tp.<run>.*@stack.test)
// and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/tags-panel.e2e.mjs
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
  const email = `tp.${RUN}.${label}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Tags ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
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
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const bar = page.locator("header [role=toolbar]");
const settle = (ms = 300) => page.waitForTimeout(ms);
const panel = page.getByRole("menu", { name: "Tags" });
const tagsBtn = () => bar.getByRole("button", { name: /^Tags/ });
const draftId = () => (new URL(page.url()).pathname.match(/\/drafts\/([0-9a-f-]{36})/) || [])[1];
const tagsOf = () => (JSON.parse(sql(`select content from public.drafts where id = '${draftId()}'`) || "null")?.sections ?? []).flatMap((x) => x.lines).map((l) => (l.tags ?? []).join("+"));

await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(`Tags ${RUN}`);
await page.getByText("Empty line — tap to write").click();
const longName = "Fuunji, the tsukemen place by Shinjuku station";
await page.keyboard.type(longName);
await settle(1200);

// TP-1 and TP-2.
await tagsBtn().click();
await settle();
const tp = {};
tp.look = await panel.evaluate((p) => {
  const r = p.getBoundingClientRect();
  const tb = document.querySelector("header [role=toolbar]").getBoundingClientRect();
  const card = document.querySelector("[data-pick-card]");
  const groups = [...p.querySelectorAll("[class*=tagGroupName]")].filter((g) => g.getBoundingClientRect().bottom <= r.bottom - 50).map((g) => g.textContent.split("·")[0].trim());
  return {
    first: p.querySelector("[class*=tagsFor]")?.textContent.trim(),
    count: p.innerText.includes("Pick up to 3 tags") && p.innerText.includes("0/3"),
    height: Math.round(r.height),
    underToolbar: r.top >= tb.bottom - 4 && r.top <= tb.bottom + 30,
    outsidePick: !card.contains(p),
    overPage: getComputedStyle(p.parentElement).position === "absolute",
    groups,
  };
});
tp.more = await page.getByRole("button", { name: "More tags" }).evaluate((b) => {
  const r = b.getBoundingClientRect(), p = b.closest("[role=menu]").getBoundingClientRect();
  return { full: r.width >= p.width - 34, atBottom: p.bottom - r.bottom < 16, fade: /gradient/.test(getComputedStyle(b.parentElement).backgroundImage) };
});
await shot("tp-short");
await page.getByRole("button", { name: "More tags" }).click();
await settle();
tp.grown = await panel.evaluate((p) => ({ height: Math.round(p.getBoundingClientRect().height), scrolls: p.scrollHeight > p.clientHeight && getComputedStyle(p).overflowY === "auto", max: Math.round(Math.min(420, innerHeight * 0.6)) }));
tp.moreGone = await page.getByRole("button", { name: "More tags" }).count();
await shot("tp-grown");
// Closing and opening again: short.
await tagsBtn().click();
await settle();
await tagsBtn().click();
await settle();
tp.again = { height: Math.round((await panel.boundingBox()).height), more: await page.getByRole("button", { name: "More tags" }).count() };
check(
  "TP-1 (E-12). Tags drops down from the top toolbar, over the page and outside the pick; its first line is 🏷️ Tags for “…” (the name cut with … after about 28 characters), then Pick up to 3 tags · 0/3",
  tp.look.first === `🏷️ Tags for “${longName.slice(0, 27).trimEnd()}…”` && tp.look.count && tp.look.underToolbar && tp.look.outsidePick && tp.look.overPage,
  JSON.stringify(tp.look),
);
check(
  "TP-2 (E-12). It opens short (about 230px, showing Highlight and Price) with a full-width More tags pill at the bottom over a fade; More tags grows it to about min(420px, 60vh), scrolling inside, and the pill goes; opening Tags again starts short",
  tp.look.height >= 220 && tp.look.height <= 240 && tp.look.groups.slice(0, 2).join() === "Highlight,Price" && tp.more.full && tp.more.atBottom && tp.more.fade &&
    Math.abs(tp.grown.height - tp.grown.max) <= 6 && tp.grown.scrolls && tp.moreGone === 0 && tp.again.height <= 240 && tp.again.more === 1,
  JSON.stringify(tp),
);

// TP-3: choosing a tag keeps the caret in the pick; a typed tag; removing one; Escape and Done close it.
const t3 = {};
await panel.getByRole("menuitemcheckbox", { name: "Must-do", exact: true }).click();
t3.caret = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
await page.getByRole("button", { name: "More tags" }).click();
await panel.getByRole("textbox", { name: "Your own" }).fill("Tsukemen");
await panel.getByRole("button", { name: "Add", exact: true }).click();
await panel.getByRole("button", { name: "Remove tag Must-do" }).click();
await settle(1500);
t3.saved = tagsOf();
await page.keyboard.press("Escape");
await settle();
t3.escape = await panel.count();
await tagsBtn().click();
await panel.getByRole("button", { name: "Done", exact: true }).click();
t3.done = await panel.count();
// No name: "this item".
await page.getByRole("button", { name: "Done editing" }).click();
await page.getByRole("button", { name: "Add item" }).click();
await tagsBtn().click();
t3.noName = (await panel.locator("[class*=tagsFor]").innerText()).trim();
check(
  "TP-3. Choosing a tag keeps the pick's caret; a typed tag is added and a chosen one removed (saved: Tsukemen); Escape and Done close the panel; a pick with no name reads Tags for this item",
  t3.caret === "Item heading" && t3.saved[0] === "Tsukemen" && t3.escape === 0 && t3.done === 0 && t3.noName === "🏷️ Tags for this item",
  JSON.stringify(t3),
);

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
