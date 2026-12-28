// The Stack page's band and bar (docs/party-mode-build-plan.md › 10c, PR 2; checks SP-1 to SP-3): the cards' band
// (one pill with the creator and "{emoji} N"), a small "+" on its right on someone else's Stack you don't follow (gone
// once you follow, never on your own), and the cards' smaller bar.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (sb.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/stack-page-band.e2e.mjs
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
  const email = `sb.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Band ${label.toUpperCase()}`);
  await page.getByLabel("Username").fill(`b${RUN}${label}`.slice(0, 30));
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
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uidA = await signUp(pageA, "a");
const ctxB = await browser.newContext(phone);
const page = await ctxB.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uidB = await signUp(page, "b");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (ms = 400) => page.waitForTimeout(ms);
const line = (t) => ({ id: crypto.randomUUID(), text: t, link: null, format: "num" });
const sid = psql(
  `insert into public.stacks (author_id, title, sections, status, published_at, line_count, theme_emoji, theme_color, categories, visibility)
   values ('${uidA}', 'Band ${RUN} tacos', '${JSON.stringify([{ label: null, lines: ["Orinoco", "Los Cocuyos", "El Vilsito"].map(line) }])}', 'published', now(), 3, '🍜', '#ffb199', '{"Food & Drink"}', 'public') returning id`,
  false,
).split("\n")[0];
const follows = () => sql(`select count(*) from public.follows where follower_id = '${uidB}' and followee_id = '${uidA}'`) === "1";
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);

await page.goto(APP + `/s/${sid}`);
await page.locator("[data-card-band]").waitFor({ timeout: 15000 });
await settle(600);
await shot(page, "sb-visitor");
// SP-1: the band.
const sp1 = await page.evaluate(() => {
  const b = document.querySelector("[data-card-band]");
  const who = b.querySelector("[class*=bandWho]"), count = b.querySelector("[class*=bandCount]");
  const q = count.cloneNode(true);
  q.querySelectorAll(".sr-only").forEach((x) => x.remove());
  const card = b.closest("article");
  return {
    name: who.querySelector("[class*=bandName]").textContent.trim(),
    count: q.textContent.replace(/\s+/g, " ").trim(),
    sr: count.querySelector(".sr-only")?.textContent.trim(),
    inPill: who.contains(count),
    handle: b.textContent.includes("@"),
    firstInCard: card.firstElementChild === b,
    titleFirst: card.querySelector("[class*=pmBody]").firstElementChild.tagName === "H1",
    authorRow: !!card.querySelector("[class*=pmAuthor]"),
  };
});
await page.locator("[data-card-band] a").click();
await page.waitForURL((u) => u.pathname === `/${handleA}`, { timeout: 10000 }).catch(() => {});
const toProfile = new URL(page.url()).pathname === `/${handleA}`;
check(
  "SP-1. The Stack page's band is the cards' band: one pill with the avatar, the name (no @handle) and \"🍜 3\" (\"3 picks\" for screen readers); no creator row, the card starts with the title; the pill opens the creator's profile",
  sp1.name === "Band A" && /^🍜 ?3$/.test(sp1.count) && sp1.sr === "picks" && sp1.inPill && !sp1.handle && sp1.firstInCard && sp1.titleFirst && !sp1.authorRow && toProfile,
  JSON.stringify({ ...sp1, toProfile }),
);

// SP-2: the "+" on the right: follows, then it goes; not on your own Stack.
await page.goto(APP + `/s/${sid}`);
await page.locator("[data-card-band]").waitFor({ timeout: 15000 });
await settle(600);
const plus = page.locator("[data-card-band]").getByRole("button", { name: "Follow Band A" });
const look = await plus.evaluate((el) => {
  const c = getComputedStyle(el), b = el.closest("[data-card-band]").getBoundingClientRect(), r = el.getBoundingClientRect();
  return { right: Math.round(b.right - r.right), size: `${Math.round(r.width)}x${Math.round(r.height)}`, radius: c.borderTopLeftRadius, shadow: c.boxShadow !== "none", glyph: el.querySelector("path").getAttribute("d") };
});
const corners = await page.locator("[data-card-band]").evaluate((b) => [getComputedStyle(b).borderTopLeftRadius, getComputedStyle(b).borderTopRightRadius].join(" "));
await plus.click();
for (let i = 0; i < 40 && !follows(); i++) await settle(250);
const btn = page.locator("[data-card-band] button");
const after1 = await btn.evaluate((el) => ({ label: el.getAttribute("aria-label"), shadow: getComputedStyle(el).boxShadow, glyph: el.querySelector("path").getAttribute("d") }));
await page.reload();
await page.locator("[data-card-band]").waitFor({ timeout: 15000 });
await settle(600);
const afterReload = await btn.getAttribute("aria-label");
await shot(page, "sb-following");
await btn.click();
for (let i = 0; i < 40 && follows(); i++) await settle(250);
const unfollowed = !follows() && (await btn.getAttribute("aria-label")) === "Follow Band A";
await pageA.goto(APP + `/s/${sid}`);
await pageA.locator("[data-card-band]").waitFor({ timeout: 15000 });
await pageA.waitForTimeout(600);
const ownNone = (await pageA.locator("[data-card-band] button").count()) === 0;
await shot(pageA, "sb-own");
check(
  "SP-2. On someone else's Stack a round + (Follow Band A; 24px like the remix button, owner Dec 13) sits on the band's far right; tapping it follows (saved) and shows a ✓ with no shadow (Unfollow Band A), still after a reload; tapping the ✓ unfollows and the + is back; your own Stack has none",
  look.right <= 16 && look.size === "24x24" && look.radius === "50%" && look.shadow && /M12 4.5v15/.test(look.glyph) &&
    after1.label === "Unfollow Band A" && after1.shadow === "none" && /M5 12.5/.test(after1.glyph) && afterReload === "Unfollow Band A" && unfollowed && ownNone,
  JSON.stringify({ look, after1, afterReload, unfollowed, ownNone }),
);
check("SP-1b. The band's top corners are rounded with the card's (22px)", corners === "22px 22px", corners);

// SP-3: the bar: the cards' smaller row on the left (no numbers at 0), nothing on the right; the date line stays.
const sp3 = await page.evaluate(() => {
  const bar = document.querySelector("[class*=pmBar]");
  const group = bar.querySelector("[class*=barGroup]");
  const br = bar.getBoundingClientRect(), gr = group.getBoundingClientRect();
  return {
    kids: bar.children.length,
    labels: [...group.children].map((x) => x.getAttribute("aria-label")),
    digits: (group.innerText.match(/\d+/g) ?? []).join(" "),
    left: Math.round(gr.left - br.left),
    wide: Math.round(gr.width),
    glyph: `${group.querySelector("svg[data-bar-icon]")?.getAttribute("width")}px`,
    meta: document.querySelector("[class*=pmMeta]")?.textContent.trim(),
  };
});
check(
  "SP-3. The bar under the Stack is the cards' smaller row on the left (16px glyphs; no numbers at 0), with nothing on the right; the Published … line stays after the last pick",
  sp3.kids === 1 && sp3.labels.join("|") === "Add a comment|Like|Save|Repost|Share" && sp3.digits === "" && sp3.left <= 16 && sp3.wide < 220 && sp3.glyph === "16px" && /^Published /.test(sp3.meta ?? ""),
  JSON.stringify(sp3),
);
check("SP-0. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
