// The list type menu and Reorder mode in the Stack editor (docs/party-mode-build-plan.md › Edit screen, Dec 10, ED-C;
// handoff project/party-mode/editor-dec10 § 3 and § 4; checks RM-1 to RM-4). Runs only against the disposable test
// environment (web/e2e/README.md), after the same read-only target checks as the other runners. It writes only to the
// account it creates (lr.<run>.*@stack.test) and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/list-reorder.e2e.mjs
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
  const email = `lr.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`List ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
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
await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const bar = page.locator("header [role=toolbar]");
const settle = (ms = 250) => page.waitForTimeout(ms);
const heading = () => page.getByRole("textbox", { name: "Item heading" });
/** Every pick and section heading in order ("# Centro" for a heading; "[x]" for the open pick; "•" before a bullet). */
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("textarea[aria-label='Section title'], [data-line-box], [class*=__line]")]
      .filter((e) => e.matches("textarea[aria-label='Section title'], [data-line-box]") || (!e.hasAttribute("data-editor-hint") && [...e.classList].some((c) => /__line$/.test(c))))
      .map((e) => {
        if (e.tagName === "TEXTAREA") return `# ${e.value}`;
        const bullet = !!e.querySelector("[class*=__bullet]");
        const t = e.hasAttribute("data-line-box") ? `[${e.querySelector("textarea[aria-label='Item heading']").value}]` : e.querySelector("[class*=__head]")?.textContent ?? "";
        return `${bullet ? "• " : ""}${t}`;
      }),
  );

