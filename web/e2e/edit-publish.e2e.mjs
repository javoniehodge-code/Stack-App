// End-to-end checks for create flow v4, slice V8 (docs/create-flow-v4-plan.md, checks V8-1 to V8-11): publishing an edit
// of a published Stack. Build › Finalize › Publish writes content, theme, place, city, categories and privacy in one go
// (publish_stack_edit), on the same address, without moving the Stack; a change made elsewhere meanwhile asks first
// (Replace with my version); lost and late replies recover without a second write; and the database refuses other
// accounts, stale versions and partial writes. Runs only against the disposable test environment (web/e2e/README.md),
// after the same read-only target checks as the other runners. It writes only to the two accounts it creates
// (edits.<run>.*@stack.test), their Stacks and drafts, and removes them. Database checks are rolled back.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/edit-publish.e2e.mjs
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
  const email = `edits.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Edits ${label}`);
  await page.getByLabel("Username").fill(`e${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}


const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");

const uuid = () => sql("select gen_random_uuid()");
const SHOTS = process.env.SHOTS || "";
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const clean = (s) => s.replace(/\s+/g, " ").trim();
const row = (id) =>
  JSON.parse(
    sql(
      `select row_to_json(x) from (select id, slug, title, description, sections, visibility, theme_emoji, theme_color, location, is_place, categories, likes_count, saves_count, published_at, updated_at, edited_at, shared_at, update_note, profile_position from public.stacks where id = '${id}') x`,
    ) || "null",
  );
const pickIds = (r) => (r?.sections ?? []).flatMap((s) => s.lines.map((l) => l.id)).join();
const editDrafts = (id) => sql(`select count(*) from public.drafts where edit_of = '${id}'`);
const tab = (k) => page.locator(`[data-fz-tab=${k}]`);
const tabValue = async (k) => clean(await tab(k).locator("[class*=fzTabValue]").innerText());
async function openTab(k) {
  if ((await tab(k).getAttribute("aria-expanded")) !== "true") {
    // An open option sheet covers the bottom panel (finalize pack): close it first.
    if (await page.locator("#fz-panel[role=dialog]").count()) {
      await page.keyboard.press("Escape");
      await page.locator("#fz-panel").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
    }
    await tab(k).click();
  }
  await page.waitForTimeout(350);
}
const sheet = page.getByRole("alertdialog");
const sheetText = async () => clean(await sheet.innerText().catch(() => ""));
const publish = () => page.getByRole("button", { name: "Publish", exact: true }).click();
const live = () => page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
/** As `who`, in a transaction that's rolled back. Errors come back as text. */
const asUser = (who, q, pre = "") => {
  try {
    return execFileSync("psql", ["-X", "-At", "-q", "-v", "ON_ERROR_STOP=1", DB], {
      encoding: "utf8",
      input: `begin;\n${pre}set local role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"${who}","role":"authenticated"}', true) is not null as ok \\g /dev/null\n${q};\nrollback;\n`,
    }).trim();
  } catch (e) {
    return String(e.stderr || e.message);
  }
};
const firstError = (t) => (t.split("\n").find((l) => l.startsWith("ERROR")) ?? t.split("\n").pop()).slice(0, 100);
/** Opens the editor for the Stack, from its page's ⋯ menu, and goes to Finalize. */
async function editFromStack(id) {
  await page.goto(APP + `/s/${id}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByLabel("Title", { exact: true }).waitFor();
}
const toFinalize = async () => {
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.locator("[data-finalize]").waitFor();
};
/** Hands the browser's request to `onSent` (which may send it on from here first), then tells the browser its
 *  connection dropped. */
const sendOnAndDrop = (onSent) => async (route) => {
  const q = route.request();
  await onSent({ url: q.url(), headers: q.headers(), body: q.postData() });
  await route.abort("connectionreset");
};
const replay = (req) => fetch(req.url, { method: "POST", headers: req.headers, body: req.body }).then(async (r) => ({ status: r.status, text: await r.text() }));

// The second account, for engagement and for refusals.
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage();
const uidB = await signUp(pageB, "b");
await ctxB.close();

// A published Stack of A's: three picks in a section, a description, a city and a theme; B likes and saves it.
const ids = [uuid(), uuid(), uuid()];
const sections = [{ label: "Centro", lines: ["El Vilsito", "Los Cocuyos", "Taquería Orinoco"].map((text, i) => ({ id: ids[i], text, format: "num" })) }];
psql(
  `insert into public.stacks (author_id, title, description, sections, status, visibility, theme_emoji, theme_color, location, is_place, categories)
   values ('${uid}', 'Late-night tacos ${RUN}', 'Where I eat after the bars close.', '${JSON.stringify(sections)}'::jsonb, 'published', 'public', '🍜', '#f6c45d', 'Mexico City', true, array['Food & Drink'])`,
  false,
);
const sid = sql(`select id from public.stacks where author_id = '${uid}' and title = 'Late-night tacos ${RUN}'`);
psql(`insert into public.likes (user_id, stack_id) values ('${uidB}', '${sid}'); insert into public.saves (user_id, stack_id) values ('${uidB}', '${sid}')`, false);
const start = row(sid);

// V8-1 (AC-11.1): Edit stack opens Build with everything from the published Stack.
await editFromStack(sid);
{
  const header = clean(await page.locator("header").first().innerText());
  const title = await page.getByLabel("Title", { exact: true }).inputValue();
  const desc = await page.getByLabel("Description").inputValue();
  // The city is on Finalize since Dec 10 (ED-F): no chip on Build.
  const chip = await page.getByRole("button", { name: /^Location: / }).count();
  const rows = await page.locator("[data-row-id]").count();
  await shot("v8-build");
  check(
    "V8-1. Edit stack opens Build (1/2) as Editing a published stack, with the published title, description, Centro and its 3 picks (no Location chip: it's on Finalize since Dec 10)",
    header.includes("Editing a published stack") && title === `Late-night tacos ${RUN}` && desc === "Where I eat after the bars close." && chip === 0 && rows === 4,
    JSON.stringify({ header, title, desc, chip, rows }),
  );
}

// V8-2 (AC-11.2): Finalize starts from the Stack's settings; the bottom bar is ‹ Edit and Publish only.
await toFinalize();
{
  const values = [await tabValue("theme"), await tabValue("privacy"), await tabValue("category")];
  const footer = (await page.locator("[class*=fzTrayButtons]").getByRole("button").allInnerTexts()).map((t) => t.trim()).join(",");
  const gone = (await page.getByText(/Save & exit|Save & share|Share update|Update note/).count()) === 0;
  await shot("v8-finalize");
  check(
    "V8-2. Finalize shows the Stack's 🍜 Sunflower, 🌐 Public and 🍜 Food on three tabs; the bottom panel ends with Publish only (‹ Edit is at the top); no Save & exit, Save & share or update note anywhere",
    values.join("|") === "🍜 Sunflower|🌐 Public|🍜 Food" && footer === "Publish" && gone,
    JSON.stringify({ values, footer, gone }),
  );
}

// V8-3 (AC-11.3): settings only: theme, privacy and a category, then Publish.
{
  await openTab("theme");
  await page.getByRole("radio", { name: "Sky", exact: true }).click();
  await openTab("privacy");
  await page.getByRole("radio", { name: /^Invite Only/ }).click();
  await openTab("category");
  await page.getByRole("button", { name: "Travel", exact: true }).click();
  await page.keyboard.press("Escape");
  await publish();
  const shown = await live();
  await shot("v8-published");
  const path = new URL(page.url()).pathname;
  const r = row(sid);
  await page.goto(APP + `/s/${sid}`);
  const meta = clean(await page.locator("[class*=pmMeta]").innerText().catch(() => ""));
  check(
    "V8-3. Publishing theme, privacy and category changes shows Your Stack is live on the Stack's own address; the Stack keeps its id, slug, likes, saves, pick ids, published and updated dates and profile place, has Sky, Invite Only and Food & Drink, Travel, and still says Published; the edit draft is gone",
    shown && !!start.slug && path.endsWith(`/${start.slug}`) && r.slug === start.slug && r.likes_count === 1 && r.saves_count === 1 && pickIds(r) === pickIds(start) &&
      r.published_at === start.published_at && r.updated_at === start.updated_at && r.profile_position === start.profile_position && r.shared_at === null &&
      r.theme_color === "#a9c7ff" && r.visibility === "unlisted" && r.categories.join() === "Food & Drink,Travel" && meta.includes("Published") && !meta.includes("Updated") &&
      editDrafts(sid) === "0" && r.edited_at !== start.edited_at,
    JSON.stringify({ shown, path, slug: r.slug, meta, likes: r.likes_count, vis: r.visibility, cats: r.categories, updatedSame: r.updated_at === start.updated_at }),
  );
}

// V8-4: a pick change marks it Updated, and keeps the surviving pick ids, the address and its place.
{
  const before = row(sid);
  await editFromStack(sid);
  await page.getByText("Los Cocuyos", { exact: true }).click();
  await page.getByRole("textbox", { name: "Item heading" }).fill("Los Cocuyos (suadero)");
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await toFinalize();
  await publish();
  const shown = await live();
  const r = row(sid);
  await page.goto(APP + `/s/${sid}`);
  const meta = clean(await page.locator("[class*=pmMeta]").innerText().catch(() => ""));
  check(
    "V8-4. Changing a pick and publishing marks it Updated today, with the same pick ids, slug, published date and profile place, and no shared date",
    shown && r.sections[0].lines[1].text === "Los Cocuyos (suadero)" && pickIds(r) === pickIds(before) && r.slug === before.slug && r.published_at === before.published_at &&
      r.updated_at !== before.updated_at && r.profile_position === before.profile_position && r.shared_at === null && meta.includes("Updated"),
    JSON.stringify({ shown, meta, ids: pickIds(r) === pickIds(before) }),
  );
}

// V8-5 (AC-11.4): an edit, then Exit: the live Stack is unchanged and Drafts shows it; reopening continues it.
{
  const before = row(sid);
  await editFromStack(sid);
  await page.getByLabel("Title", { exact: true }).fill(`Late-night tacos ${RUN}, edited`);
  await page.getByText("Unsaved changes").waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Exit" }).click();
  await page.getByText("Changes saved as a draft").waitFor({ timeout: 10000 }).catch(() => {});
  await page.goto(APP + "/profile?tab=drafts");
  const listed = await page.locator("[data-tile-id]", { hasText: `Late-night tacos ${RUN}, edited` }).getByText("Draft", { exact: true }).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const same = row(sid).title === before.title && row(sid).edited_at === before.edited_at;
  await page.goto(APP + `/create?edit=${sid}`);
  const reopened = await page.getByLabel("Title", { exact: true }).inputValue();
  check(
    "V8-5. An edit then Exit leaves the live Stack unchanged; Profile › Drafts shows it as a draft; reopening the edit brings the title back",
    same && listed && reopened === `Late-night tacos ${RUN}, edited` && editDrafts(sid) === "1",
    JSON.stringify({ same, listed, reopened }),
  );
}

// V8-6 (two devices): the theme changes elsewhere after the edit began: the conflict dialog; Cancel keeps everything;
// Replace with my version publishes this one.
{
  // Another device (the old app's save, as A): a new theme emoji.
  psql(`update public.stacks set theme_emoji = '🎧' where id = '${sid}'`, false);
  const other = row(sid);
  await toFinalize();
  await publish();
  await sheet.waitFor({ timeout: 10000 }).catch(() => {});
  const text = await sheetText();
  await shot("v8-conflict");
  await sheet.getByRole("button", { name: "Cancel and keep editing" }).click();
  const cancelled = !(await sheet.count()) && row(sid).edited_at === other.edited_at && row(sid).theme_emoji === "🎧" && editDrafts(sid) === "1" && (await page.locator("[data-finalize]").isVisible());
  await publish();
  await sheet.getByRole("button", { name: "Replace with my version" }).click();
  const shown = await live();
  const r = row(sid);
  check(
    "V8-6. The theme changed on another device after the edit began: Publish shows This stack changed on another device… with Replace with my version and Cancel and keep editing; Cancel changes nothing and keeps the edit; Replace publishes this version (the edited title, this theme)",
    text === "This stack changed on another device You edited it somewhere else after you started here. Saving now replaces that version with this one. Replace with my version Cancel and keep editing" &&
      cancelled && shown && r.title === `Late-night tacos ${RUN}, edited` && r.theme_emoji === "🍜" && editDrafts(sid) === "0",
    JSON.stringify({ text, cancelled, shown, title: r.title, emoji: r.theme_emoji }),
  );
}

// V8-7: a privacy change from the Stack's ⋯ menu (set_stack_visibility) after the edit began is a conflict too.
{
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Where I eat after midnight.");
  await page.waitForTimeout(1600);
  psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true); select public.set_stack_visibility('${sid}', 'private'); commit;`, false);
  await toFinalize();
  await publish();
  const conflict = await page.getByText("This stack changed on another device").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const untouched = row(sid).description === "Where I eat after the bars close." && row(sid).visibility === "private";
  await sheet.getByRole("button", { name: "Replace with my version" }).click();
  const shown = await live();
  const r = row(sid);
  check(
    "V8-7. Privacy changed in the Stack's ⋯ menu after the edit began: Publish shows the conflict and writes nothing; Replace publishes the edit with the edit's privacy (Invite Only)",
    conflict && untouched && shown && r.description === "Where I eat after midnight." && r.visibility === "unlisted",
    JSON.stringify({ conflict, untouched, shown, desc: r.description, vis: r.visibility }),
  );
}

