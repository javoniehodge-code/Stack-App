// Undo and Redo in the Stack editor (docs/party-mode-build-plan.md › Edit screen, Dec 10, ED-B; checks U-1 to U-12):
// up to 30 steps of the Build content, typing grouped into bursts, each action one step, deletes brought back whole,
// Redo cleared by a new edit, autosave neither adding steps nor clearing them, Ctrl/⌘+Z and Ctrl/⌘+Shift+Z / Ctrl+Y,
// history for this session only, and editing a published Stack changing only its edit draft. Runs only against the
// disposable test environment (web/e2e/README.md), after the same read-only target checks as the other runners. It
// writes only to the account it creates (ur.<run>.*@stack.test) and its Stacks and drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/undo-redo.e2e.mjs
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
  const email = `ur.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Undo ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}



const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const SHOTS = process.env.SHOTS || "";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const uid = await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));

const bar = page.locator("header [role=toolbar]");
const undoBtn = bar.getByRole("button", { name: "Undo", exact: true });
// Redo is in Undo's ⌄ menu since Dec 13 (owner): its ⌄ is marked when there's something to redo.
const redoBtn = "redo";
const redoMore = bar.getByRole("button", { name: "More: Redo" });
const can = async (b) => {
  if (!(await bar.count())) await page.getByRole("button", { name: "Show toolbar" }).click();
  if (b === redoBtn) return (await redoMore.getAttribute("data-redo")) !== null;
  return (await b.getAttribute("aria-disabled")) !== "true";
};
/** The toolbar's Undo / Redo (from Undo's menu), opening the toolbar from the top row first when nothing is open. */
const tap = async (b) => {
  if (!(await bar.count())) await page.getByRole("button", { name: "Show toolbar" }).click();
  if (b === redoBtn) {
    // The menu stays open after a Redo (to redo again): open it only when it's closed.
    if ((await redoMore.getAttribute("aria-expanded")) !== "true") await redoMore.click();
    await page.getByRole("menu", { name: "History" }).getByRole("button", { name: "Redo" }).click();
  } else await b.click();
};
const heading = () => page.getByRole("textbox", { name: "Item heading" });
const sub = () => page.getByRole("textbox", { name: "Item subheading" });
const focused = () => page.evaluate(() => ({ label: document.activeElement?.getAttribute("aria-label") ?? "", at: document.activeElement?.selectionStart ?? -1, value: document.activeElement?.value ?? "" }));
const settle = (ms = 250) => page.waitForTimeout(ms);
const pause = () => page.waitForTimeout(1200);
/** Every pick's heading and section heading in order ("# Centro" for a heading; "[x]" for the open pick). */
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("textarea[aria-label='Section title'], [data-line-box], [class*=__line]")]
      .filter((e) => e.matches("textarea[aria-label='Section title'], [data-line-box]") || [...e.classList].some((c) => /__line$/.test(c)))
      .map((e) => (e.tagName === "TEXTAREA" ? `# ${e.value}` : e.hasAttribute("data-line-box") ? `[${e.querySelector("textarea[aria-label='Item heading']").value}]` : (() => {
          // The words only: a link in the text shows its domain there since Dec 13 ("Afuri afuri.com↗").
          const h = e.querySelector("[class*=__head]");
          if (!h) return "";
          const c = h.cloneNode(true);
          c.querySelectorAll(".inline-link, .link-arrow").forEach((x) => x.remove());
          return c.textContent.replace(/\s+/g, " ").trim();
        })())),
  );
const draftId = () => (new URL(page.url()).pathname.match(/\/drafts\/([0-9a-f-]{36})/) || [])[1];
const saved = () => page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
const draftContent = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null");

await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(`Undo ${RUN}`);
await page.getByText("Empty line — tap to write").click();

// U-1: typing groups into bursts: a 1 s pause ends one. Undo takes each back, Redo brings each back.
const u1 = {};
u1.start = { undo: await can(undoBtn), redo: await can(redoBtn) };
await page.keyboard.type("Fuunji");
await pause();
await page.keyboard.type(" ramen");
await pause();
await tap(undoBtn);
await settle();
u1.a = await focused();
await tap(undoBtn);
await settle();
u1.b = await focused();
await tap(redoBtn);
await settle();
u1.c = (await heading().inputValue());
await tap(redoBtn);
await settle();
u1.d = await focused();
u1.end = { undo: await can(undoBtn), redo: await can(redoBtn) };
check(
  "U-1. Typing is grouped into bursts (a 1 s pause ends one): Undo takes back \" ramen\", then \"Fuunji\"; Redo brings each back in turn, the caret in the field; Redo is off with nothing to redo (the title typed first is a step too)",
  !u1.start.redo && u1.a.value === "Fuunji" && u1.a.label === "Item heading" && u1.b.value === "" && u1.c === "Fuunji" && u1.d.value === "Fuunji ramen" && u1.d.label === "Item heading" && u1.end.undo && !u1.end.redo,
  JSON.stringify(u1),
);

