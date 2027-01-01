// Guest create (Dec 16, docs/user-flows/guest-create.md): a signed-out visitor builds a whole Stack, kept only on this
// device, and signs in when they Publish. Their draft then moves into their account once, they land back on Finalize,
// and a second Publish tap publishes it. Same test environment and cookie sign-in as sharing.e2e.mjs; it writes only
// the people it creates (guest.<who>@stack.test) and their drafts and Stacks, and removes them at the end.
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN node web/e2e/guest-create.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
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
  SECRET = env("JWT_SECRET");
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);
for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

// ---- People ---------------------------------------------------------------------------------------------------------
const created = [];
const wipe = (ids) => ids && write(`delete from public.drafts where owner_id in (${ids}); delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
wipe(sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^guest\\.[a-z0-9]+@stack\\.test$'`));
const cleanup = () => {
  if (created.length && !process.env.KEEP) wipe(created.map((u) => `'${u}'`).join(","));
};
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const now = Math.floor(Date.now() / 1000);
const SERVICE = sign({ role: "service_role", iss: "supabase", iat: now, exp: now + 3600 });
const PASSWORD = "guest-password-1";
// Each person is a real Auth account with a real session (Auth checks the session on every server render), made through
// Auth's admin API and signed in once with a password. The sheet's sign-in itself is played in the browser (codeSignsIn).
const sessions = new Map();
const auth = async (path, body, key = SERVICE) => {
  const r = await fetch(`${API}/auth/v1${path}`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await r.json();
  if (!r.ok) throw new Error(`Auth ${path}: ${r.status} ${JSON.stringify(out)}`);
  return out;
};
const person = async (tag, name, profile = true) => {
  const email = `guest.${tag}@stack.test`;
  const { id } = await auth("/admin/users", { email, password: PASSWORD, email_confirm: true });
  created.push(id);
  if (profile) write(`insert into public.profiles (id, handle, name) values ('${id}', 'guest${tag}', '${name}') on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  sessions.set(id, await auth("/token?grant_type=password", { email, password: PASSWORD }));
  return id;
};
const ana = await person("ana", "Ana Guest");
const ben = await person("ben", "Ben Guest");
const cyd = await person("cyd", "Cyd Guest");
const dee = await person("dee", "Dee Guest");
const neu = await person("neu", "", false); // a new account: no profile yet ("Make it yours")
// Ana already has a draft of her own: it must stay as it is.
const OWN = crypto.randomUUID();
write(`insert into public.drafts (id, owner_id, content, step) values ('${OWN}', '${ana}', '{"v":1,"title":"Her own draft","sections":[{"label":"","lines":[{"text":"Hers","link":null,"format":"num"}]}]}', 'build')`);
const ownBefore = sql(`select content::text || updated_at from public.drafts where id = '${OWN}'`);
const draftsOf = (u) => sql(`select count(*) from public.drafts where owner_id = '${u}'`);
const stacksOf = (u) => sql(`select count(*) from public.stacks where author_id = '${u}'`);

// ---- Browser --------------------------------------------------------------------------------------------------------
/** `uid`'s real session (made in person()). */
const session = (uid) => sessions.get(uid);
const sessionCookie = (uid) => {
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session(uid))).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 420, height: 900 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const errors = [];
/** A phone with no one signed in, or `uid`. Every write to drafts/stacks it sends is counted in p.writes. */
const open = async (uid, init, arg) => {
  const c = await browser.newContext(phone);
  if (init) await c.addInitScript(init, arg);
  if (uid) await c.addCookies([sessionCookie(uid)]);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  p.writes = [];
  p.on("request", (r) => /\/rest\/v1\/(drafts|stacks|rpc\/publish)/.test(r.url()) && r.method() !== "GET" && p.writes.push(`${r.method()} ${new URL(r.url()).pathname}`));
  return p;
};
/** Email sign-in played here (no mail server): any code, or any password, signs in as `uid`. Since Dec 17 (PR 221) an
 *  existing account signs in with its password, and a new one gets a code and then sets a password (the password save
 *  is answered here too). */
const codeSignsIn = async (p, uid) => {
  const tokens = JSON.stringify({ access_token: session(uid).access_token, refresh_token: session(uid).refresh_token });
  await p.context().route(`${APP}/auth/email-code/send`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await p.context().route(`${APP}/auth/email-code/verify`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: tokens }));
  await p.context().route(`${APP}/auth/password/sign-in`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: tokens }));
  // The new password's save (a PUT to Auth's user) is answered here: the account already has one.
  await p.context().route(`${API}/auth/v1/user`, (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session(uid).user) }) : r.continue()));
};
/** The sheet's email path for an existing account: address and password, then Sign in. */
const passwordSignIn = async (p, email) => {
  await p.getByRole("button", { name: /with email/i }).click();
  await p.getByRole("textbox", { name: "Email address" }).fill(email);
  await p.getByLabel("Password", { exact: true }).fill("test-password-1");
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
};
/** Google and Auth's callback played here: authorize answers with the callback's redirect, after giving the context
 *  `uid`'s session cookie, as the real callback would. */
const googleSignsIn = async (p, uid) => {
  await p.context().route(`${API}/auth/v1/authorize**`, async (route) => {
    const to = new URL(route.request().url()).searchParams.get("redirect_to");
    const back = new URL(new URL(to).searchParams.get("next"), APP);
    back.searchParams.set("signin", "google");
    await p.context().addCookies([sessionCookie(uid)]);
    await route.fulfill({ status: 302, headers: { location: back.href } });
  });
};
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("stack-guest-draft") || "null"));
const until = async (f, ms = 10000) => {
  for (let t = 0; t < ms; t += 250) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};
/** Opens the first empty pick and types into it. */
const typePick = async (p, text) => {
  if (!(await p.getByRole("textbox", { name: "Item heading" }).count())) await p.getByText("Empty line — tap to write").first().click();
  await p.getByRole("textbox", { name: "Item heading" }).first().fill(text);
  await p.getByRole("button", { name: "Done", exact: true }).last().click();
};
/** Builds a Stack as a guest, from home's + (the same entry a visitor taps). */
const build = async (p, title, item) => {
  await p.goto(APP + "/", { waitUntil: "networkidle" });
  await p.getByRole("link", { name: "Create a stack" }).first().click();
  await p.waitForURL((u) => u.pathname === "/new");
  await p.getByLabel("Title").waitFor();
  await p.getByLabel("Title").fill(title);
  await typePick(p, item);
  await until(async () => (await stored(p))?.content?.title === title, 4000);
};
/** Finalize, then Publish (a category and "No" for the place question, as other suites do). */
const toFinalize = async (p) => {
  await p.getByRole("button", { name: "Finalize" }).click();
  await p.getByText("2/2 · Finalize").waitFor();
};
const readyToPublish = async (p) => {
  const catTab = p.locator("[data-fz-tab=category]");
  await catTab.waitFor({ timeout: 5000 }).catch(() => {});
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await p.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await p.keyboard.press("Escape");
  }
  const city = p.getByLabel("City");
  if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await p.getByRole("radio", { name: "No" }).click();
};
const publishTap = (p) => p.getByRole("button", { name: "Publish", exact: true }).click();

try {
  // 1. Create opens the editor directly, signed out; the work is kept on this device only (no server writes), and a
  //    refresh or a later visit reopens it.
  const g = await open(null);
  await build(g, "Guest tacos", "Taquería Uno");
  check("1a. Signed out, + opens the editor (no sign-in sheet)", (await g.getByLabel("Title").isVisible()) && !(await g.getByRole("dialog").count()));
  const s1 = await stored(g);
  check("1b. The draft is kept on this device as it's typed", s1?.content?.title === "Guest tacos" && JSON.stringify(s1.content).includes("Taquería Uno"), JSON.stringify(s1));
  await g.getByRole("button", { name: "Save draft" }).click();
  check("1c. Save draft says Saved on this device (no sign-in)", (await g.getByRole("button", { name: "Saved on this device" }).isVisible()) && !(await g.getByRole("dialog").count()));
  await g.reload({ waitUntil: "networkidle" });
  await g.getByLabel("Title").waitFor();
  check("1d. A refresh reopens it", (await g.getByLabel("Title").inputValue()) === "Guest tacos" && (await g.getByText("Taquería Uno").isVisible()));
  await g.goto(APP + "/explore", { waitUntil: "networkidle" });
  await g.goto(APP + "/new", { waitUntil: "networkidle" });
  await until(async () => (await g.getByLabel("Title").inputValue()) === "Guest tacos", 4000);
  check("1e. Create reopens the same draft later", (await g.getByLabel("Title").inputValue()) === "Guest tacos");
  check("1f. Nothing was written to the server", g.writes.length === 0, g.writes.join(", "));
  const guestId = (await stored(g)).id;

  // 2. Exit: Keep on this device keeps it; Discard (after the sheet) starts fresh.
  await g
    .getByRole("button", { name: /Exit|Close/ })
    .first()
    .click();
  await g.getByRole("dialog", { name: "Keep this draft?" }).waitFor();
  await g.getByRole("button", { name: "Keep on this device" }).click();
  await g.waitForURL((u) => u.pathname === "/explore");
  check("2a. Exit → Keep on this device: back to Explore (the page before), still kept", (await stored(g))?.id === guestId);
  await g.goto(APP + "/new", { waitUntil: "networkidle" });
  await until(async () => (await g.getByLabel("Title").inputValue()) === "Guest tacos", 4000);
  await g
    .getByRole("button", { name: /Exit|Close/ })
    .first()
    .click();
  await g.getByRole("button", { name: "Discard draft" }).click();
  await g.waitForURL((u) => u.pathname === "/explore");
  check("2b. Exit → Discard draft: removed from this device", (await stored(g)) === null);
  await g.goto(APP + "/new", { waitUntil: "networkidle" });
  await g.waitForTimeout(500);
  check("2c. Create then starts blank", (await g.getByLabel("Title").inputValue()) === "");
  // Opened from a page, leaving returns there.
  await g.goto(APP + "/explore", { waitUntil: "networkidle" });
  await g.getByRole("link", { name: /Create a stack/i }).filter({ visible: true }).first().click();
  await g.getByLabel("Title").fill("Changed my mind");
  await g.waitForTimeout(800);
  await g.getByRole("button", { name: /Exit|Close/ }).first().click();
  await g.getByRole("button", { name: "Discard draft" }).click();
  await g.waitForURL((u) => !/^\/(new|drafts)/.test(u.pathname), { timeout: 10000 }).catch(() => {});
  check("2d. Opened from Explore, Exit → Discard draft returns to Explore", new URL(g.url()).pathname === "/explore" && (await stored(g)) === null, g.url());
  await g.context().close();

  // 3. Storage off or full: the editor says Not saved on this device, and leaving asks first.
  const full = await open(null, () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "stack-guest-draft") throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await full.goto(APP + "/new", { waitUntil: "networkidle" });
  await full.getByLabel("Title").fill("Nowhere to go");
  const notSaved = full.locator("header span").getByText("Not saved on this device", { exact: true }).first();
  await notSaved.waitFor({ timeout: 4000 }).catch(() => {});
  check("3a. Storage full: Not saved on this device", await notSaved.isVisible());
  let asked = false;
  full.on("dialog", (d) => ((asked = d.type() === "beforeunload"), d.dismiss()));
  await full.reload({ timeout: 3000 }).catch(() => {});
  check("3b. Storage full: leaving the page asks first", asked);
  await full.context().close();

  // 3c. Storage full, then Publish (where Google would leave the page and lose the work): no sign-in is offered; the
  //     editor stays with its work and says why. Earlier work kept on this device isn't touched either.
  const fp = await open(null);
  await build(fp, "Older kept copy", "Old pick");
  const older = await stored(fp);
  await fp.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "stack-guest-draft") throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await fp.getByLabel("Title").fill("Newer, not kept");
  await toFinalize(fp);
  await readyToPublish(fp);
  let wentToGoogle = false;
  await fp.context().route(`${API}/auth/v1/authorize**`, (r) => ((wentToGoogle = true), r.abort()));
  await publishTap(fp);
  const why = fp.getByText(/Couldn't save this Stack on this device/);
  await why.waitFor({ timeout: 4000 }).catch(() => {});
  const google = await fp.getByRole("button", { name: /Continue with Google/ }).count();
  check("3c. Storage full → Publish: says why, no sign-in sheet (so no Google redirect)", (await why.isVisible()) && google === 0 && !wentToGoogle, `google buttons ${google}`);
  check("3d. The editor keeps the newer work on screen; the older device copy is unchanged", (await fp.getByText("2/2 · Finalize").isVisible()) && JSON.stringify(await stored(fp)) === JSON.stringify(older));
  await fp.context().close();

  // 4. Publish asks to sign in; email and password as an existing account: the draft moves in once (same id, Ana's own draft
  //    untouched), back on Finalize, nothing published until Publish is tapped again.
  const e = await open(null);
  await build(e, "Email tacos", "Taquería Dos");
  const eId = (await stored(e)).id;
  await toFinalize(e);
  await readyToPublish(e);
  await publishTap(e);
  await e
    .getByText("Create an account or sign in to publish your stack.")
    .waitFor({ timeout: 5000 })
    .catch(() => {});
  check("4a. Publish asks: Create an account or sign in to publish your stack.", await e.getByText("Create an account or sign in to publish your stack.").isVisible());
  check("4b. Nothing written before signing in", e.writes.length === 0, e.writes.join(", "));
  await codeSignsIn(e, ana);
  await passwordSignIn(e, "ana@stack.test");
  await until(() => sql(`select count(*) from public.drafts where id = '${eId}' and owner_id = '${ana}'`) === "1");
  await until(async () => (await stored(e)) === null, 5000);
  await e.waitForTimeout(1000);
  check("4c. The draft is in Ana's account, under its id", sql(`select content->>'title' || '|' || step from public.drafts where id = '${eId}' and owner_id = '${ana}'`) === "Email tacos|review");
  check("4d. Ana's own draft is untouched; she has 2 drafts", sql(`select content::text || updated_at from public.drafts where id = '${OWN}'`) === ownBefore && draftsOf(ana) === "2", draftsOf(ana));
  check("4e. The device copy is gone once it's saved", (await stored(e)) === null);
  check("4f. Back on Finalize, not published", (await e.getByText("2/2 · Finalize").isVisible()) && stacksOf(ana) === "0", stacksOf(ana));
  await until(async () => new URL(e.url()).pathname === `/drafts/${eId}`, 3000);
  check("4g. The address is the draft's", new URL(e.url()).pathname === `/drafts/${eId}`, e.url());
  check(
    "4h. It says to tap Publish",
    await e
      .getByText("Saved to your account. Tap Publish when you're ready.")
      .isVisible()
      .catch(() => false),
  );
  await e.reload({ waitUntil: "networkidle" });
  await e
    .getByText("2/2 · Finalize")
    .waitFor({ timeout: 8000 })
    .catch(() => {});
  check("4h2. A refresh reopens it on Finalize", (await e.getByText("2/2 · Finalize").isVisible()) && draftsOf(ana) === "2");
  // Back from Finalize is Build, as in any draft (one guard entry, not two).
  await e.goBack();
  await e.getByLabel("Title").waitFor({ timeout: 8000 }).catch(() => {});
  check("4h3. Back from Finalize then goes to Build, on the draft's address", (await e.getByLabel("Title").isVisible()) && new URL(e.url()).pathname === `/drafts/${eId}`, e.url());
  await toFinalize(e);
  await publishTap(e);
  await e
    .getByText("Your Stack is live")
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  check(
    "4i. The second Publish tap publishes it, once",
    (await e.getByText("Your Stack is live").isVisible()) && stacksOf(ana) === "1" && sql(`select count(*) from public.stacks where id = '${eId}' and status = 'published'`) === "1",
  );
  check("4j. Its draft is gone; Ana's own stays", draftsOf(ana) === "1" && sql(`select count(*) from public.drafts where id = '${OWN}'`) === "1");
  await e.context().close();

  // 5. Google: the page leaves for Google and comes back to /new; the draft moves in exactly once, Finalize waits.
  const go = await open(null);
  await build(go, "Google tacos", "Taquería Tres");
  const gId = (await stored(go)).id;
  await toFinalize(go);
  await readyToPublish(go);
  await googleSignsIn(go, ben);
  await publishTap(go);
  await go.getByRole("button", { name: /Continue with Google/ }).click();
  await go.waitForURL((u) => u.pathname === `/drafts/${gId}`, { timeout: 15000 }).catch(() => {});
  await go.waitForLoadState("networkidle");
  await go.waitForTimeout(1000);
  check("5a. Back from Google: on the draft's Finalize", new URL(go.url()).pathname === `/drafts/${gId}` && (await go.getByText("2/2 · Finalize").isVisible()), go.url());
  check(
    "5b. One draft in Ben's account, under its id; nothing published",
    draftsOf(ben) === "1" && sql(`select count(*) from public.drafts where id = '${gId}'`) === "1" && stacksOf(ben) === "0",
    `${draftsOf(ben)} ${stacksOf(ben)}`,
  );
  check("5c. Device copy gone", (await stored(go)) === null);
  await go.reload({ waitUntil: "networkidle" });
  await go.goto(APP + "/new", { waitUntil: "networkidle" });
  await go.waitForTimeout(800);
  check("5d. Reloads and Create again don't make a second draft", draftsOf(ben) === "1" && (await go.getByLabel("Title").inputValue()) === "", draftsOf(ben));
  await go.goto(APP + `/drafts/${gId}`, { waitUntil: "networkidle" });
  await go.getByText("2/2 · Finalize").waitFor();
  await publishTap(go);
  await go
    .getByText("Your Stack is live")
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  check("5e. Publish then publishes it", stacksOf(ben) === "1" && draftsOf(ben) === "0");
  await go.context().close();

  // 6. A new account (Create account: email code, a password, then Make it yours): the same.
  const nu = await open(null);
  await build(nu, "New here tacos", "Taquería Cuatro");
  const nId = (await stored(nu)).id;
  await toFinalize(nu);
  await readyToPublish(nu);
  await publishTap(nu);
  await codeSignsIn(nu, neu);
  await nu.getByRole("button", { name: /with email/i }).click();
  await nu.getByRole("button", { name: "Create account", exact: true }).click();
  await nu.getByRole("textbox", { name: "Email address" }).fill("neu@stack.test");
  await nu.getByRole("button", { name: "Send code" }).click();
  await nu.getByRole("textbox", { name: "6-digit code" }).fill("123456");
  await nu.getByLabel("New password", { exact: true }).fill("test-password-1");
  await nu.getByRole("button", { name: "Continue", exact: true }).click();
  await nu.getByRole("heading", { name: "Make it yours" }).waitFor();
  await nu.getByLabel("Display name").fill("Neu Guest");
  await nu.getByLabel("Username").fill(`guestneu${Date.now().toString(36)}`.slice(0, 30));
  await nu.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await nu.getByRole("button", { name: "Create account", exact: true }).click();
  await until(() => sql(`select count(*) from public.drafts where id = '${nId}' and owner_id = '${neu}'`) === "1");
  await nu.waitForTimeout(800);
  check("6a. New account: the draft moves in, Finalize waits", draftsOf(neu) === "1" && stacksOf(neu) === "0" && (await nu.getByText("2/2 · Finalize").isVisible()), draftsOf(neu));
  await nu.context().close();

  // 7. A failed transfer keeps the device copy and offers Retry; Retry saves it once.
  const f = await open(null);
  await build(f, "Retry tacos", "Taquería Cinco");
  const fId = (await stored(f)).id;
  await toFinalize(f);
  await readyToPublish(f);
  await publishTap(f);
  await codeSignsIn(f, cyd);
  await f.route("**/rest/v1/drafts*", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : r.continue()), { times: 1 });
  await passwordSignIn(f, "cyd@stack.test");
  const retry = f.getByRole("button", { name: "Not saved · Retry" });
  await retry.waitFor({ timeout: 8000 }).catch(() => {});
  check("7a. A failed transfer shows Not saved · Retry", await retry.isVisible());
  check("7b. The device copy is kept; nothing in the account", (await stored(f))?.id === fId && draftsOf(cyd) === "0", draftsOf(cyd));
  await retry.click();
  await until(() => draftsOf(cyd) === "1");
  await f.waitForTimeout(800);
  check("7c. Retry saves it once; device copy gone; not published", draftsOf(cyd) === "1" && (await stored(f)) === null && stacksOf(cyd) === "0", draftsOf(cyd));
  await f.context().close();

  // 8. Signed in with a guest draft left on this device (signed in some other way): Create moves it to Drafts.
  const left = await open(null);
  await build(left, "Left behind", "Taquería Seis");
  const lId = (await stored(left)).id;
  await left.context().addCookies([sessionCookie(dee)]);
  await left.goto(APP + "/new", { waitUntil: "networkidle" });
  await until(() => draftsOf(dee) === "1");
  await left.waitForTimeout(800);
  check("8a. Signed-in Create with a guest draft here: moved to Drafts, once", sql(`select count(*) from public.drafts where id = '${lId}' and owner_id = '${dee}'`) === "1" && draftsOf(dee) === "1");
  check(
    "8b. It says so, and it's open (on Build)",
    (await left
      .getByText("Your draft from before you signed in is now in your Drafts.")
      .isVisible()
      .catch(() => false)) && (await left.getByLabel("Title").inputValue()) === "Left behind",
  );
  await left.goto(APP + "/new", { waitUntil: "networkidle" });
  await left.waitForTimeout(800);
  check("8c. Create after that starts blank", (await left.getByLabel("Title").inputValue()) === "" && draftsOf(dee) === "1");
  await left.context().close();

  // 9. Signed in as before: a new Stack autosaves to the account as it always has (no device copy).
  const si = await open(dee);
  await si.goto(APP + "/new", { waitUntil: "networkidle" });
  await si.getByLabel("Title").fill("Signed-in autosave");
  await until(() => sql(`select count(*) from public.drafts where owner_id = '${dee}' and content->>'title' = 'Signed-in autosave'`) === "1");
  check("9a. Signed in: autosaves to the account", sql(`select count(*) from public.drafts where owner_id = '${dee}' and content->>'title' = 'Signed-in autosave'`) === "1");
  check("9b. Signed in: nothing kept on the device", (await stored(si)) === null);
  await si.context().close();
} catch (e) {
  problems.push(`stopped: ${String(e.message).split("\n")[0]}`);
  console.error(e);
}
await browser.close();
cleanup();
if (errors.length) problems.push(...errors.map((e) => `page error: ${e}`));
if (problems.length) {
  console.log(`\nFAILED: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nOK: every guest create check passed");