// Three numbered picks, then a section (Centro) with one more.
await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).fill(`Lists ${RUN}`);
await page.getByText("Empty line — tap to write").click();
for (const [i, t] of ["Fuunji", "Nagi", "Afuri"].entries()) {
  if (i) {
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type(t);
}
await bar.getByRole("button", { name: "Section", exact: true }).click();
await page.keyboard.type("Centro");
await page.keyboard.press("Enter");
await page.keyboard.type("Ichiran");
await settle(1200);

// RM-1 (E-9): one list button with the open pick's type; its menu; Bulleted turns the pick and the list above it.
const r1 = {};
await page.getByText("Nagi", { exact: true }).click();
const listBtn = bar.getByRole("button", { name: /^List type/ });
r1.button = { name: await listBtn.getAttribute("aria-label"), on: (await listBtn.getAttribute("data-on")) !== null, text: (await listBtn.innerText()).trim().split("\n").at(-1) };
await listBtn.click();
const menu = page.getByRole("menu", { name: "List type" });
r1.menu = await menu.evaluate((m) => {
  const cs = getComputedStyle(m);
  return {
    border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    radius: cs.borderTopLeftRadius,
    shadow: /4px 4px 0px/.test(cs.boxShadow),
    items: [...m.querySelectorAll("[role=menuitemradio]")].map((i) => `${i.querySelector("span").textContent.trim()}:${i.getAttribute("aria-checked")}`),
    below: m.getBoundingClientRect().top >= document.querySelector("header [role=toolbar]").getBoundingClientRect().bottom - 8,
  };
});
r1.expanded = await listBtn.getAttribute("aria-expanded");
await shot("rm1-menu");
await menu.getByRole("menuitemradio", { name: "Bulleted" }).click();
await settle();
r1.after = { rows: await rows(), menu: await menu.count(), name: await listBtn.getAttribute("aria-label") };
await bar.getByRole("button", { name: "Undo", exact: true }).click();
await settle();
r1.undone = await rows();
check(
  "RM-1 (E-9). One list button shows the open pick's type (Numbered ⌄, highlighted); it opens a menu under the toolbar (2px ink border, 16px corners, 4px shadow) with Numbered (checked) and Bulleted; Bulleted turns the pick and the list above it to bullets and closes the menu; one Undo puts them back",
  r1.button.name === "List type: Numbered" && r1.button.on && r1.button.text === "List" /* "List ⌄" since Dec 13; its name still says Numbered */ && r1.expanded === "true" &&
    r1.menu.border === "2px solid" && r1.menu.radius === "16px" && r1.menu.shadow && r1.menu.below && r1.menu.items.join("|") === "Numbered:true|Bulleted:false" &&
    r1.after.rows.slice(0, 2).join("|") === "• Fuunji|• [Nagi]" && r1.after.menu === 0 && r1.after.name === "List type: Bulleted" &&
    r1.undone.slice(0, 2).join("|") === "Fuunji|[Nagi]",
  JSON.stringify(r1),
);

// RM-4: an open section heading has no ↑ ↓ arrows.
await page.getByRole("textbox", { name: "Section title" }).click();
await settle();
const r4 = { arrows: await page.getByRole("button", { name: /Move heading/ }).count(), toolbar: await bar.count() };
check("RM-4. An open section heading has no ↑ ↓ arrows (they're in Reorder mode now)", r4.arrows === 0 && r4.toolbar === 1, JSON.stringify(r4));

// RM-2 (E-10): Reorder closes what's open; every pick and heading is a row with ↑ ↓ (faded at the ends); nothing can be
// typed or opened; the bottom bar has the hint, Undo, Redo and Done in place of Finalize; Done goes back to editing.
const r2 = {};
await bar.getByRole("button", { name: "Reorder", exact: true }).click();
await settle();
r2.open = { toolbar: await bar.count(), picksOpen: await page.locator("[data-line-box]").count(), exit: await page.getByRole("button", { name: "Exit" }).isVisible() };
r2.arrows = await page.evaluate(() => [...document.querySelectorAll("button[aria-label^='Move']")].map((b) => `${b.getAttribute("aria-label")}${b.getAttribute("aria-disabled") === "true" ? " (off)" : ""}`));
r2.bar = {
  hint: await page.getByText("Use the arrows to move items and sections.").isVisible(),
  undo: await page.locator("footer").getByRole("button", { name: "Undo" }).isVisible(),
  redo: await page.locator("footer").getByRole("button", { name: "Redo" }).isVisible(),
  done: await page.getByRole("button", { name: "Done reordering" }).isVisible(),
  finalize: await page.getByRole("button", { name: "Finalize" }).count(),
};
await page.getByText("Nagi", { exact: true }).click();
await page.getByRole("textbox", { name: "Section title" }).click();
await page.keyboard.type("zz");
await page.getByLabel("Title", { exact: true }).click();
await page.keyboard.type("zz");
await settle();
r2.noTyping = { picksOpen: await page.locator("[data-line-box]").count(), heading: await page.getByRole("textbox", { name: "Section title" }).inputValue(), title: await page.getByLabel("Title", { exact: true }).inputValue() };
await shot("rm2-reorder");
const pickRows = r2.arrows.filter((a) => !/heading/.test(a));
r2.ok =
  r2.open.toolbar === 0 && r2.open.picksOpen === 0 && r2.open.exit &&
  pickRows.length === 8 && pickRows[0] === "Move Fuunji up (off)" && pickRows.at(-1) === "Move Ichiran down (off)" &&
  r2.arrows.includes("Move heading up") && r2.arrows.includes("Move heading down") &&
  r2.bar.hint && r2.bar.undo && r2.bar.redo && r2.bar.done && r2.bar.finalize === 0 &&
  r2.noTyping.picksOpen === 0 && r2.noTyping.heading === "Centro" && r2.noTyping.title === `Lists ${RUN}`;
const r2ok = r2.ok;

// RM-3: moves: a pick one place, across the section; a heading past one pick; each one Undo step from the bar; drag.
const r3 = {};
r3.start = await rows();
await page.getByRole("button", { name: "Move Afuri down", exact: true }).click();
await settle();
r3.pickAcross = await rows();
await page.getByRole("button", { name: "Move heading up", exact: true }).click();
await settle();
r3.headUp = await rows();
await page.locator("footer").getByRole("button", { name: "Undo" }).click();
await settle();
r3.undo1 = await rows();
await page.locator("footer").getByRole("button", { name: "Undo" }).click();
await settle();
r3.undo2 = await rows();
await page.locator("footer").getByRole("button", { name: "Redo" }).click();
await settle();
r3.redo = await rows();
// Drag: hold Ichiran 0.3 s and drag it to the top.
const ich = page.locator("[class*=__line]", { hasText: "Ichiran" }).first();
const fu = page.locator("[class*=__line]", { hasText: "Fuunji" }).first();
const a = await ich.boundingBox(), b = await fu.boundingBox();
await page.mouse.move(a.x + 40, a.y + a.height / 2);
await page.mouse.down();
await page.waitForTimeout(450);
for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + 40, a.y + a.height / 2 + ((b.y - 4 - (a.y + a.height / 2)) * i) / 10);
await page.mouse.up();
await settle(400);
r3.dragged = await rows();
await page.getByRole("button", { name: "Done reordering" }).click();
await settle();
r3.after = { toolbar: await bar.count(), finalize: await page.getByRole("button", { name: "Finalize" }).isVisible(), arrows: await page.getByRole("button", { name: /^Move / }).count() };
await page.getByText("Nagi", { exact: true }).click();
r3.opens = await page.locator("[data-line-box]").count();
check(
  "RM-2 (E-10). Reorder closes what's open; every pick and heading is a row with ↑ ↓ (faded at the ends); nothing can be typed or opened; the bottom bar has the hint, Undo, Redo and Done in place of Finalize",
  r2ok,
  JSON.stringify(r2),
);
check(
  "RM-3. In Reorder mode a pick moves one place, across a section; a heading moves past one pick; each is one Undo step (Undo and Redo in the bar); drag still works; Done goes back to editing (Finalize back, no arrows, picks open again)",
  r3.start.join("|") === "Fuunji|Nagi|Afuri|# Centro|Ichiran" && r3.pickAcross.join("|") === "Fuunji|Nagi|# Centro|Afuri|Ichiran" &&
    r3.headUp.join("|") === "Fuunji|# Centro|Nagi|Afuri|Ichiran" && r3.undo1.join("|") === r3.pickAcross.join("|") && r3.undo2.join("|") === r3.start.join("|") &&
    r3.redo.join("|") === r3.pickAcross.join("|") && r3.dragged[0] === "Ichiran" && r3.after.finalize && r3.after.arrows === 0 && r3.opens === 1,
  JSON.stringify(r3),
);

