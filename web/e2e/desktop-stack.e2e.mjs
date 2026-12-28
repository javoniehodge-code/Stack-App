// Desktop pack 07 (Dec 23): the Stack page at desktop widths. Phone widths (under 900) must look and work exactly as
// before. From 900 the Stack is a 600 column (comments in the phone's sheet, its backdrop over the whole window); from
// 1252 the comments sit on the right of the Stack, always open, and the comment button puts the cursor in the box. Hovering an unsaved pick
// shows a bookmark that opens Save to…. Runs only against the disposable test environment (web/e2e/README.md), after
// the same read-only target checks as the other runners. It writes only to the account it creates
// (deskstk.<run>.*@stack.test), its Stack and a comment, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/desktop-stack.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  MAIL = env("MAILPIT_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SHOTS = process.env.SHOTS || "";
const RUN = Date.now().toString(36);

const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: {
      ...process.env,
      PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "",
    },
  }).trim();
const sql = (q) => psql(q, true);

for (const u of [APP, API, MAIL])
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname))
    refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (
  !(await fetch(`${MAIL}/api/v1/info`)
    .then((r) => r.ok)
    .catch(() => false))
)
  refuse("MAILPIT_URL isn't a Mailpit inbox");
console.log(
  `target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`,
);

const created = [];
const cleanup = () => {
  if (created.length)
    psql(
      `delete from auth.users where email in (${created.map((e) => `'${e}'`).join(",")})`,
      false,
    );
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
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
};

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (
      await fetch(
        `${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json();
    const m = (r.messages || []).find(
      (x) => new Date(x.Created).getTime() > after,
    );
    if (m)
      return ((
        await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()
      ).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}
async function signUp(page, tag) {
  const email = `deskstk.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page
    .getByLabel("New password", { exact: true })
    .fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Stacky ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`dk${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const line = (t) =>
  `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const picks = Array.from({ length: 20 }, (_, i) => line(`Pick ${i + 1}`)).join(
  ",",
);
const stackId = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Desk ${RUN}', '[{"label":null,"lines":[${picks}]}]', 'published', 'public', 20, now()) returning id`,
  false,
).split("\n")[0];
psql(
  `insert into public.comments (stack_id, author_id, body) values ('${stackId}', '${uid}', 'First comment ${RUN}')`,
  false,
);
const slug = sql(`select slug from public.stacks where id = '${stackId}'`);
const url = `${APP}/${handle}/${slug}`;
const shot = async (name) =>
  SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const at = async (w, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
};
const measure = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const main = box(document.querySelector("main[data-wide]"));
    const side = document.querySelector("[data-sidebar]");
    const sideW =
      side && getComputedStyle(side).display !== "none" ? box(side).width : 0;
    const title = box(document.querySelector("main h1"));
    const region = document.querySelector(
      "[role=region][aria-labelledby=comments-title]",
    );
    const dialog = document.querySelector(
      "[role=dialog][aria-labelledby=comments-title]",
    );
    const card = box(document.querySelector("main[data-wide] article"));
    return {
      width: Math.round(main.width),
      cardWidth: Math.round(card.width),
      // Javonie, Dec 28: the opened Stack sits where the feed's first card does (Home's frame: 40 from its left, top 96).
      atFeedSpot:
        Math.abs(card.left - (main.left + 40)) <= 1 &&
        Math.abs(card.top - 96) <= 1,
      centred: Math.abs(main.left - sideW - (innerWidth - main.right)) <= 2,
      docked: !!region && box(region).width > 0,
      dockedRight: !!region && box(region).left > title.left + 300,
      dialog: !!dialog,
      locked: document.documentElement.hasAttribute("data-modal-open"),
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

await page.goto(url);
await page.getByRole("heading", { name: `Desk ${RUN}` }).waitFor();

// S-1: phone width: as before, no docked comments.
const s1 = {
  w375: (await at(375, 812), await measure()),
  w899: (await at(899), await measure()),
};
check(
  "S-1. Under 900 wide the Stack page is the phone's: no comments column, nothing sideways",
  [s1.w375, s1.w899].every(
    (m) => !m.docked && !m.dialog && m.scrollX <= 0 && m.width <= 440,
  ),
  JSON.stringify(s1),
);

// S-2: 900-1099: a 600 column at the feed card's spot (Home's frame, Javonie Dec 28); the comment button opens the sheet over the whole window.
await at(1024, 768);
const s2 = await measure();
await page
  .locator("main")
  .getByRole("button", { name: /comment/i })
  .first()
  .click();
await page.getByRole("dialog").filter({ hasText: "Comments" }).waitFor();
const s2b = await measure();
await shot("stack-1024-comments");
const cover = await page.evaluate(() => {
  const el = document.querySelector(
    "[role=dialog][aria-labelledby=comments-title]",
  ).parentElement;
  const b = el.getBoundingClientRect();
  return b.left <= 0 && b.right >= innerWidth;
});
await page.mouse.click(5, 400);
await page.waitForTimeout(400);
const s2c = await measure();
check(
  "S-2. At 1024 the Stack is a 600 column at the feed's first card's spot; comments open in the sheet over the whole window, and close on a click outside",
  s2.cardWidth === 600 &&
    s2.atFeedSpot &&
    !s2.docked &&
    s2b.dialog &&
    cover &&
    !s2c.dialog &&
    s2.scrollX <= 0,
  JSON.stringify({ s2, s2b, cover, s2c }),
);

// S-3: from 1252: the comments on the right, open without a click, not a dialog, the page still scrolls; the comment
// button puts the cursor in the box, and a comment posts.
await at(1440);
await page.waitForTimeout(500);
const s3 = await measure();
const listed = await page.getByText(`First comment ${RUN}`).isVisible();
await page
  .locator("main")
  .getByRole("button", { name: /comment/i })
  .first()
  .click();
const focused = await page.evaluate(() =>
  document.activeElement?.getAttribute("aria-label"),
);
await page.keyboard.type(`Second comment ${RUN}`);
await page.getByRole("region").getByRole("button", { name: "Post" }).click();
await page.getByText(`Second comment ${RUN}`).waitFor();
const posted = Number(
  sql(`select count(*) from public.comments where stack_id = '${stackId}'`),
);
await page.evaluate(() => window.scrollTo(0, 400));
await page.waitForTimeout(200);
const scrolled = await page.evaluate(() => window.scrollY > 0);
// Javonie's review: the column stays in view on a long Stack (sticky to the window's top), also scrolled far down.
await page.evaluate(() =>
  window.scrollTo(0, document.documentElement.scrollHeight),
);
await page.waitForTimeout(200);
const pinned = await page.evaluate(() => {
  const r = document
    .querySelector("[role=region][aria-labelledby=comments-title]")
    .parentElement.getBoundingClientRect();
  return { top: Math.round(r.top), y: Math.round(scrollY) };
});

await shot("stack-1440");
check(
  "S-3. At 1440 the comments sit on the right of the Stack, open, not a dialog (the page scrolls); the comment button puts the cursor in the box and a comment posts",
  s3.docked &&
    s3.dockedRight &&
    !s3.dialog &&
    !s3.locked &&
    listed &&
    focused === "Comment" &&
    posted === 2 &&
    scrolled &&
    pinned.y > 300 &&
    pinned.top === 0 &&
    s3.scrollX <= 0,
  JSON.stringify({ s3, listed, focused, posted, scrolled, pinned }),
);

// S-4 (Javonie's review): an unsaved pick shows ONE outline bookmark, in the spot a saved pick's bookmark takes, on
// hover only; clicking it opens Save to… (the phone's sheet). A phone never shows it.
await page.evaluate(() => window.scrollTo(0, 0));
const row = page.locator("[data-pick]").first();
const mark = row.locator("button[data-hover]");
await page.mouse.move(5, 5);
const hidden = await mark.evaluate((el) => getComputedStyle(el).opacity);
await row.hover();
await page.waitForTimeout(300);
const shownOp = await mark.evaluate((el) => getComputedStyle(el).opacity);
const marks = await row
  .locator("button[aria-label*=Save], button[class*=plBookmark]")
  .count();
await shot("stack-1440-hover");
await mark.click();
const sheet = await page
  .getByRole("dialog")
  .first()
  .waitFor({ timeout: 5000 })
  .then(
    () => true,
    () => false,
  );
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
await at(375, 812);
const phone = await page
  .locator("[data-pick] button[data-hover]")
  .first()
  .evaluate((el) => getComputedStyle(el).display);
check(
  "S-4. Hovering an unsaved pick shows one bookmark (hidden otherwise) that opens Save to…; a phone never shows it",
  hidden === "0" && shownOp === "1" && marks === 1 && sheet && phone === "none",
  JSON.stringify({ hidden, shownOp, marks, sheet, phone }),
);

// S-5: one address at every width: back to 1440 with the page open, the comments column returns; the phone's sheet
// is gone at 375.
const s5 = {
  phone: await measure(),
  wide: (await at(1260), await page.waitForTimeout(300), await measure()),
};
check(
  "S-5. Resizing the open page switches between the sheet and the comments column (on the right of the Stack from 1252, e.g. 1260), the Stack 600 wide either way",
  !s5.phone.docked && s5.wide.docked && s5.wide.dockedRight,
  JSON.stringify(s5),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
