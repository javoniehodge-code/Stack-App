// Desktop pack 06 (Dec 23): the editor at desktop widths. Phone widths (under 900) must look and work exactly as
// before. From 900 the editor fills the window (no sidebar): a top bar that always shows (Exit; status and progress;
// Save draft), Finalize at the bottom as on the phone, the toolbar under it with nothing open, the editor in a 600 column, and Finalize in the same
// column. Resizing while typing loses nothing. Runs only against the disposable test environment (web/e2e/README.md),
// after the same read-only target checks as the other runners. It writes only to the account it creates
// (deskedit.<run>.*@stack.test) and its draft, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/desktop-edit.e2e.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  MAIL = env("MAILPIT_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SHOTS = process.env.SHOTS || "";
const RUN = Date.now().toString(36);

const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: {
      ...process.env,
      PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "",
    },
  }).trim();
const sql = (q) => psql(q, true);

for (const u of [APP, API, MAIL])
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname))
    refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
if (
  !(await fetch(`${MAIL}/api/v1/info`)
    .then((r) => r.ok)
    .catch(() => false))
)
  refuse("MAILPIT_URL isn't a Mailpit inbox");
console.log(
  `target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`,
);

const created = [];
const cleanup = () => {
  if (created.length)
    psql(
      `delete from auth.users where email in (${created.map((e) => `'${e}'`).join(",")})`,
      false,
    );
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
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
};