// U-1b (owner, Dec 10): leaving a field ends its burst, even when nothing is typed where the caret goes: type in the
// heading, step into its subheading without typing, come back within a second and type again. Undo takes back only the
// second typing; Redo brings it back.
{
  await page.keyboard.press("End");
  const t0 = Date.now();
  await page.keyboard.type(" X");
  await sub().click();
  await heading().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Y");
  const quick = Date.now() - t0 < 1000;
  const typed = await heading().inputValue();
  await tap(undoBtn);
  await settle();
  const undone = await focused();
  await tap(redoBtn);
  await settle();
  const redone = await focused();
  check(
    "U-1b. Typing in the heading, stepping into its subheading without typing and back within a second, then typing again: Undo takes back only the second typing (\" Y\"), Redo brings it back",
    quick && typed === "Fuunji ramen X Y" && undone.value === "Fuunji ramen X" && undone.label === "Item heading" && redone.value === "Fuunji ramen X Y",
    JSON.stringify({ quick, typed, undone, redone }),
  );
  // Back to "Fuunji ramen" for the checks below.
  await tap(undoBtn);
  await tap(undoBtn);
  await settle();
  await heading().click();
  await page.keyboard.press("End");
}

// U-2: typing in one field, then another: Undo takes back the second first, with the caret back in it.
await page.keyboard.press("Enter");
await page.keyboard.type("Tonkotsu, cash only");
await tap(undoBtn);
await settle();
const u2 = { f: await focused(), head: await heading().inputValue() };
// U-8 (with it): after Undo, a new edit clears Redo.
const redoBefore = await can(redoBtn);
await page.keyboard.type("Rich");
await settle();
const u8 = { redoBefore, redoAfter: await can(redoBtn) };
check("U-2. Typing in the heading, then the subheading: Undo takes back the subheading's typing first, the caret back in the subheading, the heading kept", u2.f.label === "Item subheading" && u2.f.value === "" && u2.head === "Fuunji ramen", JSON.stringify(u2));
check("U-8. After Undo, Redo is on; a new edit turns it off (Redo history cleared)", u8.redoBefore && !u8.redoAfter, JSON.stringify(u8));

// Two more picks.
await page.keyboard.press("Enter");
await page.keyboard.type("Nagi");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("Afuri");
await pause();

// U-6: a tag added, then removed; a link added: each one step.
const u6 = {};
await bar.getByRole("button", { name: "Tags", exact: true }).click();
const tray = page.getByRole("menu", { name: "Tags" });
await tray.getByRole("menuitemcheckbox", { name: "Late night", exact: true }).click();
await settle();
u6.tagged = await tray.getByRole("menuitemcheckbox", { name: "Late night", exact: true }).getAttribute("aria-checked");
await tray.getByRole("menuitemcheckbox", { name: "Late night", exact: true }).click();
await settle();
await tap(undoBtn);
await settle();
u6.afterUndo = await page.evaluate(() => [...document.querySelectorAll("[data-line-box] [class*=tagChip]")].map((e) => e.textContent.trim()));
await tap(undoBtn);
await settle();
u6.afterUndo2 = await page.evaluate(() => [...document.querySelectorAll("[data-line-box] [class*=tagChip]")].map((e) => e.textContent.trim()));
await page.getByText("Afuri", { exact: true }).click().catch(() => {});
await bar.getByRole("button", { name: "Link", exact: true }).click();
await page.getByLabel("Link", { exact: true }).fill("afuri.com");
await page.getByRole("button", { name: "Add", exact: true }).click();
await settle(400);
u6.linked = await page.getByText("afuri.com").count();
await page.getByText("Afuri", { exact: true }).click().catch(() => {});
await tap(undoBtn);
await settle();
u6.unlinked = await page.getByText("afuri.com").count();
await tap(redoBtn);
await settle();
u6.relinked = await page.getByText("afuri.com").count();
check(
  "U-6. Adding a tag, removing it and adding a link are one step each: Undo puts the tag back, Undo again takes it off; Undo takes the link off, Redo puts it back",
  u6.afterUndo.some((t) => /Late night/.test(t)) && !u6.afterUndo2.some((t) => /Late night/.test(t)) && u6.linked > 0 && u6.unlinked === 0 && u6.relinked > 0,
  JSON.stringify(u6),
);

