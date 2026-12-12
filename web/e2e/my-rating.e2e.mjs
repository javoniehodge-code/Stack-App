// My rating (docs/party-mode-build-plan.md › Editor additions, Dec 12, D; checks MR-1 to MR-4): the author's own rating
// out of 5 replaces Worth a detour in the tag picker; it's one of the 3 tags, saved as "★N/5", and shows everywhere as
// "my ★★★☆☆" (yellow and grey stars, no number) with screen reader text "My rating: N out of 5", first among the tags.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (mr.<run>.*@stack.test) and its drafts and Stacks, and
// removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/my-rating.e2e.mjs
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
  const email = `mr.${RUN}.${label}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Rater ${label}`);
  await page.getByLabel("Username").fill(`r${RUN}${label}`.slice(0, 30));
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
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (ms = 350) => page.waitForTimeout(ms);
const bar = page.locator("header [role=toolbar]");
const panel = page.getByRole("menu", { name: "Tags" });
const tag = (name) => panel.getByRole("menuitemcheckbox", { name, exact: true });
const rating = () => panel.locator("button[aria-label^='My rating']");
const star = (n) => panel.getByRole("menuitemradio", { name: `${n} ${n === 1 ? "star" : "stars"}`, exact: true });

const id = sql("select gen_random_uuid()");
const title = `Rated ${RUN}`;
const fu = sql("select gen_random_uuid()");
const old = sql("select gen_random_uuid()");
const c = {
  v: 2,
  title,
  description: "",
  sections: [
    {
      label: "",
      lines: [
        { id: fu, text: "Fuunji", note: "", links: [], tags: [], format: "num" },
        { id: old, text: "Old spot", note: "", links: [], tags: ["Worth a detour"], format: "num" },
      ],
    },
  ],
};
psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'build')`, false);
const tagsOf = (pid) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`)).sections.flatMap((x) => x.lines).find((l) => l.id === pid)?.tags ?? [];
async function until(pid, want) {
  for (let i = 0; i < 40; i++) {
    if (tagsOf(pid).join() === want) return true;
    await settle(250);
  }
  return false;
}
await page.goto(APP + `/drafts/${id}`);
await page.getByText("Fuunji", { exact: true }).waitFor({ timeout: 10000 });
await settle(600);

// MR-4 (editor): the old pick still shows 📍 Worth a detour.
const oldChip = (await page.locator("[data-row-id]").filter({ has: page.getByText("Old spot", { exact: true }) }).locator("[class*=tagChip]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());

// MR-1: the first row, the stars, set, change, remove.
await page.getByText("Fuunji", { exact: true }).click();
await bar.getByRole("button", { name: /^Tags/ }).click();
await settle();
const firstRow = await panel.locator("[role=group]").first().evaluate((g) => [...g.children].slice(0, 3).map((b) => b.getAttribute("aria-label")));
const noDetour = (await panel.getByRole("menuitemcheckbox", { name: "Worth a detour" }).count()) === 0;
await rating().click();
await settle();
const stars = await panel.locator("button[class*=tagStar]").evaluateAll((bs) => bs.map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))));
await star(3).click();
const set3 = await until(fu, "★3/5");
const on3 = { on: await rating().getAttribute("data-on"), label: await rating().getAttribute("aria-label") };
await shot("mr-picker");
await star(5).click();
const set5 = await until(fu, "★5/5");
await star(5).click();
const cleared = await until(fu, "");
check(
  "MR-1. Screen 1's first row is Must do, Hidden gem, My rating (no Worth a detour); My rating shows 5 stars of at least 36 px; the 3rd saves ★3/5 and the cell is on; the 5th makes it ★5/5; the 5th again removes it",
  firstRow.join("|") === "Must do|Hidden gem|My rating" && noDetour && stars.length === 5 && stars.every((n) => n >= 36) && set3 && on3.on === "true" && on3.label === "My rating: 3 out of 5" && set5 && cleared,
  JSON.stringify({ firstRow, noDetour, stars, set3, on3, set5, cleared }),
);