// V8-8: the edit commits but its reply is lost: the app finds it applied and shows Published; one write, no conflict.
{
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Lost reply, applied.");
  await page.waitForTimeout(1600);
  await toFinalize();
  let sent;
  await page.route("**/rest/v1/rpc/publish_stack_edit*", sendOnAndDrop(async (req) => (sent = await replay(req))), { times: 1 });
  await publish();
  const shown = await live();
  const r = row(sid);
  check(
    "V8-8. The edit commits but the reply is lost: the app checks, finds it applied and shows Your Stack is live, with no conflict and no second write; the edit draft is gone",
    sent?.status === 200 && shown && !(await page.getByText("This stack changed on another device").count()) && r.description === "Lost reply, applied." && editDrafts(sid) === "0",
    JSON.stringify({ sent: sent?.status, shown, desc: r.description }),
  );
}

// V8-9: the request never arrives: Couldn't save your changes, nothing changed; Try again publishes once.
{
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Never arrived, then retried.");
  await page.waitForTimeout(1600);
  await toFinalize();
  const before = row(sid);
  await page.route("**/rest/v1/rpc/publish_stack_edit*", (r) => r.abort("internetdisconnected"), { times: 1 });
  await publish();
  await sheet.waitFor({ timeout: 15000 }).catch(() => {});
  const text = await sheetText();
  await shot("v8-not-applied");
  const unchanged = row(sid).edited_at === before.edited_at && row(sid).description === before.description && editDrafts(sid) === "1";
  await sheet.getByRole("button", { name: "Try again" }).click();
  const shown = await live();
  check(
    "V8-9. The edit never arrives: Couldn't publish · Couldn't save your changes. Your edits are safe here. with Try again and Keep editing; nothing changed on the Stack; Try again publishes it once",
    text === "📡 Couldn't publish Couldn't save your changes. Your edits are safe here. Try again Keep editing" && unchanged && shown && row(sid).description === "Never arrived, then retried." && editDrafts(sid) === "0",
    JSON.stringify({ text, unchanged, shown }),
  );
}