// U-5: moving a pick (Alt+↑), then Undo and Redo.
await page.getByText("Nagi", { exact: true }).click();
await settle();
const order0 = await rows();
await heading().press("Alt+ArrowUp");
await settle();
const moved = await rows();
await tap(undoBtn);
await settle();
const back = await rows();
await tap(redoBtn);
await settle();
const again = await rows();
check(
  "U-5. Moving a pick is one step: Undo puts it back in its place, Redo moves it again",
  moved.join("|") !== order0.join("|") && back.join("|") === order0.join("|") && again.join("|") === moved.join("|"),
  JSON.stringify({ order0, moved, back, again }),
);
await tap(undoBtn);
await settle();

// U-3: a section heading (Centro) over Afuri, cleared and deleted with Backspace: one Undo brings it back with its name,
// Afuri under it; Redo deletes it again.
await page.getByText("Nagi", { exact: true }).click();
await bar.getByRole("button", { name: "Section", exact: true }).click();
await page.keyboard.type("Centro");
await pause();
const withSec = await rows();
const secBox = page.getByRole("textbox", { name: "Section title" });
await secBox.click();
await page.keyboard.press("End");
for (let i = 0; i < 6; i++) await page.keyboard.press("Backspace");
await page.keyboard.press("Backspace");
await settle();
const gone = await rows();
await tap(undoBtn);
await settle(400);
const restored = { rows: await rows(), f: await focused() };
await tap(redoBtn);
await settle();
const redone = await rows();
await tap(undoBtn);
await settle();
check(
  "U-3. A section heading cleared and deleted with Backspace: one Undo brings it back with its name (Centro), its pick under it again, the caret in it; Redo deletes it again",
  withSec.includes("# Centro") && !gone.some((r) => r.startsWith("#")) && restored.rows.indexOf("# Centro") === withSec.indexOf("# Centro") && restored.rows.length === withSec.length &&
    restored.f.label === "Section title" && restored.f.value === "Centro" && !redone.some((r) => r.startsWith("#")),
  JSON.stringify({ withSec, gone, restored, redone }),
);

// U-4 (partly; whole picks with links and tags come with the trash can, ED-D): a pick with a subheading, cleared and
// deleted with Backspace: one Undo brings it back whole, in its place.
await page.getByText("Fuunji ramen", { exact: true }).click();
await settle();
const before4 = await rows();
await heading().click();
await page.keyboard.press("End");
await page.keyboard.down("Shift");
await page.keyboard.press("Home");
await page.keyboard.up("Shift");
await page.keyboard.press("Backspace");
await sub().click();
await page.keyboard.press("End");
await page.keyboard.down("Shift");
await page.keyboard.press("Home");
await page.keyboard.up("Shift");
await page.keyboard.press("Backspace");
await page.keyboard.press("Backspace");
await heading().press("Backspace");
await settle();
const gone4 = await rows();
await tap(undoBtn);
await settle(400);
const back4 = { rows: await rows(), head: await heading().inputValue().catch(() => ""), sub: await sub().inputValue().catch(() => "") };
check(
  "U-4. A pick with a subheading, cleared and deleted with Backspace, comes back with its heading and subheading, in its place, after Undo (the clearing and the delete were one step)",
  gone4.length === before4.length - 1 && back4.rows.length === before4.length && back4.head === "Fuunji ramen" && back4.sub === "Rich",
  JSON.stringify({ before4, gone4, back4 }),
);

