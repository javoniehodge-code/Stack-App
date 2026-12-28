// Sections behave like picks (docs/party-mode-build-plan.md › Edit screen, Dec 10, ED-D; handoff
// project/party-mode/editor-dec10 § 5, § 6, § 7; checks SD-1 to SD-6 and U-4): a new Stack's one empty pick, Section
// above or below by the caret, blank headings tidied away, Backspace into the heading, trash cans on the open pick and
// heading, and holding an open pick to move it. Runs only against the disposable test environment (web/e2e/README.md),
// after the same read-only target checks as the other runners. It writes only to the account it creates
// (sd.<run>.*@stack.test) and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/sections.e2e.mjs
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
  const email = `sd.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Sections ${label}`);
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
await signUp(page, "a");
const shot = async (name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const bar = page.locator("header [role=toolbar]");
const settle = (ms = 300) => page.waitForTimeout(ms);
const heading = () => page.getByRole("textbox", { name: "Item heading" });
const secBox = () => page.getByRole("textbox", { name: "Section title" });
const focused = () => page.evaluate(() => ({ label: document.activeElement?.getAttribute("aria-label") ?? "", value: document.activeElement?.value ?? "", at: document.activeElement?.selectionStart ?? -1 }));
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("textarea[aria-label='Section title'], [data-line-box], [class*=__line]")]
      .filter((e) => e.matches("textarea[aria-label='Section title'], [data-line-box]") || [...e.classList].some((c) => /__line$/.test(c)))
      .map((e) => (e.tagName === "TEXTAREA" ? `# ${e.value}` : e.hasAttribute("data-line-box") ? `[${e.querySelector("textarea[aria-label='Item heading']").value}]` : e.querySelector("[class*=__head]")?.textContent ?? "")),
  );
const showTools = async () => {
  if (!(await bar.count())) await page.getByRole("button", { name: "Show toolbar" }).click();
};

// SD-1 (E-1): a new Stack.
await page.goto(APP + "/new");
await page.getByLabel("Title", { exact: true }).waitFor();
await settle(400);
const sd1 = {
  focus: await page.evaluate(() => document.activeElement?.getAttribute("data-fid")),
  row: await page.getByText("Empty line — tap to write").count(),
  headings: await secBox().count(),
  toolbar: await bar.count(),
};
check("SD-1 (E-1). A new Stack: the title has the caret, one empty pick shown as \"Empty line — tap to write\", no section heading, no toolbar", sd1.focus === "title" && sd1.row === 1 && sd1.headings === 0 && sd1.toolbar === 0, JSON.stringify(sd1));
await page.keyboard.type(`Ramen ${RUN}`);
await page.getByText("Empty line — tap to write").click();
await page.keyboard.type("Fuunji");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("Nagi");
await settle(1200);

// SD-3 (E-5): caret at the start of Fuunji → Section → a heading above it; at the end of Nagi → Section → below it.
const sd3 = {};
await page.getByText("Fuunji", { exact: true }).click();
await heading().press("Home");
await bar.getByRole("button", { name: "Section", exact: true }).click();
await settle();
sd3.above = { rows: await rows(), focus: (await focused()).label };
await page.keyboard.type("Shibuya");
await settle(1200);
await page.getByText("Nagi", { exact: true }).click();
await heading().press("End");
await bar.getByRole("button", { name: "Section", exact: true }).click();
await settle();
sd3.below = { rows: await rows(), focus: (await focused()).label };
check(
  "SD-3 (E-5). Caret at the start of Fuunji → Section: a new empty heading above it, Fuunji and Nagi under it; caret at the end of Nagi → Section: a new heading below it",
  sd3.above.rows.join("|") === "# |Fuunji|Nagi" && sd3.above.focus === "Section title" && sd3.below.rows.join("|") === "# Shibuya|Fuunji|Nagi|# " && sd3.below.focus === "Section title",
  JSON.stringify(sd3),
);