// V8-10: a save arriving after the check said not applied is refused; publishing again works.
{
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Late arrival.");
  await page.waitForTimeout(1600);
  await toFinalize();
  const before = row(sid);
  let late;
  await page.route("**/rest/v1/rpc/publish_stack_edit*", sendOnAndDrop((req) => (late = req)), { times: 1 });
  await publish();
  await sheet.waitFor({ timeout: 15000 }).catch(() => {});
  const said = (await sheetText()).includes("Couldn't save your changes.");
  const lateReply = late ? await replay(late) : { status: 0, text: "not sent" };
  const unchanged = row(sid).edited_at === before.edited_at && row(sid).description === before.description;
  await sheet.getByRole("button", { name: "Try again" }).click();
  const shown = await live();
  check(
    "V8-10. An edit arriving after the check said it wasn't applied is refused (this save was stopped) and changes nothing; publishing again works",
    said && lateReply.status >= 400 && lateReply.text.includes("this save was stopped") && unchanged && shown && row(sid).description === "Late arrival.",
    JSON.stringify({ said, late: `${lateReply.status} ${lateReply.text.slice(0, 80)}`, unchanged, shown }),
  );
}

// V8-13: two stopped attempts: A's and then B's requests never arrive (each check stops it). Replaying A, then B, is
// refused, and a status check of A again leaves it refused; the Stack is unchanged; the third try publishes.
{
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Two stopped tries.");
  await page.waitForTimeout(1600);
  await toFinalize();
  const before = row(sid);
  const held = [];
  await page.route("**/rest/v1/rpc/publish_stack_edit*", sendOnAndDrop((req) => held.push(req)), { times: 2 });
  await publish();
  await sheet.getByRole("button", { name: "Try again" }).waitFor({ timeout: 15000 });
  await sheet.getByRole("button", { name: "Try again" }).click();
  await page.getByText("Couldn't save your changes.").waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const attempts = held.map((r) => JSON.parse(r.body).p_attempt);
  const replayA = held[0] ? await replay(held[0]) : { status: 0, text: "not held" };
  const replayB = held[1] ? await replay(held[1]) : { status: 0, text: "not held" };
  // A status check of A again, then A once more.
  const statusA = asUser(uid, `select public.edit_status('${sid}', '${attempts[0]}')`);
  const againA = held[0] ? await replay(held[0]) : { status: 0, text: "not held" };
  const unchanged = row(sid).edited_at === before.edited_at && row(sid).description === before.description;
  await sheet.getByRole("button", { name: "Try again" }).click();
  const shown = await live();
  check(
    "V8-13. Two attempts stopped in turn (A, then B): replaying A and then B is refused (this save was stopped), A stays refused after another status check, the Stack is unchanged, and the third try publishes",
    held.length === 2 && attempts[0] !== attempts[1] && replayA.status >= 400 && replayA.text.includes("this save was stopped") && replayB.status >= 400 &&
      replayB.text.includes("this save was stopped") && statusA.endsWith("not_applied") && againA.status >= 400 && unchanged && shown && row(sid).description === "Two stopped tries.",
    JSON.stringify({ held: held.length, a: `${replayA.status} ${replayA.text.slice(0, 60)}`, b: `${replayB.status} ${replayB.text.slice(0, 60)}`, statusA, again: againA.status, unchanged, shown }),
  );
}

