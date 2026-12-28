// End-to-end checks for create flow v4, slice V2 (docs/create-flow-v4-plan.md): the selected pick's white card with its
// toolbar and tags tray under it, Return / Backspace / Done / tap-away as in handoff 02 › 1.2, the toolbar's Undo
// (Q3, agreed Nov 29), and a phone keyboard's return sent as an input event. Runs only against the disposable test
// environment (web/e2e/README.md), after the same read-only target checks as the other runners. It writes only to the
// account it creates (typing.<run>.*@stack.test) and removes it at the end, with its drafts.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN  node web/e2e/build-typing.e2e.mjs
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
  const email = `typing.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Typing ${label}`);
  await page.getByLabel("Username").fill(`t${RUN}${label}`.slice(0, 30));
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
await signUp(page, "a");

// What has the caret: the field's label and its data-fid, and where the caret is in it.
const caret = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    return { label: el?.getAttribute("aria-label") ?? el?.tagName ?? "", fid: el?.getAttribute("data-fid") ?? "", at: el?.selectionStart ?? -1, len: el?.value?.length ?? -1, value: el?.value ?? "" };
  });
// Every pick on screen, in order: its heading, and whether it's the selected (open) one.
const picks = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-line-box], div")]
      .filter((d) => d.hasAttribute("data-line-box") || [...d.classList].some((c) => /__line$/.test(c)))
      .map((d) => (d.hasAttribute("data-line-box") ? `[${d.querySelector("textarea[aria-label='Item heading']").value}]` : d.querySelector("[class*=__head]")?.textContent ?? "")),
  );
const selected = () => page.locator("[data-line-box]").count();
const press = async (key, n = 1) => {
  for (let i = 0; i < n; i++) await page.keyboard.press(key);
  await page.waitForTimeout(80);
};
const type = async (t) => {
  await page.keyboard.type(t);
  await page.waitForTimeout(60);
};
const draftId = () => (new URL(page.url()).pathname.match(/^\/drafts\/([0-9a-f-]{36})$/) || [])[1];
const content = (id) => JSON.parse(sql(`select content from public.drafts where id = '${id}'`) || "null");
const settle = () => page.locator("[role=status]", { hasText: "Saved just now" }).waitFor({ state: "attached",  timeout: 10000 }).catch(() => {});

await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await type(`Typing ${RUN}`);
await press("Enter", 2);

// V2-1 (AC-2.0)
await type("A");
await press("Enter");
const toSub = await caret();
await type("reason a");
await press("Enter");
const blankAfter = { picks: await picks(), caret: await caret() };
await press("Enter");
const closed = { picks: await picks(), open: await selected(), active: (await caret()).label };
check(
  "V2-1. Return in a heading with text goes to its subheading; Return there adds a blank pick after it, selected; Return on the blank pick closes it (AC-2.0)",
  toSub.label === "Item subheading" && blankAfter.picks.join("|") === "A|[]" && blankAfter.caret.label === "Item heading" && closed.picks.join("|") === "A" && closed.open === 0 && !/Item/.test(closed.active),
  JSON.stringify({ toSub: toSub.label, blankAfter, closed }),
);

// B and C, then V2-3 (AC-2.2): on C, Return twice makes a blank 04; Return again removes it.
await page.getByRole("button", { name: "Add item" }).click();
await type("B");
await press("Enter", 2);
await type("C");
await press("Enter", 2);
const four = await picks();
await press("Enter");
const three = { picks: await picks(), open: await selected() };
check(
  "V2-3. On the last pick (C), Return twice adds a blank 04; Return again removes it and nothing is selected (AC-2.2)",
  four.join("|") === "A|B|C|[]" && three.picks.join("|") === "A|B|C" && three.open === 0,
  JSON.stringify({ four, three }),
);

