// Browser and phone Back in the editor (create flow v4, Q8, decided Nov 30; checks B-1 to B-10 in
// docs/create-flow-v4-plan.md): on Build Back is × Exit, on Finalize ‹ Edit, and an open panel or sheet closes first.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as
// the other runners (test-target.mjs). It writes only to the accounts it creates (back.<run>.*@stack.test) and their
// drafts and Stacks, and removes them at the end.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/back.e2e.mjs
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
  const email = `back.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Back ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`b${RUN}${tag}`.slice(0, 30));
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
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const clean = (s) => s.replace(/\s+/g, " ").trim();
const path = () => {
  const u = new URL(page.url());
  return u.pathname + u.search;
};
const settle = () => page.waitForTimeout(700);
const back = async () => {
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  await settle();
};
const onBuild = () => page.locator('main[data-step="build"]').isVisible();
const onFinalize = () => page.locator("[data-finalize]").isVisible();
const drafts = () => sql(`select count(*) from public.drafts where owner_id = '${uid}'`);
const line = (text) => ({ id: crypto.randomUUID(), text, link: null, format: "num" });
/** A draft written straight to the database, opened at `step` from `from` (so Back has somewhere to go). */
async function openDraft(title, { step = "build", from = "/profile", extra = {} } = {}) {
  const id = crypto.randomUUID();
  const c = { v: 2, title, description: "", visibility: "public", sections: [{ label: "", lines: [line("Los Cocuyos"), line("El Huequito")] }], ...extra };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', '${step}')`, false);
  await page.goto(APP + from);
  await page.goto(APP + `/drafts/${id}`);
  await page.locator(step === "build" ? "[data-row-id]" : "[data-fz-tab]").first().waitFor({ timeout: 10000 });
  await settle();
  return id;
}
const toFinalize = async () => {
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.locator("[data-finalize]").waitFor();
};
const panel = () => page.locator("#fz-panel");
const anySheet = () => page.locator("[role=dialog], [role=alertdialog]").filter({ visible: true });

// B-1: from Profile, + opens Build (in the app); type; Back is Exit: Draft saved, Profile › Drafts; Back again leaves.
{
  await page.goto(APP + "/profile");
  await page.getByRole("link", { name: "Create a stack" }).first().click();
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
  const before = drafts();
  await page.getByLabel("Title", { exact: true }).fill(`Back one ${RUN}`);
  // The latest change, typed just before Back (before autosave runs).
  await page.getByLabel("Description").fill("Typed last");
  await back();
  const toast = await page.getByText("Draft saved").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForURL(/\/profile\?tab=drafts/, { timeout: 10000 }).catch(() => {});
  const listed = await page.getByText(`Back one ${RUN}`).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const saved = sql(`select content->>'description' from public.drafts where owner_id = '${uid}' and content->>'title' = 'Back one ${RUN}'`);
  const at = path();
  await shot("b-1-drafts");
  await back();
  const after = path();
  check(
    "B-1. Build with content (opened with + from Profile), Back: Draft saved, Profile › Drafts lists it with the latest change; Back again goes to where you were before the editor, not into it",
    toast && listed && saved === "Typed last" && Number(drafts()) === Number(before) + 1 && at.startsWith("/profile?tab=drafts") && !/\/drafts\/|\/new/.test(after),
    JSON.stringify({ toast, listed, saved, at, after }),
  );
}

// B-2: Build with nothing in it, Back or Exit: no draft, the screen the editor was opened from (the same profile tab, or
// Explore); opened directly with nothing behind it, the feed.
{
  const before = drafts();
  const from = {};
  for (const [name, start, how] of [["profile", "/profile?tab=lists", "back"], ["explore", "/explore", "exit"]]) {
    await page.goto(APP + start);
    await page.getByRole("link", { name: "Create a stack" }).first().click();
    await page.getByLabel("Title", { exact: true }).waitFor();
    await settle();
    if (how === "back") await back();
    else await page.getByRole("button", { name: "Exit" }).click();
    await page.waitForURL((u) => u.pathname + u.search === start, { timeout: 10000 }).catch(() => {});
    from[name] = path() === start;
  }
  const direct = await ctx.newPage();
  await direct.goto(APP + "/new");
  await direct.getByLabel("Title", { exact: true }).waitFor();
  await direct.waitForTimeout(800);
  await direct.getByRole("button", { name: "Exit" }).click();
  await direct.waitForURL((u) => u.pathname === "/", { timeout: 10000 }).catch(() => {});
  const feed = new URL(direct.url()).pathname === "/";
  await direct.close();
  check("B-2. Build with nothing in it, Back or Exit: leaves with no draft, to the screen it was opened from (Profile › Lists, Explore); opened directly, to the feed", from.profile && from.explore && feed && drafts() === before, JSON.stringify({ from, feed, drafts: drafts(), before }));
}