async function latestCode(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await (
      await fetch(
        `${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json();
    const m = (r.messages || []).find(
      (x) => new Date(x.Created).getTime() > after,
    );
    if (m)
      return ((
        await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()
      ).Text.match(/\b(\d{6})\b/) || [])[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}
async function signUp(page, tag) {
  const email = `deskedit.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page
    .getByLabel("New password", { exact: true })
    .fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(`Editor ${tag.toUpperCase()}`);
  await page.getByLabel("Username").fill(`de${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("checkbox", { name: /I agree to Tundra/ }).check();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
await signUp(page, "a");
const shot = async (name) =>
  SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const at = async (w, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
};
const measure = () =>
  page.evaluate(() => {
    const box = (el) => el?.getBoundingClientRect();
    const seen = (el) =>
      !!el && getComputedStyle(el).display !== "none" && box(el).width > 0;
    const header = document.querySelector("main header");
    const btn = (root, t) =>
      [...(root?.querySelectorAll("button") ?? [])].find(
        (b) => b.textContent.trim().startsWith(t) && seen(b),
      );
    const exit = btn(header, "Exit");
    const save = btn(header, "Save draft") ?? btn(header, "Saved");
    const fin = btn(header, "Finalize");
    const foot = btn(document.querySelector("main footer"), "Finalize");
    const toolbar = document.querySelector("[role=toolbar][aria-label=Format]");
    const title = box(document.querySelector("textarea[aria-label=Title]"));
    const words = [...(toolbar?.querySelectorAll("span") ?? [])]
      .filter(seen)
      .map((x) => x.textContent.trim());
    return {
      sidebar: seen(document.querySelector("[data-sidebar]")),
      oneRow: !!exit && !!save && Math.abs(box(exit).top - box(save).top) < 12,
      finInHeader: !!fin,
      // Javonie (Dec 23): Finalize stays at the bottom, as on the phone.
      finAtBottom: !!foot && box(foot).bottom > innerHeight - 120,
      toolbar: seen(toolbar),
      section: words.includes("Sec"),
      num: words.some((w) => w.startsWith("List")),
      titleW: title ? Math.round(title.width) : 0,
      titleCentred:
        !!title && Math.abs(title.left - (innerWidth - title.right)) <= 24,
      scrollX: document.documentElement.scrollWidth - innerWidth,
    };
  });

await page.goto(APP + "/new");
await page.getByLabel("Title").waitFor();

// D-1: a phone, as before: no Finalize in the top row, no toolbar with nothing open, the phone's word "List".
await at(375, 812);
const d1 = await measure();
check(
  "ED-1. At 375 the editor is the phone's: no toolbar with nothing open, Finalize not in the top row",
  !d1.sidebar && !d1.toolbar && !d1.finInHeader && d1.scrollX <= 0,
  JSON.stringify(d1),
);

// ED-2: 1024 and 1440: no sidebar; Exit and Save draft in one top row, Finalize at the bottom; the toolbar showing with nothing open,
// main's words (Sec, List); the editor about 600 wide and centred.
const d2 = {
  w1024: (await at(1024, 768), await measure()),
  w1440: (await at(1440), await measure()),
};
await shot("edit-1440-empty");
check(
  "ED-2. From 900 the editor has no sidebar; Exit and Save draft share the top row, Finalize at the bottom as on the phone; the toolbar shows with nothing open (Sec, List, as on main); the editor is a centred 600 column",
  [d2.w1024, d2.w1440].every(
    (m) =>
      !m.sidebar &&
      m.oneRow &&
      !m.finInHeader &&
      m.finAtBottom &&
      m.toolbar &&
      m.section &&
      m.num &&
      m.titleW >= 580 &&
      m.titleW <= 640 &&
      m.titleCentred &&
      m.scrollX <= 0,
  ),
  JSON.stringify(d2),
);

// ED-3: typing, then resizing to a phone and back, loses nothing (title, description, the open item's words).
await page.getByLabel("Title").fill(`Run clubs ${RUN}`);
await page.getByLabel("Description").fill("Where to run with people");
await page.getByText("Empty line").click();
await page.keyboard.type("Hoboken Harriers");
await shot("edit-1440-typing");
await at(375, 812);
await page.keyboard.type(" Saturday");
await at(1280);
const d3 = await page.evaluate(() => ({
  title: document.querySelector("textarea[aria-label=Title]").value,
  desc: document.querySelector("textarea[aria-label=Description]").value,
  text:
    document.body.innerText.includes("Hoboken Harriers Saturday") ||
    [...document.querySelectorAll("textarea")].some(
      (t) => t.value === "Hoboken Harriers Saturday",
    ),
}));
check(
  "ED-3. Resizing to a phone and back while typing loses nothing (title, description and the item, still being typed)",
  d3.title === `Run clubs ${RUN}` &&
    d3.desc === "Where to run with people" &&
    d3.text,
  JSON.stringify(d3),
);

// ED-5 (Javonie's review): in a short desktop window the Tags and Date panels fit below the toolbar and scroll inside,
// so their bottom controls stay reachable.
await at(1280, 560);
const bar = page.locator("[role=toolbar][aria-label=Format]");
const fits = {};
for (const name of ["Tags", "Date"]) {
  await bar.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForTimeout(300);
  fits[name] = await page.evaluate(() => {
    const drop = document.querySelector("header [class*=tagsDrop] > *");
    if (!drop) return null;
    const r = drop.getBoundingClientRect();
    return {
      bottom: Math.round(r.bottom),
      h: innerHeight,
      scrolls: drop.scrollHeight > drop.clientHeight,
    };
  });
  // Close it again (the same button toggles it) before the next one.
  await bar.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForTimeout(200);
}
check(
  "ED-5. In a 560-tall window the Tags and Date panels end inside the window (scrolling inside when they're taller)",
  ["Tags", "Date"].every((n) => fits[n] && fits[n].bottom <= fits[n].h),
  JSON.stringify(fits),
);

// ED-4: Finalize at the bottom opens the desktop Finalize (finalize pack, Jan 1 2027): the preview on the left and the
// 420 "Finishing touches" panel on the right, with Publish at the panel's foot.
await at(1440);
await page
  .locator("main footer")
  .getByRole("button", { name: /^Finalize/ })
  .click();
await page.locator("[data-finalize]").waitFor();
const d4 = await page.evaluate(() => {
  const side = document.querySelector("[data-finalize] aside");
  const pub = [...(side?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === "Publish");
  const s = side?.getBoundingClientRect(), b = pub?.getBoundingClientRect();
  return {
    panel: s ? { left: Math.round(s.left), right: Math.round(s.right), width: Math.round(s.width) } : null,
    title: side?.textContent.includes("Finishing touches") ?? false,
    publish: b ? { bottom: Math.round(b.bottom), inPanel: b.left >= s.left && b.right <= s.right } : null,
    width: innerWidth, height: innerHeight,
    panelTop: s ? Math.round(s.top) : null,
    header: !!document.querySelector("main > header"),
    bar: [...(document.querySelector("[data-finalize] [class*=fzDeskBar]")?.querySelectorAll("button") ?? [])].map((x) => x.textContent.trim()),
  };
});
await shot("edit-1440-finalize");
check(
  "ED-4. Finalize at the bottom opens the desktop Finalize: the preview beside a 420 Finishing touches panel on the right, Publish at its foot; the panel starts at the very top (no bar across the window) and the bar above the Stack has Edit, Full Stack | In feeds and Save and exit",
  d4.panelTop === 0 && !d4.header && d4.bar.join() === "Edit,Full Stack,In feeds,Save and exit" && d4.panel?.width === 420 && d4.panel.right === d4.width && d4.title && d4.publish?.inPanel && d4.height - d4.publish.bottom < 40,
  JSON.stringify(d4),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
