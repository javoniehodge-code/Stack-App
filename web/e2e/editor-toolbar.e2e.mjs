// The edit screen's toolbar at the top (docs/party-mode-build-plan.md › Edit screen, Dec 10; handoff
// project/party-mode/editor-dec10 § 1; checks E-1, E-2, E-3 and ED-A1): it takes the Exit / Save draft row while a pick
// or heading is open, or once opened from the top row's button; Done closes it; tapping the title, the description or
// empty space closes it. Runs only against the disposable test environment (web/e2e/README.md), after the same
// read-only target checks as the other runners. It writes only to the account it creates (tb.<run>.*@stack.test) and
// removes it at the end, with its drafts.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/editor-toolbar.e2e.mjs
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
  const email = `tb.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Toolbar ${label}`);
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

const toolbar = page.locator("header [role=toolbar]");
const topRow = async () => ({
  toolbar: await toolbar.count(),
  exit: await page.getByRole("button", { name: "Exit" }).isVisible().catch(() => false),
  saveDraft: await page.getByRole("button", { name: "Save draft" }).isVisible().catch(() => false),
  finalize: await page.getByRole("button", { name: "Finalize" }).isVisible().catch(() => false),
  open: await page.locator("[data-line-box]").count(),
});
const closedOk = (r) => r.toolbar === 0 && r.exit && r.saveDraft && r.open === 0;
const openOk = (r) => r.toolbar === 1 && !r.exit && !r.saveDraft && !r.finalize;
const emptyRow = () => page.getByText("Empty line — tap to write");
/** A tap at a blank spot of the editor's page (no field, pick, button or link under it). */
const blankTap = async () => {
  const pt = await page.evaluate(() => {
    const sc = document.querySelector("[class*=__scroll]");
    const r = sc.getBoundingClientRect();
    for (let y = r.bottom - 20; y > r.top + 40; y -= 10) {
      const el = document.elementFromPoint(r.left + 6, y);
      if (el && sc.contains(el) && !el.closest("textarea, input, button, a, [role=button], [data-line-box], [role=menu], [role=toolbar]")) return { x: r.left + 6, y };
    }
    return null;
  });
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(150);
};

// E-1: a new Stack: the title has the caret, Exit / Save draft at the top, the empty pick a row to tap, no toolbar.
await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();
await page.waitForTimeout(400);
const e1 = { ...(await topRow()), focus: await page.evaluate(() => document.activeElement?.getAttribute("data-fid")), row: await emptyRow().count() };
await shot("e1-new");
check("E-1. A new Stack: caret in the title, Exit and Save draft at the top, one empty pick as a row to tap, no toolbar", closedOk(e1) && e1.focus === "title" && e1.row === 1, JSON.stringify(e1));
await page.keyboard.type(`Toolbar ${RUN}`);

// E-2: opening a pick puts the toolbar in place of Exit / Save draft (and Finalize goes); tapping the title, the
// description or empty space closes it, the empty pick too.
const e2 = {};
await emptyRow().click();
e2.opened = await topRow();
e2.look = await toolbar.evaluate((row) => {
  const bar = row.parentElement;
  const cs = getComputedStyle(bar);
  const head = document.querySelector("header").getBoundingClientRect();
  return {
    border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    radius: cs.borderTopLeftRadius,
    shadow: cs.boxShadow,
    inHeader: bar.getBoundingClientRect().top >= head.top && bar.getBoundingClientRect().bottom <= head.bottom,
    // Every button wholly inside the bar at 375 wide (nothing scrolled out of sight).
    // and each label within its button.
    labelsFit: [...bar.querySelectorAll("[class*=toolLabel]")].every((l) => l.scrollWidth <= l.closest("button").clientWidth),
    over: row.scrollWidth - row.clientWidth,
    widths: [...row.children].map((c) => Math.round(c.getBoundingClientRect().width)),
    allShown: (() => {
      const rr = row.getBoundingClientRect();
      return row.scrollWidth <= row.clientWidth + 1 && [...row.querySelectorAll("button")].every((b) => b.getBoundingClientRect().right <= rr.right + 0.5 && b.getBoundingClientRect().left >= rr.left - 0.5);
    })(),
    labels: [...bar.querySelectorAll("button")].map((b) => (b.getAttribute("aria-label") === "Bold item headings" ? "Bold" : b.innerText.trim().split("\n").at(-1).trim() || b.getAttribute("aria-label"))),
    label: getComputedStyle(bar.querySelector("[class*=toolLabel]")).fontSize + "/" + getComputedStyle(bar.querySelector("[class*=toolLabel]")).fontWeight,
  };
});
await shot("e2-open");
await page.getByLabel("Title", { exact: true }).click();
await page.waitForTimeout(150);
e2.title = await topRow();
// The empty pick went with it; Add item opens a new one.
e2.titleRowGone = (await emptyRow().count()) === 0;
await page.getByRole("button", { name: "Add item" }).click();
await page.getByLabel("Description").click();
await page.waitForTimeout(150);
e2.desc = await topRow();
await page.getByRole("button", { name: "Add item" }).click();
await blankTap();
e2.blank = await topRow();
check(
  "E-2. Opening a pick puts the toolbar (plain look: 1px border, 24px corners, no shadow; 9px/700 labels; Sec, Style ⌄, Move, Link, Date, Tags, Tips, Undo with Redo in its ⌄ menu, Bold (short labels since Dec 13 to fit Date; no Location since Dec 10), all in view at 375 wide) in place of Exit / Save draft, and Finalize goes; tapping the title, the description or empty space closes it, even with the pick empty",
  openOk(e2.opened) && e2.opened.open === 1 && e2.look.border === "1px solid" && e2.look.radius === "24px" && e2.look.shadow === "none" && e2.look.inHeader && e2.look.allShown && e2.look.labelsFit &&
    e2.look.labels.join("|") === "Sec|Style|Move|Link|Date|Tags|Tips|Undo|More: Redo|Bold" && e2.look.label === "9px/700" &&
    closedOk(e2.title) && e2.titleRowGone && closedOk(e2.desc) && closedOk(e2.blank),
  JSON.stringify(e2),
);

