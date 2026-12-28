// Google sign-in asks for the Tundra password too (Javonie, Dec 19; lib/googleStep.ts). Runs only against the
// disposable test environment (web/e2e/README.md) with the stand-in Google (e2e/fake-google.mjs), after the same
// read-only target checks as sign-in.e2e.mjs.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/google-password.e2e.mjs
//
// GP-1  an account with a password: after Google the sheet asks for it; no session until it's right; wrong refused
// GP-2  an account made with Google: chooses a password (8+), then the profile; the password is saved
// GP-3  that account, signing in again with Google: now asked for the password it chose
// GP-4  Not now at the password step drops the step on the server; a tampered step cookie is refused
// GP-5  before the viewer_has_password migration, a Google-only account is asked for a password (fails closed)
// GP-6  Connect Google in Settings (already signed in) is unchanged: no password step
// GP-7  signed out, a Google return posing as Connect Google (?mode=link) gets no session (can't skip the password)
// GP-8  signed in, a Connect Google return for a different account is refused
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
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
for (const u of [APP, API, MAIL]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (
  !(await fetch(`${MAIL}/api/v1/info`)
    .then((r) => r.ok)
    .catch(() => false))
)
  refuse("MAILPIT_URL isn't a Mailpit inbox");
const hasFn = sql("select to_regprocedure('public.viewer_has_password()') is not null") === "t";
if (!hasFn) refuse("the viewer_has_password migration isn't applied");

const RUN = Date.now().toString(36).slice(-6);
const PASSWORD = "test-password-1";
const created = [];
const track = (e) => (created.push(e), e);
const cleanup = () => {
  if (created.length) psql(`delete from auth.users where email in (${created.map((e) => `'${e}'`).join(",")})`, false);
  console.log(`cleaned up ${created.length} accounts created by this run`);
};
const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

/** Plays Google's consent screen for the next Continue with Google (as in sign-in.e2e.mjs). */
async function playGoogle(page, googleEmail, { forceLink = false } = {}) {
  const answer = (google) => {
    const back = new URL(google.searchParams.get("redirect_uri"));
    back.searchParams.set("state", google.searchParams.get("state"));
    back.searchParams.set("code", Buffer.from(JSON.stringify({ email: googleEmail, sub: `google-${googleEmail}` })).toString("base64url"));
    return back.toString();
  };
  // Connect Google (linking while signed in) gets Google's address from Auth and goes there directly.
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ status: 302, headers: { location: answer(new URL(route.request().url())) } }), { times: 1 });
  await page.route(
    "**/auth/v1/authorize?*",
    async (route) => {
      // forceLink: the sign-in claims to be Connect Google (?mode=link on its return address), as anyone could.
      const url = new URL(route.request().url());
      if (forceLink) {
        const to = new URL(url.searchParams.get("redirect_to"));
        to.searchParams.set("mode", "link");
        url.searchParams.set("redirect_to", to.toString());
      }
      const res = await route.fetch({ url: url.toString(), maxRedirects: 0 });
      const google = new URL(res.headers()["location"]);
      if (google.hostname !== "accounts.google.com") throw new Error(`Auth sent the browser to ${google.hostname}`);
      await route.fulfill({ status: 302, headers: { location: answer(google) } });
    },
    { times: 1 },
  );
}
const sessionCookies = async (ctx) => (await ctx.cookies()).filter((c) => c.name.startsWith("sb-") && !c.name.endsWith("-code-verifier")).map((c) => c.name);
const stepCookie = async (ctx) => (await ctx.cookies()).find((c) => c.name === "tundra-google-step");
async function google(page, email) {
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await playGoogle(page, email);
  await page.getByRole("button", { name: "Continue with Google" }).click();
}
const submit = async (page, label, value) => {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
};
const signedInAs = async (page, handle) =>
  page
    .getByText(`@${handle}`)
    .first()
    .waitFor({ timeout: 15000 })
    .then(
      () => true,
      () => false,
    );
async function logout(page) {
  await page.goto(APP + "/settings");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.waitForURL(APP + "/");
}