// RM-6 (owner, Dec 10): Undo and Redo keep Reorder mode's rules: a typing step taken back or brought back while
// reordering changes the words only; no pick opens, no field gets the caret (so no keyboard), Reorder stays on.
{
  // Nagi is open (from RM-3): type in it, then Reorder.
  await heading().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Kyoto");
  await settle(1200);
  await bar.getByRole("button", { name: "Reorder", exact: true }).click();
  await settle();
  const footer = page.locator("footer");
  const state = async () => ({
    rows: await rows(),
    open: await page.locator("[data-line-box]").count(),
    focus: await page.evaluate(() => document.activeElement?.tagName ?? ""),
    reorder: await page.getByRole("button", { name: "Done reordering" }).isVisible(),
    toolbar: await bar.count(),
  });
  const rules = (st) => st.open === 0 && !/^(TEXTAREA|INPUT)$/.test(st.focus) && st.reorder && st.toolbar === 0;
  const r6 = {};
  r6.start = await state();
  await footer.getByRole("button", { name: "Undo" }).click();
  await settle();
  r6.undoTyping = await state();
  await footer.getByRole("button", { name: "Redo" }).click();
  await settle();
  r6.redoTyping = await state();
  // A move, then Undo it, then Undo the typing before it.
  await page.getByRole("button", { name: "Move Nagi Kyoto down", exact: true }).click();
  await settle();
  r6.moved = await state();
  await footer.getByRole("button", { name: "Undo" }).click();
  await settle();
  r6.undoMove = await state();
  await footer.getByRole("button", { name: "Undo" }).click();
  await settle();
  r6.undoTyping2 = await state();
  // The keyboard shortcut too.
  await page.keyboard.press("Control+Shift+z");
  await settle();
  r6.redoKey = await state();
  await shot("rm6-reorder-undo");
  const names = (st) => st.rows.filter((r) => /Nagi/.test(r));
  check(
    "RM-6. In Reorder mode, Undo and Redo of a typing step (before any move), and Undo of a move then of the typing before it, change only the words and the order: no pick opens, no field gets the caret, Reorder stays on (buttons and Ctrl+Shift+Z)",
    names(r6.start).join() === "Nagi Kyoto" && names(r6.undoTyping).join() === "Nagi" && names(r6.redoTyping).join() === "Nagi Kyoto" &&
      r6.moved.rows.indexOf("Nagi Kyoto") === r6.start.rows.indexOf("Nagi Kyoto") + 1 && r6.undoMove.rows.join("|") === r6.start.rows.join("|") &&
      names(r6.undoTyping2).join() === "Nagi" && r6.undoTyping2.rows.indexOf("Nagi") === r6.start.rows.indexOf("Nagi Kyoto") && names(r6.redoKey).join() === "Nagi Kyoto" &&
      [r6.start, r6.undoTyping, r6.redoTyping, r6.moved, r6.undoMove, r6.undoTyping2, r6.redoKey].every(rules),
    JSON.stringify(r6),
  );
  await page.getByRole("button", { name: "Done reordering" }).click();
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
