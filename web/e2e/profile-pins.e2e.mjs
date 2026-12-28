// Profile v2, P5a (docs/profile-v2-plan.md): profile order with pins (PIN-1), the featured Stack's caption gone, pins on
// your profile and visitors' (PIN-7), pins that can't be read (PIN-8), and a pinned Stack made Invite Only from its
// Stack page dropping out (PIN-5), and a pinned Stack deleted from its Stack page (PIN-9).
// The pin functions, limits, races and the featured → pin 1 copy are covered by web/supabase/tests/profile_pins*.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (pins.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-pins.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
const SHOTS = process.env.SHOTS || "";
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
if (sql("select to_regclass('public.profile_pins')") === "") refuse("the profile_pins migration isn't applied");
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
  const email = `pins.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Pins ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`p${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage(); // A, the owner
const uid = await signUp(page, "a");
const handle = sql(`select handle from public.profiles where id = '${uid}'`);
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage(); // B, a visitor
await signUp(pageB, "b");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const settle = (pg = page) => pg.waitForTimeout(700);

// A: S1 (oldest) … S5 (newest) Public, published a day apart; P Private (newest of all). S1 was the featured Stack
// (with a caption) before pins; pins are S4 then S2. The old manual order (profile_position) says S1, S2, …: ignored.
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
for (const [n, vis, days] of [["S1", "public", 5], ["S2", "public", 4], ["S3", "public", 3], ["S4", "public", 2], ["S5", "public", 1], ["P", "private", 0]])
  psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, profile_position) values ('${uid}', '${n} ${RUN}', '[{"label":null,"lines":[${line(n + " line")}]}]', 'published', '${vis}', 1, now() - interval '${days} days', ${n === "P" ? "null" : n.slice(1)})`,
    false,
  );
const idOf = (n) => sql(`select id from public.stacks where title = '${n} ${RUN}'`);
psql(`update public.profiles set pinned_stack_id = '${idOf("S1")}', pin_note = 'Old caption ${RUN}' where id = '${uid}'`, false);
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${idOf("S4")}', 1), ('${uid}', '${idOf("S2")}', 2)`, false);

const titles = async (pg) => (await pg.locator("[class*=gridTitle], [class*=tileRowTitle]").allInnerTexts()).map((t) => t.trim().replace(` ${RUN}`, ""));
const pinnedTitles = async (pg) =>
  (await pg.locator("[class*=gridCard], [class*=tileRow][role=link]").filter({ has: pg.locator("[data-kind=pinned]") }).locator("[class*=gridTitle], [class*=tileRowTitle]").allInnerTexts()).map((t) => t.trim().replace(` ${RUN}`, ""));
const want = ["S4", "S2", "S5", "S3", "S1"];

// PIN-1 / PIN-7: your profile (Public), its list view, the Private list, and a visitor's view.
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
const p1 = { mine: await titles(page), minePinned: await pinnedTitles(page), caption: await page.getByText(`Old caption ${RUN}`).count() };
await shot(page, "pin-1-own");
await page.getByRole("tab", { name: "Stacks" }).click();
await page.getByRole("menu").getByRole("menuitem", { name: "Show as list" }).click();
await settle();
p1.list = await titles(page);
p1.listPinned = await pinnedTitles(page);
await page.evaluate(() => localStorage.clear());
await page.goto(APP + "/profile?list=private");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
p1.private = await titles(page);
p1.privatePinned = await pinnedTitles(page);
await pageB.goto(APP + `/${handle}`);
await pageB.waitForLoadState("networkidle");
await settle(pageB);
p1.visitor = await titles(pageB);
p1.visitorPinned = await pinnedTitles(pageB);
p1.visitorCaption = await pageB.getByText(`Old caption ${RUN}`).count();
await shot(pageB, "pin-1-visitor");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
check(
  "PIN-1/7. Pins first in their order (S4, S2) with 📌 Pinned, then newest first by first-published date (S5, S3, S1), ignoring the old manual order: on your profile (grid and list) and a visitor's view; the Private list has its Stack and no pin; the old caption shows nowhere",
  same(p1.mine, want) && same(p1.minePinned, ["S4", "S2"]) && same(p1.list, want) && same(p1.listPinned, ["S4", "S2"]) &&
    same(p1.private, ["P"]) && p1.privatePinned.length === 0 && same(p1.visitor, want) && same(p1.visitorPinned, ["S4", "S2"]) && p1.caption === 0 && p1.visitorCaption === 0,
  JSON.stringify(p1),
);