// Two picks and a heading to work with.
await page.getByRole("button", { name: "Show toolbar" }).click();
await page.getByRole("button", { name: /^Style/ }).click();
await page.getByRole("menuitemradio", { name: "Numbered" }).click();
await page.keyboard.type("Fuunji");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.keyboard.type("Nagi");
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.waitForTimeout(200);

// ED-A1: with nothing open the top row's toolbar button opens the toolbar; Section there adds a section at the end and
// opens it; Done closes it all, Exit and Save draft back.
const a1 = {};
a1.button = await page.getByRole("button", { name: "Show toolbar" }).isVisible();
await page.getByRole("button", { name: "Show toolbar" }).click();
a1.opened = await topRow();
await page.getByRole("button", { name: "Section", exact: true }).click();
await page.keyboard.type("Shinjuku");
a1.heading = await page.evaluate(() => {
  const els = [...document.querySelectorAll("textarea[aria-label='Section title'], [class*=__line] [class*=__head]")];
  return { last: els.at(-1)?.value ?? els.at(-1)?.textContent, focused: document.activeElement?.getAttribute("aria-label") };
});
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.waitForTimeout(150);
a1.closed = await topRow();
await page.getByRole("button", { name: "Show toolbar" }).click();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
a1.closedAgain = await topRow();
check(
  "ED-A1. With nothing open the top row's toolbar button opens the toolbar; Section adds a section at the end and opens it; Done closes it, Exit and Save draft back",
  a1.button && openOk(a1.opened) && a1.opened.open === 0 && a1.heading.last === "Shinjuku" && a1.heading.focused === "Section title" && closedOk(a1.closed) && closedOk(a1.closedAgain),
  JSON.stringify(a1),
);

// E-3: with nothing open, tapping a section heading opens it with the toolbar, and it stays open.
await page.getByRole("textbox", { name: "Section title" }).click();
await page.waitForTimeout(500);
const e3 = { ...(await topRow()), focused: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) };
await shot("e3-heading");
check("E-3. With nothing open, tapping a section heading opens it with the toolbar, and it stays open", openOk(e3) && e3.focused === "Section title", JSON.stringify(e3));
await page.getByRole("button", { name: "Done", exact: true }).first().click();

// ED-A3 (owner, Dec 10): an empty pick switched to Section and back to Numbered is just a pick again, in its place: no
// blank heading left above it.
{
  await page.getByRole("button", { name: "Add item" }).click();
  const before = await page.locator("textarea[aria-label='Section title']").count();
  await page.getByRole("button", { name: "Section", exact: true }).click();
  const asHeading = { headings: await page.locator("textarea[aria-label='Section title']").count(), picks: await page.getByRole("textbox", { name: "Item heading" }).count() };
  await page.getByRole("button", { name: /^Style/ }).click();
await page.getByRole("menuitemradio", { name: "Numbered" }).click();
  const back = {
    headings: await page.locator("textarea[aria-label='Section title']").count(),
    open: await page.getByRole("textbox", { name: "Item heading" }).count(),
    focused: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    last: await page.evaluate(() => {
      const rows = [...document.querySelectorAll("textarea[aria-label='Section title'], [data-line-box]")];
      return rows.at(-1)?.hasAttribute("data-line-box") ? "pick" : "heading";
    }),
  };
  await page.keyboard.type("Afuri");
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  const kept = await page.getByText("Afuri", { exact: true }).count();
  check(
    "ED-A3. An empty pick switched to Section, then back to Numbered, is a pick again in its place, with the caret in it, and no blank heading is left",
    asHeading.headings === before + 1 && asHeading.picks === 0 && back.headings === before && back.open === 1 && back.focused === "Item heading" && back.last === "pick" && kept === 1,
    JSON.stringify({ before, asHeading, back, kept }),
  );
}