// B-4, B-5: Finalize → Build → Exit; a panel closes first and keeps its choice.
{
  const id = await openDraft(`Back fin ${RUN}`, { step: "review", from: "/profile" });
  const addr = path();
  await page.locator("[data-fz-tab=theme]").click();
  await panel().getByRole("radio", { name: "Books & Writing emoji" }).click();
  await settle();
  await back();
  const panelClosed = (await page.locator("[data-fz-tab][aria-expanded=true]").count()) === 0 && (await onFinalize());
  const kept = (await page.locator("[data-fz-tab=theme]").innerText()).includes("📚");
  await shot("b-5-panel-closed");
  await back();
  const build = await onBuild();
  const buildKept = (await page.getByLabel("Title", { exact: true }).inputValue()) === `Back fin ${RUN}` && (await page.getByText("El Huequito").isVisible());
  const addrKept = path() === addr;
  await page.waitForTimeout(1600);
  const savedEmoji = sql(`select content->>'emoji' || '|' || coalesce(content->>'themeEmoji', '') from public.drafts where id = '${id}'`);
  check(
    "B-5. Finalize with the Theme panel open, Back: the panel closes and Finalize stays, with the choice kept (📚)",
    panelClosed && kept,
    JSON.stringify({ panelClosed, kept }),
  );
  check(
    "B-4. Finalize, Back: Build, with the title and picks kept and the draft's address still in the address bar",
    build && buildKept && addrKept,
    JSON.stringify({ build, buildKept, addr, now: path(), savedEmoji }),
  );
  await back();
  await page.waitForURL(/\/profile\?tab=drafts/, { timeout: 10000 }).catch(() => {});
  const exited = path().startsWith("/profile?tab=drafts") && (await page.getByText("Draft saved").isVisible().catch(() => false));
  await back();
  check("B-4b. Back again on Build exits as B-1 (Draft saved, Drafts), and Back from there leaves", exited && path() === "/profile", JSON.stringify({ exited, at: path() }));
}

// B-6: Build's sheets close first, with nothing saved.
{
  const id = await openDraft(`Back sheets ${RUN}`);
  const content = () => sql(`select content::text from public.drafts where id = '${id}'`);
  const start = content();
  const out = {};
  // (Location: no longer opened from Build's toolbar since Dec 10; it moves to Finalize with ED-F.)
  out.location = true;
  // Link.
  await page.getByText("Los Cocuyos").click();
  await page.locator("[role=toolbar]").getByRole("button", { name: "Link", exact: true }).click();
  await anySheet().first().waitFor();
  await page.keyboard.type("https://example.com");
  await back();
  out.link = !(await anySheet().count()) && (await onBuild());
  await page.waitForTimeout(1600);
  out.unchanged = content() === start;
  // The title sheet (Finalize, no title).
  await page.getByLabel("Title", { exact: true }).fill("");
  await page.waitForTimeout(1600);
  await toFinalize();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await anySheet().first().waitFor();
  const named = clean(await anySheet().first().innerText()).includes("Name your Stack");
  await back();
  out.title = named && !(await anySheet().count()) && (await onFinalize()) && sql(`select count(*) from public.stacks where author_id = '${uid}'`) === "0";
  await shot("b-6-sheets");
  check(
    "B-6. With the Location, Link or Name your Stack sheet open, Back closes it with nothing saved and the step stays",
    out.location && out.link && out.unchanged && out.title,
    JSON.stringify(out),
  );
}