// PIN-1: a newly published Stack lands right after the pins; publishing an edit to an older one keeps its place and
// its first-published date (through publish_stack_edit, the editor's own call, as A).
psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count) values ('${uid}', 'S6 ${RUN}', '[{"label":null,"lines":[${line("S6 line")}]}]', 'published', 'public', 1)`, false);
const before = sql(`select published_at from public.stacks where id = '${idOf("S1")}'`);
psql(
  `begin; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true); set local role authenticated;
   select public.publish_stack_edit('${idOf("S1")}', null, 'S1 ${RUN}', 'Edited', (select sections from public.stacks where id = '${idOf("S1")}'), 'public', '🍜', '#f6c45d', false, '', array[]::text[], gen_random_uuid(), true); commit;`,
  false,
);
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
const p1b = { order: await titles(page), published: sql(`select published_at from public.stacks where id = '${idOf("S1")}'`) === before, edited: sql(`select description from public.stacks where id = '${idOf("S1")}'`) };
check(
  "PIN-1. A new Stack lands right after the pins; an edited older Stack keeps its place and its first-published date",
  same(p1b.order, ["S4", "S2", "S6", "S5", "S3", "S1"]) && p1b.published && p1b.edited === "Edited",
  JSON.stringify(p1b),
);

// PIN-8: pins that can't be read. Your profile (a strict read) says Couldn't load, never a list without its pins; a
// visitor's view still shows the Stacks (date order); Try again loads them once the read works. With no pins table
// (before the migration) your profile loads normally, in date order.
const p8 = {};
const reload = () => psql("notify pgrst, 'reload schema'", false);
try {
  psql("revoke select on public.profile_pins from anon, authenticated", false);
  await page.goto(APP + "/profile");
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
  p8.failed = await page.getByText("Couldn't load your stacks.").isVisible();
  p8.noTiles = (await titles(page)).length === 0;
  await pageB.goto(APP + `/${handle}`);
  await pageB.waitForLoadState("networkidle");
  await settle(pageB);
  p8.visitor = await titles(pageB);
  p8.visitorPinned = await pinnedTitles(pageB);
} finally {
  psql("grant select on public.profile_pins to anon, authenticated", false);
}
await page.getByRole("button", { name: "Try again" }).click();
await page.locator("[class*=gridTitle]").first().waitFor({ timeout: 10000 }).catch(() => {});
await settle();
p8.retried = await titles(page);
try {
  psql("alter table public.profile_pins rename to profile_pins_hidden", false);
  reload();
  await page.waitForTimeout(1500);
  await page.goto(APP + "/profile");
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await settle();
  p8.noTable = { failed: await page.getByText("Couldn't load your stacks.").isVisible(), order: await titles(page), pinned: await pinnedTitles(page) };
} finally {
  psql("alter table public.profile_pins_hidden rename to profile_pins", false);
  reload();
  await page.waitForTimeout(1500);
}
check(
  "PIN-8. Pins that can't be read: your profile says Couldn't load your stacks. (no list without its pins), a visitor still sees the Stacks by date, and Try again loads them with pins; with no pins table yet, your profile loads by date",
  p8.failed && p8.noTiles && same(p8.visitor, ["S6", "S5", "S4", "S3", "S2", "S1"]) && p8.visitorPinned.length === 0 &&
    same(p8.retried, ["S4", "S2", "S6", "S5", "S3", "S1"]) && !p8.noTable.failed && same(p8.noTable.order, ["S6", "S5", "S4", "S3", "S2", "S1"]) && p8.noTable.pinned.length === 0,
  JSON.stringify(p8),
);

// PIN-5: S4 (pin 1) made Invite Only from its Stack page: it leaves the pins and S2 moves up; Public again, no pin.
const slug = sql(`select slug from public.stacks where id = '${idOf("S4")}'`);
await page.goto(APP + `/${handle}/${slug}`);
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: /^Invite Only/ }).first().click();
await page.getByText("Now invite only · anyone with the link can view").waitFor({ timeout: 5000 });
const p5 = { pins: sql(`select string_agg(right(stack_id::text, 4) || '@' || position, ',' order by position) from public.profile_pins where owner_id = '${uid}'`) };
await page.goto(APP + `/${handle}/${slug}`);
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: /^Public/ }).first().click();
await page.waitForTimeout(1500);
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
p5.order = await titles(page);
p5.pinned = await pinnedTitles(page);
check(
  "PIN-5. A pinned Stack made Invite Only from its Stack page leaves the pins (the next moves up); made Public again it isn't re-pinned and sorts by its date",
  p5.pins === `${idOf("S2").slice(-4)}@1` && same(p5.pinned, ["S2"]) && same(p5.order, ["S2", "S6", "S5", "S4", "S3", "S1"]),
  JSON.stringify(p5),
);

// PIN-9: deleting pin 1 (S2) from its Stack page: the pin goes with it, the next (S3) moves up to place 1.
psql(`insert into public.profile_pins (owner_id, stack_id, position) values ('${uid}', '${idOf("S3")}', 2)`, false);
const slug2 = sql(`select slug from public.stacks where id = '${idOf("S2")}'`);
const s2 = idOf("S2");
await page.goto(APP + `/${handle}/${slug2}`);
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Delete stack" }).click();
await page.getByRole("button", { name: "Tap again to delete" }).click();
await page.waitForURL((u) => !u.pathname.endsWith(slug2), { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1000);
const p9 = { gone: sql(`select count(*) from public.stacks where id = '${s2}'`) === "0", pins: sql(`select string_agg(right(stack_id::text, 4) || '@' || position, ',' order by position) from public.profile_pins where owner_id = '${uid}'`) };
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await settle();
p9.pinned = await pinnedTitles(page);
p9.first = (await titles(page))[0];
check(
  "PIN-9. Deleting pin 1 from its Stack page removes its pin; the next pin moves up to place 1 and leads the profile",
  p9.gone && p9.pins === `${idOf("S3").slice(-4)}@1` && same(p9.pinned, ["S3"]) && p9.first === "S3",
  JSON.stringify(p9),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
