// End-to-end checks for drafts (Task 2a): autosave to the owner-only drafts table, the draft's own address,
// retries that can't duplicate, over-limit drafts, leaving the editor, publishing once, and edits to a published
// stack. Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target
// checks as the sign-in test (shared guard in test-target.mjs). It writes only to the accounts it creates
// (drafts.<run>.*@stack.test), and removes them at the end, with their drafts and stacks.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/drafts.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

/** Opens the toolbar from the top row when nothing is open (Dec 10: it's there only while something is open). */
async function showTools(pg) {
  if (await pg.locator("header [role=toolbar]").count()) return;
  await pg.getByRole("button", { name: "Show toolbar" }).click();
}
/** Exit, after closing what's open (Dec 10: the toolbar takes Exit's place while something is open). */
async function exitEditor(pg) {
  if (await pg.locator("header [role=toolbar]").count()) await pg.getByRole("button", { name: "Done", exact: true }).first().click();
  await pg.getByRole("button", { name: /Exit|Close/ }).first().click();
}


/** Opens the first empty pick (Dec 10: a new Stack opens with nothing open; its empty pick is a row to tap). */
async function openPick(pg) {
  if (await pg.getByRole("textbox", { name: "Item heading" }).count()) return;
  await pg.getByText("Empty line \u2014 tap to write").first().click();
  await pg.getByRole("textbox", { name: "Item heading" }).first().waitFor();
}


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

/** Picks Food & Drink when no category is picked, and answers No to the place question when the city is empty, so the
 *  Stacks below are published as they were when categories and the city were required (Task 3; optional since Nov 27). */
async function readyToPublish(page) {
  // Categories are in Finalize's Category panel since V6: open it, pick one, close it.
  const catTab = page.locator("[data-fz-tab=category]");
  await catTab.waitFor({ timeout: 5000 }).catch(() => {});
  if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
    await catTab.click();
    await page.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
    await page.keyboard.press("Escape");
  }
  const city = page.getByLabel("City");
  if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await page.getByRole("radio", { name: "No" }).click();
}

/** A published Stack's readable address, /{username}/{slug} (agreed Nov 27). */
const readableOf = (sid) => sql(`select '/' || p.handle || '/' || s.slug from public.stacks s join public.profiles p on p.id = s.author_id where s.id = '${sid}'`);
/** Waits for the address bar to show the Stack's address: its readable one (it starts as /s/{id} and moves). */
const atStack = async (pg, sid) => {
  await pg.waitForURL((u) => u.pathname === readableOf(sid), { timeout: 10000 }).catch(() => {});
  return new URL(pg.url()).pathname === readableOf(sid);
};

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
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