// Accounts with a password, made directly (as the email path would), each with a profile.
function makePasswordAccount(email, handle) {
  psql(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token, phone_change, phone_change_token)
   values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${email}', crypt('${PASSWORD}', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '')`,
    false,
  );
  const uid = sql(`select id from auth.users where email = '${email}'`);
  psql(
    `insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at) values (gen_random_uuid(), '${uid}', '${uid}', json_build_object('sub', '${uid}', 'email', '${email}'), 'email', now(), now())`,
    false,
  );
  psql(`insert into public.profiles (id, handle, name) values ('${uid}', '${handle}', 'Password Person')`, false);
  return uid;
}
const pwEmail = track(`gp.${RUN}.pw@gmail.com`);
const pwHandle = `gp${RUN}pw`;
const pwUid = makePasswordAccount(pwEmail, pwHandle);
const linkEmail = track(`gp.${RUN}.link@gmail.com`);
const linkHandle = `gp${RUN}link`;
const linkUid = makePasswordAccount(linkEmail, linkHandle);

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
try {
  // GP-1
  {
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    await google(page, pwEmail);
    await page.getByRole("heading", { name: "Enter your Tundra password" }).waitFor({ timeout: 15000 });
    check("GP-1a. Back from Google: Enter your Tundra password, naming the Google address", await page.getByText(`✓ Google: ${pwEmail}`).isVisible());
    check(
      "GP-1b. No session yet (no Supabase session cookie), only the sealed, httpOnly step cookie",
      (await sessionCookies(ctx)).length === 0 && (await stepCookie(ctx))?.httpOnly === true,
      (await sessionCookies(ctx)).join(","),
    );
    check("GP-1c. The Google session was ended at once (none left on the server)", sql(`select count(*) from auth.sessions where user_id = '${pwUid}'`) === "0");
    await page.waitForTimeout(600);
    await page.screenshot({ path: "/tmp/gp-1-password.png" });
    await submit(page, "Password", "wrong-password-9");
    await page
      .getByText("That password isn’t right")
      .waitFor({ timeout: 10000 })
      .catch(() => {});
    check("GP-1d. A wrong password is refused, still signed out", (await page.getByText("That password isn’t right. Try again, or tap Forgot password.").isVisible()) && (await sessionCookies(ctx)).length === 0);
    await submit(page, "Password", PASSWORD);
    check("GP-1e. The right password signs in to that account", await signedInAs(page, pwHandle));
    check("GP-1f. Signed in: session cookie set, step cookie gone", (await sessionCookies(ctx)).length > 0 && !(await stepCookie(ctx)));
    check("GP-1g. Google was added to the account", sql(`select string_agg(provider, ',' order by provider) from auth.identities where user_id = '${pwUid}'`) === "email,google");
    await ctx.close();
  }

  // GP-2 and GP-3
  const newEmail = track(`gp.${RUN}.new@gmail.com`);
  const newHandle = `gp${RUN}new`;
  {
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    await google(page, newEmail);
    await page.getByRole("heading", { name: "Create a Tundra password" }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: "/tmp/gp-2-new.png" });
    check("GP-2a. A new Google account: Create a Tundra password, no session cookie", (await sessionCookies(ctx)).length === 0);
    await page.getByLabel("New password", { exact: true }).fill("short");
    await page.getByLabel("New password", { exact: true }).press("Enter"); // Continue is marked off below 8, Return still tries
    check(
      "GP-2b. Under 8 characters is refused",
      (await page
        .locator("#auth-password-error")
        .innerText()
        .catch(() => "")) === "Use at least 8 characters.",
    );
    await submit(page, "New password", PASSWORD);
    await page.getByRole("heading", { name: "Make it yours" }).waitFor({ timeout: 15000 });
    check("GP-2c. Then the profile step; the password is saved", sql(`select coalesce(encrypted_password,'') <> '' from auth.users where email = '${newEmail}'`) === "t");
    await page.getByLabel("Display name").fill("New Google");
    await page.getByLabel("Username").fill(newHandle);
    await page.getByText("✓ Available").waitFor();
    await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    check("GP-2d. Account created and signed in", (await sessionCookies(ctx)).length > 0 && sql(`select count(*) from public.profiles where handle = '${newHandle}'`) === "1");
    await logout(page);
    await google(page, newEmail);
    await page
      .getByRole("heading", { name: "Enter your Tundra password" })
      .waitFor({ timeout: 15000 })
      .catch(() => {});
    check("GP-3a. Next Google sign-in asks for the password it chose", await page.getByRole("heading", { name: "Enter your Tundra password" }).isVisible());
    await submit(page, "Password", PASSWORD);
    check("GP-3b. And signs in with it", await signedInAs(page, newHandle));
    await ctx.close();
  }

  // GP-4
  {
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    await google(page, pwEmail);
    await page.getByRole("heading", { name: "Enter your Tundra password" }).waitFor({ timeout: 15000 });
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    const after = await page.request.get(APP + "/auth/google/step");
    check("GP-4a. Closing the sheet drops the step on the server", after.status() === 410 && !(await stepCookie(ctx)), String(after.status()));
    await google(page, pwEmail);
    await page.getByRole("heading", { name: "Enter your Tundra password" }).waitFor({ timeout: 15000 });
    const c = await stepCookie(ctx);
    await ctx.addCookies([{ ...c, value: c.value.slice(0, -4) + (c.value.endsWith("AAAA") ? "BBBB" : "AAAA") }]);
    const tampered = await page.request.post(APP + "/auth/google/finish", { data: { password: PASSWORD } });
    check("GP-4b. A tampered step cookie is refused", tampered.status() === 410, String(tampered.status()));
    await ctx.close();
  }

  // GP-5 (fails closed): without viewer_has_password, a Google-only account is asked for a password, not to choose one.
  {
    const onlyEmail = track(`gp.${RUN}.only@gmail.com`);
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    const def = sql("select pg_get_functiondef('public.viewer_has_password()'::regprocedure)");
    psql("drop function public.viewer_has_password(); notify pgrst, 'reload schema';", false);
    await new Promise((r) => setTimeout(r, 1000));
    try {
      await google(page, onlyEmail);
      await page.getByRole("heading", { name: /Tundra password/ }).waitFor({ timeout: 15000 });
      check("GP-5. Without the migration: Enter your Tundra password (never Create)", await page.getByRole("heading", { name: "Enter your Tundra password" }).isVisible());
    } finally {
      psql(def, false);
      psql("revoke all on function public.viewer_has_password() from public, anon; grant execute on function public.viewer_has_password() to authenticated; notify pgrst, 'reload schema';", false);
      await ctx.close();
    }
  }

  // GP-6: Connect Google in Settings (already signed in) still connects straight away, with no password step.
  {
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    await page.goto(APP + "/profile");
    await page.getByRole("button", { name: "Sign in / Create account" }).click();
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.getByLabel("Email address").fill(linkEmail);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.goto(APP + "/settings/account");
    await playGoogle(page, linkEmail);
    await page.getByRole("button", { name: "Connect" }).click();
    await page
      .getByText("Connected", { exact: true })
      .waitFor({ timeout: 15000 })
      .catch(() => {});
    check(
      "GP-6. Connect Google while signed in: connected, still signed in, no password step",
      (await page.getByText("Connected", { exact: true }).isVisible()) &&
        sql(`select string_agg(provider, ',' order by provider) from auth.identities where user_id = '${linkUid}'`) === "email,google" &&
        (await sessionCookies(ctx)).length > 0 &&
        !(await stepCookie(ctx)),
    );
    await ctx.close();
  }

  // GP-7: signed out, a Google sign-in whose return address claims ?mode=link (Connect Google) doesn't skip the password.
  {
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    const before = sql(`select count(*) from auth.sessions where user_id = '${pwUid}'`);
    await page.goto(APP + "/profile");
    await page.getByRole("button", { name: "Sign in / Create account" }).click();
    await playGoogle(page, pwEmail, { forceLink: true });
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await page.waitForURL((u) => u.origin === APP && !u.pathname.startsWith("/auth/"), { timeout: 15000 });
    await page.waitForTimeout(800);
    const back = page.url();
    check(
      "GP-7. Signed out, a sign-in posing as Connect Google is refused: no session cookie, not signed in, no session left on the server",
      (await sessionCookies(ctx)).length === 0 &&
        !(await page
          .getByText(`@${pwHandle}`)
          .first()
          .isVisible()
          .catch(() => false)) &&
        sql(`select count(*) from auth.sessions where user_id = '${pwUid}'`) === before,
      `${back} cookies=${(await sessionCookies(ctx)).join(",")}`,
    );
    await ctx.close();
  }

  // GP-8: signed in as one account, a Connect Google return for a different account is refused; still the first.
  {
    // A: the link account, signed in with email and password.
    const ctxA = await browser.newContext(phone);
    const a = await ctxA.newPage();
    await a.goto(APP + "/profile");
    await a.getByRole("button", { name: "Sign in / Create account" }).click();
    await a.getByRole("button", { name: "Continue with email" }).click();
    await a.getByLabel("Email address").fill(linkEmail);
    await a.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await a.getByRole("button", { name: "Sign in", exact: true }).click();
    await a.getByRole("dialog").waitFor({ state: "detached" });
    // A second tab starts a Google sign-in (for pwEmail's Google account) posing as Connect Google, and A's session
    // cookies are put in its browser just before it leaves for Google: the callback sees A signed in.
    const ctx = await browser.newContext(phone);
    const page = await ctx.newPage();
    await page.goto(APP + "/profile");
    await page.getByRole("button", { name: "Sign in / Create account" }).click();
    await playGoogle(page, pwEmail, { forceLink: true });
    await ctx.addCookies((await ctxA.cookies()).filter((c) => c.name.startsWith("sb-") && !c.name.endsWith("-code-verifier")));
    const before = sql(`select count(*) from auth.sessions where user_id = '${pwUid}'`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await page.waitForURL((u) => u.origin === APP && !u.pathname.startsWith("/auth/"), { timeout: 15000 });
    await page.waitForTimeout(800);
    check(
      "GP-8. Signed in as one account, a Connect Google return for another account is refused: no session for the other, reported as failed",
      new URL(page.url()).searchParams.get("google") === "failed" && sql(`select count(*) from auth.sessions where user_id = '${pwUid}'`) === before,
      page.url(),
    );
    await page.goto(APP + "/profile");
    check("GP-8b. And the browser is still signed in as the first account", await signedInAs(page, linkHandle));
    await ctx.close();
    await ctxA.close();
  }
} catch (e) {
  console.error(e);
  results.push(false);
} finally {
  await browser.close();
  psql(`delete from public.profiles where id in ('${pwUid}', '${linkUid}')`, false);
  cleanup();
}
const failed = results.filter((r) => !r).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