// ED-A4 (owner, Dec 10): the top row is Exit · the toolbar button in the middle (a wide pill) · Save draft, which reads
// "Saved just now" for about 5 s after a save; no separate status text.
{
  const r = {};
  r.row = await page.evaluate(() => {
    const head = document.querySelector("header");
    const btn = [...head.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Show toolbar");
    const b = btn.getBoundingClientRect();
    const cs = getComputedStyle(btn);
    return { centre: Math.round(b.left + b.width / 2), mid: Math.round(innerWidth / 2), w: Math.round(b.width), border: cs.borderTopWidth, texts: [...head.querySelectorAll("button, [class*=__status]")].filter((e) => e.getBoundingClientRect().width > 2).map((e) => e.innerText.trim()) };
  });
  await page.getByLabel("Title", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await page.getByRole("button", { name: "Saved just now" }).waitFor({ timeout: 10000 }).catch(() => {});
  r.flash = await page.getByRole("button", { name: "Saved just now" }).isVisible();
  await shot("a4-saved");
  await page.waitForTimeout(5600);
  r.after = await page.getByRole("button", { name: "Save draft" }).isVisible();
  r.status = await page.locator("[role=status]").first().innerText();
  check(
    "ED-A4. Top row: Exit, the toolbar button in the middle (a wide pill, 1px border in the plain look), Save draft; Save draft reads Saved just now after a save, then Save draft again after about 5 s; the status is still there for screen readers",
    Math.abs(r.row.centre - r.row.mid) <= 3 && r.row.w >= 60 && r.row.border === "1px" && r.row.texts.join("|") === "Exit||Save draft" && r.flash && r.after && /Saved just now/.test(r.status),
    JSON.stringify(r),
  );
}

// E-14 (simulated; owner, Dec 10 rework): with the keyboard up (the visual viewport 420 px tall and moved down 260 px,
// reported by its events as Safari does), the editor is pinned to what can be seen, from those events alone: the top
// row at its top, the caret of the field being typed in visible in the picks' own scroll container. Several events in a
// row are one update, and nothing is written when nothing changed. Scrolling by hand stays put while the caret can be
// seen; when the caret is hidden, typing scrolls by the least that shows it. Nothing on the document is changed, and
// the editor's own styles come back when the keyboard goes down. (Smoothness needs an iPhone: phone check.)
{
  const kp = await ctx.newPage();
  await kp.addInitScript(() => {
    const st = { h: 0, top: 0 };
    class VV extends EventTarget {
      get height() { return st.h || innerHeight; }
      get width() { return innerWidth; }
      get offsetTop() { return st.top; }
      get offsetLeft() { return 0; }
      get scale() { return 1; }
      get pageTop() { return st.top + scrollY; }
      get pageLeft() { return 0; }
    }
    const vv = new VV();
    Object.defineProperty(window, "visualViewport", { get: () => vv, configurable: true });
    window.__keyboard = (h, top, times = 1) => {
      st.h = h;
      st.top = top;
      for (let i = 0; i < times; i++) vv.dispatchEvent(new Event(i % 2 ? "scroll" : "resize"));
    };
    // Records how fields are focused: the app's own focus calls ask the browser not to scroll.
    window.__focus = [];
    const f = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (o) {
      if (this.tagName === "TEXTAREA") window.__focus.push(!!o?.preventScroll);
      return f.call(this, o);
    };
    // Counts writes to <main>'s style (attribute changes).
    window.__writes = 0;
    new MutationObserver((ms) => (window.__writes += ms.filter((x) => x.target.tagName === "MAIN").length)).observe(document, { attributes: true, attributeFilter: ["style"], subtree: true });
  });
  await kp.goto(page.url());
  const sc = kp.locator("[class*=__scroll]");
  const docStyle = () => kp.evaluate(() => `${document.documentElement.getAttribute("style") ?? ""}|${document.body.getAttribute("style") ?? ""}|${scrollY}`);
  const doc0 = await docStyle();
  const main0 = await kp.evaluate(() => document.querySelector("main").getAttribute("style") ?? "");
  await kp.getByText("Afuri", { exact: true }).click();
  await kp.getByRole("textbox", { name: "Item heading" }).waitFor();
  const where = () =>
    kp.evaluate(() => {
      const head = document.querySelector("header").getBoundingClientRect();
      const el = document.activeElement;
      const field = el.getBoundingClientRect();
      const main = document.querySelector("main").getBoundingClientRect();
      const box = document.querySelector("[class*=__scroll]").getBoundingClientRect();
      return {
        mainTop: Math.round(main.top), mainH: Math.round(main.height), headTop: Math.round(head.top), headBottom: Math.round(head.bottom),
        boxTop: Math.round(box.top), boxBottom: Math.round(box.bottom), fieldTop: Math.round(field.top), fieldBottom: Math.round(field.bottom),
        label: el.getAttribute("aria-label"), toolbar: !!document.querySelector("header [role=toolbar]"),
      };
    });
  const r = {};
  await kp.evaluate(() => window.__keyboard(420, 260));
  await kp.waitForTimeout(200);
  r.up = await where();
  // Five events, nothing changed: no writes. Five events with the view moved: one update (one write, to top).
  await kp.evaluate(() => (window.__writes = 0));
  await kp.evaluate(() => window.__keyboard(420, 260, 5));
  await kp.waitForTimeout(200);
  r.sameWrites = await kp.evaluate(() => window.__writes);
  await kp.evaluate(() => window.__keyboard(420, 300, 5));
  await kp.waitForTimeout(200);
  r.movedWrites = await kp.evaluate(() => window.__writes);
  r.moved = await where();
  // A hand scroll that leaves the caret in view stays put, typing included.
  await sc.evaluate((el) => (el.scrollTop = Math.max(0, el.scrollTop - 30)));
  const s1 = await sc.evaluate((el) => el.scrollTop);
  await kp.keyboard.type("a");
  await kp.waitForTimeout(200);
  r.stayed = (await sc.evaluate((el) => el.scrollTop)) === s1;
  // Scrolled so the field is hidden below the keyboard: typing shows the caret by the least scroll (its line just above
  // the keyboard edge, not the middle).
  await sc.evaluate((el) => (el.scrollTop = 0));
  await kp.evaluate(() => window.__keyboard(220, 300));
  await kp.waitForTimeout(200);
  await sc.evaluate((el) => (el.scrollTop = 0));
  r.hidden = await where();
  await kp.keyboard.type("b");
  await kp.waitForTimeout(250);
  r.revealed = await where();
  await kp.keyboard.press("Backspace");
  await kp.keyboard.press("Backspace");
  // Return twice from the pick at the keyboard's edge: the new pick opens below it, out of sight. The app brings it into
  // view inside the picks (the least scroll) and focuses it without the browser scrolling (preventScroll): the page,
  // and so the toolbar, doesn't move (owner, Dec 10: from about the 5th pick the toolbar went off screen).
  await kp.evaluate(() => (window.__focus = []));
  await kp.keyboard.press("Enter");
  await kp.keyboard.press("Enter");
  await kp.waitForTimeout(500);
  r.next = { ...(await where()), focus: await kp.evaluate(() => window.__focus), scrollY: await kp.evaluate(() => scrollY) };
  await kp.keyboard.press("Enter");
  await kp.waitForTimeout(200);
  r.doc = (await docStyle()) === doc0;
  await kp.evaluate(() => window.__keyboard(0, 0));
  await kp.waitForTimeout(200);
  r.restored = (await kp.evaluate(() => document.querySelector("main").getAttribute("style") ?? "")) === main0;
  r.headAfter = (await where()).headTop;
  await kp.close();
  const u = r.up, v = r.revealed;
  check(
    "E-14 (simulated). Keyboard up: the editor pinned to what can be seen from visualViewport events (toolbar at its top, the picks' scroll area ending at the keyboard, the field in view); repeated events with nothing changed write nothing, a move is one write; a hand scroll with the caret in view stays put while typing; a hidden caret is shown by the least scroll; a new pick opened out of sight is brought into view in the picks and focused with preventScroll, the toolbar staying put; the document untouched; the editor's styles restored when the keyboard goes down",
    u.mainTop === 260 && u.mainH === 420 && u.headTop === 260 && u.boxBottom <= 260 + 420 && r.hidden.boxBottom <= 300 + 220 && u.toolbar && u.label === "Item heading" && u.fieldTop >= u.boxTop && u.fieldBottom <= u.boxBottom &&
      r.sameWrites === 0 && r.movedWrites === 1 && r.moved.headTop === 300 &&
      r.stayed && r.hidden.fieldTop >= r.hidden.boxBottom && v.fieldBottom <= v.boxBottom && v.fieldBottom >= v.boxBottom - 40 &&
      r.next.headTop === 300 && r.next.fieldTop >= r.next.boxTop && r.next.fieldBottom <= r.next.boxBottom && r.next.focus.length > 0 && r.next.focus.every(Boolean) && r.next.scrollY === 0 &&
      r.doc && r.restored && r.headAfter === 0,
    JSON.stringify(r),
  );
}

// ED-A5 (owner, Dec 10): two Returns from a heading reach a new pick: heading → subheading → new pick, even when the
// phone marks the Return in the empty subheading as composing (an iPhone with caps on).
{
  await page.getByRole("button", { name: "Add item" }).click();
  await page.keyboard.type("Ichiran");
  await page.keyboard.press("Enter");
  const toSub = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  // The iPhone's Return in the just-opened empty subheading: an input event with a line break, marked composing.
  await page.evaluate(() => {
    const el = document.activeElement;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, "\n");
    el.dispatchEvent(new InputEvent("input", { inputType: "insertLineBreak", isComposing: true, bubbles: true }));
  });
  await page.waitForTimeout(200);
  const after = {
    focused: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    value: await page.evaluate(() => document.activeElement?.value),
    picks: await page.evaluate(() => [...document.querySelectorAll("[class*=__line] [class*=__head]")].map((e) => e.textContent).filter((t) => t === "Ichiran").length),
  };
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  check(
    "ED-A5. Return in a heading goes to its subheading; one Return there (even marked composing, as an iPhone sends it with caps on) opens a new pick",
    toSub === "Item subheading" && after.focused === "Item heading" && after.value === "" && after.picks === 1,
    JSON.stringify({ toSub, after }),
  );
}

// The toolbar fits a 320-wide phone without the page scrolling sideways.
await page.setViewportSize({ width: 320, height: 640 });
await page.getByText("Nagi", { exact: true }).click();
await page.waitForTimeout(200);
const fit = await page.evaluate(() => {
  const bar = document.querySelector("header [role=toolbar]").parentElement.getBoundingClientRect();
  return { sideways: document.documentElement.scrollWidth > innerWidth, right: Math.round(bar.right), width: innerWidth };
});
await shot("fit-320");
check("ED-A2. At 320 wide the toolbar stays on screen and the page doesn't scroll sideways", !fit.sideways && fit.right <= fit.width, JSON.stringify(fit));

// LB-1, LB-2: Link's icon and label are ink like the other tools (plain look, pack 08: "Link in ink"; it was hyperlink
// blue in the party look, Dec 12); with no pick open it's faded (disabled).
const linkLook = () =>
  toolbar.evaluate((row) => {
    const b = [...row.querySelectorAll("button")].find((x) => x.innerText.trim().endsWith("Link"));
    const probe = document.createElement("span");
    probe.style.color = "var(--link)";
    b.appendChild(probe);
    const blue = getComputedStyle(probe).color;
    probe.remove();
    const tags = row.querySelector("[class*=toolTags]");
    return {
      icon: getComputedStyle(b.querySelector("svg")).color,
      blue,
      label: getComputedStyle(b.querySelector("[class*=toolLabel]")).color,
      ink: getComputedStyle(row.querySelector("button")).color,
      tags: tags ? getComputedStyle(tags).color : null,
      disabled: b.disabled,
      opacity: getComputedStyle(b).opacity,
    };
  });
await page.setViewportSize({ width: 375, height: 812 });
if (await page.getByRole("button", { name: "Done", exact: true }).first().isVisible()) await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.waitForTimeout(200);
await page.getByRole("button", { name: "Show toolbar" }).click();
const lb2 = await linkLook();
await page.getByRole("button", { name: "Done", exact: true }).first().click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: "Add item" }).click();
await page.keyboard.type("Ichiran");
const lb1 = await linkLook();
await shot("lb-link-blue");
check(
  "LB-1. With a pick open, the Link icon and its label are ink like the other tools, and so is Tags (plain look)",
  lb1.icon === lb1.ink && lb1.label === lb1.ink && lb1.icon !== lb1.blue && lb1.tags === lb1.ink && !lb1.disabled,
  JSON.stringify(lb1),
);
check("LB-2. With no pick open, Link is disabled and faded (0.35), still ink", lb2.disabled && lb2.opacity === "0.35" && lb2.icon === lb2.ink, JSON.stringify(lb2));
await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