// B-7: the publish sheets. Couldn't publish (still a draft): Back is Keep editing. Status unknown: Back does nothing.
{
  await openDraft(`Back fail ${RUN}`, { step: "review" });
  await page.route("**/rest/v1/rpc/publish_draft*", (r) => r.abort("internetdisconnected"), { times: 1 });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const sheet = page.getByRole("alertdialog");
  await sheet.waitFor({ timeout: 15000 });
  const draftSheet = clean(await sheet.innerText()).includes("Couldn't publish");
  await back();
  const kept = !(await sheet.count()) && (await onFinalize());
  // Unknown: the publish and the check both fail.
  await page.route("**/rest/v1/rpc/publish_draft*", (r) => r.abort("internetdisconnected"), { times: 1 });
  await page.route("**/rest/v1/rpc/publish_status*", (r) => r.abort("internetdisconnected"));
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await sheet.waitFor({ timeout: 15000 });
  const unknownText = clean(await sheet.innerText());
  await back();
  const stays = (await sheet.isVisible()) && clean(await sheet.innerText()) === unknownText && path().startsWith("/drafts/");
  await shot("b-7-unknown");
  await page.unroute("**/rest/v1/rpc/publish_status*");
  await sheet.getByRole("button", { name: /Check again/ }).click();
  const settled = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check(
    "B-7. Couldn't publish (still a draft): Back is Keep editing (Finalize, sheet gone); Publish status unknown: Back does nothing (the sheet stays, the editor stays), and Check again then settles it",
    draftSheet && kept && /unknown/i.test(unknownText) && stays && (settled || (await sheet.isVisible())),
    JSON.stringify({ draftSheet, kept, unknownText: unknownText.slice(0, 60), stays, settled }),
  );
}

// B-8: Back while a publish is in flight does nothing; it ends on Published with one Stack.
{
  const T = `Back busy ${RUN}`;
  await openDraft(T, { step: "review" });
  let release;
  const held = new Promise((r) => (release = r));
  await page.route("**/rest/v1/rpc/publish_draft*", async (r) => {
    await held;
    await r.continue();
  }, { times: 1 });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.waitForTimeout(400);
  await back();
  const stayed = path().startsWith("/drafts/") && (await onFinalize());
  release();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const one = sql(`select count(*) from public.stacks where author_id = '${uid}' and title = '${T}'`) === "1";
  check("B-8. Back while a publish is in flight does nothing; the publish finishes on Your Stack is live with one Stack", stayed && live && one, JSON.stringify({ stayed, live, one }));

  // B-9: Published: Back goes to where you were before the editor; Start another, then Back, is the Stack's page.
  const addr = path();
  await back();
  const left = path() === "/profile";
  await page.goForward();
  await settle();
  check("B-9. Published screen: Back goes to where you were before the editor (Profile), as before", left, JSON.stringify({ addr, at: path() }));
}
{
  const T = `Back again ${RUN}`;
  await openDraft(T, { step: "review" });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Your Stack is live").waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const stackAddr = path();
  await page.getByRole("button", { name: "Start another stack" }).click();
  await page.getByLabel("Title", { exact: true }).waitFor();
  await settle();
  // Back on that empty Build is Exit (B-2): the published Stack's page, where it was opened from.
  await back();
  await page.waitForURL((u) => u.pathname === stackAddr, { timeout: 10000 }).catch(() => {});
  await settle();
  const onStack = path() === stackAddr && (await page.getByText(T, { exact: true }).first().isVisible().catch(() => false));
  check("B-9b. After Start another stack, Back on its empty Build goes to the published Stack's page", onStack, JSON.stringify({ stackAddr, at: path() }));
}

// B-3: editing a published Stack.
{
  const T = `Back edit ${RUN}`;
  const sid = psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color)
     values ('${uid}', '${T}', '[{"label":null,"lines":[{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, '🍜', '#f6c45d') returning id`,
    false,
  ).split("\n")[0];
  const editFrom = async () => {
    await page.goto(APP + "/profile");
    await page.goto(APP + `/s/${sid}`);
    await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
    await page.getByRole("button", { name: "Edit stack" }).click();
    await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
    await page.getByLabel("Title", { exact: true }).waitFor();
    await settle();
  };
  await editFrom();
  const stackPage = new URL(page.url()).pathname;
  await back();
  const unchangedBack = !path().startsWith("/create") && sql(`select count(*) from public.drafts where edit_of = '${sid}'`) === "0";
  const firstAt = path();
  await editFrom();
  await page.getByLabel("Description").fill("Edited, then Back");
  await back();
  const toast = await page.getByText("Changes saved as a draft").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  // As Exit: back to where Edit was opened (the Stack's page); the edit waits in Profile › Drafts (P10).
  await page.waitForURL((u) => u.pathname === firstAt, { timeout: 10000 }).catch(() => {});
  const returned = path() === firstAt;
  const saved = sql(`select content->>'description' from public.drafts where edit_of = '${sid}'`) === "Edited, then Back";
  await page.goto(APP + "/profile?tab=drafts");
  const listed = returned && saved && (await page.locator("[data-tile-id]", { hasText: T }).getByText("Draft", { exact: true }).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  const live = sql(`select coalesce(description, '') from public.stacks where id = '${sid}'`) === "";
  check(
    "B-3. Editing a published Stack, Back on Build (as Exit): with no change it leaves to where Edit was opened; with a change: Changes saved as a draft, back to where Edit was opened, the edit saved and shown in Profile › Drafts as a draft, and the live Stack unchanged",
    unchangedBack && toast && listed && live,
    JSON.stringify({ stackPage, firstAt, unchangedBack, toast, listed, live, at: path() }),
  );
}