// V2-2 (AC-2.1): "X" at the end of A's heading, Return, Return: the caret is at the end of B, nothing inserted.
await page.getByText("A", { exact: true }).click();
await page.waitForTimeout(150);
await press("End");
await type("X");
await press("Enter", 2);
const atB = await caret();
const noneBetween = await picks();
check(
  "V2-2. Return from A's subheading goes to the end of B's heading and no pick appears between A and B (AC-2.1)",
  atB.label === "Item heading" && atB.value === "B" && atB.at === 1 && noneBetween.join("|") === "AX|[B]|C",
  JSON.stringify({ atB, noneBetween }),
);

// V2-5b: Return to B's (empty) subheading, then Backspace: back to the end of B's heading.
await press("Enter");
const inBSub = (await caret()).label;
await press("Backspace");
const backToHead = await caret();
// V2-6 (AC-2.5): Done closes the card and adds nothing.
await page.getByRole("button", { name: "Done", exact: true }).click();
const afterDone = { picks: await picks(), open: await selected() };
check(
  "V2-5b/V2-6. Backspace in an empty subheading goes to the end of its heading; Done closes the card and adds no pick (AC-2.5)",
  inBSub === "Item subheading" && backToHead.label === "Item heading" && backToHead.value === "B" && backToHead.at === 1 && afterDone.picks.join("|") === "AX|B|C" && afterDone.open === 0,
  JSON.stringify({ inBSub, backToHead, afterDone }),
);

// V2-4 (AC-2.3): a blank pick goes when the description or the page is tapped; tapping its own tools keeps it.
await page.getByRole("button", { name: "Add item" }).click();
const blank1 = await picks();
await page.getByLabel("Description").click();
const afterDesc = { picks: await picks(), open: await selected() };
await page.getByRole("button", { name: "Add item" }).click();
await page.getByRole("button", { name: /^Tags/ }).click();
await page.locator("[role=menu][aria-label=Tags]").click({ position: { x: 8, y: 8 } });
const keptByTools = { picks: await picks(), open: await selected() };
// The page: an empty spot under the picks.
const spot = await page.evaluate(() => {
  const sc = document.querySelector("[data-writing], [class*=__scroll]");
  const r = sc.getBoundingClientRect();
  for (let y = r.bottom - 20; y > r.top; y -= 20) {
    const el = document.elementFromPoint(r.left + 6, y);
    if (el && !el.closest("textarea, input, button, a, [role=button], [data-line-box], [role=menu], [role=toolbar], footer")) return { x: r.left + 6, y };
  }
  return null;
});
if (spot) await page.mouse.click(spot.x, spot.y);
await page.waitForTimeout(150);
const afterPage = { picks: await picks(), open: await selected() };
check(
  "V2-4. A blank pick goes when the description is tapped, and when the page is tapped; tapping its toolbar and tags tray keeps it (AC-2.3)",
  blank1.join("|") === "AX|B|C|[]" && afterDesc.picks.join("|") === "AX|B|C" && afterDesc.open === 0 && keptByTools.picks.join("|") === "AX|B|C|[]" && keptByTools.open === 1 && !!spot && afterPage.picks.join("|") === "AX|B|C" && afterPage.open === 0,
  JSON.stringify({ blank1, afterDesc, keptByTools, spot, afterPage }),
);

// V2-5 (AC-2.4): C gets a subheading; a blank pick after it; Backspace removes it, caret at the end of C's subheading.
await page.getByText("C", { exact: true }).click();
await page.waitForTimeout(150);
await press("Enter");
await type("reason c");
await press("Enter");
const blankAfterC = await picks();
await press("Backspace");
const toCSub = { caret: await caret(), picks: await picks() };
check(
  "V2-5. Backspace on a blank pick removes it; the caret is at the end of the pick above, in its subheading when it has one (AC-2.4)",
  blankAfterC.join("|") === "AX|B|C|[]" && toCSub.caret.label === "Item subheading" && toCSub.caret.value === "reason c" && toCSub.caret.at === 8 && toCSub.picks.join("|") === "AX|B|[C]",
  JSON.stringify({ blankAfterC, toCSub }),
);
await page.getByRole("button", { name: "Done", exact: true }).click();