// SD-4 (E-6): that heading, never typed in and with no picks, goes on tapping a pick.
await page.getByText("Fuunji", { exact: true }).click();
await settle();
const sd4 = { rows: await rows() };
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await settle();
sd4.afterDone = await rows();
check("SD-4 (E-6). A heading added and never typed in, with no picks, goes on tapping a pick (as a blank pick does); the typed heading stays", sd4.rows.join("|") === "# Shibuya|[Fuunji]|Nagi" && sd4.afterDone.join("|") === "# Shibuya|Fuunji|Nagi", JSON.stringify(sd4));

// SD-2 (E-4): Fuunji emptied (the first pick under Shibuya), then Backspace: it goes, the caret at the end of Shibuya.
await page.getByText("Fuunji", { exact: true }).click();
await heading().fill("");
await heading().press("Backspace");
await settle();
const sd2 = { rows: await rows(), f: await focused() };
check("SD-2 (E-4). An empty first pick under the Shibuya heading, Backspace: the pick goes and the caret is at the end of Shibuya", sd2.rows.join("|") === "# Shibuya|Nagi" && sd2.f.label === "Section title" && sd2.f.value === "Shibuya" && sd2.f.at === 7, JSON.stringify(sd2));
await bar.getByRole("button", { name: "Undo", exact: true }).click();
await settle();
const back2 = await rows();

// SD-5 and U-4: Nagi with a note, a tag and a link: its trash deletes it; one Undo brings it back whole, in its place.
const sd5 = { back2 };
await page.getByText("Nagi", { exact: true }).click();
await page.getByRole("textbox", { name: "Item subheading" }).fill("Niboshi, get the extra egg");
await bar.getByRole("button", { name: "Tags", exact: true }).click();
await page.getByRole("menu", { name: "Tags" }).getByRole("menuitemcheckbox", { name: "Late night", exact: true }).click();
await page.getByRole("menu", { name: "Tags" }).getByRole("button", { name: "Done" }).click().catch(() => {});
await bar.getByRole("button", { name: "Link", exact: true }).click();
await page.getByLabel("Link", { exact: true }).fill("ramen-nagi.co.jp");
await page.getByRole("button", { name: "Add", exact: true }).click();
await settle(400);
await page.getByText("Nagi", { exact: true }).click().catch(() => {});
await settle();
sd5.trash = await page.getByRole("button", { name: "Delete item" }).evaluate((b) => {
  const r = b.getBoundingClientRect(), card = b.closest("[data-pick-card]").getBoundingClientRect(), cs = getComputedStyle(b);
  return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top - card.top), right: Math.round(card.right - r.right), color: cs.color };
});
await shot("sd5-open");
const before5 = await rows();
await page.getByRole("button", { name: "Delete item" }).click();
await settle();
sd5.gone = { rows: await rows(), toast: await page.getByText("Item deleted").count(), toolbar: await bar.count() };
await bar.getByRole("button", { name: "Undo", exact: true }).click();
await settle(400);
sd5.back = {
  rows: await rows(),
  sub: await page.getByRole("textbox", { name: "Item subheading" }).inputValue().catch(() => ""),
  tag: await page.locator("[data-line-box]").getByText(/Late night/).count(),
  link: await page.locator("[data-line-box]").getByText("ramen-nagi.co.jp").count(),
};
check(
  "SD-5a and U-4. An open pick has a 30×30 red trash at its top right, 8px in; it deletes the pick with no toast (owner, Dec 13), the toolbar staying; one Undo brings it back whole (note, tag, link) in its place",
  sd5.trash.w === 30 && sd5.trash.h === 30 && sd5.trash.top >= 6 && sd5.trash.top <= 10 && sd5.trash.right >= 6 && sd5.trash.right <= 10 &&
    !sd5.gone.rows.some((r) => /Nagi/.test(r)) && sd5.gone.toast === 0 && sd5.gone.toolbar === 1 &&
    sd5.back.rows.join("|") === before5.join("|") && sd5.back.sub === "Niboshi, get the extra egg" && sd5.back.tag === 1 && sd5.back.link === 1,
  JSON.stringify(sd5),
);

