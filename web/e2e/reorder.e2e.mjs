// End-to-end checks for create flow v4, slice V4 (docs/create-flow-v4-plan.md): press-and-hold drag to reorder picks and
// section headings (the rows it passes slide aside, a pink line shows where it lands; a heading moves by itself, agreed
// Nov 30), scroll without drag, auto-scroll, Alt+↑/↓, a selected heading's ↑/↓, no Edit/trash/Order, and draft recovery.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the account it creates (reorder.<run>.*@stack.test) and its drafts, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/reorder.e2e.mjs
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
  const email = `reorder.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Reorder ${label}`);
  await page.getByLabel("Username").fill(`r${RUN}${label}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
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

const content = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null");
const uuid = () => sql("select gen_random_uuid()");
const pick = (text, extra = {}) => ({ id: uuid(), text, note: "", links: [], tags: [], format: "num", ...extra });
/** A draft made in the database, opened on Build. `sections`: [label, picks][] ("" for ungrouped picks at the top). */
async function openDraft(title, sections) {
  const id = uuid();
  const c = { v: 2, title, description: "", sections: sections.map(([label, lines]) => ({ label, lines })) };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'build')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.locator("[data-row-id]").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  return id;
}
async function untilDraft(id, ok) {
  for (let i = 0; i < 60; i++) {
    if (ok(content(id))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
/** The rows on screen, top to bottom: "#Heading" for a section heading, the pick's heading for a pick. */
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-row-id]")].map((el) => {
      const h = el.querySelector("textarea[aria-label='Section title']");
      if (h) return `#${h.value}`;
      const t = el.querySelector("textarea[aria-label='Item heading']");
      return t ? t.value : (el.querySelector("[class*=__head]")?.textContent ?? "").trim();
    }),
  );
/** The saved draft's shape: "label:pick+pick | …" ("" for ungrouped). */
const shape = (c) => (c?.sections ?? []).map((s) => `${s.label}:${s.lines.map((l) => l.text).join("+")}`).join(" | ");
/** A pick's row on screen, by its heading. */
const rowBox = (name) => page.locator("[data-row-id]").filter({ has: page.getByText(name, { exact: true }) }).first();
/** Press and hold a row, then drag it so its middle is at `toY` (screen y), in small steps. `during` runs before letting go. */
async function holdDrag(locator, toY, during, dx = 60) {
  const b = await locator.boundingBox();
  const x = b.x + dx;
  const y0 = b.y + b.height / 2;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  await page.waitForTimeout(420);
  const steps = 14;
  for (let k = 1; k <= steps; k++) {
    await page.mouse.move(x, y0 + ((toY - y0) * k) / steps);
    await page.waitForTimeout(25);
  }
  await page.waitForTimeout(220);
  const seen = during ? await during() : null;
  await page.mouse.up();
  await page.waitForTimeout(350);
  return seen;
}
const midState = () =>
  page.evaluate(() => {
    const rowsEls = [...document.querySelectorAll("[data-row-id]")];
    const lifted = rowsEls.find((e) => e.hasAttribute("data-dragging"));
    const line = document.querySelector("[data-drop-line]");
    return {
      lifted: lifted ? (lifted.querySelector("[class*=__head]")?.textContent ?? lifted.querySelector("textarea")?.value ?? "").trim() : null,
      liftedBg: lifted ? getComputedStyle(lifted).backgroundColor : "",
      shifts: rowsEls.filter((e) => !e.hasAttribute("data-dragging")).map((e) => {
        const m = /translateY\((-?[\d.]+)px\)/.exec(e.style.transform);
        return m ? Math.round(Number(m[1])) : 0;
      }),
      lineTop: line ? Math.round(line.getBoundingClientRect().top) : null,
      tops: rowsEls.filter((e) => !e.hasAttribute("data-dragging")).map((e) => Math.round(e.getBoundingClientRect().top)),
      bottoms: rowsEls.filter((e) => !e.hasAttribute("data-dragging")).map((e) => Math.round(e.getBoundingClientRect().bottom)),
    };
  });
const numbers = () => page.locator("[data-row-id] [class*=__num]").allInnerTexts();