// V8-14: a settings change made just before Publish (before autosave would run) survives a conflict, Cancel and a
// refresh: it's saved to the edit draft before publishing.
{
  await editFromStack(sid);
  await toFinalize();
  // Another device changes the Stack, so this Publish will be a conflict.
  psql(`update public.stacks set theme_emoji = '✈️' where id = '${sid}'`, false);
  await openTab("theme");
  await page.getByRole("radio", { name: "Mint", exact: true }).click();
  await page.keyboard.press("Escape");
  await publish();
  const conflict = await page.getByText("This stack changed on another device").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  await sheet.getByRole("button", { name: "Cancel and keep editing" }).click();
  const draft = JSON.parse(sql(`select content from public.drafts where edit_of = '${sid}'`) || "null");
  await page.goto(page.url());
  await page.locator("[data-finalize]").waitFor({ timeout: 10000 }).catch(async () => toFinalize());
  const value = await tabValue("theme");
  const live8 = row(sid);
  check(
    "V8-14. Picking a colour and tapping Publish at once, then a conflict and Cancel: the colour is in the edit draft, a refresh shows it on the Theme tab (Mint), and the live Stack is unchanged",
    conflict && draft?.theme?.color === "#8fe0b8" && value.endsWith("Mint") && live8.theme_emoji === "✈️" && live8.theme_color !== "#8fe0b8",
    JSON.stringify({ conflict, draft: draft?.theme, value, live: [live8.theme_emoji, live8.theme_color] }),
  );
}