// SD-5b: the open heading is a bubble with its trash; it deletes the heading only; Undo brings it back.
const sd5b = {};
await secBox().click();
await settle();
sd5b.look = await secBox().evaluate((t) => {
  const box = t.closest("[class*=sectionBox]"), cs = getComputedStyle(box);
  return { border: `${cs.borderTopWidth} ${cs.borderTopStyle}`, radius: cs.borderTopLeftRadius, shadow: /4px 4px 0px/.test(cs.boxShadow), bg: cs.backgroundColor, trash: !!box.querySelector("button[aria-label='Delete heading']") };
});
await shot("sd5b-heading");
await page.getByRole("button", { name: "Delete heading" }).click();
await settle();
sd5b.gone = await rows();
await bar.getByRole("button", { name: "Undo", exact: true }).click();
await settle(400);
sd5b.back = await rows();
check(
  "SD-5b. The open heading is a bubble (plain look: 1px border, 16px corners, no offset shadow, white) with its trash; it deletes the heading only (Fuunji and Nagi stay, ungrouped); Undo brings it back over them",
  sd5b.look.border === "1px solid" && sd5b.look.radius === "16px" && !sd5b.look.shadow && /255, 255, 255|oklch\(1 0 0\)|lab\(100/.test(sd5b.look.bg) && sd5b.look.trash &&
    sd5b.gone.join("|") === "Fuunji|Nagi" && sd5b.back.join("|").replace(/[[\]]/g, "") === "# Shibuya|Fuunji|Nagi",
  JSON.stringify(sd5b),
);

// SD-6 (owner, Dec 11; was E-11): the open pick has no grip and holding its white space doesn't move it (Reorder mode
// and holding a closed pick do: reorder.e2e.mjs, list-reorder.e2e.mjs); no text selection starts.
{
  await page.getByRole("button", { name: "Done", exact: true }).first().click().catch(() => {});
  await showTools();
  await bar.getByRole("button", { name: "Section", exact: true }).click();
  await page.keyboard.type("Ebisu");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Afuri");
  await settle(1200);
  await page.getByText("Afuri", { exact: true }).click();
  await settle();
  const grips = await page.locator("[data-pick-card] [class*=pickGrip], [data-pick-card] [title='Press and hold to move']").count();
  const before6 = await rows();
  const card = await page.locator("[data-pick-card]").boundingBox();
  const target = await page.getByText("Nagi", { exact: true }).boundingBox();
  await page.mouse.move(card.x + 8, card.y + 6);
  await page.mouse.down();
  await page.waitForTimeout(450);
  for (let i = 1; i <= 12; i++) await page.mouse.move(card.x + 8, card.y + 6 + ((target.y - 6 - (card.y + 6)) * i) / 12);
  const dragging = await page.locator("[data-drag], [data-dragging]").count();
  const selection = await page.evaluate(() => String(window.getSelection()));
  await page.mouse.up();
  await settle(400);
  const after6 = await rows();
  check(
    "SD-6 (owner, Dec 11). The open pick has no grip, and holding its white space 0.3 s and dragging doesn't move it (Afuri stays below Nagi, no drag); no text is selected",
    grips === 0 && dragging === 0 && after6.join("|").replace(/[[\]]/g, "") === before6.join("|").replace(/[[\]]/g, "") && selection === "",
    JSON.stringify({ grips, dragging, before6, after6, selection }),
  );
}

// SD-5c: the trash on the only pick: a fresh empty numbered pick appears, open.
{
  await page.goto(APP + "/new");
  await page.getByLabel("Title", { exact: true }).fill(`Solo ${RUN}`);
  await page.getByText("Empty line — tap to write").click();
  await page.keyboard.type("Only one");
  await settle(1200);
  await page.getByRole("button", { name: "Delete item" }).click();
  await settle();
  const r = { rows: await rows(), f: await focused(), num: await page.locator("[data-line-box] [class*=__num]").count() };
  check("SD-5c. The trash on the only pick leaves a fresh empty numbered pick, open with the caret in it", r.rows.join("|") === "[]" && r.f.label === "Item heading" && r.f.value === "" && r.num === 1, JSON.stringify(r));
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
