// Moving between open lists (Dec 31, as Stacks): the phone's side tabs, the box beside the list on a wide desktop, round
// arrows in narrower windows, ← →, the rows they come from (your Public and Private tabs, someone's profile, a link),
// private lists never listed for anyone else, signed out too, Select off and a half-typed item saved on moving, and a
// failed read-ahead. Same test environment and cookie sign-in as stack-browsing.e2e.mjs; it writes only the people it
// creates (listb.<who>@stack.test) and their lists, and removes them at the end (KEEP=1 keeps them).
//
//   APP_URL API_URL JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> node web/e2e/list-browsing.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN"),
  SECRET = env("JWT_SECRET"),
  SHOTS = env("SHOTS");
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);
for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${typeof got === "string" ? got : JSON.stringify(got)})`.slice(0, 400)}`);
  if (!ok) problems.push(name);
};

// ---- Seed ----------------------------------------------------------------------------------------------------------
const created = [];
const removeAll = (ids) => ids && write(`delete from auth.users where id in (${ids}); delete from public.profiles where id in (${ids})`);
const cleanup = () => {
  if (created.length && !process.env.KEEP) removeAll(created.map((u) => `'${u}'`).join(","));
};
removeAll(sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^listb\\.[a-z0-9]+@stack\\.test$'`));

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'listb.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'listb${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  return id;
};
const owner = person("owner", "Lena Lister");
const other = person("other", "Otto Other");
// Lena's lists, newest first on her profile: L1 … L3 public, a private one, and Unsorted (an item with no list).
const list = (name, slug, hoursAgo, visibility, emoji, color) =>
  write(`insert into public.buckets (owner_id, name, emoji, color, visibility, slug, created_at) values ('${owner}', ${q(name)}, '${emoji}', '${color}', '${visibility}', '${slug}', now() - interval '${hoursAgo} hours') returning id`).split("\n")[0];
const L = [
  list("List one", "list-one", 1, "public", "📚", "#f6c45d"),
  list("List two", "list-two", 2, "public", "🎨", "#ffb199"),
  list("List three", "list-three", 3, "public", "💼", "#ff9ecb"),
];
const P = list("Private plans", "private-plans", 4, "private", "🎓", "#f6c45d");
const item = (bucket, heading, pos) =>
  write(`insert into public.bucket_items (owner_id, bucket_id, kind, copy, position) values ('${owner}', ${bucket ? `'${bucket}'` : "null"}, 'note', ${q(JSON.stringify({ heading, note: null, tags: [], link: null, stack_title: null, author: null }))}, ${pos})`);
[...L, P].forEach((b, k) => [1, 2].forEach((n) => item(b, `Item ${n} of list ${k + 1}`, n)));
item(null, "Loose item", 1);
const path = (slug) => `/listbowner/lists/${slug}`;

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `listb.${uid.slice(0, 4)}@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const errors = [];
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const open = async (uid, size = PHONE, scheme = "light") => {
  const c = await browser.newContext({ ...size, colorScheme: scheme, reducedMotion: "reduce" });
  if (uid) await c.addCookies([sessionCookie(uid)]);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  p.bodies = [];
  p.on("response", async (r) => {
    if (!r.url().startsWith(API) && !r.url().startsWith(APP)) return;
    try {
      p.bodies.push(await r.text());
    } catch {}
  });
  return p;
};
const go = (p, to) => p.goto(new URL(to, APP).toString(), { waitUntil: "networkidle" });
const shot = async (p, name) => {
  await p.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};
const heading = (p) => p.locator("#browse-heading").innerText().catch(() => "");
const rowTitles = (p) => p.locator('section[aria-labelledby="browse-heading"] [class*=rowTitle]').allInnerTexts();
const labels = (p) => p.locator('button[aria-label*=" list:"]:visible').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
const title = (p) => p.locator("main h1").first().innerText().catch(() => "");
const openTab = async (p, sub) => {
  await go(p, `/profile?tab=lists${sub ? `&list=${sub}` : ""}`);
  await p.waitForTimeout(1200);
};
const openTile = async (p, name, slug) => {
  await p.getByText(name, { exact: true }).first().click();
  await p.waitForURL((u) => u.pathname === path(slug));
  await p.waitForTimeout(1500);
};

try {
  // LB-1 … LB-4: Lena on a wide desktop, from her Public tab.
  {
    const p = await open(owner, { viewport: { width: 1440, height: 900 } });
    await openTab(p);
    await openTile(p, "List two", "list-two");
    const head = await heading(p);
    const rows = await rowTitles(p);
    check("LB-1. Wide desktop, your Public tab: \"Your public lists\" beside the list, in tab order, no private list or Unsorted", head === "Your public lists" && rows.join("|") === "List one|List two|List three|New list", { head, rows });
    const before = await p.evaluate(() => history.length);
    await p.keyboard.press("ArrowRight");
    await p.waitForURL((u) => u.pathname === path("list-three"), { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(800);
    const moved = { url: new URL(p.url()).pathname, title: await title(p), len: await p.evaluate(() => history.length) };
    check("LB-2. → opens the next list in place; the address is replaced (no extra Back step)", moved.url === path("list-three") && moved.title.includes("List three") && moved.len === before, { moved, before });
    await shot(p, "01-desktop-owner");
    await p.goBack();
    await p.waitForURL((u) => u.pathname === "/profile", { timeout: 8000 }).catch(() => {});
    check("LB-3. Back goes straight to the profile", new URL(p.url()).pathname === "/profile", p.url());
    await p.setViewportSize({ width: 1000, height: 800 });
    await openTile(p, "List two", "list-two");
    const round = await p.locator('[class*=arrow][aria-label^="Previous list:"]:visible').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    const box = await p.locator('section[aria-labelledby="browse-heading"]:visible').count();
    check("LB-4. Narrower window (1000): 48px round arrows, no box", JSON.stringify(round) === "[48]" && box === 0, { round, box });
    await shot(p, "02-narrower");
  }

  // LB-5 … LB-8: Lena on a phone: the tabs, the Private tab, Select and a half-typed item.
  {
    const p = await open(owner);
    await openTab(p, "private");
    await openTile(p, "Private plans", "private-plans");
    const one = await labels(p);
    check("LB-5. Phone, your Private tab: the side tabs move between your private lists and Unsorted", JSON.stringify(one) === JSON.stringify(["Next list: Unsorted"]), one);
    await shot(p, "03-phone-private");
    await openTab(p);
    await openTile(p, "List two", "list-two");
    const tabs = await labels(p);
    check("LB-6. Phone, Public tab: \"Previous list: List one\" and \"Next list: List three\"", JSON.stringify(tabs) === JSON.stringify(["Previous list: List one", "Next list: List three"]), tabs);
    await p.getByRole("button", { name: "Add", exact: true }).click();
    await p.waitForTimeout(300);
    await p.keyboard.type("Half a thought");
    await p.locator("body").evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await p.waitForTimeout(400);
    await p.locator('button[aria-label="Next list: List three"]:visible').click();
    await p.waitForURL((u) => u.pathname === path("list-three"));
    await p.waitForTimeout(800);
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.waitForTimeout(300);
    await p.locator('button[aria-label="Previous list: List two"]:visible').click({ force: true }).catch(() => {});
    if (new URL(p.url()).pathname !== path("list-two")) await p.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" })));
    await p.waitForURL((u) => u.pathname === path("list-two"), { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(800);
    const kept = await p.locator("main").innerText();
    const selecting = await p.locator("main[data-selecting]").count();
    check("LB-7. A half-typed item isn't lost on moving: tapping away saves it, and it's there on coming back", kept.includes("Half a thought"), kept.slice(0, 300));
    check("LB-8. Moving turns Select off", selecting === 0, selecting);
  }

  // LB-9, LB-10: someone else, then signed out: only Lena's public lists.
  {
    const p = await open(other, { viewport: { width: 1440, height: 900 } });
    await go(p, `/listbowner?tab=lists`);
    await p.waitForTimeout(1200);
    await openTile(p, "List one", "list-one");
    const head = await heading(p);
    const rows = await rowTitles(p);
    check("LB-9. Someone else, from Lena's profile: \"More from Lena Lister\", her public lists only", head === "More from Lena Lister" && rows.join("|") === "List one|List two|List three", { head, rows });
    const s = await open(null, { viewport: { width: 1440, height: 900 } });
    await go(s, path("list-two"));
    await s.waitForTimeout(1500);
    const sh = await heading(s);
    const sr = await rowTitles(s);
    await s.keyboard.press("ArrowLeft");
    await s.waitForURL((u) => u.pathname === path("list-one"), { timeout: 8000 }).catch(() => {});
    check("LB-10. Signed out, from a link: the box with Lena's public lists, and ← moves", sh === "More from Lena Lister" && sr.join("|") === "List one|List two|List three" && new URL(s.url()).pathname === path("list-one"), { sh, sr, url: s.url() });
    await shot(s, "04-signed-out-desktop");
  }

  // LB-11: Next pressed while the next list is still being read ahead, and that read then fails.
  {
    const p = await open(owner, { viewport: { width: 1440, height: 900 } });
    let held;
    const caught = new Promise((resolve) => (held = resolve));
    let first = true;
    const ahead = (u) => u.pathname.endsWith("/rest/v1/rpc/bucket_page");
    await p.route(ahead, (r) => {
      const body = r.request().postData() ?? "";
      if (first && body.includes("list-two")) {
        first = false;
        held(r);
      } else r.continue();
    });
    await go(p, path("list-one")).catch(() => {});
    const req = await Promise.race([caught, new Promise((r) => setTimeout(() => r(null), 8000))]);
    await p.locator('section[aria-labelledby="browse-heading"] button[aria-label^="Next list"]').click();
    await p.waitForTimeout(300);
    await req?.fulfill({ status: 500, contentType: "application/json", body: '{"message":"test failure"}' });
    const toast = await p.getByText("Couldn't load that list. Try again.").first().waitFor({ timeout: 3000 }).then(() => true, () => false);
    const stayed = new URL(p.url()).pathname === path("list-one");
    await p.locator('section[aria-labelledby="browse-heading"] button[aria-label^="Next list"]').click();
    const moved = await p.waitForURL((u) => u.pathname === path("list-two"), { timeout: 8000 }).then(() => true, () => false);
    check("LB-11. Next during a read-ahead that then fails: \"Couldn't load that list\", and Next works again", !!req && toast && stayed && moved, { held: !!req, toast, stayed, moved });
  }

  // LB-12: changes made on a list reached with Next are there when you come back to it.
  {
    const p = await open(owner, { viewport: { width: 1440, height: 900 } });
    await openTab(p);
    await openTile(p, "List one", "list-one");
    const step = async (dir, slug) => {
      await p.locator(`section[aria-labelledby="browse-heading"] button[aria-label^="${dir} list"]`).click();
      await p.waitForURL((u) => u.pathname === path(slug), { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(1000);
    };
    await step("Next", "list-two");
    await p.locator('button[aria-label="Done: Item 1 of list 2"]').click();
    await p.waitForTimeout(800);
    await p.getByText("Item 2 of list 2", { exact: true }).click();
    await p.getByRole("button", { name: "Edit", exact: true }).click();
    await p.getByLabel("Heading").fill("Edited on list two");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForTimeout(800);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(600);
    await step("Next", "list-three");
    await step("Previous", "list-two");
    await p.waitForTimeout(800);
    const ticked = await p.locator('button[aria-label="Done: Item 1 of list 2"]').getAttribute("aria-pressed").catch(() => null);
    const edited = await p.getByText("Edited on list two", { exact: true }).count();
    const head = await heading(p);
    check("LB-12. Back on a list reached with Next: the item ticked and the text edited there are both still shown, and the row is still the tab's", ticked === "true" && edited > 0 && head === "Your public lists", { ticked, edited, head });
  }
} finally {
  await browser.close();
  cleanup();
}
check("No page errors", errors.length === 0, errors);
console.log(problems.length ? `\n${problems.length} failed` : "\nall passed");
process.exit(problems.length ? 1 : 0);