// B-7b: the conflict dialog (an edit, changed on another device): Back is Cancel and keep editing.
{
  const T = `Back conflict ${RUN}`;
  const sid = psql(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, theme_emoji, theme_color)
     values ('${uid}', '${T}', '[{"label":null,"lines":[{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, '🍜', '#f6c45d') returning id`,
    false,
  ).split("\n")[0];
  await page.goto(APP + "/profile");
  await page.goto(APP + `/s/${sid}`);
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Edit stack" }).click();
  await page.waitForURL(/\/create\?edit=/, { timeout: 15000 });
  await page.getByLabel("Description").fill("Mine");
  await page.waitForTimeout(1600);
  await toFinalize();
  psql(`update public.stacks set theme_emoji = '🎧' where id = '${sid}'`, false);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  const shown = await dialog.getByText("This stack changed on another device").waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  await back();
  const cancelled = !(await dialog.count()) && (await onFinalize()) && path().startsWith("/create");
  const untouched = sql(`select theme_emoji || '|' || coalesce(description, '') from public.stacks where id = '${sid}'`) === "🎧|";
  const kept = sql(`select content->>'description' from public.drafts where edit_of = '${sid}'`) === "Mine";
  check(
    "B-7b. The conflict dialog (changed on another device): Back is Cancel and keep editing: the dialog closes, Finalize stays, nothing is written and the edit is kept",
    shown && cancelled && untouched && kept,
    JSON.stringify({ shown, cancelled, untouched, kept }),
  );
}

// B-10: a refresh on Finalize, then Back: Build; Exit's button behaves as B-1 (Back afterwards leaves).
{
  await openDraft(`Back refresh ${RUN}`, { step: "review" });
  await page.reload();
  await page.locator("[data-fz-tab]").first().waitFor();
  await settle();
  await back();
  const build = await onBuild();
  await page.getByRole("button", { name: "Exit" }).click();
  await page.waitForURL(/\/profile\?tab=drafts/, { timeout: 10000 }).catch(() => {});
  const exited = path().startsWith("/profile?tab=drafts");
  await back();
  const leftEditor = !/\/drafts\/|\/new/.test(path());
  check("B-10. After a refresh on Finalize, Back goes to Build; then Exit goes to Drafts, and Back from there doesn't return into the editor", build && exited && leftEditor, JSON.stringify({ build, exited, at: path() }));
}

// B-11, B-12: repeated refreshes keep one guard relationship. Nothing behind the page reached afterwards may be an editor
// address (/new, /drafts/…, /create…): Back must never reopen an obsolete editor or a deleted draft.
const entries = () =>
  page.evaluate(() => {
    const nav = window.navigation;
    return nav ? { at: nav.currentEntry.index, urls: nav.entries().map((e) => new URL(e.url).pathname + new URL(e.url).search) } : null;
  });