// V8-15: a successful attempt stays done. Forced attempt A (Replace with my version) succeeds; edit B publishes newer
// changes; A's request is replayed exactly (its payload and force flag): it returns without writing, and B stays.
{
  // The edit draft left by V8-14 began before the Stack changed, so publishing it is a conflict: Replace (force).
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Forced A.");
  await page.waitForTimeout(1600);
  await toFinalize();
  const sent = [];
  await page.route(
    "**/rest/v1/rpc/publish_stack_edit*",
    async (route) => {
      const q = route.request();
      sent.push({ url: q.url(), headers: q.headers(), body: q.postData() });
      await route.continue();
    },
    { times: 2 },
  );
  await publish();
  await sheet.getByRole("button", { name: "Replace with my version" }).click();
  const liveA = await live();
  const a = sent.find((r) => JSON.parse(r.body).p_force === true);
  const afterA = row(sid);
  // Edit B: newer changes, published normally.
  await editFromStack(sid);
  await page.getByLabel("Description").fill("Newer B.");
  await page.waitForTimeout(1600);
  await toFinalize();
  await openTab("theme");
  await page.getByRole("radio", { name: "Art & Design emoji" }).click();
  await page.keyboard.press("Escape");
  await publish();
  const liveB = await live();
  const b = row(sid);
  // Replay A exactly as it was sent.
  const replayed = a ? await replay(a) : { status: 0, text: "A not captured" };
  const after = row(sid);
  check(
    "V8-15. Forced attempt A (Replace with my version) publishes; B then publishes newer changes; replaying A with its original payload and force flag returns without writing, and B's description, theme and version stay",
    liveA && afterA.description === "Forced A." && !!a && liveB && b.description === "Newer B." && b.theme_emoji === "🎨" && replayed.status === 200 &&
      after.description === "Newer B." && after.theme_emoji === "🎨" && after.edited_at === b.edited_at && after.updated_at === b.updated_at,
    JSON.stringify({ liveA, forced: !!a, liveB, replay: `${replayed.status} ${replayed.text.slice(0, 60)}`, after: [after.description, after.theme_emoji, after.edited_at === b.edited_at] }),
  );
}