/** A new account (email code, then name and username), signed in on `page`. Returns its user id. */
async function signUp(page, label) {
  const email = `drafts.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Drafts ${label}`);
  await page.getByLabel("Username").fill(`d${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const draftsOf = (uid) => sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
const stacksOf = (uid) => sql(`select count(*) from public.stacks where author_id = '${uid}'`);
const saved = (page) => page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 });
/** Types at the end of the editor's first item (the Build step); `existing` is text already in it, if any. */
async function typeItem(page, text, existing) {
  if (existing) await page.getByText(existing).first().click();
  else {
    await openPick(page);
    await page.getByRole("textbox", { name: "Item heading" }).first().click();
  }
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}
/** Lets the next matching request reach the server, then drops its reply, as on a flaky connection. */
async function loseNextReply(page, pattern) {
  await page.route(
    pattern,
    async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
}

/** Whether leaving the page now would ask first (the editor's beforeunload handler cancels the event). */
const warns = (page) => page.evaluate(() => {
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
});
const titleOf = (id) => sql(`select content->>'title' from public.drafts where id = '${id}'`);

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

// 1. New stack: the first change saves a draft under the app's own id, and the address becomes the draft's.
//    A refresh reopens it at the step it reached. A lost reply and a retry still leave one draft.
let uid, draftId;
{
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  uid = await signUp(page, "a");
  await page.goto(APP + "/new");
  await page.getByLabel("Title").fill(`Late-night tacos ${RUN}`);
  await typeItem(page, "Taquería Orinoco");
  await saved(page);
  const path = new URL(page.url()).pathname;
  draftId = (path.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
  check("1a. After the first save the address is /drafts/<id>", !!draftId, path);
  const row = sql(`select step || '|' || (content->>'title') || '|' || (content->'sections'->0->'lines'->0->>'text') from public.drafts where id = '${draftId}' and owner_id = '${uid}'`);
  check("1b. One draft in the drafts table, with the app's id, the step and what was typed", draftsOf(uid) === "1" && row === `build|Late-night tacos ${RUN}|Taquería Orinoco`, row);
  check("1c. Nothing in the stacks table yet", stacksOf(uid) === "0");

  await page.reload();
  await page.getByText("Taquería Orinoco").waitFor({ timeout: 10000 });
  check("1d. A refresh reopens the draft at the Build step, with its title and item", (await page.getByLabel("Title").inputValue()) === `Late-night tacos ${RUN}` && (await page.getByText("Taquería Orinoco").isVisible()));

  // The next save reaches the server but its reply is lost: the editor says so, and the retry updates the same draft.
  await loseNextReply(page, "**/rest/v1/drafts*");
  await typeItem(page, " (late)", "Taquería Orinoco");
  await page.getByRole("button", { name: "Not saved · Retry" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("1e. A lost reply shows Not saved · Retry", await page.getByRole("button", { name: "Not saved · Retry" }).isVisible());
  await typeItem(page, "!", "(late)");
  await saved(page);
  const text = sql(`select content->'sections'->0->'lines'->0->>'text' from public.drafts where id = '${draftId}'`);
  check("1f. Saving again after a lost reply still leaves exactly one draft, with the latest text", draftsOf(uid) === "1" && /\(late\)!$/.test(text), text);

  await ctx.close();
}

// 2. Leaving: an empty editor leaves no draft; one with content keeps it and shows it in Profile › Drafts.
{
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  const uid2 = await signUp(page, "b");
  await page.goto(APP + "/new");
  await exitEditor(page);
  await page.waitForURL((u) => !u.pathname.startsWith("/new"));
  check("2a. Closing an empty editor leaves no draft", draftsOf(uid2) === "0");
  await page.goto(APP + "/new");
  await page.getByLabel("Title").fill("Kept draft");
  await typeItem(page, "Something");
  await exitEditor(page);
  await page.waitForURL(/\/profile/);
  await page.getByText("Kept draft").waitFor({ timeout: 10000 }).catch(() => {});
  check("2b. Closing with content keeps one draft and opens Profile › Drafts showing it", draftsOf(uid2) === "1" && (await page.getByText("Kept draft").isVisible()));
  // Deleting it from Profile › Drafts (P8's hold sheet; Manage stacks was retired in P10).
  {
    const tile = page.locator("[data-tile-id]", { hasText: "Kept draft" }).first();
    await tile.waitFor({ timeout: 10000 });
    const b = await tile.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await page.getByRole("button", { name: /Delete draft/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete 1 draft" }).click();
    for (let i = 0; i < 20 && draftsOf(uid2) !== "0"; i++) await page.waitForTimeout(250);
  }
  check("2c. Deleting it from Profile › Drafts (hold › Delete draft) removes it", draftsOf(uid2) === "0");

  // 2d. A draft that's over a limit (here 18 items, over 15, with 353-character headings, over 80) still
  //     autosaves; limits wait for publishing. The draft is seeded directly (it's this run's own account), then
  //     opened and edited in the browser.
  const overId = sql("select gen_random_uuid()");
  const longSections = JSON.stringify([{ label: "", lines: Array.from({ length: 18 }, (_, i) => ({ text: `${i} ` + "x".repeat(350), link: null, format: "num" })) }]);
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${overId}', '${uid2}', '${JSON.stringify({ v: 1, title: "Too long", sections: JSON.parse(longSections) }).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${overId}`);
  const overNote = page.getByText(/^heading 35\d\/80 · 27\d over$/).first();
  await overNote.waitFor({ timeout: 10000 }).catch(() => {});
  await page.getByLabel("Title").fill("Long");
  await page.getByLabel("Title").blur();
  const rowOf = () => sql(`select (content->>'title') || '|' || jsonb_array_length(content->'sections'->0->'lines') from public.drafts where id = '${overId}'`);
  for (let i = 0; i < 40 && !rowOf().startsWith("Long|"); i++) await page.waitForTimeout(250);
  const row = rowOf();
  check(
    "2d. An over-limit draft shows the limit on the pick, says it's saved, and its edits save with every item kept",
    (await overNote.isVisible()) && (await page.locator("[role=status]", { hasText: "Saved just now" }).count()) > 0 && row === "Long|18",
    row,
  );

  // 5. A slow save: while it's on its way, the status says it's saving and leaving asks first;
  //    once it lands, it says saved and leaving doesn't ask.
  const status5 = () => page.getByRole("status").first().innerText();
  await page.route(
    "**/rest/v1/drafts*",
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const res = await route.fetch();
      await new Promise((r) => setTimeout(r, 4000));
      await route.fulfill({ response: res });
    },
    { times: 1 },
  );
  await page.getByLabel("Title").fill("Lon");
  await page.getByLabel("Title").blur();
  await page.waitForTimeout(2200);
  check(
    "5a. Slow save in flight: status Saving…, and leaving asks first",
    (await page.getByText("Saving…").isVisible()) && (await warns(page)),
    await status5(),
  );
  await saved(page);
  check(
    "5b. Once it lands: status Saved just now, leaving doesn't ask, and the draft has the change",
    (await status5()).includes("Saved just now") && !(await warns(page)) && titleOf(overId) === "Lon",
    titleOf(overId),
  );

  // 6. A failed save: the status says "Not saved · Retry", and leaving still asks. Retry saves the change;
  //    the next save that works clears it.
  await page.route("**/rest/v1/drafts*", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, body: "{}" }) : route.continue()), { times: 1 });
  await page.getByLabel("Title").fill("Lo");
  await page.getByLabel("Title").blur();
  const retry = page.getByRole("button", { name: "Not saved · Retry" });
  await retry.waitFor({ timeout: 10000 }).catch(() => {});
  check(
    "6a. Failed save: the status says Not saved · Retry, leaving asks, and the draft is unchanged",
    (await retry.isVisible()) && (await warns(page)) && titleOf(overId) === "Lon",
    await status5(),
  );
  await retry.click();
  for (let i = 0; i < 40 && titleOf(overId) !== "Lo"; i++) await page.waitForTimeout(250);
  await saved(page).catch(() => {});
  check("6c. Retry saves the change: Saved just now, and leaving doesn't ask", titleOf(overId) === "Lo" && !(await warns(page)) && (await status5()).includes("Saved just now"), titleOf(overId));
  await page.getByLabel("Title").fill("L");
  await page.getByLabel("Title").blur();
  for (let i = 0; i < 40 && titleOf(overId) !== "L"; i++) await page.waitForTimeout(250);
  await saved(page);
  check("6b. The next save works: saved, and leaving doesn't ask", titleOf(overId) === "L" && !(await warns(page)) && (await status5()).includes("Saved just now"));

  // 8. The first save is slow, and the next step (Finalize) is chosen while it's on its way. The editor still finishes
  //    saving (the step too), leaving stops asking, and a refresh reopens that step.
  await page.route(
    "**/rest/v1/drafts*",
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const res = await route.fetch();
      await new Promise((r) => setTimeout(r, 4000));
      await route.fulfill({ response: res });
    },
    { times: 1 },
  );
  await page.goto(APP + "/new");
  await page.getByLabel("Title").fill(`Step test ${RUN}`);
  await openPick(page);
  await page.getByRole("textbox", { name: "Item heading" }).fill("First pick");
  await page.getByRole("button", { name: "Done", exact: true }).last().click();
  await page.waitForTimeout(1800); // the first autosave is now on its way, held back
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const stepId = () => sql(`select id || '|' || step from public.drafts where owner_id = '${uid2}' and content->>'title' = 'Step test ${RUN}'`);
  for (let i = 0; i < 40 && !stepId().endsWith("|review"); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(500);
  const [sid, sstep] = stepId().split("|");
  check("8a. The draft finishes saving with the step that was chosen while the first save was slow", sstep === "review", stepId());
  check("8b. Leaving the page no longer asks", !(await warns(page)));
  await page.reload();
  await page.getByText("2/2 · Finalize").waitFor({ timeout: 10000 }).catch(() => {});
  check(
    "8c. A refresh reopens the draft at that step",
    new URL(page.url()).pathname === `/drafts/${sid}` && (await page.getByText("2/2 · Finalize").isVisible()),
    page.url(),
  );

  // 7. Opening a draft writes nothing. A stale copy left open (another device saved newer content after it was
  //    opened) doesn't overwrite the newer content, and leaving doesn't ask.
  const staleId = sql("select gen_random_uuid()");
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${staleId}', '${uid2}', '{"v":1,"title":"Snapshot","sections":[{"label":"","lines":[{"text":"First","link":null,"format":"num"}]}]}', 'build')`, false);
  const writes = [];
  page.on("request", (r) => r.url().includes("/rest/v1/drafts") && r.method() !== "GET" && writes.push(r.method()));
  await page.goto(APP + `/drafts/${staleId}`);
  await page.getByText("First").waitFor();
  psql(`update public.drafts set content = jsonb_set(content, '{title}', '"Newer elsewhere"') where id = '${staleId}'`, false);
  const stamp = sql(`select updated_at from public.drafts where id = '${staleId}'`);
  await page.waitForTimeout(3000);
  check(
    "7. Opening a draft sends no write; a stale copy left open doesn't overwrite newer content, and leaving doesn't ask",
    writes.length === 0 && titleOf(staleId) === "Newer elsewhere" && sql(`select updated_at from public.drafts where id = '${staleId}'`) === stamp && !(await warns(page)),
    `writes: ${writes.length}, title: ${titleOf(staleId)}`,
  );
  await ctx.close();
}

