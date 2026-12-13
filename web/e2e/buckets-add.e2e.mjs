// Buckets, PR 3 (docs/party-mode-build-plan.md › Phase 4, checks AP-1 to AP-11 and AP-13): adding picks on the Stack page.
// Save asks first, press and hold a pick for its menu, select mode, the choose-bucket sheet (with an inline New
// bucket), moving and removing, the 🪣 marks, Back, and signing in first when signed out.
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (addpick.<run>.*@stack.test) and their Stacks, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/buckets-add.e2e.mjs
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
if (sql("select to_regprocedure('public.bucket_page(text,text)') is not null") !== "t") refuse("the buckets migration isn't applied");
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
  const email = `addpick.${RUN}.${tag}@stack.test`;
  created.push(email);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").fill(email);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, after));
  await page.getByRole("heading", { name: "Make it yours" }).waitFor();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`a${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  return sql(`select id from auth.users where email = '${email}'`);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxO = await browser.newContext(phone);
const pageO = await ctxO.newPage();
const uidO = await signUp(pageO, "o", "Alex Rivera");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png` }));
const toast = (pg, text) => pg.getByText(text, { exact: true }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
const where = (pg) => new URL(pg.url()).pathname + new URL(pg.url()).search;

// Renata's Stack: 6 picks (the first with a link; the last written without an id, which the database gives it).
const pid = (n) => `a0c0e700-0000-4000-8000-${RUN.padStart(9, "0").slice(-9)}${String(n).padStart(3, "0")}`.replace(/[^0-9a-f-]/g, "0");
const uidR = crypto.randomUUID(), handleR = `a${RUN}r`.slice(0, 30);
created.push(`addpick.${RUN}.r@stack.test`);
psql(`insert into auth.users (id, email) values ('${uidR}', 'addpick.${RUN}.r@stack.test')`, false);
psql(`insert into public.profiles (id, handle, name) values ('${uidR}', '${handleR}', 'Renata Díaz') on conflict (id) do update set handle = excluded.handle, name = excluded.name`, false);
const TITLE = `Mexico City Bars ${RUN}`;
const pk = (n, text, extra = "") => `{"id":"${pid(n)}","text":"${text}","link":null,"format":"num"${extra}}`;
const SID = psql(
  `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at) values ('${uidR}', '${TITLE}', '[{"label":"Roma Norte","lines":[${[
    pk(1, "Licorería Limantour", ',"links":[{"url":"https://example.com/limantour","name":"Site"}],"note":"No menu"'),
    pk(2, "Departamento"),
    pk(3, "Baltra Bar"),
  ].join(",")}]},{"label":"Centro","lines":[${[pk(4, "Hanky Panky"), pk(5, "Salón Cielito Lindo"), '{"text":"An older line","link":null}'].join(",")}]}]', 'published', 'public', 6, now()) returning id`,
  false,
).split("\n")[0];
const slug = sql(`select slug from public.stacks where id = '${SID}'`);
const stackPath = `/${handleR}/${slug}`;
const items = () => sql(`select coalesce(string_agg(i.copy->>'heading' || '@' || coalesce(b.name, 'Unsorted'), ',' order by i.copy->>'heading'), '') from public.bucket_items i left join public.buckets b on b.id = i.bucket_id where i.owner_id = '${uidO}'`);
const marks = (pg) => pg.locator("div[data-holdable]", { has: pg.getByRole("img", { name: "In your bucket list" }) }).evaluateAll((els) => els.map((el) => el.innerText.split("\n").find((t) => t && !/^\d+$/.test(t) && t !== "🪣")));
const pickRow = (pg, h) => pg.locator("div[data-holdable]", { hasText: h }).first();
async function hold(pg, loc) {
  const box = await loc.boundingBox();
  await pg.mouse.move(box.x + Math.min(30, box.width / 2), box.y + box.height / 2);
  await pg.mouse.down();
  await pg.waitForTimeout(650);
  await pg.mouse.up();
}
const openStack = async (pg) => {
  await pg.goto(APP + stackPath);
  await pg.getByRole("heading", { level: 1, name: TITLE }).waitFor();
  await pg.waitForTimeout(600);
};
// Buckets made beforehand: "Tokyo eats" (oldest), "Mexico City trip".
const asO = (q) => psql(`begin; set local "request.jwt.claims" = '{"sub":"${uidO}","role":"authenticated"}'; set local role authenticated; ${q}; commit;`, false);
asO(`select public.create_bucket('Tokyo eats', '🍜', 'oklch(84% 0.12 40)')`);
asO(`select public.create_bucket('Mexico City trip', '🌮', 'oklch(86% 0.13 85)')`);

// ── AP-1: no per-pick button; holding a pick (or its link pill) opens its menu, the link doesn't open. ──
const ap1 = {};
const popups = [];
ctxO.on("page", (p) => popups.push(p.url()));
await openStack(pageO);
ap1.buttons = await pickRow(pageO, "Departamento").getByRole("button").count();
await hold(pageO, pickRow(pageO, "Departamento"));
const menu = pageO.getByRole("dialog", { name: "Departamento" });
await menu.waitFor({ timeout: 4000 }).catch(() => {});
ap1.menu = { open: await menu.isVisible(), sub: await menu.getByText(`from ${TITLE}`).count(), rows: await menu.getByRole("button").allInnerTexts() };
await shot(pageO, "ap-1-menu");
await pageO.goBack();
await menu.waitFor({ state: "detached" });
await hold(pageO, pageO.getByRole("link", { name: "Site" }));
const menu1 = pageO.getByRole("dialog", { name: "Licorería Limantour" });
await menu1.waitFor({ timeout: 4000 }).catch(() => {});
await pageO.waitForTimeout(600);
ap1.linkHold = { open: await menu1.isVisible(), popups: popups.length, at: where(pageO) };
await pageO.keyboard.press("Escape");
await menu1.waitFor({ state: "detached" });
await pickRow(pageO, "Baltra Bar").click({ button: "right" });
ap1.right = await pageO.getByRole("dialog", { name: "Baltra Bar" }).isVisible();
await pageO.keyboard.press("Escape");
check(
  "AP-1. A pick has no bucket button; holding it 450 ms opens a menu with its heading, \"from {Stack}\", Add to bucket list and Select more picks; holding its link pill opens the menu and the link doesn't open; right-click does the same",
  ap1.buttons === 0 && ap1.menu.open && ap1.menu.sub === 1 && JSON.stringify(ap1.menu.rows.map((r) => r.replace(/^[^A-Za-z]+/, ""))) === '["Add to bucket list","Select more picks","Cancel"]' &&
    ap1.linkHold.open && ap1.linkHold.popups === 0 && ap1.linkHold.at === stackPath && ap1.right,
  JSON.stringify(ap1),
);

// ── AP-2: Save asks on the Stack page; the feed card's Save doesn't. ──
const ap2 = {};
const saveBtn = pageO.getByRole("button", { name: "Save", exact: true });
await saveBtn.click();
const saveSheet = pageO.getByRole("dialog", { name: "Save" });
await saveSheet.waitFor();
ap2.rows = await saveSheet.getByRole("button").allInnerTexts();
await shot(pageO, "ap-2-save");
await saveSheet.getByRole("button", { name: /^Save Stack/ }).click();
ap2.toast = await toast(pageO, "Saved");
ap2.pressed = await saveBtn.getAttribute("aria-pressed");
await pageO.waitForTimeout(400);
ap2.db = sql(`select count(*) from public.saves where user_id = '${uidO}' and stack_id = '${SID}'`);
await saveBtn.click();
const savedSheet = pageO.getByRole("dialog", { name: "Saved" });
await savedSheet.waitFor();
ap2.savedRow = await savedSheet.getByRole("button", { name: /Unsave Stack/ }).innerText();
await savedSheet.getByRole("button", { name: /Unsave Stack/ }).click();
ap2.unsaveToast = await toast(pageO, "Removed from Saved");
await pageO.waitForTimeout(400);
ap2.dbAfter = sql(`select count(*) from public.saves where user_id = '${uidO}' and stack_id = '${SID}'`);
await pageO.goto(APP + "/");
const card = pageO.locator("article", { hasText: TITLE }).first();
ap2.feedCard = await card.count();
if (ap2.feedCard) {
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await pageO.waitForTimeout(600);
  ap2.feedSheet = await pageO.getByRole("dialog", { name: /^Saved?$/ }).count();
  ap2.feedPressed = await card.getByRole("button", { name: "Save", exact: true }).getAttribute("aria-pressed");
  ap2.feedMarks = await card.getByRole("img", { name: "In your bucket list" }).count();
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await pageO.waitForTimeout(400);
}
check(
  "AP-2. Save on the Stack page opens \"Save\" (Save Stack / Choose picks for my bucket list / Cancel); Save Stack saves (\"Saved\"); then it's \"Saved\" with Unsave Stack (\"Removed from Saved\"); the feed card's Save still saves at once with no sheet",
  ap2.rows.length === 3 && /Save Stack/.test(ap2.rows[0]) && /Choose picks for my bucket list/.test(ap2.rows[1]) && ap2.rows[2] === "Cancel" && ap2.toast && ap2.pressed === "true" && ap2.db === "1" &&
    /Remove it from your Saved tab/.test(ap2.savedRow) && ap2.unsaveToast && ap2.dbAfter === "0" && ap2.feedCard === 1 && ap2.feedSheet === 0 && ap2.feedPressed === "true",
  JSON.stringify(ap2),
);

// ── AP-3: Choose picks → select mode → add 2 → "2 picks added to …", both marked. ──
const ap3 = {};
await openStack(pageO);
await saveBtn.click();
await saveSheet.waitFor();
await saveSheet.getByRole("button", { name: /Choose picks for my bucket list/ }).click();
await saveSheet.waitFor({ state: "detached" });
const checks = pageO.getByRole("checkbox");
await checks.first().waitFor();
const addBtn = pageO.getByRole("button", { name: /to bucket list$/ });
ap3.start = { checks: await checks.count(), count: await pageO.getByRole("status").filter({ hasText: /Tap picks|selected/ }).innerText(), add: await addBtn.innerText(), off: await addBtn.isDisabled() };
await pageO.locator("div[data-selecting]", { hasText: "Hanky Panky" }).click();
await pageO.locator("div[data-selecting]", { hasText: "Salón Cielito Lindo" }).click();
ap3.ticked = { count: await pageO.getByRole("status").filter({ hasText: /selected/ }).innerText(), add: await addBtn.innerText(), tinted: await pageO.locator("div[data-selected]").count() };
await pageO.locator("div[data-selecting]", { hasText: "Licorería Limantour" }).click();
await pageO.locator("div[data-selecting]", { hasText: "Licorería Limantour" }).click();
ap3.popups = popups.length;
await shot(pageO, "ap-3-select");
await addBtn.click();
const choose = pageO.getByRole("dialog", { name: /Add 2 picks/ });
await choose.waitFor();
ap3.sheet = { sub: await choose.getByText(`from ${TITLE} by Renata`).count(), pills: await choose.getByRole("radio").allInnerTexts(), checked: await choose.getByRole("radio", { checked: true }).innerText(), button: await choose.getByRole("button", { name: /^Add to / }).innerText() };
await shot(pageO, "ap-3-choose");
await choose.getByRole("radio", { name: /Mexico City trip/ }).click();
// AB-1 (Dec 9): the Add button's text is centred and it has depth; pressing it sinks it into its shadow.
{
  const btn = choose.getByRole("button", { name: /^Add to / });
  const look = () =>
    btn.evaluate((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const t = range.getBoundingClientRect();
      return { align: cs.textAlign, shadow: cs.boxShadow, transform: cs.transform, textMid: Math.round(t.left + t.width / 2 - (r.left + r.width / 2)) };
    });
  ap3.button = { rest: await look() };
  const box = await btn.boundingBox();
  await pageO.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pageO.mouse.down();
  await pageO.waitForTimeout(150);
  ap3.button.pressed = await look();
  await shot(pageO, "ab-1-pressed");
  await pageO.mouse.up();
}
ap3.toast = await toast(pageO, "2 picks added to 🌮 Mexico City trip");
await choose.waitFor({ state: "detached" });
await pageO.getByRole("checkbox").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
await pageO.waitForTimeout(600);
ap3.after = { checks: await pageO.getByRole("checkbox").count(), bar: await saveBtn.count(), marks: await marks(pageO), at: where(pageO) };
ap3.db = items();
ap3.copy = sql(`select copy->>'stack_title' || '|' || (copy->>'author') from public.bucket_items where owner_id = '${uidO}' and pick_id = '${pid(4)}'`);
await shot(pageO, "ap-3-marks");
check(
  "AB-1. The bucket chooser's Add button has its text centred and an offset shadow; pressed, it moves into its shadow (shadow gone)",
  ap3.button.rest.align === "center" && Math.abs(ap3.button.rest.textMid) <= 2 && /4px 4px 0px/.test(ap3.button.rest.shadow) && ap3.button.rest.transform === "none" &&
    /matrix\(1, 0, 0, 1, 4, 4\)/.test(ap3.button.pressed.transform) && /0px 0px 0px/.test(ap3.button.pressed.shadow),
  JSON.stringify(ap3.button),
);
check(
  "AP-3. Choose picks enters select mode (a checkbox on each of the 6 picks, \"Tap picks\", Add faded); ticking 2 tints them and says \"2 selected\" / \"Add 2 to bucket list\" (a link doesn't open); \"Add 2 picks\" from {Stack} by Renata lists your buckets; adding says \"2 picks added to 🌮 Mexico City trip\", select mode ends and both show 🪣; the items carry the server's copy",
  ap3.start.checks === 6 && ap3.start.count === "Tap picks" && ap3.start.off && ap3.ticked.count === "2 selected" && /Add 2 to bucket list/.test(ap3.ticked.add) && ap3.ticked.tinted === 2 && ap3.popups === 0 &&
    ap3.sheet.sub === 1 && JSON.stringify(ap3.sheet.pills.map((p) => p.replace(/\s+/g, " ").trim())) === '["🌮 Mexico City trip","🍜 Tokyo eats"]' && ap3.toast &&
    ap3.after.checks === 0 && ap3.after.bar === 1 && JSON.stringify(ap3.after.marks) === '["Hanky Panky","Salón Cielito Lindo"]' && ap3.after.at === stackPath &&
    ap3.db === "Hanky Panky@Mexico City trip,Salón Cielito Lindo@Mexico City trip" && ap3.copy === `${TITLE}|Renata`,
  JSON.stringify(ap3),
);

// ── AP-4: a pick in a bucket: its menu, Change bucket (starts on that bucket, "Save · …"), moves it. ──
const ap4 = {};
await hold(pageO, pickRow(pageO, "Hanky Panky"));
const menuH = pageO.getByRole("dialog", { name: "Hanky Panky" });
await menuH.waitFor();
ap4.menu = { sub: await menuH.getByText("In your bucket list · 🌮 Mexico City trip").count(), rows: (await menuH.getByRole("button").allInnerTexts()).map((r) => r.replace(/^[^A-Za-z]+/, "")) };
await shot(pageO, "ap-4-menu");
await menuH.getByRole("button", { name: /Change bucket/ }).click();
const chooseH = pageO.getByRole("dialog", { name: /Add “Hanky Panky”/ });
await chooseH.waitFor();
ap4.start = { checked: await chooseH.getByRole("radio", { checked: true }).innerText(), button: await chooseH.getByRole("button", { name: /^Save · / }).innerText() };
await chooseH.getByRole("radio", { name: /Tokyo eats/ }).click();
await chooseH.getByRole("button", { name: /^Save · / }).click();
ap4.toast = await toast(pageO, "Moved to 🍜 Tokyo eats");
await pageO.waitForTimeout(500);
ap4.db = items();
check(
  "AP-4. Holding a pick in a bucket says \"In your bucket list · 🌮 Mexico City trip\" with Change bucket, Select more picks and Remove from bucket list; Change bucket starts on that bucket with \"Save · …\"; choosing Tokyo eats moves it (\"Moved to 🍜 Tokyo eats\"), still one item",
  ap4.menu.sub === 1 && JSON.stringify(ap4.menu.rows) === '["Change bucket","Select more picks","Remove from bucket list","Cancel"]' && /Mexico City trip/.test(ap4.start.checked) && /^Save · 🌮 Mexico City trip$/.test(ap4.start.button.trim()) &&
    ap4.toast && ap4.db === "Hanky Panky@Tokyo eats,Salón Cielito Lindo@Mexico City trip",
  JSON.stringify(ap4),
);

// ── AP-5: Remove from bucket list. ──
const ap5 = {};
await hold(pageO, pickRow(pageO, "Salón Cielito Lindo"));
const menuS = pageO.getByRole("dialog", { name: "Salón Cielito Lindo" });
await menuS.waitFor();
await menuS.getByRole("button", { name: /Remove from bucket list/ }).click();
ap5.toast = await toast(pageO, "Removed from your bucket list");
await pageO.waitForTimeout(600);
ap5.marks = await marks(pageO);
ap5.db = items();
check("AP-5. Remove from bucket list removes it (\"Removed from your bucket list\") and its 🪣 goes", ap5.toast && JSON.stringify(ap5.marks) === '["Hanky Panky"]' && ap5.db === "Hanky Panky@Tokyo eats", JSON.stringify(ap5));

// ── BC-1 to BC-5 (Dec 9): a pick in your bucket list shows a check in the Stack's colour; since Dec 13 (BM-1) on the
//    right of the pick, its number staying. ──
// What each row shows: its number or "•", then "✓" when the check is on its right (e.g. "04✓").
const slots = (pg) =>
  pg.locator("div[data-holdable]").evaluateAll((els) =>
    els.map((el) => {
      const check = el.querySelector("[role=img][aria-label='In your bucket list']");
      const first = el.firstElementChild;
      const num = first?.textContent.trim();
      const mark = num || (first?.querySelector("span") ? "•" : "");
      return { head: el.innerText.split("\n").find((t) => t && !/^\d+$/.test(t)), slot: mark + (check ? "✓" : ""), checkRight: !check || check.getBoundingClientRect().left > el.querySelector("[class*=pmLineBody]").getBoundingClientRect().right - 1 };
    }),
  );
const checkStyle = (pg) =>
  pg.locator("[role=img][aria-label='In your bucket list']").first().evaluate((el) => {
    const cs = getComputedStyle(el);
    const screen = el.closest("[style*='--frame']");
    const probe = document.createElement("span");
    probe.style.color = screen ? getComputedStyle(screen).getPropertyValue("--frame") : "";
    document.body.append(probe);
    const theme = getComputedStyle(probe).color;
    probe.remove();
    const r = el.getBoundingClientRect();
    return { bg: cs.backgroundColor, theme, border: `${cs.borderTopWidth} ${cs.borderTopColor}`, w: Math.round(r.width), h: Math.round(r.height), title: el.getAttribute("title") };
  });
const bc = {};
await pageO.evaluate(() => (window.__noReload = true));
bc.rows = await slots(pageO);
// BM-1 at 320 wide too: the check stays past the text.
const vp = pageO.viewportSize();
await pageO.setViewportSize({ width: 320, height: vp.height });
await pageO.waitForTimeout(300);
bc.narrow = (await slots(pageO)).every((r) => r.checkRight);
await pageO.setViewportSize(vp);
bc.bucketEmoji = await pageO.locator("div[data-holdable]").evaluateAll((els) => els.some((el) => el.textContent.includes("🪣")));
bc.style = await checkStyle(pageO);
check(
  "BC-1 (BM-1). Hanky Panky (in your bucket) keeps 04 and shows the check on its right, past its text; numbering doesn't shift; no 🪣",
  JSON.stringify(bc.rows.map((r) => r.slot)) === '["01","02","03","04✓","05","06"]' && bc.rows[3].head === "Hanky Panky" && bc.rows.every((r) => r.checkRight) && bc.narrow && !bc.bucketEmoji &&
    bc.style.w === 20 && bc.style.h === 20 && ["1px", "1.5px"].includes(bc.style.border.split(" ")[0]) /* 1.5 px; Chrome draws it as 1 px at 1× */ && bc.style.title === "In your bucket list",
  JSON.stringify(bc),
);
// BC-2: add Baltra Bar, then remove it: the check comes and goes on the same page (no reload).
await hold(pageO, pickRow(pageO, "Baltra Bar"));
await pageO.getByRole("dialog", { name: "Baltra Bar" }).getByRole("button", { name: /Add to bucket list/ }).click();
const chooser = pageO.getByRole("dialog", { name: /Add 1 pick|Add to bucket|Baltra Bar/ }).last();
await chooser.getByRole("button", { name: /^Add to / }).click();
await pageO.waitForTimeout(700);
bc.afterAdd = (await slots(pageO)).map((r) => r.slot);
await hold(pageO, pickRow(pageO, "Baltra Bar"));
await pageO.getByRole("dialog", { name: "Baltra Bar" }).getByRole("button", { name: /Remove from bucket list/ }).click();
await pageO.waitForTimeout(700);
bc.afterRemove = (await slots(pageO)).map((r) => r.slot);
bc.sameLoad = await pageO.evaluate(() => window.__noReload === true);
check(
  "BC-2. Adding Baltra Bar shows its check at once (03 stays); removing it takes the check away, on the same page (no reload)",
  JSON.stringify(bc.afterAdd) === '["01","02","03✓","04✓","05","06"]' && JSON.stringify(bc.afterRemove) === '["01","02","03","04✓","05","06"]' && bc.sameLoad,
  JSON.stringify({ afterAdd: bc.afterAdd, afterRemove: bc.afterRemove, sameLoad: bc.sameLoad }),
);
// BC-4: select mode shows selection circles, not checks.
await hold(pageO, pickRow(pageO, "Hanky Panky"));
await pageO.getByRole("dialog", { name: "Hanky Panky" }).getByRole("button", { name: /Select more picks/ }).click();
await pageO.waitForTimeout(500);
bc.select = {
  checks: await pageO.locator("[role=img][aria-label='In your bucket list']").count(),
  boxes: await pageO.getByRole("checkbox").count(),
  // BM-2: each row keeps its number on the left and has its box on the right, past its text.
  rows: await pageO.locator("div[data-selecting]").evaluateAll((els) =>
    els.map((el) => {
      const box = el.querySelector("[role=checkbox]").getBoundingClientRect();
      const body = el.querySelector("[class*=pmLineBody]").getBoundingClientRect();
      return { num: el.firstElementChild.textContent.trim(), right: box.left >= body.right - 1 && box.right <= el.getBoundingClientRect().right + 1 };
    }),
  ),
};
await shot(pageO, "bc-4-select");
await pageO.goBack();
await pageO.waitForTimeout(500);
bc.selectEnded = { boxes: await pageO.getByRole("checkbox").count(), checks: await pageO.locator("[role=img][aria-label='In your bucket list']").count() };
check(
  "BC-4 (BM-2). In select mode every pick keeps its number and has its selection circle on the right, and no check shows; leaving it, the check is back",
  bc.select.checks === 0 && bc.select.boxes === 6 && bc.select.rows.map((x) => x.num).join() === "01,02,03,04,05,06" && bc.select.rows.every((x) => x.right) &&
    bc.selectEnded.boxes === 0 && bc.selectEnded.checks === 1,
  JSON.stringify({ select: bc.select, ended: bc.selectEnded }),
);
// BC-5: the screen reader's name for the check; BC-3: the circle takes each Stack's colour (pink, yellow), and replaces a bullet.
bc.a11y = await pickRow(pageO, "Hanky Panky").getByRole("img", { name: "In your bucket list" }).count();
await shot(pageO, "bc-1-default");
const themed = (title, slug, color, emoji, style, fmt) =>
  psql(
    `insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at, theme_color, theme_emoji, style) values ('${uidR}', '${title}', '${slug}', '[{"label":null,"lines":[{"id":"${crypto.randomUUID()}","text":"First","link":null,"format":"${fmt}"},{"id":"${crypto.randomUUID()}","text":"Second","link":null,"format":"${fmt}"}]}]', 'published', 'public', 2, now(), '${color}', '${emoji}', '${style}') returning id`,
    false,
  ).split("\n")[0];
bc.colours = {};
for (const [name, color, emoji, style, fmt] of [["pink", "oklch(85% 0.1 340)", "🎧", "numbered", "num"], ["yellow", "oklch(86% 0.13 85)", "🍸", "bulleted", "bullet"]]) {
  const id = themed(`BC ${name} ${RUN}`, `bc-${name}-${RUN}`, color, emoji, style, fmt);
  const second = sql(`select sections->0->'lines'->1->>'id' from public.stacks where id = '${id}'`);
  asO(`select public.add_bucket_picks((select id from public.buckets where owner_id = '${uidO}' and name = 'Tokyo eats'), '[{"stack":"${id}","pick":"${second}"}]')`);
  await pageO.goto(`${APP}/${handleR}/bc-${name}-${RUN}`);
  await pageO.getByRole("img", { name: "In your bucket list" }).waitFor({ timeout: 8000 }).catch(() => {});
  await pageO.waitForTimeout(400);
  bc.colours[name] = { ...(await checkStyle(pageO)), slots: (await slots(pageO)).map((r) => r.slot) };
  await shot(pageO, `bc-3-${name}`);
}
const sameColour = (c) => c.bg === c.theme && c.bg !== "rgba(0, 0, 0, 0)";
check(
  "BC-3. The check is the Stack's colour (pink on a pink Stack, yellow on a yellow one); a bulleted pick keeps its bullet too (BM-3); BC-5: it reads \"In your bucket list\"",
  bc.a11y === 1 && sameColour(bc.colours.pink) && sameColour(bc.colours.yellow) && bc.colours.pink.bg !== bc.colours.yellow.bg &&
    JSON.stringify(bc.colours.pink.slots) === '["01","02✓"]' && JSON.stringify(bc.colours.yellow.slots) === '["•","•✓"]',
  JSON.stringify({ a11y: bc.a11y, colours: bc.colours }),
);
// Those two picks leave Tokyo eats again, so the checks below see only this Stack's items.
asO(`select public.remove_bucket_items(array(select id from public.bucket_items where owner_id = '${uidO}' and copy->>'heading' = 'Second'))`);
await openStack(pageO);

// ── SC-1 to SC-3 (Dec 9): choosing picks starts with yours ticked; unticking removes, with or without new ones. ──
const sc = {};
const selBar = () => pageO.getByRole("button", { name: /bucket list$/ });
const boxOf = (h) => pageO.locator("div[data-selecting]", { hasText: h }).getByRole("checkbox");
async function choosePicks() {
  await saveBtn.click();
  await saveSheet.waitFor();
  await saveSheet.getByRole("button", { name: /Choose picks for my bucket list/ }).click();
  await saveSheet.waitFor({ state: "detached" });
  await pageO.getByRole("checkbox").first().waitFor();
  await pageO.waitForTimeout(300);
}
await choosePicks();
sc.start = {
  hanky: await boxOf("Hanky Panky").getAttribute("aria-checked"),
  others: await pageO.getByRole("checkbox", { checked: true }).count(),
  count: await pageO.getByRole("status").filter({ hasText: /Tap picks|selected/ }).innerText(),
  button: (await selBar().innerText()).trim(),
  off: await selBar().isDisabled(),
};
await shot(pageO, "sc-1-start");
// SC-2: untick it → Remove 1 from bucket list.
await pageO.locator("div[data-selecting]", { hasText: "Hanky Panky" }).click();
sc.unticked = { button: (await selBar().innerText()).trim(), count: await pageO.getByRole("status").filter({ hasText: /Tap picks|selected/ }).innerText() };
await selBar().click();
sc.removedToast = await toast(pageO, "Removed from your bucket list");
await pageO.getByRole("checkbox").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
await pageO.waitForTimeout(600);
sc.afterRemove = { slots: (await slots(pageO)).map((r) => r.slot), db: items(), selecting: await pageO.getByRole("checkbox").count() };
// SC-3: Hanky Panky back in Tokyo eats; untick it and tick Baltra Bar → Add 1 → chooser → "1 pick added to … · 1 removed".
asO(`select public.add_bucket_picks((select id from public.buckets where owner_id = '${uidO}' and name = 'Tokyo eats'), '[{"stack":"${SID}","pick":"${pid(4)}"}]')`);
await openStack(pageO);
await choosePicks();
await pageO.locator("div[data-selecting]", { hasText: "Hanky Panky" }).click();
await pageO.locator("div[data-selecting]", { hasText: "Baltra Bar" }).click();
sc.mixed = { button: (await selBar().innerText()).trim() };
await selBar().click();
const chooseMixed = pageO.getByRole("dialog", { name: /^Add “Baltra Bar”/ });
await chooseMixed.waitFor();
await chooseMixed.getByRole("radio", { name: /Mexico City trip/ }).click();
await chooseMixed.getByRole("button", { name: /^Add to / }).click();
sc.mixedToast = await toast(pageO, "1 pick added to 🌮 Mexico City trip · 1 removed");
await pageO.getByRole("checkbox").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
await pageO.waitForTimeout(800);
sc.afterMixed = { slots: (await slots(pageO)).map((r) => r.slot), db: items() };
check(
  "SC-1. Choose picks with Hanky Panky in your bucket list: it starts ticked (only it), \"1 selected\", and the button is the faded \"Add to bucket list\"",
  sc.start.hanky === "true" && sc.start.others === 1 && sc.start.count === "1 selected" && /^🪣 Add to bucket list$/.test(sc.start.button) && sc.start.off,
  JSON.stringify(sc.start),
);
check(
  "SC-2. Unticking it: \"Remove 1 from bucket list\" removes it (\"Removed from your bucket list\"), select mode ends and 04 is back",
  /Remove 1 from bucket list$/.test(sc.unticked.button) && sc.unticked.count === "Tap picks" && sc.removedToast && sc.afterRemove.selecting === 0 &&
    JSON.stringify(sc.afterRemove.slots) === '["01","02","03","04","05","06"]' && sc.afterRemove.db === "",
  JSON.stringify({ unticked: sc.unticked, toast: sc.removedToast, after: sc.afterRemove }),
);
check(
  "SC-3. Unticking Hanky Panky and ticking Baltra Bar: \"Add 1 to bucket list\" opens the chooser; adding says \"1 pick added to 🌮 Mexico City trip · 1 removed\" and only Baltra Bar is in",
  /Add 1 to bucket list$/.test(sc.mixed.button) && sc.mixedToast && JSON.stringify(sc.afterMixed.slots) === '["01","02","03✓","04","05","06"]' && sc.afterMixed.db === "Baltra Bar@Mexico City trip",
  JSON.stringify({ mixed: sc.mixed, toast: sc.mixedToast, after: sc.afterMixed }),
);
// SC-4: a mixed edit whose add succeeds and whose removal fails: the toast says so, select mode stays with only the
// removal pending ("Remove 1"), and trying again removes it without adding anything twice.
{
  let removeFails = 1;
  sc.addCalls = 0;
  sc.removeCalls = 0;
  await pageO.route("**/rest/v1/rpc/{add_bucket_picks,remove_bucket_items}", async (route) => {
    if (route.request().url().includes("add_bucket_picks")) {
      sc.addCalls++;
      return route.continue();
    }
    sc.removeCalls++;
    if (removeFails) {
      removeFails--;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "XX000", message: "test: removal failed", details: null, hint: null }) });
    }
    return route.continue();
  });
  await choosePicks();
  await pageO.locator("div[data-selecting]", { hasText: "Baltra Bar" }).click();
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  await selBar().click();
  const chooseDep = pageO.getByRole("dialog", { name: /^Add “Departamento”/ });
  await chooseDep.waitFor();
  await chooseDep.getByRole("radio", { name: /Mexico City trip/ }).click();
  await chooseDep.getByRole("button", { name: /^Add to / }).click();
  sc.failToast = await toast(pageO, "1 pick added to 🌮 Mexico City trip · Couldn't remove 1. Try again.");
  sc.wrongToast = await pageO.getByText(/· 1 removed$/).count();
  await chooseDep.waitFor({ state: "detached" });
  await pageO.waitForTimeout(600);
  // (Read without waiting long: on the earlier code select mode had already ended here.)
  const quick = { timeout: 1500 };
  sc.afterFail = {
    selecting: await pageO.getByRole("checkbox").count(),
    dep: await boxOf("Departamento").getAttribute("aria-checked", quick).catch(() => null),
    baltra: await boxOf("Baltra Bar").getAttribute("aria-checked", quick).catch(() => null),
    button: (await selBar().innerText(quick).catch(() => "")).trim(),
    db: items(),
  };
  if (sc.afterFail.selecting) await selBar().click();
  sc.retryToast = await toast(pageO, "Removed from your bucket list");
  await pageO.getByRole("checkbox").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await pageO.waitForTimeout(600);
  sc.afterRetry = { db: items(), depItems: sql(`select count(*) from public.bucket_items where owner_id = '${uidO}' and pick_id = '${pid(2)}'`), slots: (await slots(pageO)).map((r) => r.slot) };
  await pageO.unroute("**/rest/v1/rpc/{add_bucket_picks,remove_bucket_items}");
}
check(
  "SC-4. Unticking Baltra Bar and adding Departamento when the removal fails: \"1 pick added to 🌮 Mexico City trip · Couldn't remove 1. Try again.\" (never \"1 removed\"); select mode stays with Departamento ticked, Baltra Bar unticked and \"Remove 1 from bucket list\"; trying again removes Baltra Bar and adds nothing twice",
  sc.failToast && sc.wrongToast === 0 && sc.afterFail.selecting === 6 && sc.afterFail.dep === "true" && sc.afterFail.baltra === "false" && /Remove 1 from bucket list$/.test(sc.afterFail.button) &&
    sc.afterFail.db === "Baltra Bar@Mexico City trip,Departamento@Mexico City trip" && sc.retryToast && sc.afterRetry.db === "Departamento@Mexico City trip" &&
    sc.afterRetry.depItems === "1" && sc.addCalls === 1 && sc.removeCalls === 2 && JSON.stringify(sc.afterRetry.slots) === '["01","02✓","03","04","05","06"]',
  JSON.stringify({ failToast: sc.failToast, wrongToast: sc.wrongToast, afterFail: sc.afterFail, retryToast: sc.retryToast, afterRetry: sc.afterRetry, addCalls: sc.addCalls, removeCalls: sc.removeCalls }),
);