// V8-11 (database): owner-only, version-checked, atomic; the old apply_stack_edit can't resurface; counts don't move
// the version. Each call is rolled back.
{
  const r = row(sid);
  const secs = JSON.stringify(r.sections).replace(/'/g, "''");
  const call = (title, base, vis, force = "false") =>
    `select public.publish_stack_edit('${sid}', ${base}, '${title}', 'x', '${secs}'::jsonb, '${vis}', '🍜', '#f6c45d', true, 'Mexico City', array['Food & Drink'], gen_random_uuid(), ${force})`;
  const base = `'${r.edited_at}'::timestamptz`;
  const res = {
    other: firstError(asUser(uidB, call("Hijacked", base, "private"))),
    otherStatus: asUser(uidB, `select public.edit_status('${sid}', gen_random_uuid())`),
    stale: firstError(asUser(uid, call("Stale", "'2000-01-01'::timestamptz", "private"))),
    force: asUser(uid, `${call("Forced", "'2000-01-01'::timestamptz", "private", "true")} is not null`),
    ok: asUser(uid, `${call("Fine", base, "public")} is not null`),
    // A rule fails (61-character title): nothing is written, not even privacy.
    atomic: (() => {
      // Without stopping at the error, so the Stack can be read after it (in the same rolled-back transaction).
      const out = execFileSync("psql", ["-X", "-At", "-q", DB], {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "ignore"],
        input: `begin;\nset local role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) is not null as ok \\g /dev/null\nsavepoint a;\n${call("T".repeat(61), base, "private")};\nrollback to savepoint a;\nselect visibility || '|' || title from public.stacks where id = '${sid}';\nrollback;\n`,
      }).trim();
      return out.split("\n").pop();
    })(),
    gone: firstError(asUser(uid, call("Gone", base, "public"), `delete from public.stacks where id = '${sid}';\n`)),
    share: asUser(
      uid,
      `select public.apply_stack_edit('${sid}', 'Shared', 'x', '${secs}'::jsonb, true, 'New note') is not null as ok \\g /dev/null\nselect coalesce(shared_at::text, 'null') || '|' || coalesce(update_note, '') || '|' || coalesce(profile_position::text, 'null') || '|' || title from public.stacks where id = '${sid}'`,
    ),
  };
  // Counts: as the database owner, a count change leaves edited_at alone.
  const countsSame = (() => {
    const t = execFileSync("psql", ["-X", "-At", "-q", DB], {
      encoding: "utf8",
      input: `begin;\nupdate public.stacks set likes_count = likes_count + 5, saves_count = saves_count + 1 where id = '${sid}';\nselect edited_at = '${r.edited_at}'::timestamptz from public.stacks where id = '${sid}';\nrollback;\n`,
    }).trim();
    return t.endsWith("t");
  })();
  const after = row(sid);
  check(
    "V8-11. In the database: another account can't publish an edit to A's Stack or stop its edits (stack not found, gone); a stale version is refused (this stack changed on another device) and force replaces it; a failing rule writes nothing, not even privacy; a deleted Stack is refused; the old apply_stack_edit with p_share saves without a shared date, note or profile change; counts don't move the version",
    res.other.includes("stack not found") && res.otherStatus === "gone" && res.stale.includes("this stack changed on another device") && res.force.endsWith("t") && res.ok.endsWith("t") &&
      res.atomic.endsWith(`${r.visibility}|${r.title}`) && res.gone.includes("stack not found") &&
      res.share.endsWith(`null||${r.profile_position ?? "null"}|Shared`) && countsSame && after.edited_at === r.edited_at && after.title === r.title,
    JSON.stringify({ ...res, countsSame }),
  );
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
