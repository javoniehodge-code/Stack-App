// Desktop pack 08 (Dec 23): an open list at desktop widths. Phone widths (under 900) look and work exactly as before.
// From 900 the list is a 600 column, as wide as an expanded Stack (Javonie), with the emoji tile beside the name; a row
// under the mouse shows a trash can (the phone's swipe; Move is in the item's pop-up). From 1100 the owner's lists sit on the right, and one click
// switches lists. Visitors get no hover buttons and no "Your lists". Runs only against the disposable test environment
// (web/e2e/README.md), after the same read-only target checks as the other runners. It writes only to the accounts it
// creates (desklst.<run>.*@stack.test) and their lists, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/desktop-list.e2e.mjs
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
  const email = `desklst.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Username").fill(`dl${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const list = (name, emoji, color, slug, items, done) => {
  const id = psql(`insert into public.buckets (owner_id, name, emoji, color, visibility, slug) values ('${uid}', '${name}', '${emoji}', '${color}', 'unlisted', '${slug}') returning id`, false).split("\n")[0];
  items.forEach((h, i) =>
    psql(`insert into public.bucket_items (owner_id, bucket_id, kind, copy, position, done_at) values ('${uid}', '${id}', 'note', '{"heading":"${h}"}', ${i + 1}, ${i < done ? "now()" : "null"})`, false),
  );
  return id;
};
list("Trip", "🍜", "#f6c45d", "trip", ["Alpha", "Bravo", "Charlie", "Delta"], 1);
list("Books", "📚", "#ff9ecb", "books", ["One", "Two"], 0);
const url = `${APP}/${handle}/lists/trip`;
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const at = async (w, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
};
const measure = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const main = box(document.querySelector("main"));
    const side = document.querySelector("[data-sidebar]");
    const sideW = side && getComputedStyle(side).display !== "none" ? box(side).width : 0;
    const aside = document.querySelector("aside[aria-labelledby=your-lists]");
    const tile = box(document.querySelector("main h1"))?.top;
    const emoji = document.querySelector("main [class*=emojiTile]");
    return {
      width: Math.round(main.width),
      // At the left of the shared page frame (1160 with 40 inside, centred beside the sidebar), where Explore starts.
      atFrameLeft: Math.abs(main.left - (sideW + Math.max(0, (innerWidth - sideW - 1160) / 2) + 40)) <= 1,
      aside: aside ? { left: Math.round(box(aside).left - main.right), width: Math.round(box(aside).width), right: Math.round(box(aside).right) } : null,
      emojiBeside: emoji ? Math.abs(box(emoji).top + box(emoji).height / 2 - (tile + 20)) < 24 && box(emoji).right < box(document.querySelector("main h1")).left : false,
      actions: document.querySelectorAll("[data-row-actions]").length,
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

await page.goto(url);
await page.getByRole("heading", { name: "Trip" }).waitFor();

// L-1: phone widths: as before, no hover buttons and no "Your lists".
const l1 = { w375: (await at(375, 812), await measure()), w899: (await at(899), await measure()) };
check("L-1. Under 900 wide the list is the phone's: no hover buttons, no Your lists, nothing sideways", [l1.w375, l1.w899].every((m) => !m.aside && m.actions === 0 && m.scrollX <= 0 && m.width <= 440), JSON.stringify(l1));

// L-2: 900-1099: a 600 column at the left of the page frame, the emoji beside the name, no Your lists.
await at(1024, 768);
const l2 = await measure();
check("L-2. At 1024 the list is 600 wide where Explore starts, emoji tile beside the name, no Your lists", l2.width === 600 && l2.atFrameLeft && l2.emojiBeside && !l2.aside && l2.scrollX <= 0, JSON.stringify(l2));

// L-3: from 1100, Your lists 32 to the right; the list stays 600 when there's room, and nothing goes sideways.
const l3 = {};
for (const w of [1100, 1280, 1440, 1920]) {
  await at(w);
  l3[w] = await measure();
}
await shot("list-1440");
check(
  "L-3. From 1100 Your lists sits 32 to the right (300 wide); the list is 600 wherever it fits; nothing sideways",
  Object.entries(l3).every(([w, m]) => m.aside && m.aside.left === 32 && m.aside.width === 300 && m.aside.right <= +w && m.scrollX <= 0 && (+w < 1280 || m.width === 600)),
  JSON.stringify(l3),
);

// L-4: hover shows only the trash can, in its own space at the end of the row (nothing over the text); it removes the
// item with Undo. Move is in the item's pop-up (Javonie's review).
await at(1440);
const del = (name) => page.getByRole("button", { name: `Delete: ${name}` });
const hidden = await del("Bravo").evaluate((el) => getComputedStyle(el).opacity);
await page.getByRole("button", { name: "Bravo", exact: true }).hover();
const shown = await del("Bravo").evaluate((el) => getComputedStyle(el).opacity);
const other = await del("Charlie").evaluate((el) => getComputedStyle(el).opacity);
const moveInRow = await page.locator("main li").getByRole("button", { name: "Move" }).count();
const space = await page.evaluate(() => {
  const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes("Bravo"));
  const text = li.querySelector("[class*=rowLink]").getBoundingClientRect();
  return Math.round(li.querySelector("[data-row-actions]").getBoundingClientRect().left - text.right);
});
await shot("list-hover-1440");
await del("Charlie").hover();
await del("Charlie").click();
const gone = await page.getByRole("button", { name: "Charlie", exact: true }).count();
await page.getByRole("button", { name: "Undo" }).click();
const back = await page.getByRole("button", { name: "Charlie", exact: true }).count();
check("L-4. Hover shows only the trash can, beside the text not over it; it removes the item with Undo", hidden === "0" && shown === "1" && other === "0" && moveInRow === 0 && space >= 0 && gone === 0 && back === 1, JSON.stringify({ hidden, shown, other, moveInRow, space, gone, back }));

// L-4b: moving an item (from its pop-up) updates the other list's row in Your lists too (Javonie's review).
const yours = page.locator("aside[aria-labelledby=your-lists]");
await yours.getByRole("link", { name: /^Books:/ }).waitFor();
const booksBefore = await yours.getByRole("link", { name: /^Books:/ }).getAttribute("aria-label");
await page.getByRole("button", { name: "Delta", exact: true }).click();
await page.getByRole("dialog").getByRole("button", { name: "Move", exact: true }).click();
await page.getByRole("dialog").getByText("Move to a list").waitFor();
await page.getByRole("dialog").getByText("Books", { exact: true }).click();
await page.getByRole("dialog").waitFor({ state: "detached" });
await yours.getByRole("link", { name: "Books: 3 left, 0 done" }).waitFor({ timeout: 5000 }).catch(() => {});
const booksAfter = await yours.getByRole("link", { name: /^Books:/ }).getAttribute("aria-label");
const tripAfterMove = await yours.getByRole("link", { name: /^Trip:/ }).getAttribute("aria-label");
check("L-4b. Moving an item updates both lists in Your lists", booksBefore === "Books: 2 left, 0 done" && booksAfter === "Books: 3 left, 0 done" && tripAfterMove === "Trip: 2 left, 1 done", JSON.stringify({ booksBefore, booksAfter, tripAfterMove }));

// L-5: ticking an item updates its row in Your lists at once; clicking another list opens it in place.
const before = await yours.getByRole("link", { name: /^Trip:/ }).getAttribute("aria-label");
await page.getByRole("button", { name: "Done: Bravo" }).click();
await page.waitForTimeout(300);
const after = await yours.getByRole("link", { name: /^Trip:/ }).getAttribute("aria-label");
const current = await yours.getByRole("link", { name: /^Trip:/ }).getAttribute("aria-current");
await yours.getByRole("link", { name: /^Books:/ }).click();
await page.getByRole("heading", { name: "Books" }).waitFor();
const switched = (await yours.getByRole("link", { name: /^Books:/ }).getAttribute("aria-current")) === "page";
check("L-5. Ticking updates Your lists at once; a click there switches lists", before === "Trip: 2 left, 1 done" && after === "Trip: 1 left, 2 done" && current === "page" && switched, JSON.stringify({ before, after, current, switched }));

// L-6: a visitor (signed in, someone else's list) gets no hover buttons and no Your lists.
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page2 = await ctx2.newPage();
await signUp(page2, "b");
await page2.setViewportSize({ width: 1440, height: 900 });
await page2.goto(url);
await page2.getByRole("heading", { name: "Trip" }).waitFor();
await page2.getByText("Bravo").hover();
await page2.waitForTimeout(300);
const visitor = await page2.evaluate(() => ({ aside: !!document.querySelector("aside[aria-labelledby=your-lists]"), actions: document.querySelectorAll("[data-row-actions]").length, width: Math.round(document.querySelector("main").getBoundingClientRect().width) }));
check("L-6. A visitor sees the 600 list with no hover buttons and no Your lists", !visitor.aside && visitor.actions === 0 && visitor.width === 600, JSON.stringify(visitor));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