// ---- A draft with four picks; C has a subheading, a link and a tag.
const A = pick("El Vilsito"), B = pick("Taquería Orinoco"), C = pick("Los Cocuyos", { note: "Suadero since 1953", links: [{ url: "https://loscocuyos.mx", name: "" }], tags: ["$", "Hidden gem"] }), D = pick("Tacos Los Alexis");
let id = await openDraft(`Reorder ${RUN}`, [["", [A, B, C, D]]]);

// V4-1 (AC-5.1)
const aTop = (await rowBox("El Vilsito").boundingBox()).y;
const mid1 = await holdDrag(rowBox("Los Cocuyos"), aTop + 10, midState);
const after1 = { rows: await rows(), numbers: await numbers(), open: await page.locator("[data-line-box]").count() };
const saved1 = await untilDraft(id, (c) => shape(c) === ":Los Cocuyos+El Vilsito+Taquería Orinoco+Tacos Los Alexis");
const c1 = content(id)?.sections?.[0]?.lines?.[0];
// The line sits in the gap the others opened: under nothing (top of the list) and above El Vilsito, which slid down.
const lineInGap = mid1?.lineTop !== null && mid1.lineTop <= mid1.tops[0] + 2 && mid1.shifts[0] > 0 && mid1.shifts[1] > 0 && mid1.shifts[2] === 0;
check(
  "V4-1. Holding pick 03 lifts it (white card); dragging it up, El Vilsito and Taquería Orinoco slide down to make room and a pink line marks the gap; dropped at the top it's 01, the others renumber, nothing is selected, and its id, subheading, link and tags are unchanged in the saved draft (AC-5.1)",
  mid1?.lifted === "Los Cocuyos" && /255, 255, 255|lab\(100 0 0\)|oklch\(1 0 0\)/.test(mid1.liftedBg) && lineInGap &&
    after1.rows.join("|") === "Los Cocuyos|El Vilsito|Taquería Orinoco|Tacos Los Alexis" && after1.numbers.join(",") === "01,02,03,04" && after1.open === 0 &&
    saved1 && c1?.id === C.id && c1.note === "Suadero since 1953" && (c1.textLinks ?? c1.links)?.[0]?.url === "https://loscocuyos.mx" /* links sit in the text since Dec 13 */ && (c1.tags ?? []).join() === "Hidden gem,$",
  JSON.stringify({ mid1, after1, c1 }),
);