// V2-7 (AC-2.6): a section after B, "Centro", Return: the caret goes to C, no new pick.
await page.getByText("B", { exact: true }).click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: "Section", exact: true }).click();
await page.waitForTimeout(150);
await type("Centro");
await press("Enter");
const toC = { caret: await caret(), picks: await picks() };
check(
  "V2-7. A section after B named Centro: Return puts the caret at the end of C (the pick under it) and adds no pick (AC-2.6)",
  toC.caret.label === "Item heading" && toC.caret.value === "C" && toC.caret.at === 1 && toC.picks.join("|") === "AX|B|[C]",
  JSON.stringify(toC),
);

// V2-8 (AC-2.7 + Q3): clear Centro, Backspace: the heading goes, C joins A and B's section, caret at the end of B. The
// toolbar's Undo brings Centro back over C, then it's greyed out.
const sectionIds = () => (content(draftId())?.sections ?? []).map((sec) => `${sec.label}:${sec.lines.map((l) => l.text).join(",")}`).join(" / ");
await settle();
const before8 = sectionIds();
const undoBtn = page.getByRole("button", { name: "Undo", exact: true });
// Undo already has steps to take back (one history since Dec 10).
const undoOnBefore = (await undoBtn.getAttribute("aria-disabled")) !== "true";
await page.getByRole("textbox", { name: "Section title" }).click();
await press("End");
for (let i = 0; i < 6; i++) await press("Backspace");
const cleared = await page.getByRole("textbox", { name: "Section title" }).inputValue();
await press("Backspace");
const gone = { heads: await page.getByRole("textbox", { name: "Section title" }).count(), caret: await caret(), picks: await picks() };
await page.waitForTimeout(1600);
await settle();
const merged = sectionIds();
const undoOn = (await undoBtn.getAttribute("aria-disabled")) !== "true";
await undoBtn.click();
await page.waitForTimeout(200);
const back = { label: await page.getByRole("textbox", { name: "Section title" }).inputValue().catch(() => "") };
await page.waitForTimeout(1600);
await settle();
const restored = sectionIds();
check(
  "V2-8. Backspace on a cleared section heading removes it, its pick joins the section above and the caret is at the end of B; one Undo brings Centro back over C (the clearing and the delete are one step; AC-2.7, Q3, Dec 10)",
  undoOnBefore && cleared === "" && gone.heads === 0 && gone.caret.value === "B" && gone.caret.at === 1 && merged === ":AX,B,C" && undoOn && back.label === "Centro" && restored === before8 && before8 === ":AX,B / Centro:C",
  JSON.stringify({ undoOnBefore, before8, gone, merged, undoOn, back, restored }),
);
await page.getByRole("button", { name: "Done", exact: true }).first().click().catch(() => {});