// U-9: autosave runs through all of this: it adds no steps and keeps Redo; after Undo the saved draft matches the screen.
const id = draftId();
// (Its link sits in the text since Dec 13: the closed pick reads "Afuri afuri.com↗".)
await page.locator("[data-row-id]").filter({ hasText: /^\s*\S*\s*Afuri/ }).first().click();
await page.getByRole("textbox", { name: "Item heading" }).press("End");
await page.keyboard.type(" (Ebisu)");
await saved();
await page.waitForTimeout(2000);
await tap(undoBtn);
await settle();
const u9 = { redo: await can(redoBtn) };
await page.waitForTimeout(2600);
u9.redoAfterSave = await can(redoBtn);
const flat = (c) => (c?.sections ?? []).flatMap((x) => x.lines.map((l) => l.text));
u9.saved = flat(draftContent(id));
u9.screen = await heading().inputValue();
await tap(redoBtn);
await page.waitForTimeout(2600);
u9.savedAfterRedo = flat(draftContent(id));
check(
  "U-9. Autosave adds no steps and leaves Redo as it was; after Undo the saved draft matches the screen (Afuri), after Redo it has the change again (Afuri (Ebisu))",
  u9.redo && u9.redoAfterSave && u9.saved.includes("Afuri") && !u9.saved.includes("Afuri (Ebisu)") && u9.screen === "Afuri" && u9.savedAfterRedo.includes("Afuri (Ebisu)"),
  JSON.stringify(u9),
);

// U-11: Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, in a text field too, and the browser's own undo doesn't run: a move
// (which the browser's undo can't take back) undone with Ctrl+Z from inside the heading.
await page.getByText("Nagi", { exact: true }).click();
const k0 = await rows();
await heading().press("Alt+ArrowDown");
await settle();
const k1 = await rows();
await heading().press("Control+z");
await settle();
const k2 = await rows();
await heading().press("Control+Shift+z");
await settle();
const k3 = await rows();
await heading().press("Control+z");
await heading().press("Control+y");
await settle();
const k4 = await rows();
check(
  "U-11. In a text field, Ctrl+Z undoes a move (not the browser's text undo), Ctrl+Shift+Z and Ctrl+Y redo it",
  k1.join("|") !== k0.join("|") && k2.join("|") === k0.join("|") && k3.join("|") === k1.join("|") && k4.join("|") === k1.join("|"),
  JSON.stringify({ k0, k1, k2, k3, k4 }),
);

// U-7: 31 steps (moves): Undo goes back 30, then is off.
await page.getByText("Nagi", { exact: true }).click();
for (let i = 0; i < 31; i++) await heading().press(i % 2 ? "Alt+ArrowDown" : "Alt+ArrowUp");
await settle();
let n7 = 0;
while (n7 < 40 && (await can(undoBtn))) {
  await tap(undoBtn);
  n7++;
}
const u7 = { undone: n7, off: !(await can(undoBtn)), label: await undoBtn.getAttribute("aria-label"), title: await undoBtn.getAttribute("title") };
await shot("u7-off");
check("U-7. After 31 steps, Undo goes back 30 and is then off (aria-disabled, \"Nothing to undo\")", u7.undone === 30 && u7.off && u7.title === "Nothing to undo", JSON.stringify(u7));

// U-12: reloading starts with no history and the saved content.
await page.waitForTimeout(2500);
const savedNow = flat(draftContent(id));
await page.reload();
await page.getByText("Nagi", { exact: true }).click();
const u12 = { undo: await can(undoBtn), redo: await can(redoBtn), screen: (await rows()).map((r) => r.replace(/^\[|\]$/g, "")), saved: savedNow };
check("U-12. After a reload Undo and Redo are off and the picks are what was saved", !u12.undo && !u12.redo && savedNow.every((t) => u12.screen.includes(t)), JSON.stringify(u12));
await page.getByRole("button", { name: "Done", exact: true }).first().click();

// U-10: editing a published Stack: typing, Undo and Redo change only its edit draft; the live Stack stays as it was.
const sid = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uid}', 'Live ${RUN}', '[{"label":null,"lines":[{"id":"${crypto.randomUUID()}","text":"Live pick","link":null,"format":"num"}]}]', 'published', 'public', 1, now()) returning id`,
  false,
).split("\n")[0];
const live = () => sql(`select title || '|' || sections::text || '|' || coalesce(edited_at::text, '') from public.stacks where id = '${sid}'`);
const live0 = live();
await page.goto(APP + `/create?edit=${sid}`);
await page.getByText("Live pick", { exact: true }).click();
await page.keyboard.press("End");
await page.keyboard.type(" changed");
await pause();
await tap(undoBtn);
await settle();
await tap(redoBtn);
await page.waitForTimeout(2600);
const u10 = { same: live() === live0, editDraft: sql(`select count(*) from public.drafts where owner_id = '${uid}' and content::text like '%Live pick changed%'`) };
check("U-10. Editing a published Stack, typing, Undo and Redo change only its edit draft: the live Stack is unchanged until it's published", u10.same && u10.editDraft === "1", JSON.stringify(u10));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
