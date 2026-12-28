// Duplicate (docs/party-mode-build-plan.md › Task 14, replaced Dec 5; checks DU-1 to DU-6, DU-3b, DU-8 to DU-12): your own Stack's ⋯ and your
// profile's press-and-hold sheet have Duplicate; it opens the editor with a copy ("{title} (copy)", everything else
// the same, new pick ids), saved only once changed, published as an independent Stack; nothing of someone else's is
// copied; no Remix anywhere.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (dup.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/duplicate.e2e.mjs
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
async function signUp(page, tag, name) {
  const email = `dup.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`d${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxO = await browser.newContext(phone);
const page = await ctxO.newPage();
const uidO = await signUp(page, "o", "Dana Owner");
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const where = () => new URL(page.url()).pathname + new URL(page.url()).search;

// O's weekly Stack: everything set (description, two sections, a pick with a note, a link and tags, a theme, a
// category, a city, Invite Only) and some engagement; plus a plain Public one for the profile's hold sheet.
const pid = (n) => `d0c0e700-0000-4000-8000-${RUN.padStart(9, "0").slice(-9)}${String(n).padStart(3, "0")}`.replace(/[^0-9a-f-]/g, "0");
const TITLE = `Week 12 picks ${RUN}`;
const SID = psql(
  `insert into public.stacks (author_id, title, description, sections, status, visibility, line_count, published_at, theme_emoji, theme_color, categories, location, is_place)
   values ('${uidO}', '${TITLE}', 'What I loved this week', '[{"label":"Eat","lines":[{"id":"${pid(1)}","text":"Hanky Panky","note":"Book ahead","links":[{"url":"https://example.com/hp","name":"Site"}],"tags":["$$"],"format":"num"},{"id":"${pid(2)}","text":"Baltra Bar","link":null,"format":"num"}]},{"label":"Read","lines":[{"id":"${pid(3)}","text":"Zen and the Art","link":null,"format":"num"}]}]',
   'published', 'unlisted', 3, now(), '🍜', '#f6c45d', '{"Food & Drink"}', 'Mexico City', true) returning id`,
  false,
).split("\n")[0];
const PUB = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidO}', 'Weekly public ${RUN}', '[{"label":null,"lines":[{"id":"${pid(9)}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, now()) returning id`,
  false,
).split("\n")[0];
const slugOf = (id) => sql(`select slug from public.stacks where id = '${id}'`);
const stackUrl = (id) => `/${handleO}/${slugOf(id)}`;
// A visitor V with a Stack of their own.
const ctxV = await browser.newContext(phone);
const pageV = await ctxV.newPage();
const uidV = await signUp(pageV, "v", "Vic Visitor");
const VID = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidV}', 'Vic only ${RUN}', '[{"label":null,"lines":[{"id":"${pid(20)}","text":"Vic secret pick","link":null,"format":"num"}]}]', 'published', 'public', 1, now()) returning id`,
  false,
).split("\n")[0];
const drafts = () => sql(`select count(*) from public.drafts where owner_id = '${uidO}'`);

// ── DU-1: Duplicate on your own Stack's ⋯ and on your profile's hold sheet; not on someone else's. ──
const du1 = {};
await page.goto(APP + stackUrl(SID));
await page.getByRole("heading", { level: 1, name: TITLE }).waitFor();
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
du1.stackMenu = await page.getByRole("button", { name: "Duplicate" }).isVisible();
du1.order = await page.getByRole("dialog").getByRole("button").evaluateAll((bs) => bs.slice(0, 2).map((b) => b.innerText.replace(/\s+/g, " ").trim()));
await shot("du-1-menu");
await page.keyboard.press("Escape");
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(700);
const tile = page.locator("[data-tile-id]", { hasText: `Weekly public ${RUN}` }).first();
await tile.scrollIntoViewIfNeeded();
const b = await tile.boundingBox();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
await page.mouse.down();
await page.waitForTimeout(650);
await page.mouse.up();
const holdSheet = page.getByRole("dialog", { name: `Actions for Weekly public ${RUN}` });
await holdSheet.waitFor();
du1.holdRow = await holdSheet.getByRole("button", { name: /^⧉?\s*Duplicate/ }).count();
await shot("du-1-hold");
await page.keyboard.press("Escape");
await pageV.goto(APP + stackUrl(PUB));
await pageV.getByRole("heading", { level: 1 }).waitFor();
du1.visitorMore = await pageV.getByRole("button", { name: "More options" }).count();
du1.visitorOwnMenu = await pageV.getByRole("button", { name: "Edit, visibility and delete" }).count();
du1.visitorDuplicate = await pageV.getByRole("button", { name: "Duplicate" }).count();
check(
  "DU-1. Your own Stack's ⋯ has Edit stack then Duplicate; your profile's hold sheet has Duplicate; someone else's Stack has neither",
  du1.stackMenu && /Edit stack/.test(du1.order[0]) && /Duplicate/.test(du1.order[1]) && du1.holdRow === 1 && du1.visitorMore === 1 && du1.visitorOwnMenu === 0 && du1.visitorDuplicate === 0,
  JSON.stringify(du1),
);

// ── DU-12: the hold's own release does nothing, however long held; the next tap counts at once. ──
const du12 = {};
for (const n of [1, 2, 3]) psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidO}', 'Grid ${n} ${RUN}', '[{"label":null,"lines":[{"id":"${pid(50 + n)}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, now() - interval '${n} minutes')`, false);
try {
  await page.goto(APP + "/profile");
  await page.getByRole("tablist", { name: "Profile" }).waitFor();
  await page.waitForTimeout(700);
  // Where Pin to top sits once a hold sheet is open (measured on one, then closed).
  const firstTile = page.locator("[data-tile-id]").first();
  const fb = await firstTile.boundingBox();
  await page.mouse.move(fb.x + fb.width / 2, fb.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  const anySheet = page.getByRole("dialog", { name: /^Actions for / });
  await anySheet.waitFor();
  const pinBox = await anySheet.getByRole("button", { name: /Pin to top/ }).boundingBox();
  await page.keyboard.press("Escape");
  await anySheet.waitFor({ state: "detached" });
  const pinY = pinBox.y + pinBox.height / 2;
  // A tile under that spot: holding it there, the sheet opens with Pin to top under the finger.
  const boxes = await page.locator("[data-tile-id]").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { id: el.getAttribute("data-tile-id"), title: el.innerText.split("\n").find((t) => /Grid|Weekly/.test(t)) ?? "", x: r.x, y: r.y, w: r.width, h: r.height }; }));
  const under = boxes.find((t) => t.y + 3 < pinY && pinY < t.y + t.h - 3);
  du12.found = !!under;
  if (!under) du12.layout = { pinY: Math.round(pinY), tiles: boxes.map((t) => [t.title, Math.round(t.y), Math.round(t.h)]) };
  const title = under.title.trim();
  const x = under.x + under.w / 2;
  const pinsBefore = sql(`select count(*) from public.profile_pins where owner_id = '${uidO}'`);
  const cdp = await ctxO.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: pinY }] });
  await page.waitForTimeout(650 + 1000); // the sheet opens at 450 ms; held a second past that
  du12.openWhileHeld = await page.getByRole("dialog", { name: `Actions for ${title}` }).isVisible();
  du12.pinUnderFinger = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("button")?.innerText.replace(/\s+/g, " ").trim() ?? null, [x, pinY]);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(800);
  du12.afterRelease = {
    open: await page.getByRole("dialog", { name: `Actions for ${title}` }).isVisible(),
    pinnedToast: await page.getByText("Pinned to the top of your profile").count(),
    pins: sql(`select count(*) from public.profile_pins where owner_id = '${uidO}'`),
  };
  // The next tap, right away: Duplicate opens the editor.
  const t0 = Date.now();
  await page.getByRole("dialog", { name: `Actions for ${title}` }).getByRole("button", { name: /Duplicate/ }).click();
  await page.waitForURL("**/new?duplicate=**", { timeout: 10000 });
  du12.tapMs = Date.now() - t0;
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
  du12.editorTitle = await page.getByLabel("Title", { exact: true }).inputValue();
  du12.pinsBefore = pinsBefore;
  // Leave the untouched copy (no draft), back to the profile.
  await page.getByRole("button", { name: "Exit" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/new"), { timeout: 10000 }).catch(() => {});
  du12.title = title;
} catch (e) {
  du12.error = String(e.message || e).split("\n")[0];
}
check(
  "DU-12. Held a second past the hold sheet opening and released with the finger over Pin to top: nothing is pinned and the sheet stays open; tapping Duplicate right after opens the editor with the copy",
  !du12.error && du12.found && du12.openWhileHeld && /Pin to top/.test(du12.pinUnderFinger ?? "") && du12.afterRelease.open && du12.afterRelease.pinnedToast === 0 &&
    du12.afterRelease.pins === du12.pinsBefore && du12.editorTitle === `${du12.title} (copy)`,
  JSON.stringify(du12),
);

// ── DU-2, DU-3: the copy in the editor, unsaved until changed. ──
const du2 = {};
await page.goto(APP + stackUrl(SID));
await page.getByRole("heading", { level: 1, name: TITLE }).waitFor();
await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
await page.getByRole("button", { name: "Duplicate" }).click();
await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
await page.waitForTimeout(1500);
// Everything shown, typed fields included (section names and the description are fields).
const body = (await page.locator("body").innerText()) + "\n" + (await page.locator("input, textarea").evaluateAll((els) => els.map((e) => e.value).join("\n")));
du2.editor = {
  at: where(),
  title: await page.getByLabel("Title", { exact: true }).inputValue(),
  picks: ["Hanky Panky", "Baltra Bar", "Zen and the Art", "Book ahead", "Eat", "Read"].filter((t) => !body.includes(t)),
  description: body.includes("What I loved this week") || (await page.locator("textarea").evaluateAll((els) => els.some((e) => e.value === "What I loved this week"))),
};
du2.unsaved = { drafts: drafts(), at: where() };
await shot("du-2-editor");
// The first change: then it's a draft.
await page.getByLabel("Title", { exact: true }).fill(`Week 13 picks ${RUN}`);
await page.waitForURL("**/drafts/**", { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(800);
du2.saved = { at: where(), drafts: drafts(), remix: sql(`select coalesce(remixed_from::text, 'none') from public.drafts where owner_id = '${uidO}'`) };
check(
  "DU-2. Duplicate opens the editor at Build with \"{title} (copy)\", the description, both sections and all three picks with their note",
  du2.editor.at === `/new?duplicate=${SID}` && du2.editor.title === `${TITLE} (copy)` && du2.editor.picks.length === 0 && du2.editor.description,
  JSON.stringify(du2.editor),
);
check(
  "DU-3. Nothing is saved until the first change; then it's an ordinary draft at /drafts/{id} with no remix link",
  du2.unsaved.drafts === "0" && du2.unsaved.at === `/new?duplicate=${SID}` && /^\/drafts\/[0-9a-f-]{36}/.test(du2.saved.at) && du2.saved.drafts === "1" && du2.saved.remix === "none",
  JSON.stringify({ unsaved: du2.unsaved, saved: du2.saved }),
);

// ── DU-3b: an untouched duplicate makes no draft, however it's left. (The draft above is published and gone below.) ──
const du3b = {};
const draftsBefore = drafts();
const openCopy = async () => {
  await page.goto(APP + stackUrl(PUB));
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.getByRole("button", { name: "Edit, visibility and delete" }).click();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
};
await openCopy();
await page.getByRole("button", { name: "Exit" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/new"), { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1500);
du3b.exit = { at: where(), drafts: drafts() };
await openCopy();
await page.goBack();
await page.waitForURL((u) => !u.pathname.startsWith("/new"), { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1500);
du3b.back = { at: where(), drafts: drafts() };
await openCopy();
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
await page.waitForTimeout(800);
await page.goBack();
await page.getByText(/1\/2 · Build/).waitFor({ timeout: 5000 }).catch(() => {});
await page.getByRole("button", { name: "Exit" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/new"), { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1500);
du3b.finalizeRoundTrip = { at: where(), drafts: drafts() };
check(
  "DU-3b. A duplicate left without a change makes no draft and goes back to where it was opened: by Exit, by Back, and after going to Finalize and back",
  [du3b.exit, du3b.back, du3b.finalizeRoundTrip].every((x) => x.drafts === draftsBefore && x.at === stackUrl(PUB)),
  JSON.stringify({ draftsBefore, ...du3b }),
);
// ── DU-11: an unchanged duplicate can't be published, even after a change that's undone. ──
const du11 = {};
const stacksOf = () => sql(`select count(*) from public.stacks where author_id = '${uidO}' and status = 'published'`);
const stacksBefore = stacksOf();
try {
await openCopy();
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
const pub = page.getByRole("button", { name: "Publish", exact: true });
du11.faded = await pub.getAttribute("aria-disabled");
await pub.click({ force: true }); // faded (aria-disabled) but still tappable, as on a phone
du11.toast = await page.getByText("Change something first: this is still an exact copy.").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
await page.waitForTimeout(1500);
du11.published = stacksOf();
await shot("du-11-exact-copy");
// A change, then undone: still the same copy.
await page.goBack();
await page.getByText(/1\/2 · Build/).waitFor({ timeout: 5000 }).catch(() => {});
const copyTitle = await page.getByLabel("Title", { exact: true }).inputValue();
await page.getByLabel("Title", { exact: true }).fill(copyTitle + " x");
await page.getByLabel("Title", { exact: true }).fill(copyTitle);
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
du11.undone = await pub.getAttribute("aria-disabled");
await pub.click({ force: true }); // faded (aria-disabled) but still tappable, as on a phone
await page.waitForTimeout(1500);
du11.publishedAfterUndo = stacksOf();
// A real change turns it on (publishing it is DU-4).
await page.goBack();
await page.getByText(/1\/2 · Build/).waitFor({ timeout: 5000 }).catch(() => {});
await page.getByLabel("Title", { exact: true }).fill(copyTitle + " week 2");
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
du11.changed = await pub.getAttribute("aria-disabled");
// That change autosaved a draft; clear it so DU-4 can count drafts (the changed copy's from DU-3 stays).
await page.waitForTimeout(2000);
psql(`delete from public.drafts where owner_id = '${uidO}' and id <> '${du2.saved.at.split("/").pop()}'`, false);
} catch (e) {
  du11.error = String(e.message || e).split("\n")[0];
  du11.published = du11.published ?? stacksOf();
}
check(
  "DU-11. An unchanged duplicate can't be published: Publish is faded and says \"Change something first: this is still an exact copy.\" and nothing is published, also after a change that's undone; a real change turns Publish on",
  !du11.error && du11.faded === "true" && du11.toast && du11.published === stacksBefore && du11.undone === "true" && du11.publishedAfterUndo === stacksBefore && du11.changed === "false",
  JSON.stringify(du11),
);

// Back to the changed copy (its draft) for DU-4.
await page.goto(APP + du2.saved.at);
await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });

// ── DU-4: publish it: a new, independent Stack with everything copied; the original unchanged. ──
const du4 = {};
const before = sql(`select title || '|' || line_count || '|' || sections::text from public.stacks where id = '${SID}'`);
psql(`insert into public.likes (user_id, stack_id) values ('${uidV}', '${SID}')`, false);
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
await shot("du-4-finalize");
await page.getByRole("button", { name: "Publish", exact: true }).click();
du4.live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const NEW = sql(`select id from public.stacks where author_id = '${uidO}' and title = 'Week 13 picks ${RUN}' and status = 'published'`);
du4.copy = sql(`select description || '|' || visibility || '|' || theme_emoji || '|' || theme_color || '|' || array_to_string(categories, ',') || '|' || location || '|' || is_place || '|' || coalesce(forked_from_id::text, 'none') || '|' || likes_count || '|' || forks_count from public.stacks where id = '${NEW}'`);
du4.labels = sql(`select string_agg(sec->>'label', ',' order by ord) from public.stacks s, jsonb_array_elements(s.sections) with ordinality x(sec, ord) where s.id = '${NEW}'`);
du4.newIds = sql(`select string_agg(l->>'id', ',') from public.stacks s, jsonb_array_elements(s.sections) sec, jsonb_array_elements(sec->'lines') l where s.id = '${NEW}'`).split(",");
du4.texts = sql(`select string_agg(l->>'text' || ':' || coalesce(l->>'note', '') || ':' || coalesce(l->'textLinks'->0->>'url', l->'links'->0->>'url', '') || ':' || coalesce(l->'tags'->>0, ''), ' | ' order by sec_ord, l_ord) from public.stacks s, jsonb_array_elements(s.sections) with ordinality sx(sec, sec_ord), jsonb_array_elements(sx.sec->'lines') with ordinality lx(l, l_ord) where s.id = '${NEW}'`);
du4.draftsAfter = drafts();
du4.original = { same: sql(`select title || '|' || line_count || '|' || sections::text from public.stacks where id = '${SID}'`) === before, likes: sql(`select likes_count from public.stacks where id = '${SID}'`), slugs: slugOf(NEW) !== slugOf(SID) };
const oldIds = [pid(1), pid(2), pid(3)];
check(
  "DU-4. Publishing the copy makes a new Stack with its own address: same description, Invite Only, theme, category, city, sections and picks (note, link, tag), new pick ids, no remix link and no counts carried over, and no draft left behind; the original is unchanged and keeps its like",
  du4.live && !!NEW && du4.copy === `What I loved this week|unlisted|🍜|#f6c45d|Food & Drink|Mexico City|true|none|0|0` &&
    du4.texts === "Hanky Panky:Book ahead:https://example.com/hp:$$ | Baltra Bar::: | Zen and the Art:::" && du4.labels === "Eat,Read" && du4.newIds.length === 3 && du4.newIds.every((x) => /^[0-9a-f-]{36}$/.test(x) && !oldIds.includes(x)) &&
    du4.original.same && du4.original.likes === "1" && du4.original.slugs && du4.draftsAfter === "0",
  JSON.stringify(du4),
);

// ── DU-5: someone else's Stack in the address copies nothing; signed out, nothing either. ──
const du5 = {};
await page.goto(APP + `/new?duplicate=${VID}`);
await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
du5.other = { title: await page.getByLabel("Title", { exact: true }).inputValue(), leaked: (await page.locator("body").innerText()).includes("Vic secret pick") };
const html = await (await ctxV.request.get(APP + `/new?duplicate=${SID}`)).text();
du5.otherAccountHtml = ["What I loved this week", "Hanky Panky", TITLE].filter((t) => html.includes(t));
const ctxS = await browser.newContext(phone);
const htmlS = await (await ctxS.request.get(APP + `/new?duplicate=${SID}`)).text();
du5.signedOutHtml = ["What I loved this week", "Hanky Panky", TITLE].filter((t) => htmlS.includes(t));
await ctxS.close();
check(
  "DU-5. Duplicating someone else's Stack by its address opens a blank new Stack with nothing of theirs; another account or a signed-out visitor gets nothing of yours",
  du5.other.title === "" && !du5.other.leaked && du5.otherAccountHtml.length === 0 && du5.signedOutHtml.length === 0,
  JSON.stringify(du5),
);

// ── DU-8 / DU-9: picks copied exactly (a heading naming a website), an older line converted as editing does, and a
// Stack with no stored theme keeping the theme it shows. ──
const du8 = {};
// Written as a Stack from before picks would be (its paragraph line has no id), so the save rules that turn every line
// into a pick today are bypassed for this one row (disposable test database only).
const OLD = psql(
  `set session_replication_role = replica; insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at)
   values ('${uidO}', 'Coffee mornings', 'coffee-mornings-${RUN}', '[{"label":null,"lines":[{"id":"${pid(31)}","text":"Ramen at fuunji.jp","note":"Go early, www.other.example too","links":[{"url":"https://fuunji.jp/menu","name":"Menu"}],"tags":["Must-do","$$"],"format":"num"},{"text":"An older paragraph with https://example.org/old in it","link":null,"format":"text"}]}]',
   'published', 'public', 2, now()) returning id`,
  false,
).split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l));
const origRow = () => sql(`select title || '|' || coalesce(theme_emoji, 'none') || '|' || coalesce(theme_color, 'none') || '|' || sections::text from public.stacks where id = '${OLD}'`);
const origBefore = origRow();
const linesOf = (q) =>
  sql(`select string_agg(l->>'id' || '~' || coalesce(l->>'format', '') || '~' || coalesce(l->>'text', '') || '~' || coalesce(l->>'note', '') || '~' || coalesce(l->'textLinks'->0->>'url', l->'links'->0->>'url', '') || '~' || coalesce(l->'textLinks'->0->>'name', l->'links'->0->>'name', '') || '~' || coalesce(l->'textLinks'->1->>'url', l->'links'->1->>'url', '') || '~' || coalesce((l->'tags')::text, ''), ' | ' order by ord) from (${q}) x, jsonb_array_elements(x.sections) sec, jsonb_array_elements(sec->'lines') with ordinality y(l, ord)`);
// Opening: the editor shows the heading as typed, its note, its one link and its tags.
await page.goto(APP + `/new?duplicate=${OLD}`);
await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
const shown = await page.locator("body").innerText();
du8.open = {
  title: await page.getByLabel("Title", { exact: true }).inputValue(),
  heading: shown.includes("Ramen at fuunji.jp"),
  // (A typed address shows as a link on its domain once the pick is closed, since Dec 13.)
  note: shown.includes("Go early, other.example"),
  // The link shows as a chip with its name; the heading keeps the site (the saved draft below checks there's no second link).
  menu: shown.includes("Menu"),
  tags: ["Must do", "$$"].every((t) => shown.includes(t)),
};
await shot("du-8-open");
// Saving: one change (the title), then the draft holds the picks exactly.
await page.getByLabel("Title", { exact: true }).fill("Coffee mornings week 2");
await page.waitForURL("**/drafts/**", { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1000);
const draftId = new URL(page.url()).pathname.split("/").pop();
du8.draft = linesOf(`select content->'sections' as sections from public.drafts where id = '${draftId}'`);
du8.draftTheme = sql(`select coalesce(content->'theme'->>'emoji', 'none') || '|' || coalesce(content->'theme'->>'color', 'none') from public.drafts where id = '${draftId}'`);
// Publishing.
await page.getByRole("button", { name: "Finalize" }).click();
await page.getByText("2/2 · Finalize").waitFor();
await page.getByRole("button", { name: "Publish", exact: true }).click();
du8.live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const COPY = sql(`select id from public.stacks where author_id = '${uidO}' and title = 'Coffee mornings week 2' and status = 'published'`);
du8.published = linesOf(`select sections from public.stacks where id = '${COPY}'`);
du8.theme = sql(`select coalesce(theme_emoji, 'none') || '|' || coalesce(theme_color, 'none') from public.stacks where id = '${COPY}'`);
du8.originalSame = origRow() === origBefore;
const part = (row, i) => (row ?? "").split(" | ")[i]?.split("~") ?? [];
const pickOk = (row) => {
  const [id, format, text, note, url, name, url2, tags] = part(row, 0);
  return /^[0-9a-f-]{36}$/.test(id) && id !== pid(31) && format === "num" && text === "Ramen at fuunji.jp" && note === "Go early, www.other.example too" && url === "https://fuunji.jp/menu" && name === "Menu" && url2 === "" && tags === '["Must do", "$$"]'; // (Old tag names are saved under their new ones since Dec 11.)
};
const olderOk = (row) => {
  const [id, format, text, , url] = part(row, 1);
  // Converted as editing converts it: a bulleted pick, its address taken out of the text into its link, a new id.
  return /^[0-9a-f-]{36}$/.test(id) && id !== pid(32) && format === "bullet" && url === "https://example.org/old" && !text.includes("https://example.org/old");
};
const sameIds = part(du8.draft, 0)[0] === part(du8.published, 0)[0];
check(
  "DU-8. A pick is copied exactly through opening, saving and publishing: \"Ramen at fuunji.jp\" stays in the heading (no fuunji.jp link added), its note, its Menu link and its tags unchanged, under a fresh id; an older paragraph line is converted as editing does (a bulleted pick, its address as its link); the original is untouched",
  du8.open.heading && du8.open.note && du8.open.menu && du8.open.tags && du8.open.title === "Coffee mornings (copy)" &&
    pickOk(du8.draft) && pickOk(du8.published) && sameIds && olderOk(du8.published) && du8.live && du8.originalSame,
  JSON.stringify(du8),
);
check(
  "DU-9. A Stack with no stored theme keeps the theme it shows (🍜 on lilac, from \"Coffee mornings\") in the copy's draft and once published, not the one \"(copy)\" would suggest (lime)",
  du8.draftTheme === "🍜|#c9b8ff" && du8.theme === "🍜|#c9b8ff" && origRow().split("|").slice(1, 3).join("|") === "none|none",
  JSON.stringify({ draftTheme: du8.draftTheme, theme: du8.theme }),
);

// ── DU-10: in the profile's list view a long title wraps instead of being cut short. ──
const LONG = "A really long weekly title that goes on and on for testing";
psql(`insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidO}', '${LONG}', '[{"label":null,"lines":[{"id":"${pid(40)}","text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1, now())`, false);
await page.goto(APP + "/profile");
await page.getByRole("tablist", { name: "Profile" }).waitFor();
await page.waitForTimeout(600);
await page.getByRole("tab", { name: /^Stacks/ }).click();
await page.getByRole("menuitem", { name: "Show as list" }).click();
await page.waitForTimeout(600);
const du10 = await page.locator("[data-tile-id]", { hasText: LONG }).first().evaluate((el) => {
  const t = el.querySelector("[class*=tileRowTitle]");
  const cs = getComputedStyle(t);
  return { text: t.textContent.trim(), whiteSpace: cs.whiteSpace, cut: t.scrollWidth > t.clientWidth + 1, height: Math.round(t.getBoundingClientRect().height), line: Math.round(parseFloat(cs.lineHeight)) };
});
await shot("du-10-list");
await page.getByRole("tab", { name: /^Stacks/ }).click();
await page.getByRole("menuitem", { name: "Show as grid" }).click().catch(() => {});
check(
  "DU-10. In the profile's list view a long title wraps onto more lines, all of it shown (not cut short with …)",
  du10.text === LONG && du10.whiteSpace !== "nowrap" && !du10.cut && du10.height >= du10.line * 2 - 1,
  JSON.stringify(du10),
);

// ── DU-6: no Remix anywhere. ──
await page.goto(APP + stackUrl(PUB));
await page.getByRole("heading", { level: 1 }).waitFor();
await pageV.goto(APP + stackUrl(PUB));
await pageV.getByRole("heading", { level: 1 }).waitFor();
const du6 = { own: await page.getByRole("button", { name: /^Remix/ }).count(), other: await pageV.getByRole("button", { name: /^Remix/ }).count(), coming: await pageV.getByText("Remixing is coming soon.").count() };
check("DU-6. No Remix button on your own Stack or someone else's", du6.own === 0 && du6.other === 0 && du6.coming === 0, JSON.stringify(du6));

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