// V2-9 (AC-3.1, 3.2): the selected pick is a white card with an ink edge and no shadow (plain look; it was a light-cream card with an offset shadow); Done is its last
// element; the tags tray sits below it, outside; the toolbar is at the top of the screen (Dec 10), not by the pick.
await page.getByText("AX", { exact: true }).click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: /^Tags/ }).click();
await page.waitForTimeout(150);
const card = await page.evaluate(() => {
  const box = document.querySelector("[data-line-box]");
  const c = box.querySelector("[data-pick-card]");
  const cs = getComputedStyle(c);
  const r = c.getBoundingClientRect();
  const tb = document.querySelector("header [role=toolbar]");
  // (Since Dec 11 the tags panel drops down from the toolbar, over the page: ED-E.)
  const tray = document.querySelector("[role=menu][aria-label=Tags]");
  const buttons = [...c.querySelectorAll("button")];
  const done = [...c.querySelectorAll("button")].find((b) => b.textContent.trim() === "Done");
  const lastText = [...c.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().height > 0).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  return {
    bg: cs.backgroundColor,
    border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    radius: cs.borderTopLeftRadius,
    shadow: cs.boxShadow,
    doneLast: !!done && (lastText === done || done.contains(lastText) || Math.abs(done.getBoundingClientRect().bottom - lastText.getBoundingClientRect().bottom) < 1),
    endsBelowDone: !!done && r.bottom - done.getBoundingClientRect().bottom <= 12,
    toolbarOutside: !!tb && !box.contains(tb) && tb.getBoundingClientRect().bottom <= r.top,
    trayOutside: !!tray && !c.contains(tray) && !!tb && tray.getBoundingClientRect().top >= tb.getBoundingClientRect().bottom - 4,
    buttons: buttons.length,
  };
});
check(
  "V2-9. The selected pick is a white card (plain look, pack 08): a 1.5px ink edge (drawn as 1px at 1x), 22px corners, no shadow, ending just below Done; the toolbar is at the top of the screen and the tags panel drops down from it, outside the pick (AC-3.1, AC-3.2; Dec 10, 11)",
  card.bg === "rgb(255, 255, 255)" && /^1(\.5)?px solid$/.test(card.border) && card.radius === "22px" && card.shadow === "none" && card.doneLast && card.endsBelowDone && card.toolbarOutside && card.trayOutside,
  JSON.stringify(card),
);
await page.getByRole("button", { name: /^Tags/ }).click();
await page.getByRole("button", { name: "Done", exact: true }).click();

// V2-10 (AC-2.8, emulated): Return that arrives only as an input event, as phone keyboards send it. On D's heading it
// goes to the subheading; there, it adds one pick; on that blank pick, it closes it. No line break is kept. Return
// while composing (IME) does nothing.
const phoneReturn = (kind) =>
  page.evaluate((k) => {
    const el = document.activeElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(el, el.value + "\n");
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: k }));
  }, kind);
await page.getByRole("button", { name: "Add item" }).click();
await type("D");
await phoneReturn("insertParagraph");
await page.waitForTimeout(120);
const pr1 = await caret();
await page.keyboard.press("ArrowUp");
const dValue = await page.getByRole("textbox", { name: "Item heading" }).inputValue();
await page.getByRole("textbox", { name: "Item subheading" }).click();
await phoneReturn("insertLineBreak");
await page.waitForTimeout(120);
const pr2 = { picks: await picks(), caret: await caret() };
const composing = await picks();
await phoneReturn("insertParagraph");
await page.waitForTimeout(120);
const pr3 = { picks: await picks(), open: await selected() };
check(
  "V2-10. A phone keyboard's return (input event only) follows the same rules: heading → subheading, one new pick from the last subheading, a blank pick closes; no line break kept (AC-2.8, emulated)",
  pr1.label === "Item subheading" && dValue === "D" && pr2.picks.join("|") === "AX|B|C|D|[]" && pr2.caret.label === "Item heading" && composing.join("|") === "AX|B|C|D|[]" && pr3.picks.join("|") === "AX|B|C|D" && pr3.open === 0,
  JSON.stringify({ pr1, dValue, pr2, composing, pr3 }),
);

// V2-10b: the same input-event returns while composing (IME) are ignored where there's text being composed: on a heading
// with text (would move to its subheading). In an empty field nothing is being composed, so it's Return (owner, Dec 10:
// an iPhone marks the first Return in a just-opened subheading as composing): on the last, empty subheading it adds a
// pick, and on a blank pick it closes it. Both kinds, insertParagraph and insertLineBreak: the caret stays, no pick is added or removed, no line break.
const composingReturn = (kind) =>
  page.evaluate((k) => {
    // The caret has to be in a text field (an earlier event that wrongly moved it shows up as a failure below).
    const el = document.activeElement;
    if (!(el instanceof HTMLTextAreaElement)) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(el, el.value + "\n");
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: k, isComposing: true }));
    return true;
  }, kind);