// V4-2 (AC-5.2): moving before the hold completes is a scroll, not a drag; a plain tap still selects.
{
  const b = await rowBox("Taquería Orinoco").boundingBox();
  await page.mouse.move(b.x + 60, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.move(b.x + 60, b.y + b.height / 2 + 40, { steps: 4 });
  await page.waitForTimeout(450);
  const noLift = !(await page.locator("[data-dragging]").count()) && !(await page.locator("[data-drop-line]").count());
  await page.mouse.up();
  await page.waitForTimeout(250);
  const same = (await rows()).join("|") === "Los Cocuyos|El Vilsito|Taquería Orinoco|Tacos Los Alexis";
  await page.getByText("El Vilsito", { exact: true }).click();
  const tapSelects = (await page.locator("[data-line-box]").count()) === 1;
  await page.getByRole("button", { name: "Done", exact: true }).click();
  check("V4-2. Moving more than 8px before the hold starts no drag (nothing lifts, no line, order unchanged); a plain tap still selects the pick (AC-5.2)", noLift && same && tapSelects, JSON.stringify({ noLift, same, tapSelects }));
}

// ---- Sections: A, B ungrouped; Centro: C, D.
const A2 = pick("A"), B2 = pick("B"), C2 = pick("C"), D2 = pick("D");
id = await openDraft(`Sections ${RUN}`, [["", [A2, B2]], ["Centro", [C2, D2]]]);
const heading = () => page.locator("[data-row-id]").filter({ has: page.locator("textarea[aria-label='Section title']") }).first();

// V4-3 (AC-5.3): A dragged below Centro joins it; dragged back above the heading it's ungrouped again.
{
  const cBox = await rowBox("C").boundingBox();
  await holdDrag(rowBox("A"), cBox.y + 4);
  const into = await untilDraft(id, (c) => shape(c) === ":B | Centro:A+C+D");
  const hBox = await heading().boundingBox();
  await holdDrag(rowBox("A"), hBox.y - 6);
  const back = await untilDraft(id, (c) => shape(c) === ":B+A | Centro:C+D");
  check("V4-3. A pick dragged below a section heading joins that section; dragged above the first heading it's ungrouped again (AC-5.3)", into && back, `${shape(content(id))}`);
}

// V4-4: dragging the heading moves only the heading; every pick keeps its place. Held by its bar (the non-editable
// part): holding its text no longer starts a drag (Dec 11, heading-hold.e2e.mjs).
{
  const bBox = await rowBox("B").boundingBox();
  const barX = await heading().evaluate((h) => h.querySelector("[class*=sectionBar]").getBoundingClientRect().left - h.getBoundingClientRect().left + 1);
  const mid4 = await holdDrag(heading(), bBox.y + 2, midState, barX);
  const r4 = await rows();
  const moved = await untilDraft(id, (c) => shape(c) === ": | Centro:B+A+C+D" || shape(c) === "Centro:B+A+C+D");
  check(
    "V4-4. Dragging the Centro heading above B moves only the heading: the picks stay in the same order (B, A, C, D) and B and A are now Centro's",
    r4.join("|") === "#Centro|B|A|C|D" && moved,
    `${r4.join("|")} / ${shape(content(id))} / ${JSON.stringify(mid4)}`,
  );
}

// V4-6: Alt+↑ / Alt+↓ (the keyboard way). A focused pick moves one place; a focused heading moves by itself one pick.
{
  await page.getByText("A", { exact: true }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await page.waitForTimeout(200);
  const r6a = await rows();
  const stillIn = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("textbox", { name: "Section title" }).click();
  await page.keyboard.press("Alt+ArrowDown");
  await page.waitForTimeout(200);
  const r6b = await rows();
  await untilDraft(id, (c) => shape(c) === ":A | Centro:B+C+D");
  check(
    "V4-6. Alt+↑ moves the focused pick A above B (keeping the caret in it); Alt+↓ on the focused heading moves only the heading down past A",
    r6a.join("|") === "#Centro|A|B|C|D" && stillIn === "Item heading" && r6b.join("|") === "A|#Centro|B|C|D" && shape(content(id)) === ":A | Centro:B+C+D",
    `${r6a.join("|")} / ${stillIn} / ${r6b.join("|")} / ${shape(content(id))}`,
  );
}

/** Reorder mode (Dec 10: a heading's ↑ and ↓ are there, not on the open heading), from the toolbar. */
async function enterReorder() {
  if (!(await page.locator("header [role=toolbar]").count())) await page.getByRole("button", { name: "Show toolbar" }).click();
  await page.locator("header [role=toolbar]").getByRole("button", { name: "Reorder", exact: true }).click();
}
const leaveReorder = () => page.getByRole("button", { name: "Done reordering" }).click();

// V4-7 (AC-6.1): a heading's ↑ and ↓ in Reorder mode (no trash). ↑ with an ungrouped pick above: past it (A joins
// Centro). ↓ on the last section: past its first pick (A leaves).
{
  await enterReorder();
  const up = page.getByRole("button", { name: "Move heading up" });
  const down = page.getByRole("button", { name: "Move heading down" });
  const look = await up.evaluate((el) => {
    const c = getComputedStyle(el);
    return `${Math.round(el.getBoundingClientRect().width)}|${c.borderTopWidth}|${c.borderTopStyle}`;
  });
  const noTrash = !(await page.getByRole("button", { name: /Remove heading|Delete item/ }).count());
  await up.click();
  const upOk = await untilDraft(id, (c) => shape(c) === "Centro:A+B+C+D");
  await down.click();
  const downOk = await untilDraft(id, (c) => shape(c) === ":A | Centro:B+C+D");
  await leaveReorder();
  check("V4-7. In Reorder mode a heading shows ↑ and ↓ (32px, 2px ink outline) and no trash; ↑ moves it up past the ungrouped pick A, ↓ moves it back down past its first pick (AC-6.1)", look === "32|2px|solid" && noTrash && upOk && downOk, `${look} / ${shape(content(id))}`);
}

// V4-8 (AC-6.2, changed) and V4-9 (AC-6.3): two headed sections; ↑ on the second moves only its heading past one pick.
{
  const P = pick("P"), Q = pick("Q"), R = pick("R");
  id = await openDraft(`Two sections ${RUN}`, [["Roma", [P, Q]], ["Centro", [R]]]);
  await enterReorder();
  await page.getByRole("button", { name: "Move heading up" }).nth(1).click();
  const one = await untilDraft(id, (c) => shape(c) === "Roma:P | Centro:Q+R");
  check("V4-8. With two sections, ↑ on Centro moves only its heading up past Q (Roma keeps P); no whole-section swap (AC-6.2, agreed Nov 30)", one, shape(content(id)));
  const topUp = page.getByRole("button", { name: "Move heading up" }).first();
  const fadedUp = { aria: await topUp.getAttribute("aria-disabled"), opacity: await topUp.evaluate((el) => getComputedStyle(el).opacity) };
  // It's marked unavailable, so the test has to force the tap; nothing should move.
  await topUp.click({ force: true });
  await page.waitForTimeout(600);
  const unchangedTop = shape(content(id)) === "Roma:P | Centro:Q+R";
  await leaveReorder();
  // A last section with no picks: ↓ is faded.
  const S = pick("S");
  id = await openDraft(`Empty last ${RUN}`, [["", [S]], ["Later", []]]);
  await enterReorder();
  const lastDown = page.getByRole("button", { name: "Move heading down" });
  const fadedDown = { aria: await lastDown.getAttribute("aria-disabled"), opacity: await lastDown.evaluate((el) => getComputedStyle(el).opacity) };
  check(
    "V4-9. ↑ is faded (30%) on the heading at the very top and does nothing; ↓ is faded on a last section with no picks (AC-6.3)",
    fadedUp.aria === "true" && fadedUp.opacity === "0.3" && unchangedTop && fadedDown.aria === "true" && fadedDown.opacity === "0.3",
    JSON.stringify({ fadedUp, fadedDown }),
  );
  await leaveReorder();
}

// V4-5: a long list, a short screen: dragging the first pick to the bottom edge scrolls the list, and the drop lands
// where the line was.
{
  await page.setViewportSize({ width: 390, height: 620 });
  const many = Array.from({ length: 15 }, (_, i) => pick(`Pick ${String(i + 1).padStart(2, "0")}`));
  id = await openDraft(`Long ${RUN}`, [["", many]]);
  const sc = page.locator("[data-writing], [class*=__scroll]").first();
  const scroll0 = await sc.evaluate((el) => el.scrollTop);
  const scBox = await sc.boundingBox();
  const b = await rowBox("Pick 01").boundingBox();
  const x = b.x + 60;
  await page.mouse.move(x, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(420);
  for (let k = 1; k <= 12; k++) {
    await page.mouse.move(x, b.y + b.height / 2 + ((scBox.y + scBox.height - 10 - b.y) * k) / 12);
    await page.waitForTimeout(25);
  }
  await page.waitForTimeout(1600);
  const scroll1 = await sc.evaluate((el) => el.scrollTop);
  // The row the line sits above (or the end) is where the pick will land.
  const expected = await page.evaluate(() => {
    const line = document.querySelector("[data-drop-line]").getBoundingClientRect().top;
    const others = [...document.querySelectorAll("[data-row-id]:not([data-dragging])")];
    return others.filter((e) => e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2 < line).length;
  });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const r5 = await rows();
  const at = r5.indexOf("Pick 01");
  check("V4-5. Dragging near the bottom edge scrolls the long list, and the pick lands where the line showed", scroll1 > scroll0 + 100 && at === expected && at >= 8 && r5.length === 15, JSON.stringify({ scroll0, scroll1, expected, at }));
  await page.setViewportSize({ width: 390, height: 844 });
}

// V4-10 (AC-3.3): no Edit, Reorder, Delete, trash or Finalize › Order; removing still works with Backspace and Undo.
{
  const E = pick("Keep"), F = pick("Remove me");
  id = await openDraft(`Old controls ${RUN}`, [["", [E, F]]]);
  const build = {
    edit: await page.getByRole("button", { name: "Edit", exact: true }).count(),
    trash: await page.getByRole("button", { name: /Delete item|Remove heading/ }).count(),
    modes: await page.getByRole("menuitem", { name: /Reorder|Delete/ }).count(),
  };
  await page.getByText("Remove me", { exact: true }).click();
  await page.getByRole("textbox", { name: "Item heading" }).fill("");
  await page.keyboard.press("Backspace");
  const removed = await untilDraft(id, (c) => shape(c) === ":Keep");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  // It comes back with its words (Dec 10: clearing and deleting it were one step).
  const backRows = await rows();
  const back = backRows.length === 2 && backRows[0] === "Keep" && /Remove me/.test(backRows[1]);
  await page.getByRole("button", { name: "Done", exact: true }).click().catch(() => {});
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const order = await page.getByText("Order", { exact: true }).count();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  check(
    "V4-10. No Edit button, no Reorder or Delete modes, no trash on picks or headings, no Finalize › Order; a pick is still removed by clearing it and Backspace, and Undo brings it back with its words (AC-3.3; Dec 10)",
    build.edit === 0 && build.trash === 0 && build.modes === 0 && order === 0 && removed && back,
    JSON.stringify({ build, order, removed, back, backRows }),
  );
}

// V4-11: draft recovery. The first draft, refreshed, has the dropped order, ids, subheading, link and tags, and
// the Finalize card shows the same order.
{
  const first = sql(`select id from public.drafts where owner_id = '${uid}' and content->>'title' = 'Reorder ${RUN}'`);
  await page.goto(APP + `/drafts/${first}`);
  await page.locator("[data-row-id]").first().waitFor();
  const r11 = await rows();
  const c11 = content(first)?.sections?.[0]?.lines ?? [];
  const ids = c11.map((l) => l.id).join(",") === [C.id, A.id, B.id, D.id].join(",");
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.locator("[data-preview-card] [class*=pmHead]").first().waitFor({ timeout: 10000 }).catch(() => {});
  const preview = (await page.locator("[data-preview-card] [class*=pmHead]").allInnerTexts()).join("|");
  check(
    "V4-11. After a refresh the dropped order is back with the same ids, subheading, link and tags, and the Finalize card lists the picks in that order",
    r11.join("|") === "Los Cocuyos|El Vilsito|Taquería Orinoco|Tacos Los Alexis" && ids && c11[0].note === "Suadero since 1953" && (c11[0].textLinks ?? c11[0].links)?.[0]?.url === "https://loscocuyos.mx" && (c11[0].tags ?? []).join() === "Hidden gem,$" &&
      preview === "Los Cocuyos|El Vilsito|Taquería Orinoco|Tacos Los Alexis",
    `${r11.join("|")} / ids ${ids} / preview ${preview}`,
  );
}

// V4-12: cancelling an active drag (Escape, a cancelled touch, a cancelled mouse pointer), while it auto-scrolls: no
// lifted row, no line, the scrolling stops, the order and the saved draft are unchanged, and letting go afterwards does
// nothing. Then the next drag works.
{
  await page.setViewportSize({ width: 390, height: 620 });
  const many = Array.from({ length: 15 }, (_, i) => pick(`Row ${String(i + 1).padStart(2, "0")}`));
  id = await openDraft(`Cancel ${RUN}`, [["", many]]);
  const before = (await rows()).join("|");
  const savedBefore = shape(content(id));
  const sc = page.locator("[data-writing], [class*=__scroll]").first();
  const results12 = [];
  for (const how of ["Escape", "touchcancel", "pointercancel"]) {
    await sc.evaluate((el) => (el.scrollTop = 0));
    await page.waitForTimeout(150);
    const scBox = await sc.boundingBox();
    const b = await rowBox("Row 03").boundingBox();
    const x = b.x + 60;
    await page.mouse.move(x, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(420);
    for (let k = 1; k <= 10; k++) {
      await page.mouse.move(x, b.y + b.height / 2 + ((scBox.y + scBox.height - 8 - b.y) * k) / 10);
      await page.waitForTimeout(25);
    }
    await page.waitForTimeout(500);
    const wasDragging = (await page.locator("[data-dragging]").count()) === 1 && (await sc.evaluate((el) => el.scrollTop)) > 0;
    if (how === "Escape") await page.keyboard.press("Escape");
    else if (how === "touchcancel") await page.evaluate(() => window.dispatchEvent(new Event("touchcancel")));
    else await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointercancel", { pointerType: "mouse", bubbles: true })));
    await page.waitForTimeout(120);
    const s1 = await sc.evaluate((el) => el.scrollTop);
    await page.waitForTimeout(700);
    const s2 = await sc.evaluate((el) => el.scrollTop);
    const cleared = !(await page.locator("[data-dragging]").count()) && !(await page.locator("[data-drop-line]").count());
    const lifted = await page.evaluate(() => [...document.querySelectorAll("[data-row-id]")].some((e) => e.style.transform && e.style.transform !== "translateY(0px)"));
    await page.mouse.up();
    await page.waitForTimeout(400);
    results12.push({ how, wasDragging, cleared, noShift: !lifted, scrollStopped: s1 === s2, order: (await rows()).join("|") === before });
  }
  await page.waitForTimeout(1500);
  const savedSame = shape(content(id)) === savedBefore;
  await sc.evaluate((el) => (el.scrollTop = 0));
  await page.waitForTimeout(150);
  const top = (await rowBox("Row 01").boundingBox()).y;
  await holdDrag(rowBox("Row 02"), top + 4);
  const nextWorks = (await rows()).slice(0, 2).join("|") === "Row 02|Row 01";
  check(
    "V4-12. Cancelling an active, auto-scrolling drag by Escape, a cancelled touch or a cancelled mouse pointer leaves no lifted row, line or shifted rows, stops the scrolling, keeps the order and the saved draft, and letting go afterwards does nothing; the next drag works",
    results12.every((r) => r.wasDragging && r.cleared && r.noShift && r.scrollStopped && r.order) && savedSame && nextWorks,
    JSON.stringify({ results12, savedSame, nextWorks }),
  );
}

// V4-13: letting go (or a cancelled touch) while the drag is still being set up: the hold has completed and its
// measuring frames are queued, then the gesture ends before they run. When they do run, no drag starts. Then the next
// drag works.
{
  const holdFrames = () =>
    page.evaluate(() => {
      window.__q = [];
      window.__raf = window.requestAnimationFrame;
      window.__caf = window.cancelAnimationFrame;
      window.requestAnimationFrame = (cb) => window.__q.push(cb) + 1e6;
      window.cancelAnimationFrame = (n) => (n > 1e6 ? (window.__q[n - 1e6 - 1] = null) : window.__caf(n));
    });
  const queued = () => page.evaluate(() => window.__q.filter(Boolean).length);
  const runFrames = () =>
    page.evaluate(() => {
      for (let i = 0; i < 6; i++) {
        const q = window.__q;
        window.__q = [];
        q.forEach((cb) => cb && cb(performance.now()));
      }
      window.requestAnimationFrame = window.__raf;
      window.cancelAnimationFrame = window.__caf;
    });
  const before = (await rows()).join("|");
  const results13 = [];
  for (const how of ["release", "touchcancel"]) {
    await holdFrames();
    const b = await rowBox("Row 05").boundingBox();
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(420);
    const inSetup = (await queued()) > 0 && !(await page.locator("[data-dragging]").count());
    if (how === "release") await page.mouse.up();
    else await page.evaluate(() => window.dispatchEvent(new Event("touchcancel")));
    await runFrames();
    await page.waitForTimeout(400);
    const none =
      !(await page.locator("[data-dragging]").count()) && !(await page.locator("[data-drop-line]").count()) && !(await page.locator("[data-line-box]").count());
    if (how !== "release") await page.mouse.up();
    await page.waitForTimeout(300);
    results13.push({ how, inSetup, none, order: (await rows()).join("|") === before });
  }
  const top = (await rowBox("Row 02").boundingBox()).y;
  await holdDrag(rowBox("Row 03"), top + 4);
  const nextWorks = (await rows()).slice(0, 2).join("|") === "Row 03|Row 02";
  check(
    "V4-13. Letting go, or a cancelled touch, while the drag is being set up (hold done, measuring frames queued) starts no drag when those frames run: no lifted row or line, the row isn't selected, the order is unchanged; the next drag works",
    results13.every((r) => r.inSetup && r.none && r.order) && nextWorks,
    JSON.stringify({ results13, nextWorks }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