// SC-5: your saved picks load slowly; tapping Departamento (saved) before they arrive does nothing ("Loading your
// picks…"), then it shows ticked and nothing is pending: it's never both added and removed.
{
  sc.writes = 0;
  await pageO.route("**/rest/v1/bucket_items*", async (route) => {
    if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, 4000));
    return route.continue();
  });
  await pageO.route("**/rest/v1/rpc/{add_bucket_picks,remove_bucket_items}", (route) => {
    sc.writes++;
    return route.continue();
  });
  await pageO.goto(APP + stackPath);
  await pageO.getByRole("heading", { level: 1, name: TITLE }).waitFor();
  await saveBtn.click();
  await saveSheet.getByRole("button", { name: /Choose picks for my bucket list/ }).click();
  await pageO.getByRole("checkbox").first().waitFor();
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  sc.during = {
    status: await pageO.getByRole("status").filter({ hasText: /Loading|selected|Tap/ }).innerText(),
    dep: await boxOf("Departamento").getAttribute("aria-checked"),
    off: await selBar().isDisabled(),
  };
  await pageO.getByRole("status").filter({ hasText: /selected/ }).waitFor({ timeout: 10000 }).catch(() => {});
  await pageO.waitForTimeout(300);
  sc.loaded = {
    status: await pageO.getByRole("status").filter({ hasText: /Loading|selected|Tap/ }).innerText(),
    dep: await boxOf("Departamento").getAttribute("aria-checked"),
    button: (await selBar().innerText()).trim(),
    off: await selBar().isDisabled(),
  };
  // Tapping it now unticks it (a removal), and again ticks it back: nothing pending either way.
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  sc.untick = (await selBar().innerText()).trim();
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  sc.retick = { button: (await selBar().innerText()).trim(), off: await selBar().isDisabled() };
  await pageO.goBack();
  await pageO.waitForTimeout(400);
  await pageO.unroute("**/rest/v1/bucket_items*");
  await pageO.unroute("**/rest/v1/rpc/{add_bucket_picks,remove_bucket_items}");
  sc.db = items();
}
check(
  "SC-5. While your saved picks load, tapping Departamento (saved) does nothing (\"Loading your picks…\", the button off); once loaded it shows ticked, \"1 selected\", nothing to add; unticking and ticking it again leaves nothing pending, and nothing was written",
  sc.during.status === "Loading your picks…" && sc.during.dep === "false" && sc.during.off && sc.loaded.status === "1 selected" && sc.loaded.dep === "true" &&
    /^🪣 Add to bucket list$/.test(sc.loaded.button) && sc.loaded.off && /Remove 1 from bucket list$/.test(sc.untick) && /^🪣 Add to bucket list$/.test(sc.retick.button) && sc.retick.off &&
    sc.writes === 0 && sc.db === "Departamento@Mexico City trip",
  JSON.stringify({ during: sc.during, loaded: sc.loaded, untick: sc.untick, retick: sc.retick, writes: sc.writes, db: sc.db }),
);