const composed = [];
const tryComposing = async (where) => {
  for (const kind of ["insertParagraph", "insertLineBreak"]) {
    const before = { caret: await caret(), picks: await picks() };
    if (!(await composingReturn(kind))) {
      composed.push({ where, kind, same: false, caretIn: before.caret.label });
      continue;
    }
    await page.waitForTimeout(150);
    const after = { caret: await caret(), picks: await picks() };
    composed.push({
      where,
      kind,
      same: after.caret.fid === before.caret.fid && after.picks.join("|") === before.picks.join("|") && !after.caret.value.includes("\n") && after.caret.value === before.caret.value,
    });
  }
};
await page.getByText("D", { exact: true }).click();
await page.waitForTimeout(150);
await press("End");
await tryComposing("heading with text");
await page.getByRole("textbox", { name: "Item subheading" }).click();
await composingReturn("insertLineBreak");
await page.waitForTimeout(150);
const blankForIme = await picks();
const blankCaret = (await caret()).label;
await composingReturn("insertParagraph");
await page.waitForTimeout(150);
const afterIme = { picks: await picks(), open: await selected() };
check(
  "V2-10b. Input-event returns while composing (insertParagraph and insertLineBreak) do nothing on a heading with text (caret stays, no line break); in an empty field they're Return: the last empty subheading adds a pick, a blank pick closes (Dec 10)",
  composed.length === 2 && composed.every((c) => c.same) && blankForIme.join("|") === "AX|B|C|D|[]" && blankCaret === "Item heading" && afterIme.picks.join("|") === "AX|B|C|D" && afterIme.open === 0,
  JSON.stringify({ composed, blankForIme, blankCaret, afterIme }),
);

// V2-10c (Dec 1, iPhone): a return that iOS reports as key 229 (not composing). In a just-opened empty field with caps
// on, the first return arrives only as 229; from D's empty subheading one such return adds a pick (it used to take two).
// If the same press's own Enter follows, it's ignored. With text in the field, 229 alone does nothing (a keyboard
// finishing a word) and the Enter after it acts once: heading → subheading, as before.
const iphoneReturn = (andEnter) =>
  page.evaluate((both) => {
    const el = document.activeElement;
    const down = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(down, "keyCode", { get: () => 229 });
    el.dispatchEvent(down);
    if (both) document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
  }, andEnter);
await page.getByText("D", { exact: true }).click();
await page.waitForTimeout(150);
await page.getByRole("textbox", { name: "Item subheading" }).click();
await iphoneReturn(false);
await page.waitForTimeout(150);
const ios = { empty: (await picks()).join("|"), emptyCaret: (await caret()).label };
await press("Enter");
ios.closed = (await picks()).join("|");
await page.waitForTimeout(200);
await page.getByText("D", { exact: true }).click();
await page.waitForTimeout(150);
await page.getByRole("textbox", { name: "Item subheading" }).click();
await iphoneReturn(true);
await page.waitForTimeout(150);
ios.emptyBoth = (await picks()).join("|");
await press("Enter");
await page.waitForTimeout(200);
await page.getByText("D", { exact: true }).click();
await page.waitForTimeout(150);
await press("End");
await iphoneReturn(false);
await page.waitForTimeout(150);
ios.textOnly = (await caret()).label;
await iphoneReturn(true);
await page.waitForTimeout(150);
ios.textBoth = { caret: (await caret()).label, picks: (await picks()).join("|") };
await page.getByRole("button", { name: "Done", exact: true }).click();
check(
  "V2-10c. iPhone returns (key 229): one on an empty subheading adds a pick (its own Enter after it is ignored); with text, 229 alone does nothing and 229 then Enter moves heading → subheading once",
  ios.empty === "AX|B|C|D|[]" && ios.emptyCaret === "Item heading" && ios.closed === "AX|B|C|D" && ios.emptyBoth === "AX|B|C|D|[]" &&
    ios.textOnly === "Item heading" && ios.textBoth.caret === "Item subheading" && ios.textBoth.picks === "AX|B|C|[D]",
  JSON.stringify(ios),
);