// 3. Publishing (signed in as A again): a lost reply then Publish again makes exactly one stack, with the
//    draft's id, and removes the draft; the address becomes the stack's.
{
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  const email = `drafts.${RUN}.a@stack.test`;
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  for (;;) {
    const age = Number(sql(`select coalesce(extract(epoch from now() - greatest(confirmation_sent_at, recovery_sent_at))::int, 999) from auth.users where email = '${email}'`));
    if (age > 31) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.goto(APP + `/drafts/${draftId}`);
  await page.getByText("Taquería Orinoco").waitFor();
  await page.getByRole("button", { name: "Finalize" }).click();
  await loseNextReply(page, "**/rest/v1/rpc/publish_draft*");
  await readyToPublish(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.waitForTimeout(1500);
  const afterLost = stacksOf(uid);
  // Task 3: when a publish's reply never comes, the app looks whether it went through. It did, so it says so, with
  // no "Couldn't publish" sheet.
  await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  const failSheet = await page.getByRole("alertdialog").isVisible();
  check("3a. The first publish reached the server (its reply was lost); the app finds it published, with no Couldn't publish sheet", afterLost === "1" && !failSheet, `stacks ${afterLost}, sheet ${failSheet}`);
  check("3b. It shows the published screen", await page.getByText("Your Stack is live").isVisible());
  check(
    "3c. Exactly one stack, with the draft's id; the draft is gone",
    stacksOf(uid) === "1" && sql(`select count(*) from public.stacks where id = '${draftId}' and status = 'published'`) === "1" && draftsOf(uid) === "0",
    `stacks ${stacksOf(uid)}, drafts ${draftsOf(uid)}`,
  );
  check("3d. The address is now the stack's (its readable one)", await atStack(page, draftId), page.url());

  // 4. Editing the published stack keeps unsaved edits in an edits draft; publishing the changes removes it.
  await page.goto(APP + `/create?edit=${draftId}`);
  await page.getByLabel("Title").fill(`Late-night tacos ${RUN}, edited`);
  await page.getByLabel("Title").blur();
  await page.getByText("Unsaved changes").waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const edits = sql(`select count(*) || '|' || coalesce(max(content->>'title'), '') from public.drafts where owner_id = '${uid}' and edit_of = '${draftId}'`);
  check("4a. Unsaved edits are kept in one edits draft for the stack", edits === `1|Late-night tacos ${RUN}, edited`, edits);
  await page.goto(APP + "/profile?tab=drafts");
  const editTile = page.locator("[data-tile-id]", { hasText: `Late-night tacos ${RUN}, edited` }).first();
  check("4b. Profile › Drafts shows them as a draft", await editTile.waitFor({ timeout: 10000 }).then(() => true).catch(() => false) && (await editTile.getByText("Draft", { exact: true }).isVisible()));
  await page.goto(APP + `/create?edit=${draftId}`);
  check("4c. Reopening the edit brings the unsaved title back", (await page.getByLabel("Title").inputValue()) === `Late-night tacos ${RUN}, edited`);
  // The footer shows once no field is being typed in.
  await page.getByLabel("Title").blur();
  // Editing publishes from Finalize (V8).
  await page.getByRole("button", { name: "Finalize" }).click();
  // Publishing an edit opens the Published screen (V8); the Stack page is checked directly.
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).catch(() => {});
  await page.goto(APP + `/s/${draftId}`);
  check(
    "4d. Publishing the changes updates the stack and removes the edits draft",
    sql(`select title from public.stacks where id = '${draftId}'`) === `Late-night tacos ${RUN}, edited` && draftsOf(uid) === "0",
  );
  await ctx.close();
}

// 9. Create flow v4, slice V1 (agreed Nov 29): Create opens on Build, with the caret in the title. (Signed out it opens
//    as a guest editor since Dec 16, with no sign-in first: guest-create.e2e.mjs. Here the account signs up on Profile.) No Title or Description screen; 1/2 · Build; one empty numbered pick,
//    selected, below the description; nothing saved until something is typed (AC-1.1). Enter moves title →
//    description → the pick (AC-1.2). Exit with content keeps the draft (AC-10.1). Drafts saved at the old Title or
//    Description step reopen on Build, and Finalize ones on Finalize, with their id and content and no write. Another
//    account can't read or change a draft.
{
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  const email = `drafts.${RUN}.v@stack.test`;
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
  await page.getByLabel("Display name").fill("Drafts v");
  await page.getByLabel("Username").fill(`d${RUN}v`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const uidV = sql(`select id from auth.users where email = '${email}'`);
  await page.goto(APP + "/new");
  await page.getByLabel("Title").waitFor();
  await page.waitForTimeout(300);
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-fid") === "title" ? "title" : document.activeElement?.getAttribute("aria-label") ?? "");
  const startState = async () => {
    const title = page.getByLabel("Title");
    // Dec 10: the empty pick is a row to tap, not open; nothing is open, so the top row is Exit / Save draft.
    const head = page.getByText("Empty line \u2014 tap to write");
    const [tBox, dBox, hBox] = await Promise.all([title.boundingBox(), page.getByLabel("Description").boundingBox(), head.first().boundingBox()]);
    return {
      focus: await focused(),
      placeholder: await title.getAttribute("placeholder"),
      oldButtons: await page.getByRole("button", { name: /^(Next|Skip)$/ }).count(),
      progress: (await page.getByText("1/2 · Build", { exact: true }).isVisible()) && !(await page.getByText(/\/4 ·/).count()),
      picks: await head.count(),
      empty: (await page.getByRole("textbox", { name: "Item heading" }).count()) === 0,
      selected: (await page.locator("header [role=toolbar]").count()) > 0 || !(await page.getByRole("button", { name: "Save draft" }).isVisible()),
      order: !!(tBox && dBox && hBox && tBox.y < dBox.y && dBox.y < hBox.y),
      // Finalize at the bottom, grey (no pick has text), while the title has the caret and the pick stays selected.
      finalize: (await page.getByRole("button", { name: "Finalize" }).isVisible()) && (await page.getByRole("button", { name: "Finalize" }).getAttribute("aria-disabled")) === "true",
    };
  };
  const afterSignIn = await startState();
  await page.waitForTimeout(2000);
  const draftsAtStart = draftsOf(uidV);
  // Open the empty pick, then the toolbar's Done: it goes, and Finalize stays grey until a pick has text.
  await openPick(page);
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  const finalizeGrey = (await page.getByRole("button", { name: "Finalize" }).getAttribute("aria-disabled")) === "true";
  await page.goto(APP + "/new");
  await page.getByLabel("Title").waitFor();
  await page.waitForTimeout(300);
  const onNew = await startState();
  check(
    "9a. Create opens on Build (just after signing up, and again from +): caret in the title (Name your Stack), no Next or Skip, 1/2 · Build, one empty numbered pick below the description, not open (Dec 10: a row to tap; no toolbar), Finalize visible and grey from the start, no draft saved yet; still grey after Done (AC-1.1)",
    [afterSignIn, onNew].every((st) => st.focus === "title" && st.placeholder === "Name your Stack" && st.oldButtons === 0 && st.progress && st.picks === 1 && st.empty && !st.selected && st.order && st.finalize) &&
      draftsAtStart === "0" && finalizeGrey,
    JSON.stringify({ afterSignIn, onNew, draftsAtStart, finalizeGrey }),
  );

  await page.keyboard.type(`Enter keys ${RUN}`);
  await page.keyboard.press("Enter");
  const toDesc = await focused();
  await page.keyboard.type("Where I eat after the bars close.");
  await page.keyboard.press("Enter");
  const toPick = await focused();
  await page.keyboard.type("El Vilsito");
  // With the caret in the pick, Finalize steps aside (as before) to leave room above the keyboard.
  const asideInPick = !(await page.getByRole("button", { name: "Finalize" }).isVisible());
  check(
    "9b. Enter in the title moves to the description, and Enter there into the empty pick (AC-1.2); nothing was added as a line break; with the caret in the pick, Finalize steps aside",
    toDesc === "Description" && toPick === "Item heading" && asideInPick && (await page.getByRole("textbox", { name: "Item heading" }).count()) === 1 &&
      (await page.getByLabel("Title").inputValue()) === `Enter keys ${RUN}` && (await page.getByLabel("Description").inputValue()) === "Where I eat after the bars close.",
    `${toDesc} → ${toPick}`,
  );
  await saved(page);
  const vId = (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
  const vRow = sql(`select step || '|' || (content->>'title') || '|' || (content->>'description') || '|' || (content->'sections'->0->'lines'->0->>'text') from public.drafts where id = '${vId}' and owner_id = '${uidV}'`);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await exitEditor(page);
  await page.waitForURL(/\/profile/);
  const exitToast = await page.getByText("Draft saved").first().isVisible().catch(() => false);
  const listed = await page.getByText(`Enter keys ${RUN}`).isVisible();
  await page.goto(APP + `/drafts/${vId}`);
  await page.getByText("1/2 · Build", { exact: false }).first().waitFor({ timeout: 10000 }).catch(() => {});
  const reopened =
    (await page.getByLabel("Title").inputValue()) === `Enter keys ${RUN}` && (await page.getByLabel("Description").inputValue()) === "Where I eat after the bars close." &&
    (await page.getByText("El Vilsito").first().isVisible());
  check(
    "9c. The first save keeps the title, description and pick at the Build step; Exit opens Profile › Drafts with Draft saved, and reopening brings it back on Build (AC-10.1)",
    vRow === `build|Enter keys ${RUN}|Where I eat after the bars close.|El Vilsito` && exitToast && listed && reopened,
    JSON.stringify({ vRow, exitToast, listed, reopened }),
  );

  // Drafts saved by the four-step editor, at each old step.
  const old = {};
  for (const step of ["title", "description", "build", "review"]) {
    const id = sql("select gen_random_uuid()");
    const content = { v: 2, title: `Old ${step} ${RUN}`, description: step === "title" ? "" : `Saved at ${step}`, sections: step === "title" ? [] : [{ label: "", lines: [{ id: `p-${step}`, text: `Pick from ${step}`, note: "", links: [], tags: ["$"], format: "num" }] }] };
    psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uidV}', '${JSON.stringify(content).replace(/'/g, "''")}', '${step}')`, false);
    old[step] = { id, stamp: sql(`select updated_at from public.drafts where id = '${id}'`) };
  }
  const writes = [];
  page.on("request", (r) => r.url().includes("/rest/v1/drafts") && r.method() !== "GET" && writes.push(r.method()));
  const opened = {};
  for (const [step, { id, stamp }] of Object.entries(old)) {
    await page.goto(APP + `/drafts/${id}`);
    const label = step === "review" ? "2/2 · Finalize" : "1/2 · Build";
    await page.getByText(label).first().waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const onBuild = step !== "review";
    opened[step] = {
      label: await page.getByText(label).first().isVisible(),
      url: new URL(page.url()).pathname === `/drafts/${id}`,
      title: onBuild ? (await page.getByLabel("Title").inputValue()) === `Old ${step} ${RUN}` : true,
      desc: onBuild ? (await page.getByLabel("Description").inputValue()) === (step === "title" ? "" : `Saved at ${step}`) : true,
      // A draft with no picks gets the empty pick (a row to tap since Dec 10); the others show theirs.
      pick: onBuild ? (step === "title" ? await page.getByText("Empty line \u2014 tap to write").isVisible() : await page.getByText(`Pick from ${step}`).isVisible()) : true,
      unchanged: sql(`select step || '|' || updated_at from public.drafts where id = '${id}'`) === `${step}|${stamp}`,
    };
  }
  check(
    "9d. Drafts saved at the old Title and Description steps reopen on Build, Build ones on Build and Finalize ones on Finalize, each at its own address with its content; opening writes nothing",
    Object.values(opened).every((o) => Object.values(o).every(Boolean)) && writes.length === 0,
    JSON.stringify({ opened, writes: writes.length }),
  );

  // Owner-only: as account A (or signed out), the database shows none of V's drafts and changes none.
  // A refusal (no access to the table at all) counts as "denied".
  const asRole = (role, sub, q) => {
    try {
      return execFileSync("psql", ["-X", "-At", "-q", "-v", "ON_ERROR_STOP=1", DB, "-c", "begin", "-c", `set local role ${role}`, "-c", `select set_config('request.jwt.claims', '${JSON.stringify({ sub, role })}', true)`, "-c", q, "-c", "rollback"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
        .trim()
        .split("\n")
        .slice(1)
        .join("|");
    } catch (e) {
      return /permission denied/.test(String(e.stderr)) ? "denied" : `error: ${String(e.stderr).trim()}`;
    }
  };
  const peek = asRole("authenticated", uid, `select count(*) from public.drafts where owner_id = '${uidV}'`);
  const poke = asRole("authenticated", uid, `with u as (update public.drafts set content = '{}' where id = '${vId}' returning id) select count(*) from u`);
  const anon = asRole("anon", null, `select count(*) from public.drafts where owner_id = '${uidV}'`);
  const own = asRole("authenticated", uidV, `select count(*) from public.drafts where owner_id = '${uidV}'`);
  check(
    "9e. Drafts are owner-only: another account reads none of them and updates none, signed out is refused or reads none; the owner reads all 5",
    peek === "0" && poke === "0" && ["0", "denied"].includes(anon) && own === "5" && titleOf(vId) === `Enter keys ${RUN}`,
    JSON.stringify({ peek, poke, anon, own }),
  );
  await ctx.close();
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} of ${results.length} checks failed` : `\n${results.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
