// Profile v2 P3b, EL-16: Edit links saves and closes normally under React Strict Mode, which runs each effect's setup,
// cleanup and setup again in development (so an unmount guard reset in a cleanup must be set again in the setup).
// Run it against the development server (`next dev`, where Strict Mode is on by default in the app router), not a
// production build, which runs effects once; it refuses a server that isn't in development mode.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the account it creates (strict.<run>.*@stack.test) and
// removes it at the end. The delayed-save case (EL-15) stays in profile-tabs.e2e.mjs.
//
//   APP_URL=<next dev URL> API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN EXISTING_EMAIL  node web/e2e/edit-links-strict.e2e.mjs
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

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = (r.messages || []).find((x) => new Date(x.Created).getTime() > after);
    if (m) return ((await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}

async function signUp(page, tag) {
  const email = `strict.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Strict ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`s${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
const uid = await signUp(page, "a");
await page.goto(APP + "/profile?tab=connect");
// Development only: the dev server serves its client code from /_next/static/chunks with a dev-only runtime marker.
const dev = await page.evaluate(() => [...document.scripts].some((s) => /react-refresh|_next\/static\/chunks\/.*(dev|hmr|webpack)/i.test(s.src)) || !!document.querySelector("nextjs-portal"));
if (!dev) {
  cleanup();
  refuse("APP_URL isn't a development server (Strict Mode runs effects twice only there)");
}
const sheet = () => page.getByRole("dialog", { name: "Edit links" });
await page.getByRole("button", { name: "Edit links" }).click();
await sheet().waitFor();
await sheet().getByLabel("X username").fill("strict_ok");
await sheet().getByLabel("Link address").fill("you.com");
await sheet().getByRole("button", { name: "＋ Add" }).click();
await sheet().getByRole("button", { name: "Save" }).click();
const closed = await sheet().waitFor({ state: "detached", timeout: 10000 }).then(() => true).catch(() => false);
const toast = await page.getByText("Links updated").isVisible().catch(() => false);
const at = new URL(page.url()).pathname + new URL(page.url()).search;
const saved = sql(`select socials ->> 'x' || ' ' || coalesce(links -> 0 ->> 'url', '-') from public.profiles where id = '${uid}'`);
const shown = await page.locator('main a[href="https://x.com/strict_ok"]').isVisible().catch(() => false);
check(
  "EL-16. Under Strict Mode (next dev), Save closes Edit links, toasts Links updated, stays on Connect and shows the saved links",
  closed && toast && at === "/profile?tab=connect" && saved === "strict_ok you.com" && shown,
  JSON.stringify({ closed, toast, at, saved, shown }),
);
await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
