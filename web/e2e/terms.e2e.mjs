// Terms of Service and Privacy Policy (Dec 28): /terms and /privacy open for anyone; creating an account needs the
// unchecked "I agree to Tundra's Terms of Service" box, and the database records the version and the time; a returning
// account signs in without it; a guest who reaches sign-up from Publish can read either policy inside the sheet and
// come back to the same place with the same draft. Same test environment and cookie sign-in as guest-create.e2e.mjs;
// it writes only the people it creates (terms.<who>@stack.test) and their drafts and Stacks, and removes them at the end.
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN [SHOTS=dir] node web/e2e/terms.e2e.mjs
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
wipe(sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^terms\\.[a-z0-9]+@stack\\.test$'`));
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
  const email = `terms.${tag}@stack.test`;
  const { id } = await auth("/admin/users", { email, password: PASSWORD, email_confirm: true });
  created.push(id);
  if (profile) write(`insert into public.profiles (id, handle, name) values ('${id}', 'terms${tag}', '${name}') on conflict (id) do update set handle = excluded.handle, name = excluded.name`);
  sessions.set(id, await auth("/token?grant_type=password", { email, password: PASSWORD }));
  return id;
};
const old = await person("old", "Old Timer"); // made before the Terms: a profile and no record
const neu = await person("neu", "", false); // new accounts: no profile yet ("Make it yours")
const goo = await person("goo", "", false);
const api = await person("api", "", false);
const recordOf = (u) => sql(`select coalesce(string_agg(version || '|' || (accepted_at is not null), ','), '') from private.terms_acceptances where user_id = '${u}'`);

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