// V2-11: ids and content are unchanged by moving through picks, and a refresh restores everything (draft recovery).
await page.waitForTimeout(1500);
await settle();
const id = draftId();
const saved1 = content(id);
const shape = (c) => (c?.sections ?? []).map((sec) => `${sec.label}:${sec.lines.map((l) => `${l.id}=${l.text}/${l.note ?? ""}`).join(",")}`).join(" / ");
await page.getByText("AX", { exact: true }).click();
await press("Enter", 2);
await press("Enter", 2);
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForTimeout(1600);
await settle();
const saved2 = content(id);
await page.reload();
await page.getByText("AX", { exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
const reloaded = await picks();
check(
  "V2-11. Moving through picks with Return changes no pick id or text, and a refresh brings back every pick and the section (draft recovery)",
  !!id && shape(saved1) === shape(saved2) && /AX\/reason a/.test(shape(saved1)) && /Centro:/.test(shape(saved1)) && reloaded.join("|") === "AX|B|C|D" && (await page.getByRole("textbox", { name: "Section title" }).inputValue()) === "Centro",
  JSON.stringify({ saved: shape(saved1), reloaded }),
);

// V2-8b: Undo restores the latest name before clearing, even a shorter replacement made in one change (a paste or an
// autocorrect): Centro → West, clear it, Backspace, Undo → West.
await page.getByRole("textbox", { name: "Section title" }).click();
await page.getByRole("textbox", { name: "Section title" }).fill("West");
await page.waitForTimeout(100);
await press("End");
for (let i = 0; i < 4; i++) await press("Backspace");
const clearedWest = await page.getByRole("textbox", { name: "Section title" }).inputValue();
await press("Backspace");
const westGone = await page.getByRole("textbox", { name: "Section title" }).count();
await page.getByRole("button", { name: "Undo", exact: true }).click();
await page.waitForTimeout(200);
const westBack = await page.getByRole("textbox", { name: "Section title" }).inputValue().catch(() => "");
check(
  "V2-8b. After renaming Centro to West, clearing it and pressing Backspace, Undo brings back West (the latest name), not Centro",
  clearedWest === "" && westGone === 0 && westBack === "West",
  JSON.stringify({ clearedWest, westGone, westBack }),
);

// V2-8c: a finished rename is what Undo remembers, even one made by deleting words: "Centro West" → "Centro" (by
// deleting " West"), Done; reopen, clear, Backspace, Undo → Centro.
const heading = page.getByRole("textbox", { name: "Section title" });
await heading.click();
await heading.fill("Centro West");
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForTimeout(150);
await heading.click();
await press("End");
for (let i = 0; i < 5; i++) await press("Backspace");
const renamed = await heading.inputValue();
await page.getByRole("button", { name: "Done", exact: true }).click();
await page.waitForTimeout(150);
await heading.click();
await press("End");
for (let i = 0; i < 6; i++) await press("Backspace");
const clearedCentro = await heading.inputValue();
await press("Backspace");
const centroGone = await heading.count();
await page.getByRole("button", { name: "Undo", exact: true }).click();
await page.waitForTimeout(200);
const centroBack = await heading.inputValue().catch(() => "");
check(
  "V2-8c. A finished rename becomes the name Undo remembers: Centro West → Centro (deleting words), Done, reopen, clear, Backspace, Undo → Centro",
  renamed === "Centro" && clearedCentro === "" && centroGone === 0 && centroBack === "Centro",
  JSON.stringify({ renamed, clearedCentro, centroGone, centroBack }),
);

// V2-5c: on a new Stack, Backspace on the empty first pick removes it and the caret goes to the description.
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await press("Enter", 2);
await press("Backspace");
const firstGone = { caret: await caret(), picks: await picks() };
check("V2-5c. Backspace on the empty first pick removes it and puts the caret in the description (AC-2.4)", firstGone.caret.label === "Description" && firstGone.picks.length === 0, JSON.stringify(firstGone));

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