// SC-6: the first read of your saved picks fails: "Couldn't load your picks" with Try again, and taps wait; Try again
// (from the same chooser) reads them, Departamento (saved) shows ticked and can be unticked.
{
  let failReads = 1;
  sc.reads = 0;
  await pageO.route("**/rest/v1/bucket_items*", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    sc.reads++;
    if (failReads) {
      failReads--;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "XX000", message: "test: read failed", details: null, hint: null }) });
    }
    return route.continue();
  });
  await pageO.goto(APP + stackPath);
  await pageO.getByRole("heading", { level: 1, name: TITLE }).waitFor();
  await saveBtn.click();
  await saveSheet.getByRole("button", { name: /Choose picks for my bucket list/ }).click();
  await pageO.getByRole("checkbox").first().waitFor();
  await pageO.getByRole("status").filter({ hasText: /Couldn’t load your picks/ }).waitFor({ timeout: 8000 }).catch(() => {});
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  await pageO.locator("div[data-selecting]", { hasText: "Baltra Bar" }).click();
  sc.failed = {
    status: await pageO.getByRole("status").filter({ hasText: /load|selected|tap/i }).innerText({ timeout: 3000 }).catch(() => ""),
    retry: await pageO.getByRole("button", { name: "Try again" }).count(),
    add: await pageO.getByRole("button", { name: /bucket list$/ }).count(),
    ticked: await pageO.getByRole("checkbox", { checked: true }).count(),
  };
  // At 320 px the message stays clear of Cancel and Try again.
  await pageO.setViewportSize({ width: 320, height: 640 });
  await pageO.waitForTimeout(200);
  sc.failed.clear320 = await pageO.getByRole("status").filter({ hasText: /Couldn’t load/ }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const bar = el.parentElement;
    return [...bar.querySelectorAll("button")].every((b) => {
      const q = b.getBoundingClientRect();
      return q.right <= r.left + 1 || q.left >= r.right - 1;
    }) && el.scrollWidth <= el.clientWidth + 1;
  }).catch(() => false);
  await shot(pageO, "sc-6-failed");
  await pageO.setViewportSize({ width: 390, height: 844 });
  if (sc.failed.retry) await pageO.getByRole("button", { name: "Try again" }).click();
  await pageO.getByRole("status").filter({ hasText: /selected/ }).waitFor({ timeout: 8000 }).catch(() => {});
  sc.retried = {
    status: await pageO.getByRole("status").filter({ hasText: /load|selected|tap/i }).innerText({ timeout: 3000 }).catch(() => ""),
    dep: await boxOf("Departamento").getAttribute("aria-checked", { timeout: 3000 }).catch(() => null),
    ticked: await pageO.getByRole("checkbox", { checked: true }).count(),
    still: await pageO.getByRole("checkbox").count(),
  };
  await pageO.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  sc.untickedAfter = { dep: await boxOf("Departamento").getAttribute("aria-checked", { timeout: 3000 }).catch(() => null), button: (await selBar().innerText({ timeout: 3000 }).catch(() => "")).trim() };
  await pageO.goBack();
  await pageO.waitForTimeout(400);
  await pageO.unroute("**/rest/v1/bucket_items*");
  sc.db6 = items();
}
check(
  "SC-6. When reading your saved picks fails: \"Couldn’t load your picks\" with Try again (no add button), and taps do nothing; Try again in the same chooser reads them, Departamento shows ticked (\"1 selected\") and unticking it offers \"Remove 1 from bucket list\"",
  sc.failed.status === "Couldn’t load your picks" && sc.failed.clear320 && sc.failed.retry === 1 && sc.failed.add === 0 && sc.failed.ticked === 0 &&
    sc.retried.status === "1 selected" && sc.retried.dep === "true" && sc.retried.ticked === 1 && sc.retried.still === 6 && sc.reads >= 2 &&
    sc.untickedAfter.dep === "false" && /Remove 1 from bucket list$/.test(sc.untickedAfter.button) && sc.db6 === "Departamento@Mexico City trip",
  JSON.stringify({ failed: sc.failed, retried: sc.retried, unticked: sc.untickedAfter, reads: sc.reads, db: sc.db6 }),
);