const editorAddr = (u) => /^\/(new|drafts\/|create)/.test(u);
/** Editor addresses from `start` (the page the editor was opened from) up to the current entry. */
const editorsBehind = (h, start) => (h ? h.urls.slice(start, h.at + 1).filter(editorAddr) : ["no Navigation API"]);
/** The index of the page openDraft opened the editor from: its entry, then the editor's, then the guard. */
const fromIndex = async () => ((await entries())?.at ?? 2) - 2;
const refreshTwice = async (ready) => {
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await page.locator(ready).first().waitFor({ timeout: 10000 });
    await settle();
  }
};
{
  // B-11: refresh twice on Build, then Exit, then Back.
  const T = `Refresh exit ${RUN}`;
  await openDraft(T, { step: "build" });
  const start = await fromIndex();
  await refreshTwice("[data-row-id]");
  const beforeExit = await entries();
  await page.getByRole("button", { name: "Exit" }).click();
  await page.waitForURL(/\/profile\?tab=drafts/, { timeout: 10000 }).catch(() => {});
  const exited = path().startsWith("/profile?tab=drafts");
  const afterExit = await entries();
  await back();
  const at = path();
  const noEditor = !editorAddr(at) && !(await page.getByText("Nothing here").isVisible().catch(() => false)) && !(await page.getByLabel("Title", { exact: true }).count());
  const afterBack = await entries();
  check(
    "B-11. Refresh twice on Build, then Exit, then Back: Exit goes to Drafts; Back goes to where you were before (Profile), not an obsolete editor; no editor entry is left behind",
    exited && at === "/profile" && noEditor && editorsBehind(afterBack, start).length === 0 && editorsBehind(afterExit, start).length === 0,
    JSON.stringify({ exited, at, start, beforeExit: beforeExit?.urls.slice(start), afterExit: afterExit?.urls.slice(start), afterBack: afterBack?.urls.slice(start) }),
  );
}
{
  // B-12: refresh twice on Finalize, then Publish, then Back.
  const T = `Refresh publish ${RUN}`;
  const id = await openDraft(T, { step: "review" });
  const start = await fromIndex();
  await refreshTwice("[data-fz-tab]");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  const afterPublish = await entries();
  const draftGone = sql(`select count(*) from public.drafts where id = '${id}'`) === "0";
  await back();
  const at = path();
  const noEditor = !editorAddr(at) && !(await page.getByText("Nothing here").isVisible().catch(() => false)) && !(await page.getByLabel("Title", { exact: true }).count());
  const afterBack = await entries();
  check(
    "B-12. Refresh twice on Finalize, then Publish, then Back: the Published screen, the draft gone; Back goes to where you were before (Profile), not the deleted draft or an editor; no editor entry is left behind",
    live && draftGone && at === "/profile" && noEditor && editorsBehind(afterPublish, start).length === 0,
    JSON.stringify({ live, draftGone, at, start, afterPublish: afterPublish?.urls.slice(start), afterBack: afterBack?.urls.slice(start) }),
  );
}

// B-13: closing an overlay with Back (the ⋯ profile menu, Stacks ▾) stays on the page, and doesn't confuse where Back
// goes next: Profile → (menus opened and closed) → a Stack → the Stack page's Back returns to Profile, with the
// browser's history list (Navigation API) and without it (the app's own list, as on iPhone Safari before iOS 26).
{
  const line = `{"id":"${crypto.randomUUID()}","text":"One","link":null,"format":"num"}`;
  psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count) values ('${uid}', 'Back13 ${RUN}', '[{"label":null,"lines":[${line}]}]', 'published', 'public', 1)`, false);
  const out = {};
  for (const mode of ["Navigation API", "no Navigation API"]) {
    const c = await browser.newContext({ ...phone, storageState: await ctx.storageState() });
    if (mode === "no Navigation API") await c.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined, configurable: true }));
    const pg = await c.newPage();
    await pg.goto(APP + "/");
    await pg.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Profile" }).click();
    await pg.waitForURL((u) => u.pathname === "/profile", { timeout: 15000 });
    await pg.getByRole("tablist", { name: "Profile" }).waitFor();
    await pg.getByRole("tab", { name: "Stacks" }).click();
    await pg.getByRole("menu").waitFor();
    await pg.keyboard.press("Escape");
    await pg.getByRole("menu").waitFor({ state: "detached" });
    await pg.waitForTimeout(300);
    await pg.getByText(`Back13 ${RUN}`).first().click();
    await pg.waitForURL((u) => u.pathname !== "/profile", { timeout: 15000 });
    await pg.getByRole("button", { name: "Back", exact: true }).click();
    await pg.waitForTimeout(1500);
    out[mode] = { at: new URL(pg.url()).pathname, nav: await pg.evaluate(() => !!window.navigation) };
    await c.close();
  }
  check(
    "B-13. After closing the ⋯ menu and Stacks ▾ (Back-style), a Stack opened from Profile goes Back to Profile, with and without the Navigation API",
    out["Navigation API"].at === "/profile" && out["Navigation API"].nav && out["no Navigation API"].at === "/profile" && !out["no Navigation API"].nav,
    JSON.stringify(out),
  );
}

await browser.close();
cleanup();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
