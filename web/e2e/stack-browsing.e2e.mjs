// Moving between open Stacks (Stack browsing pack, Dec 31): the phone's side tabs, the desktop's list box beside the
// Stack with the comments under it, round arrows in narrower windows, ← →, the lists (a profile, the feed, a shared
// link), Back, private Stacks never listed, the comment characters signed in and out, and no comment text sent to
// signed-out people, and no arrows while selecting picks (BR-21). Same test environment and cookie sign-in as stack-select.e2e.mjs; it writes only the people it
// creates (browse.<who>@stack.test) and their Stacks, and removes them at the end (KEEP=1 keeps them).
//
//   APP_URL API_URL JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> node web/e2e/stack-browsing.e2e.mjs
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
const removeAll = (ids) => ids && write(`delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
const cleanup = () => {
  if (created.length && !process.env.KEEP) removeAll(created.map((u) => `'${u}'`).join(","));
};
removeAll(sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^browse\\.[a-z0-9]+@stack\\.test$'`));

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name) => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'browse.${tag}@stack.test')`);
  write(`insert into public.profiles (id, handle, name) values ('${id}', 'browse${tag}', ${q(name)}) on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  return id;
};
const maker = person("maker", "Maya Maker");
const solo = person("solo", "Solo Sam");
const me = person("me", "Rae Reader");
const PICKS = (n) => [{ label: null, lines: Array.from({ length: n }, (_, k) => ({ id: crypto.randomUUID(), text: `Pick ${k + 1} of the list`, note: "", links: [], format: "num", tags: [] })) }];
const stack = (author, title, daysAgo, visibility = "public", emoji = "📚", color = "#a9c7ff") =>
  write(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_emoji, theme_color, categories)
     values ('${author}', ${q(title)}, ${q(JSON.stringify(PICKS(3)))}, 'published', '${visibility}', 3, now() - interval '${daysAgo} hours', '${emoji}', '${color}', array['Travel']) returning id`,
  ).split("\n")[0];
// Maya's profile order is newest first: M1 … M5, with a private one in between.
const M = [1, 2, 3, 4, 5].map((k) => stack(maker, `Maya ${k}`, k * 2, "public", ["📚", "🎧", "🍜", "🎨", "✈️"][k - 1], ["#a9c7ff", "#8fe0b8", "#ffb199", "#f6c45d", "#c9b8ff"][k - 1]));
stack(maker, "Maya private", 5, "private");
const SOLO = stack(solo, "Solo only Stack", 1);
const path = (id) => {
  const [h, s] = sql(`select p.handle || '|' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${id}'`).split("|");
  return `/${h}/${s}`;
};
// M3 has two comments (their words must never reach a signed-out page); the rest have none.
const SECRET_WORDS = "Zebra-lantern-secret";
write(`insert into public.comments (stack_id, author_id, body) values ('${M[2]}', '${me}', ${q(`${SECRET_WORDS} one`)}), ('${M[2]}', '${solo}', 'Second one')`);

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `browse.${uid.slice(0, 4)}@stack.test`;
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
const tab = (p, side) => p.locator(`button[aria-label^="${side} Stack:"]:visible`);
const labels = (p) => p.locator('button[aria-label*=" Stack:"]:visible').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
const openTile = async (p, id) => {
  await p.locator(`[data-tile-id="${id}"]`).first().click();
  await p.waitForURL((u) => u.pathname === path(id));
  await p.waitForTimeout(1200);
};
const step = async (p, side, id) => {
  await tab(p, side).first().click();
  await p.waitForURL((u) => u.pathname === path(id), { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(700);
};
const character = (p) => p.locator("[data-comment-character]:visible").first().evaluate((e) => ({ name: e.getAttribute("data-comment-character"), text: e.innerText.replace(/\s+/g, " ").trim(), artHidden: e.querySelector("span")?.getAttribute("aria-hidden"), inline: !!e.querySelector("svg") })).catch(() => null);

try {
  // BR-1 … BR-4: a visitor on a phone, from Maya's profile.
  {
    const p = await open(me);
    await go(p, `/browsemaker`);
    await openTile(p, M[1]);
    const l = await labels(p);
    check("BR-1. Phone, from a profile: a tab each side, read as \"Previous Stack: Maya 1\" and \"Next Stack: Maya 3\"; no Previous/Next row or \"of N\" under the Stack", JSON.stringify(l) === '["Previous Stack: Maya 1","Next Stack: Maya 3"]' && !(await p.getByText(/\d+ of \d+/).count()), l);
    const box = await tab(p, "Next").first().evaluate((b) => {
      const f = b.firstElementChild.getBoundingClientRect(),
        r = b.getBoundingClientRect();
      return { w: Math.round(f.width), h: Math.round(f.height), hit: Math.round(r.width), mid: Math.round(r.top + r.height / 2), right: Math.round(window.innerWidth - r.right) };
    });
    check("BR-1b. The tab is 26 × 64 at the screen's edge, halfway down, with a 44px tap area", box.w === 26 && box.h === 64 && box.hit >= 44 && Math.abs(box.mid - 422) <= 2 && box.right === 0, box);
    await shot(p, "01-phone-tabs");
    const hist = await p.evaluate(() => history.length);
    await p.evaluate(() => window.scrollTo(0, 400));
    await step(p, "Next", M[2]);
    const after = await p.evaluate(() => ({ path: location.pathname, y: scrollY, hist: history.length }));
    check("BR-2. Next opens Maya 3 in place at its top; the address is its own, with no extra history entry", after.path === path(M[2]) && after.y === 0 && after.hist === hist, after);
    await step(p, "Next", M[3]);
    await step(p, "Next", M[4]);
    const last = await labels(p);
    check("BR-3. The private Stack is never in the list, and on the last Stack there's no right tab", JSON.stringify(last) === '["Previous Stack: Maya 4"]', last);
    await step(p, "Previous", M[3]);
    await p.goBack();
    await p.waitForURL((u) => u.pathname === "/browsemaker");
    await p.waitForTimeout(1200);
    const seen = await p.locator(`[data-tile-id="${M[3]}"]`).first().evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    check("BR-4. One Back returns to the profile, with the last Stack open (Maya 4) in view", seen, seen);
    // First Stack: no left tab; the comments sheet hides the tabs.
    await openTile(p, M[0]);
    const first = await labels(p);
    check("BR-3b. On the first Stack there's no left tab", JSON.stringify(first) === '["Next Stack: Maya 2"]', first);
    await p.locator('main button[aria-label="Add a comment"]').first().click();
    await p.waitForTimeout(600);
    const away = await p.locator("[data-away]").first().getAttribute("data-away").catch(() => null);
    const ch = await character(p);
    check("BR-5. The comments sheet hides the tabs", away === "covered", away);
    check("BR-6. No comments yet, signed in: one of the six characters, centred in the sheet, drawing inline and hidden from screen readers, words read", !!ch && ch.inline && ch.artHidden === "true" && ["excited", "shy", "nosy", "dramatic", "curious", "cool"].includes(ch.name), ch);
    await shot(p, "02-phone-no-comments");
  }

  // BR-7 … BR-11: desktop.
  {
    const p = await open(me, { viewport: { width: 1440, height: 900 } });
    await go(p, `/browsemaker`);
    await openTile(p, M[0]);
    const head = await p.locator("#browse-heading").innerText().catch(() => "");
    const rows = await p.locator('section[aria-labelledby="browse-heading"] [class*=rowTitle]').allInnerTexts();
    const current = await p.locator('section[aria-labelledby="browse-heading"] [aria-current="true"]').innerText().catch(() => "");
    check("BR-7. Desktop: \"More from Maya Maker\" beside the Stack, its public Stacks in profile order, this one highlighted", head === "More from Maya Maker" && rows.join("|").startsWith("Maya 1|Maya 2|Maya 3|Maya 4|Maya 5") && !rows.includes("Maya private") && current.includes("Maya 1"), { head, rows, current });
    const arrows = await p.locator('[class*=arrow][aria-label^="Next Stack:"]:visible').count();
    check("BR-8. No round arrows when the right side is there", arrows === 0, arrows);
    const ch1 = await character(p);
    // Type a comment, move on with ↓ and the keyboard, come back: what was typed is still there.
    await p.locator('textarea[aria-label="Comment"]').fill("Half a thought");
    await p.locator('section[aria-labelledby="browse-heading"] button[aria-label^="Next Stack"]').click();
    await p.waitForURL((u) => u.pathname === path(M[1]));
    await p.waitForTimeout(800);
    await p.locator("body").click({ position: { x: 700, y: 20 } });
    await p.keyboard.press("ArrowRight");
    await p.waitForURL((u) => u.pathname === path(M[2]));
    await p.waitForTimeout(800);
    const title = await p.locator("#comments-title").innerText();
    check("BR-10. → opens the next Stack; its comments show (\"2 Comments\")", title.replace(/\s+/g, " ") === "2 Comments" && !(await p.locator("[data-comment-character]").count()), title);
    await p.locator('section[aria-labelledby="browse-heading"] button', { hasText: "Maya 1" }).click();
    await p.waitForURL((u) => u.pathname === path(M[0]));
    await p.waitForTimeout(800);
    const kept = await p.locator('textarea[aria-label="Comment"]').inputValue();
    check("BR-11. A comment typed and not sent is kept for when you come back to that Stack", kept === "Half a thought", kept);
    const ch2 = await character(p);
    check("BR-9. Each Stack keeps its own character: back on Maya 1, the same one", !!ch1 && ch2?.name === ch1.name, { ch1, ch2 });
    await shot(p, "03-desktop");
    // A Stack made private while browsing (Maya 5, not read yet) leaves the list once it's near.
    write(`update public.stacks set visibility = 'private' where id = '${M[4]}'`);
    for (const id of [M[1], M[2], M[3]]) {
      await p.keyboard.press("ArrowRight");
      await p.waitForURL((u) => u.pathname === path(id));
      await p.waitForTimeout(1000);
    }
    const left = await p.locator('section[aria-labelledby="browse-heading"] [class*=rowTitle]').allInnerTexts();
    const down = await p.locator('section[aria-labelledby="browse-heading"] [class*=step]').nth(1).isDisabled();
    write(`update public.stacks set visibility = 'public' where id = '${M[4]}'`);
    check("BR-12. A Stack made private while browsing is skipped (Maya 5 leaves; Maya 4 is now the last)", !left.includes("Maya 5") && down, { left, down });
    await p.setViewportSize({ width: 1100, height: 800 });
    await p.waitForTimeout(600);
    const round = await p.locator('[class*=arrow][aria-label^="Previous Stack:"]:visible').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    const sideBox = await p.locator('section[aria-labelledby="browse-heading"]').count();
    check("BR-13. Narrower window: the right side goes, a 48px round arrow takes over", JSON.stringify(round) === "[48]" && sideBox === 0, { round, sideBox });
    await shot(p, "04-narrower");
  }

  // BR-19: Next pressed while the next Stack is still being read ahead, and that read then fails: an error and Next
  // works again (not left waiting).
  {
    const p = await open(me, { viewport: { width: 1440, height: 900 } });
    let held;
    const caught = new Promise((resolve) => (held = resolve));
    const ahead = (u) => u.pathname.endsWith("/rest/v1/stacks") && u.search.includes("id=in.") && u.search.includes(M[1]);
    await p.route(ahead, (r) => held(r));
    await go(p, path(M[0])).catch(() => {});
    const req = await Promise.race([caught, new Promise((r) => setTimeout(() => r(null), 8000))]);
    await p.locator('section[aria-labelledby="browse-heading"] button[aria-label^="Next Stack"]').click();
    await p.waitForTimeout(300);
    // A server error (500): the client gives up on it at once (it only retries network drops, 503 and 520).
    await req?.fulfill({ status: 500, contentType: "application/json", body: '{"message":"test failure"}' });
    const toast = await p.getByText("Couldn't load that Stack. Try again.").first().waitFor({ timeout: 3000 }).then(() => true, () => false);
    const stayed = new URL(p.url()).pathname === path(M[0]);
    await p.unroute(ahead);
    await p.locator('section[aria-labelledby="browse-heading"] button[aria-label^="Next Stack"]').click();
    const moved = await p.waitForURL((u) => u.pathname === path(M[1]), { timeout: 8000 }).then(() => true, () => false);
    check("BR-19. Next during a read-ahead that then fails: \"Couldn't load that Stack\", and Next works again", !!req && toast && stayed && moved, { held: !!req, toast, stayed, moved });
  }

  // BR-14: a shared link with nobody's list: the creator's public Stacks. BR-15: one Stack only: nothing to move to.
  {
    const p = await open(me, { viewport: { width: 1440, height: 900 } }, "dark");
    await go(p, path(M[3]));
    await p.waitForTimeout(1500);
    const head = await p.locator("#browse-heading").innerText().catch(() => "");
    check("BR-14. From a link: \"More from Maya Maker\" with her public Stacks", head === "More from Maya Maker", head);
    await shot(p, "05-desktop-dark-link");
    await go(p, path(SOLO));
    await p.waitForTimeout(1500);
    const none = (await p.locator("#browse-heading").count()) + (await p.locator('button[aria-label*=" Stack:"]').count());
    check("BR-15. A creator with one Stack: no box, tabs or arrows", none === 0, none);
  }

  // BR-16 … BR-18: signed out.
  {
    const p = await open(null, { viewport: { width: 1440, height: 900 } });
    await go(p, path(M[2]));
    await p.waitForTimeout(1500);
    const ch = await character(p);
    const signIn = await p.locator('main aside button:has-text("Sign in")').count();
    check("BR-16. Signed out, a Stack with comments: one of the five sign-in characters and a Sign in button", !!ch && ["secret", "bouncer", "popcorn", "key", "doorway"].includes(ch.name) && signIn === 1, ch);
    await shot(p, "06-signed-out-desktop");
    await p.keyboard.press("ArrowLeft");
    await p.waitForURL((u) => u.pathname === path(M[1]));
    await p.waitForTimeout(1200);
    const none = await character(p);
    check("BR-17. Signed out, no comments: the excited one, \"No comments yet\", \"Sign in and be the first.\"", none?.name === "excited" && none.text === "No comments yet Sign in and be the first.", none);
    const leaked = p.bodies.some((b) => b.includes(SECRET_WORDS)) || (await p.content()).includes(SECRET_WORDS);
    check("BR-18. Signed out, no comment text is ever sent (pages and reads)", !leaked, leaked);
    const ph = await open(null);
    await go(ph, path(M[2]));
    await ph.waitForTimeout(1200);
    await ph.locator('main button[aria-label="2 comments"]').click();
    await ph.waitForTimeout(600);
    const sheet = await character(ph);
    check("BR-16b. Phone, signed out: 💬 opens the comments sheet with a sign-in character", !!sheet && ["secret", "bouncer", "popcorn", "key", "doorway"].includes(sheet.name), sheet);
    await shot(ph, "07-signed-out-phone");
  }

  // BR-21 (Javonie, Jan 2): while selecting picks, the side tabs (phone) and round arrows (narrower desktop) are gone
  // and ← → do nothing; Cancel brings them back.
  for (const [name, size] of [["Phone", PHONE], ["1100 wide", { viewport: { width: 1100, height: 800 } }]]) {
    const p = await open(me, size);
    await go(p, `/browsemaker`);
    await openTile(p, M[1]);
    const before = (await labels(p)).length;
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.getByText("0 selected").waitFor();
    const during = (await labels(p)).length;
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(700);
    const stayed = new URL(p.url()).pathname === path(M[1]);
    if (name === "Phone") await shot(p, "21-phone-selecting-no-tabs");
    await p.getByRole("button", { name: "Cancel" }).click();
    await p.waitForTimeout(400);
    const after = (await labels(p)).length;
    check(`BR-21. ${name}: no arrows while selecting, → stays put, Cancel brings them back`, before === 2 && during === 0 && stayed && after === 2, { before, during, stayed, after });
    await p.context().close();
  }

  // BR-20: a change on a Stack moved to (a like) refreshes the page from the server; the list it came from stays.
  {
    write(`insert into public.saves (user_id, stack_id) values ('${me}', '${M[0]}'), ('${me}', '${M[1]}'), ('${me}', '${M[2]}') on conflict do nothing`);
    const p = await open(me, { viewport: { width: 1440, height: 900 } });
    await go(p, "/profile?tab=saved");
    await p.waitForTimeout(1200);
    await openTile(p, M[1]);
    // Another Stack of the list, from the box (whichever side of this one it is in Saved's order).
    await p.locator('section[aria-labelledby="browse-heading"] button[class*=row]:not([aria-current])').first().click();
    await p.waitForURL((u) => u.pathname !== path(M[1]), { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(1000);
    const there = new URL(p.url()).pathname;
    await p.locator('main button[aria-label^="Like"]').first().click();
    await p.waitForTimeout(800);
    await p.locator('section[aria-labelledby="browse-heading"] button[class*=row]', { hasText: "Maya 2" }).click();
    await p.waitForURL((u) => u.pathname === path(M[1]), { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const head = await p.locator("#browse-heading").innerText().catch(() => "");
    check("BR-20. Like a Stack moved to, move on: the box still shows the list it came from (\"Saved\")", head === "Saved" && there !== path(M[1]), { head, there });
  }
} finally {
  await browser.close();
  cleanup();
}
check("No page errors", errors.length === 0, errors);
console.log(problems.length ? `\n${problems.length} failed` : "\nall passed");
process.exit(problems.length ? 1 : 0);