// Back to where the checks below start: Hanky Panky in Tokyo eats, nothing else.
asO(`select public.remove_bucket_items(array(select id from public.bucket_items where owner_id = '${uidO}'))`);
asO(`select public.add_bucket_picks((select id from public.buckets where owner_id = '${uidO}' and name = 'Tokyo eats'), '[{"stack":"${SID}","pick":"${pid(4)}"}]')`);
// …and the last bucket used is Tokyo eats again (AP-7 starts there).
const tokyo = sql(`select id from public.buckets where owner_id = '${uidO}' and name = 'Tokyo eats'`);
await pageO.evaluate(([k, v]) => localStorage.setItem(k, v), [`stack:lastBucket:${uidO}`, tokyo]);
await openStack(pageO);

// ── AP-7 (default bucket, Select more picks) and AP-6 (inline New bucket). ──
const ap7 = {};
await hold(pageO, pickRow(pageO, "Baltra Bar"));
const menuB = pageO.getByRole("dialog", { name: "Baltra Bar" });
await menuB.waitFor();
await menuB.getByRole("button", { name: /Add to bucket list/ }).click();
const chooseB = pageO.getByRole("dialog", { name: /Add “Baltra Bar”/ });
await chooseB.waitFor();
// The last bucket used was Tokyo eats (the move).
ap7.lastUsed = await chooseB.getByRole("radio", { checked: true }).innerText();
const ap6 = {};
await chooseB.getByRole("button", { name: "＋ New bucket" }).click();
const nameField = chooseB.getByLabel("New bucket name");
ap6.placeholder = await nameField.getAttribute("placeholder");
await nameField.fill("Bar crawl");
await nameField.press("Enter");
await chooseB.getByRole("radio", { name: /Bar crawl/ }).waitFor();
ap6.checked = await chooseB.getByRole("radio", { checked: true }).innerText();
ap6.row = sql(`select visibility || ':' || emoji || ':' || color from public.buckets where owner_id = '${uidO}' and name = 'Bar crawl'`);
await shot(pageO, "ap-6-new");
await chooseB.getByRole("button", { name: /^Add to / }).click();
ap6.toast = await toast(pageO, "Added to 🍸 Bar crawl");
await pageO.waitForTimeout(500);
ap6.db = items();
await hold(pageO, pickRow(pageO, "Departamento"));
await menu.waitFor();
await menu.getByRole("button", { name: /Select more picks/ }).click();
await pageO.getByRole("checkbox").first().waitFor();
ap7.preTicked = await pageO.getByRole("checkbox", { checked: true }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
// ── AP-8: Back leaves select mode without leaving the Stack. ──
const ap8 = {};
await pageO.goBack();
await pageO.getByRole("checkbox").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
ap8.afterSelectBack = { checks: await pageO.getByRole("checkbox").count(), at: where(pageO) };
await saveBtn.click();
await saveSheet.waitFor();
await pageO.goBack();
await saveSheet.waitFor({ state: "detached" });
ap8.afterSheetBack = where(pageO);
check(
  "AP-6. ＋ New bucket turns into \"e.g. 2026 Concerts\"; Enter makes a Private bucket with an emoji and colour from its name, chosen; adding goes there (\"Added to 🍸 Bar crawl\")",
  ap6.placeholder === "e.g. 2026 Concerts" && /Bar crawl/.test(ap6.checked) && /^private:🍸:oklch/.test(ap6.row) && ap6.toast && ap6.db === "Baltra Bar@Bar crawl,Hanky Panky@Tokyo eats",
  JSON.stringify(ap6),
);
check(
  "AP-7. The sheet starts on the last bucket used (Tokyo eats); Select more picks starts select mode with that pick ticked (and the ones already in your bucket list)",
  /Tokyo eats/.test(ap7.lastUsed) && JSON.stringify(ap7.preTicked) === '["Departamento","Baltra Bar","Hanky Panky"]' /* and the ones already in your bucket list (SC-1) */,
  JSON.stringify(ap7),
);
check("AP-8. Back leaves select mode and closes the Save sheet, staying on the Stack", ap8.afterSelectBack.checks === 0 && ap8.afterSelectBack.at === stackPath && ap8.afterSheetBack === stackPath, JSON.stringify(ap8));

// ── AP-13: a New bucket still being made when the chooser closes joins your buckets; a chooser opened meanwhile stays
// open and as it was, and shows it. ──
const ap13 = {};
let releaseCreate = () => {};
let holdCreate = true;
let createSeen = false;
await pageO.route("**/rest/v1/rpc/create_bucket", async (route) => {
  if (!holdCreate) return route.continue();
  holdCreate = false;
  createSeen = true;
  await new Promise((r) => (releaseCreate = r));
  await route.continue();
});
const openChooser = async () => {
  await hold(pageO, pickRow(pageO, "Departamento"));
  await menu.waitFor();
  await menu.getByRole("button", { name: /Add to bucket list/ }).click();
  const c = pageO.getByRole("dialog", { name: /Add “Departamento”/ });
  await c.waitFor();
  return c;
};
try {
  let ch = await openChooser();
  await ch.getByRole("button", { name: "＋ New bucket" }).click();
  await ch.getByLabel("New bucket name").fill("Late bucket");
  await ch.getByLabel("New bucket name").press("Enter");
  for (let i = 0; i < 50 && !createSeen; i++) await pageO.waitForTimeout(100);
  ap13.held = createSeen;
  await pageO.goBack();
  await ch.waitFor({ state: "detached" });
  // A new chooser, opened while it's still on its way.
  ch = await openChooser();
  ap13.before = { pills: (await ch.getByRole("radio").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()), checked: (await ch.getByRole("radio", { checked: true }).innerText()).replace(/\s+/g, " ").trim() };
  const done = pageO.waitForResponse((r) => r.url().includes("/rest/v1/rpc/create_bucket"), { timeout: 10000 });
  releaseCreate();
  ap13.status = (await done).status();
  await ch.getByRole("radio", { name: /Late bucket/ }).waitFor({ timeout: 6000 }).catch(() => {});
  ap13.during = {
    open: await ch.isVisible(),
    pills: (await ch.getByRole("radio").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()),
    checked: (await ch.getByRole("radio", { checked: true }).innerText()).replace(/\s+/g, " ").trim(),
    field: await ch.getByLabel("New bucket name").count(),
  };
  await pageO.goBack();
  await ch.waitFor({ state: "detached" });
  ch = await openChooser();
  ap13.reopened = (await ch.getByRole("radio").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  await pageO.goBack();
  await ch.waitFor({ state: "detached" });
  ap13.db = sql(`select count(*) || ':' || min(visibility) from public.buckets where owner_id = '${uidO}' and name = 'Late bucket'`);
} catch (e) {
  ap13.error = String(e.message || e).split("\n")[0];
  releaseCreate();
}
await pageO.unroute("**/rest/v1/rpc/create_bucket");
check(
  "AP-13. A New bucket still being made when the chooser closes is made once (Private) and joins your buckets: a chooser opened meanwhile stays open with its choice and no name field, and gains the pill; reopening the chooser lists it",
  !ap13.error && ap13.held && ap13.status === 200 && !ap13.before.pills.some((p) => /Late bucket/.test(p)) && ap13.during.open && ap13.during.pills.some((p) => /Late bucket/.test(p)) &&
    ap13.during.checked === ap13.before.checked && ap13.during.field === 0 && ap13.reopened.some((p) => /Late bucket/.test(p)) && ap13.db === "1:private",
  JSON.stringify(ap13),
);

// ── AP-10: marks are yours only, and only on the Stack page. ──
const ctxV = await browser.newContext(phone);
const pageV = await ctxV.newPage();
await signUp(pageV, "v", "Visit V");
await openStack(pageV);
const ap10 = { other: await pageV.getByRole("img", { name: "In your bucket list" }).count(), own: (await marks(pageO)).length, feedMarks: ap2.feedMarks ?? null };
check("AP-10. Another account sees no 🪣 on the Stack (yours shows 2), and the feed card has none", ap10.other === 0 && ap10.own === 2 && ap10.feedMarks === 0, JSON.stringify(ap10));

// ── AP-9: signed out, the Stack's link is the link page (Dec 6): no Save or press-and-hold there; its "Save these picks
//    to your bucket list" asks to sign in, then the Stack opens choosing picks, and picks go to a bucket from there. ──
const ap9 = {};
const ctxS = await browser.newContext(phone);
const pageS = await ctxS.newPage();
await openStack(pageS);
ap9.noSave = (await pageS.getByRole("button", { name: "Save", exact: true }).count()) === 0 && (await pageS.locator("div[data-holdable]").count()) === 0;
await pageS.getByRole("button", { name: /Save these picks to your bucket list/ }).click();
ap9.ask = await pageS.getByText("Sign in or create a free account to save these picks to your bucket list.").isVisible().catch(() => false);
await shot(pageS, "ap-9-signin");
const email = `addpick.${RUN}.s@stack.test`;
created.push(email);
await pageS.getByRole("button", { name: "Continue with email" }).click();
await pageS.getByLabel("Email address").fill(email);
const after = Date.now() - 1000;
await pageS.getByRole("button", { name: "Send code" }).click();
await pageS.getByLabel("6-digit code").fill(await latestCode(email, after));
await pageS.getByRole("heading", { name: "Make it yours" }).waitFor();
await pageS.getByLabel("Display name").fill("Signed S");
await pageS.getByLabel("Username").fill(`a${RUN}s`.slice(0, 30));
await pageS.getByText("✓ Available").waitFor();
await pageS.getByRole("button", { name: "Create account", exact: true }).click();
ap9.choosing = await pageS.getByRole("status").filter({ hasText: "Tap picks" }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
if (ap9.choosing) {
  await pageS.locator("div[data-selecting]", { hasText: "Baltra Bar" }).click();
  await pageS.getByRole("button", { name: /Add 1 to bucket list/ }).click();
  ap9.chooser = await pageS.getByRole("dialog", { name: /^Add / }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
}
check(
  "AP-9. Signed out, the Stack's link has no Save or press-and-hold; \"Save these picks to your bucket list\" asks to sign in (\"Sign in or create a free account to save these picks to your bucket list.\"); once signed in the Stack opens choosing picks, and a chosen pick goes on to the bucket chooser",
  ap9.noSave && ap9.ask && ap9.choosing && ap9.chooser,
  JSON.stringify(ap9),
);

// ── AP-11: the bucket page's visitor footnote. ──
const mexSlug = sql(`select slug from public.buckets where owner_id = '${uidO}' and name = 'Mexico City trip'`);
asO(`select public.update_bucket(id, name, emoji, color, 'public') from public.buckets where owner_id = '${uidO}' and name = 'Mexico City trip'`);
const handleO = sql(`select handle from public.profiles where id = '${uidO}'`);
await pageV.goto(APP + `/${handleO}/buckets/${mexSlug}`);
await pageV.getByRole("heading", { level: 1 }).waitFor();
const foot = await pageV.getByText(/^Tap a pick to open its Stack\./).innerText().catch(() => "");
check("AP-11. The bucket page's visitor footnote: \"Tap a pick to open its Stack. Save it or press and hold it there to add it to your own bucket list.\"", foot === "Tap a pick to open its Stack. Save it or press and hold it there to add it to your own bucket list.", foot);

// ── NB-1 (Dec 10): an account with no buckets chooses picks, taps ＋ New bucket, types a name and taps the main
//    button (no Enter): the bucket is made (Private) and the picks go into it. ──
const nb = {};
{
  const uidV = sql(`select id from auth.users where email = 'addpick.${RUN}.v@stack.test'`);
  nb.before = sql(`select count(*) from public.buckets where owner_id = '${uidV}'`);
  await openStack(pageV);
  await pageV.getByRole("button", { name: "Save", exact: true }).click();
  const sheetV = pageV.getByRole("dialog", { name: "Save" });
  await sheetV.getByRole("button", { name: /Choose picks for my bucket list/ }).click();
  await pageV.getByRole("status").filter({ hasText: /Tap picks/ }).waitFor();
  await pageV.locator("div[data-selecting]", { hasText: "Departamento" }).click();
  await pageV.locator("div[data-selecting]", { hasText: "Baltra Bar" }).click();
  await pageV.getByRole("button", { name: /Add 2 to bucket list$/ }).click();
  const chooseV = pageV.getByRole("dialog", { name: /Add 2 picks/ });
  await chooseV.waitFor();
  const main = chooseV.locator("button[class*=primary]");
  nb.empty = { radios: await chooseV.getByRole("radio").count(), text: (await main.innerText()).trim(), off: await main.isDisabled() };
  await chooseV.getByRole("button", { name: /New bucket/ }).click();
  nb.naming = { text: (await main.innerText()).trim(), off: await main.isDisabled() };
  await chooseV.getByLabel("New bucket name").fill("Paris trip");
  nb.named = { text: (await main.innerText()).trim(), off: await main.isDisabled() };
  await shot(pageV, "nb-1-named");
  // (On the earlier code this button stayed off: the tap is tried briefly, not waited on.)
  await main.click({ timeout: 3000 }).catch(() => {});
  nb.toast = await pageV.getByText(/^2 picks added to .+ Paris trip$/).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  await chooseV.waitFor({ state: "detached", timeout: 6000 }).catch(() => {});
  await pageV.waitForTimeout(700);
  nb.db = {
    buckets: sql(`select string_agg(name || ':' || visibility, ',') from public.buckets where owner_id = '${uidV}'`),
    items: sql(`select string_agg(i.copy->>'heading', ',' order by i.copy->>'heading') from public.bucket_items i join public.buckets b on b.id = i.bucket_id where i.owner_id = '${uidV}' and b.name = 'Paris trip'`),
  };
  await pageV.keyboard.press("Escape").catch(() => {});
  nb.checks = await pageV.locator("[role=img][aria-label='In your bucket list']").count();
  nb.selecting = await pageV.getByRole("checkbox").count();
}
check(
  "NB-1. With no buckets, the chooser says \"Pick a bucket\" (off); ＋ New bucket makes it \"Name your bucket\"; typing \"Paris trip\" makes it \"Add to {emoji} Paris trip\", and tapping it (no Enter) makes the Private bucket and adds both picks (\"2 picks added to … Paris trip\"), which show the check",
  nb.before === "0" && nb.empty.radios === 0 && nb.empty.text === "Pick a bucket" && nb.empty.off && nb.naming.text === "Name your bucket" && nb.naming.off &&
    /^Add to \S+ Paris trip$/.test(nb.named.text) && !nb.named.off && nb.toast && nb.db.buckets === "Paris trip:private" && nb.db.items === "Baltra Bar,Departamento" && nb.checks === 2 && nb.selecting === 0,
  JSON.stringify(nb),
);

// ── CB-1, CB-2 (Dec 10): one destination at a time in the chooser. Paris trip is chosen (the last used); opening
//    ＋ New bucket un-chooses it and, while the name is empty, the button is "Name your bucket" (off); typing a name
//    targets it; tapping Paris trip closes the field and the button targets Paris trip again. ──
const cb = {};
{
  const uidV = sql(`select id from auth.users where email = 'addpick.${RUN}.v@stack.test'`);
  await openStack(pageV);
  await pageV.getByRole("button", { name: "Save", exact: true }).click();
  await pageV.getByRole("dialog", { name: "Save" }).getByRole("button", { name: /Choose picks for my bucket list/ }).click();
  await pageV.getByRole("status").filter({ hasText: /selected|Tap picks/ }).waitFor();
  await pageV.locator("div[data-selecting]", { hasText: "Hanky Panky" }).click();
  await pageV.getByRole("button", { name: /Add 1 to bucket list$/ }).click();
  const ch = pageV.getByRole("dialog", { name: /^Add “Hanky Panky”/ });
  await ch.waitFor();
  const main = ch.locator("button[class*=primary]");
  const state = async () => ({
    text: (await main.innerText()).trim(),
    off: await main.isDisabled(),
    checked: await ch.getByRole("radio", { checked: true }).allInnerTexts(),
    field: await ch.getByLabel("New bucket name").count(),
  });
  cb.start = await state();
  await ch.getByRole("button", { name: /New bucket/ }).click();
  cb.emptyName = await state();
  await ch.getByLabel("New bucket name").fill("Rome");
  cb.named = await state();
  await ch.getByRole("radio", { name: /Paris trip/ }).click();
  cb.backToPill = { ...(await state()), newPill: await ch.getByRole("button", { name: /New bucket/ }).count() };
  await shot(pageV, "cb-1-pill");
  await main.click();
  cb.toast = await pageV.getByText(/^Added to .+ Paris trip$/).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  await pageV.waitForTimeout(600);
  cb.db = {
    buckets: sql(`select string_agg(name, ',' order by name) from public.buckets where owner_id = '${uidV}'`),
    hanky: sql(`select coalesce(b.name, '') from public.bucket_items i join public.buckets b on b.id = i.bucket_id where i.owner_id = '${uidV}' and i.copy->>'heading' = 'Hanky Panky'`),
  };
}
check(
  "CB-2. With Paris trip chosen, opening ＋ New bucket un-chooses it, and while the name is empty the button is \"Name your bucket\" (off)",
  /^Add to \S+ Paris trip$/.test(cb.start.text) && JSON.stringify(cb.start.checked.map((t) => t.replace(/\s+/g, " ").trim())).includes("Paris trip") &&
    cb.emptyName.text === "Name your bucket" && cb.emptyName.off && cb.emptyName.checked.length === 0 && cb.emptyName.field === 1,
  JSON.stringify({ start: cb.start, emptyName: cb.emptyName }),
);
check(
  "CB-1. With \"Rome\" typed (button \"Add to … Rome\"), tapping Paris trip closes the name field, chooses Paris trip and the button adds there: \"Added to … Paris trip\", and no Rome bucket is made",
  /^Add to \S+ Rome$/.test(cb.named.text) && !cb.named.off && cb.named.checked.length === 0 &&
    cb.backToPill.field === 0 && cb.backToPill.newPill === 1 && cb.backToPill.checked.length === 1 && /Paris trip/.test(cb.backToPill.checked[0]) &&
    /^Add to \S+ Paris trip$/.test(cb.backToPill.text) && !cb.backToPill.off && cb.toast && cb.db.buckets === "Paris trip" && cb.db.hanky === "Paris trip",
  JSON.stringify({ named: cb.named, backToPill: cb.backToPill, toast: cb.toast, db: cb.db }),
);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