const SHOTS = process.env.SHOTS;
const shot = async (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const agree = (p) => p.getByRole("checkbox", { name: /I agree to Tundra/ });
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" };

/** Creating an account from the sheet's start: email, Create account, a code, a password, then "Make it yours". */
const toMakeItYours = async (p, email) => {
  await p.getByRole("button", { name: /with email/i }).click();
  await p.getByRole("button", { name: "Create account", exact: true }).click();
  await p.getByRole("textbox", { name: "Email address" }).fill(email);
  await p.getByRole("button", { name: "Send code" }).click();
  await p.getByRole("textbox", { name: "6-digit code" }).fill("123456");
  await p.getByLabel("New password", { exact: true }).fill("test-password-1");
  await p.getByRole("button", { name: "Continue", exact: true }).click();
  await p.getByRole("heading", { name: "Make it yours" }).waitFor();
};

try {
  // 1. Signed out, both pages open on a phone and on desktop, with no sign-in prompt, and link to each other.
  for (const [label, ctxOpts] of [["phone", phone], ["desktop", desktop]]) {
    const c = await browser.newContext(ctxOpts);
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
    for (const [path, title, other] of [["/terms", "Tundra Terms of Service", "Read the Privacy Policy"], ["/privacy", "Tundra Privacy Policy", "Read the Terms of Service"]]) {
      const r = await p.goto(APP + path, { waitUntil: "networkidle" });
      const text = await p.locator("main").innerText();
      check(
        `1. ${label} ${path}: opens signed out with its title and contact address, no sign-in sheet`,
        r.status() === 200 && (await p.getByRole("heading", { name: title }).isVisible()) && text.includes("jay@tundra-app.com") && !(await p.getByRole("dialog").count()),
        `${r.status()} ${text.slice(0, 120)}`,
      );
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      check(`1. ${label} ${path}: nothing wider than the screen`, !wide);
      check(`1. ${label} ${path}: links to the other policy`, await p.getByRole("link", { name: other }).isVisible());
      await shot(p, `${label}-${path.slice(1)}`);
    }
    await c.close();
  }

  // 2. Settings › Terms and privacy policy (signed out too) shows the same text, with the Terms / Privacy switch.
  const st = await open(null);
  await st.goto(APP + "/settings/terms", { waitUntil: "networkidle" });
  const termsShown = await st.getByRole("heading", { name: "Tundra Terms of Service" }).isVisible();
  await st.getByRole("tab", { name: "Privacy" }).click();
  check("2. Settings › Terms and privacy: real Terms, then Privacy, no placeholder", termsShown && (await st.getByRole("heading", { name: "Tundra Privacy Policy" }).isVisible()) && !(await st.getByText(/lawyer/).count()));
  await shot(st, "settings-terms-phone");
  await st.context().close();

  // 3. A guest builds a Stack, taps Publish, and creates an account. The box starts unchecked and is required; both
  //    policies open inside the sheet and Back returns to the same step with everything kept; then the agreement is
  //    recorded and the same draft publishes.
  const g = await open(null);
  await build(g, "Terms tacos", "Taquería Seis");
  const gId = (await stored(g)).id;
  await toFinalize(g);
  await readyToPublish(g);
  await publishTap(g);
  await g.getByText("Create an account or sign in to publish your stack.").waitFor({ timeout: 5000 });
  await codeSignsIn(g, neu);
  await toMakeItYours(g, "terms.neu@stack.test");
  const handle = `termsneu${Date.now().toString(36)}`.slice(0, 30);
  await g.getByLabel("Display name").fill("Neu Terms");
  await g.getByLabel("Username").fill(handle);
  await g.getByText("✓ Available").waitFor();
  check("3a. The Terms box starts unchecked", !(await agree(g).isChecked()));
  check(
    "3b. Terms of Service is a visible link, with Read our Privacy Policy nearby",
    (await g.getByRole("link", { name: "Terms of Service" }).isVisible()) && (await g.getByRole("link", { name: "Read our Privacy Policy" }).isVisible()),
  );
  check("3c. Create account waits for the box", (await g.getByRole("button", { name: "Create account", exact: true }).getAttribute("aria-disabled")) === "true");
  await shot(g, "signup-unchecked");
  // aria-disabled only: the button still takes a tap, and then says why.
  await g.getByRole("button", { name: "Create account", exact: true }).click({ force: true });
  await g.waitForTimeout(600);
  check(
    "3d. Tapping it anyway says to check the box, and makes no profile",
    (await g.getByText("Check the box to agree to the Terms of Service.").isVisible()) && sql(`select count(*) from public.profiles where id = '${neu}'`) === "0",
  );
  const where = g.url();
  await g.getByRole("link", { name: "Terms of Service" }).click();
  await g.getByRole("dialog").getByRole("heading", { name: "Tundra Terms of Service" }).waitFor({ timeout: 5000 });
  check("3e. Terms open inside the sheet: same page underneath, same draft on the device", g.url() === where && (await stored(g))?.id === gId, g.url());
  await shot(g, "signup-reading-terms");
  await g.getByRole("button", { name: "Back to your account" }).click();
  await g.getByRole("heading", { name: "Make it yours" }).waitFor();
  check(
    "3f. Back: still on Make it yours, name and username kept",
    (await g.getByLabel("Display name").inputValue()) === "Neu Terms" && (await g.getByLabel("Username").inputValue()) === handle,
  );
  await g.getByRole("link", { name: "Read our Privacy Policy" }).click();
  await g.getByRole("dialog").getByRole("heading", { name: "Tundra Privacy Policy" }).waitFor({ timeout: 5000 });
  await g.keyboard.press("Escape");
  await g.getByRole("heading", { name: "Make it yours" }).waitFor({ timeout: 3000 }).catch(() => {});
  check("3g. Privacy opens too; Escape comes back to the same step (the sheet stays open)", await g.getByRole("heading", { name: "Make it yours" }).isVisible());
  await agree(g).check();
  await g.getByRole("button", { name: "Create account", exact: true }).click();
  await until(() => sql(`select count(*) from public.drafts where id = '${gId}' and owner_id = '${neu}'`) === "1");
  await g.waitForTimeout(800);
  check("3h. The account is made and its agreement recorded (version and time)", sql(`select count(*) from public.profiles where id = '${neu}'`) === "1" && recordOf(neu) === "2026-12-beta-1|true", recordOf(neu));
  check("3i. The same draft moved into the account; back on Finalize", (await g.getByText("2/2 · Finalize").isVisible()) && new URL(g.url()).pathname === `/drafts/${gId}`, g.url());
  await publishTap(g);
  await g.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  check(
    "3j. Publish publishes that same draft",
    sql(`select count(*) from public.stacks where id = '${gId}' and author_id = '${neu}' and status = 'published' and title = 'Terms tacos'`) === "1",
  );
  await g.context().close();

  // 4. A returning account signs in with its password, with no agreement step, and nothing is recorded for it.
  const r = await open(null);
  await r.goto(APP + "/settings", { waitUntil: "networkidle" });
  await r.getByRole("button", { name: "Sign in / Create account" }).click();
  await r.getByRole("button", { name: /with email/i }).click();
  await r.getByRole("textbox", { name: "Email address" }).fill("terms.old@stack.test");
  await r.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await r.getByRole("button", { name: "Sign in", exact: true }).click();
  await r.getByRole("dialog").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  check("4a. Returning account: signed in straight away, never shown the Terms box", !(await r.getByRole("dialog").count()) && !(await agree(r).count()));
  check("4b. Nothing recorded for an account from before the Terms", recordOf(old) === "", recordOf(old));
  await r.context().close();

  // 5. Back from Google with a new account (no profile yet). Google and the sealed password step are played here (as in
  //    google-password.e2e.mjs, the step answers "new" and Finish hands over the session); the sheet itself is real:
  //    the Tundra password, then the same Make it yours step with the same required box.
  const gg = await open(null);
  await gg.context().route(`${API}/auth/v1/authorize**`, async (route) => {
    const to = new URL(route.request().url()).searchParams.get("redirect_to");
    const back = new URL(new URL(to).searchParams.get("next") || "/", APP);
    back.searchParams.set("signin", "google");
    await route.fulfill({ status: 302, headers: { location: back.href } });
  });
  await gg.context().route(`${APP}/auth/google/step`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ mode: "new", email: "terms.goo@stack.test" }) }));
  await gg.context().route(`${APP}/auth/google/finish`, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ access_token: session(goo).access_token, refresh_token: session(goo).refresh_token }) }),
  );
  await gg.goto(APP + "/settings", { waitUntil: "networkidle" });
  await gg.getByRole("button", { name: "Sign in / Create account" }).click();
  await gg.getByRole("button", { name: /Continue with Google/ }).click();
  await gg.getByRole("heading", { name: "Create a Tundra password" }).waitFor({ timeout: 15000 });
  await gg.getByLabel("New password", { exact: true }).fill("test-password-1");
  await gg.getByRole("button", { name: "Continue", exact: true }).click();
  await gg.getByRole("heading", { name: "Make it yours" }).waitFor({ timeout: 15000 }).catch(() => {});
  check("5a. A new Google account reaches Make it yours with the box unchecked", (await gg.getByRole("heading", { name: "Make it yours" }).isVisible()) && !(await agree(gg).isChecked()));
  await gg.getByLabel("Display name").fill("Goo Terms");
  await gg.getByLabel("Username").fill(`termsgoo${Date.now().toString(36)}`.slice(0, 30));
  await gg.getByText("✓ Available").waitFor({ timeout: 8000 }).catch(async () => console.log("hint:", await gg.locator("#auth-handle-hint").innerText()));
  await shot(gg, "google-make-it-yours");
  await agree(gg).check();
  await gg.getByRole("button", { name: "Create account", exact: true }).click();
  await until(() => recordOf(goo) !== "");
  check("5b. Its agreement is recorded", recordOf(goo) === "2026-12-beta-1|true", recordOf(goo));
  await gg.context().close();

  // 6. The server, not the sheet, enforces it: no version or a wrong one makes no profile; the old call is gone.
  const call = async (body) => {
    const tok = session(api).access_token;
    const res = await fetch(`${API}/rest/v1/rpc/create_profile`, { method: "POST", headers: { apikey: env("ANON_KEY"), authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const h = `termsapi${Date.now().toString(36)}`.slice(0, 30);
  const noVersion = await call({ p_name: "Api", p_handle: h });
  const wrong = await call({ p_name: "Api", p_handle: h, p_terms_version: "beta-0" });
  const nullV = await call({ p_name: "Api", p_handle: h, p_terms_version: null });
  check("6a. Straight to the API without agreeing: refused, no profile, nothing recorded",
    noVersion.status === 404 && wrong.status === 400 && wrong.body.hint === "terms" && nullV.body.hint === "terms" && sql(`select count(*) from public.profiles where id = '${api}'`) === "0" && recordOf(api) === "",
    JSON.stringify([noVersion, wrong, nullV]));
} catch (e) {
  problems.push(`crashed: ${e.message}`);
  console.log(e);
} finally {
  await browser.close();
  cleanup();
}
const errs = [...new Set(errors)];
if (errs.length) console.log("page errors:", errs);
console.log(problems.length || errs.length ? `\n${problems.length} failed` : "\nall terms checks passed");
process.exit(problems.length || errs.length ? 1 : 0);