// MR-2: it counts toward the 3 tags.
await tag("Must do").click();
await tag("Hidden gem").click();
await tag("Free").click();
await until(fu, "Must do,Hidden gem,Free");
const offFull = await rating().getAttribute("aria-disabled");
await tag("Free").click();
await until(fu, "Must do,Hidden gem");
if (!(await star(3).isVisible())) await rating().click();
await star(3).click();
const three = await until(fu, "★3/5,Must do,Hidden gem");
const brunchOff = await tag("Brunch").getAttribute("aria-disabled");
check(
  "MR-2. My rating is one of the 3 tags: with 3 others it's faded; with a rating and 2 tags the rest are faded; the rating sorts first (★3/5, Must do, Hidden gem)",
  offFull === "true" && three && brunchOff === "true",
  JSON.stringify({ offFull, three, brunchOff, tags: tagsOf(fu) }),
);
await panel.getByRole("button", { name: "Done", exact: true }).click();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await settle(800);

// Publish.
await page.getByRole("button", { name: "Finalize" }).click();
await page.locator("[data-fz-tab=category]").click();
await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "Publish", exact: true }).click();
await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
const sid = sql(`select id from public.stacks where author_id = '${uid}' and title = '${title}'`);

// MR-3: the Stack page, the share image and its caption, the feed card.
const pillLook = (loc) =>
  loc.evaluate((p) => ({
    text: (() => {
      const q = p.cloneNode(true);
      q.querySelectorAll(".sr-only").forEach((x) => x.remove());
      return q.textContent.replace(/\s+/g, " ").trim();
    })(),
    sr: p.querySelector(".sr-only")?.textContent,
    on: [...p.querySelectorAll("[data-star=on]")].map((x) => getComputedStyle(x).color),
    off: [...p.querySelectorAll("[data-star=off]")].map((x) => getComputedStyle(x).color),
    bg: getComputedStyle(p).backgroundColor,
    group: p.getAttribute("data-group"),
  }));
await page.goto(APP + `/s/${sid}`);
const pagePills = page.locator("span[class*=pmTag]:not([class*=pmTags])");
await pagePills.first().waitFor({ timeout: 10000 });
const onPage = await pillLook(pagePills.first());
const oldOnPage = (await pagePills.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).includes("📍 Worth a detour");
await shot("mr-page");
await page.getByRole("button", { name: "Share", exact: true }).first().click();
const sheet = page.getByRole("dialog", { name: "Share stack" });
await sheet.waitFor({ timeout: 10000 });
const sharePill = page.locator("[data-share-measure] [data-pill]").first();
await sharePill.waitFor({ timeout: 10000 }).catch(() => {});
const onShare = (await sharePill.count()) ? await pillLook(sharePill) : null;
await sheet.getByRole("button", { name: "Copy caption" }).click();
await settle(300);
const caption = await page.evaluate(() => navigator.clipboard.readText());
await page.keyboard.press("Escape");
await page.goto(APP + "/");
const cardPill = page.locator("span[class*=pmTag]:not([class*=pmTags])").filter({ hasText: "my" }).first();
await cardPill.waitFor({ timeout: 10000 }).catch(() => {});
const onFeed = (await cardPill.count()) ? { n: await cardPill.locator("xpath=..").locator("span[class*=pmTag]").count(), ...(await pillLook(cardPill)) } : null;
await shot("mr-feed");
const same = (cs) => cs.length > 0 && cs.every((x) => x === cs[0]);
const okPill = (p, n = 3) => !!p && /^my ?★★★☆☆$/.test(p.text) && p.sr === `My rating: ${n} out of 5` && p.on.length === n && p.off.length === 5 - n && same(p.on) && same(p.off) && p.on[0] !== p.off[0] && p.group === "own";
check(
  "MR-3. Published, the pick's first tag reads my ★★★☆☆ (3 yellow, 2 grey, a neutral pill) with screen reader text My rating: 3 out of 5; the feed card shows it as its one tag; the share image shows it; the caption has no hashtag for it",
  okPill(onPage) && okPill(onShare) && okPill(onFeed) && onFeed.n === 1 && !/★|#35\b/.test(caption),
  JSON.stringify({ onPage, onShare, onFeed, caption }),
);
check("MR-4. A pick saved with Worth a detour still shows 📍 Worth a detour in the editor and on the Stack page; it isn't in the picker", oldChip.join() === "📍 Worth a detour" && oldOnPage && noDetour, JSON.stringify({ oldChip, oldOnPage }));
check("MR-0. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
