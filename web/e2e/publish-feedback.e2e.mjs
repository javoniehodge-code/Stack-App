// End-to-end checks for create flow v4, slice V7 (docs/create-flow-v4-plan.md, checks V7-1 to V7-12): publish feedback
// and recovery. No red box: a faded, tappable Publish toasts the first problem; the title sheet; "Couldn't publish" for a
// failed save and for a publish confirmed still a draft; one Stack however many taps; and the same limits at the
// server. Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target
// checks as the other runners. It writes only to the account it creates (feedback.<run>.*@stack.test), its drafts and
// Stacks, and removes them. Its server checks run as that account and are rolled back.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/publish-feedback.e2e.mjs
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
  const email = `feedback.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Feedback ${label}`);
  await page.getByLabel("Username").fill(`f${RUN}${label}`.slice(0, 30));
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
const uid = await signUp(page, "a");

const uuid = () => sql("select gen_random_uuid()");
const SHOTS = process.env.SHOTS || "";
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const pick = (text, extra = {}) => ({ id: uuid(), text, note: "", links: [], tags: [], format: "num", ...extra });
/** A draft made in the database and opened on Finalize. */
async function openDraft(title, picks, extra = {}) {
  const id = uuid();
  const c = { v: 2, title, description: "", visibility: "public", sections: [{ label: "", lines: picks }], ...extra };
  psql(`insert into public.drafts (id, owner_id, content, step) values ('${id}', '${uid}', '${JSON.stringify(c).replace(/'/g, "''")}', 'review')`, false);
  await page.goto(APP + `/drafts/${id}`);
  await page.getByText("2/2 · Finalize").waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  return id;
}
const clean = (s) => s.replace(/\s+/g, " ").trim();
const publishBtn = () => page.getByRole("button", { name: "Publish", exact: true }).last();
const toastText = async () => (await page.locator("[role=status], [class*=toast]").allInnerTexts().catch(() => [])).join(" | ");
const sheet = page.getByRole("alertdialog");
const stacksTitled = (t) => Number(sql(`select count(*) from public.stacks where author_id = '${uid}' and title = '${t.replace(/'/g, "''")}'`));
const draftExists = (id) => sql(`select count(*) from public.drafts where id = '${id}'`) === "1";
// Every publish request the browser sends.
let publishes = 0;
page.on("request", (r) => r.url().includes("/rpc/publish_draft") && r.method() === "POST" && publishes++);
const noList = async () => !(await page.locator("[class*=fixBox]").count()) && !(await page.getByText(/to publish\.$/).count()) && !(await page.getByText(/before publishing/).count());

/** A red text colour, as the browser reports it (rgb, lab or oklch). */
const isRed = (c) => {
  const lab = c.match(/^lab\(([\d.]+) ([\d.-]+) ([\d.-]+)/);
  if (lab) return Number(lab[2]) > 30;
  const rgb = c.match(/^rgb\((\d+), (\d+), (\d+)/);
  if (rgb) return Number(rgb[1]) > 150 && Number(rgb[2]) < 90;
  const ok = c.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)/);
  return !!ok && Number(ok[2]) > 0.1 && (Number(ok[3]) < 45 || Number(ok[3]) > 340);
};

// V7-1 (AC-9.2, #24): a title 2 over: Build's red counter; on Finalize no list, Publish faded but tappable, a toast.
const long = "Late-night tacos in CDMX: the definitive after-midnight guide".padEnd(62, "!");
let id = await openDraft(long, [pick("El Vilsito"), pick("Taquería Orinoco")]);
{
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).waitFor();
  const counter = await page.getByText(/62\/60/).first().isVisible().catch(() => false);
  const counterColour = await page.getByText(/62\/60/).first().evaluate((el) => getComputedStyle(el).color).catch(() => "");
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const before = publishes;
  const faded = (await publishBtn().getAttribute("aria-disabled")) === "true" && (await publishBtn().evaluate((el) => getComputedStyle(el).opacity)) === "0.4";
  const enabled = await publishBtn().evaluate((el) => !el.disabled);
  await publishBtn().click({ force: true });
  await page.waitForTimeout(400);
  const t1 = await toastText();
  await shot("v7-faded-toast");
  const sent = publishes - before;
  // A second problem: a description over 160 characters too.
  psql(`update public.drafts set content = jsonb_set(content, '{description}', to_jsonb(repeat('x', 170))) where id = '${id}'`, false);
  await page.reload();
  await page.getByText("2/2 · Finalize").waitFor();
  await page.locator("[class*=toast]").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  await publishBtn().click({ force: true });
  await page.waitForTimeout(400);
  const t2 = await toastText();
  check(
    "V7-1. A 62-character title: Build shows 62/60 in red; Finalize has no red box or Fix … to publish line; Publish is faded (40%) but tappable, and a tap toasts Title is 2 over 60 characters. and sends nothing; with a second problem the toast adds (+1 more)",
    counter && isRed(counterColour) && (await noList()) && faded && enabled &&
      t1.includes("Title is 2 over 60 characters.") && !t1.includes("more)") && sent === 0 && stacksTitled(long) === 0 && t2.includes("Title is 2 over 60 characters. (+1 more)"),
    JSON.stringify({ counter, counterColour, faded, enabled, t1, sent, t2 }),
  );
}

// V7-2: fixed on Build, Publish is full strength and publishes.
{
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Late-night tacos in CDMX");
  await page.getByLabel("Description").fill("Where I eat after the bars close.");
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor();
  const full = (await publishBtn().getAttribute("aria-disabled")) !== "true" && (await publishBtn().evaluate((el) => getComputedStyle(el).opacity)) === "1";
  await publishBtn().click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check("V7-2. With the title and description fixed on Build, Publish is full strength and publishes (Your Stack is live)", full && live && stacksTitled("Late-night tacos in CDMX") === 1, JSON.stringify({ full, live }));
}
const stackId = sql(`select id from public.stacks where author_id = '${uid}' and title = 'Late-night tacos in CDMX'`);

// V7-3 (AC-9.3): category, city and theme untouched: it publishes.
{
  await openDraft(`Untouched ${RUN}`, [pick("Pan Rico")]);
  const values = await page.locator("[data-fz-tab] [class*=fzTabValue]").allInnerTexts();
  await publishBtn().click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const row = JSON.parse(sql(`select row_to_json(x) from (select categories, location, theme_emoji from public.stacks where author_id = '${uid}' and title = 'Untouched ${RUN}') x`) || "null");
  check(
    "V7-3. With category, city and theme untouched (None, no city, the suggested theme), Publish works",
    live && values[2]?.trim() === "None" && (row?.categories ?? []).length === 0 && !row.location && !!row.theme_emoji,
    JSON.stringify({ values, live, row }),
  );
}

// V7-4 (AC-9.4, #25): no title: the title sheet; its Publish is off until something is typed; Not now publishes nothing.
{
  const id4 = await openDraft("", [pick("Café de Tacuba")]);
  const before = publishes;
  await publishBtn().click();
  const dlg = page.getByRole("dialog", { name: "Name your Stack to publish" });
  const opened = await dlg.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  const text = clean(await dlg.innerText().catch(() => ""));
  const off = (await dlg.getByRole("button", { name: "Publish" }).getAttribute("aria-disabled")) === "true";
  await dlg.getByRole("button", { name: "Publish" }).click({ force: true });
  await page.waitForTimeout(300);
  const stillOpen = await dlg.isVisible();
  await dlg.getByRole("textbox", { name: "Title" }).fill("Quiet cafés");
  const on = (await dlg.getByRole("button", { name: "Publish" }).getAttribute("aria-disabled")) !== "true";
  await shot("v7-title-sheet");
  await dlg.getByRole("button", { name: "Not now" }).click();
  await page.waitForTimeout(300);
  check(
    "V7-4. With no title, Publish opens Name your Stack to publish (Everything else stays as it is.); its Publish is off and a tap sends nothing until something is typed; Not now closes it with nothing published",
    opened && text.includes("Everything else stays as it is.") && off && stillOpen && on && !(await dlg.count()) && publishes === before && draftExists(id4),
    JSON.stringify({ opened, text, off, stillOpen, on, sent: publishes - before }),
  );
}

// V7-6 (AC-9.5, save stage): the draft can't save: Couldn't publish (save wording), Not saved · Retry, no Stack; Try
// again publishes exactly one.
{
  const id6 = await openDraft(`Save fails ${RUN}`, [pick("Orinoco")]);
  // A change waiting to be saved, so publishing saves the draft first.
  await page.locator("[data-fz-tab=privacy]").click();
  await page.getByRole("button", { name: /^Invite Only/ }).click();
  await page.keyboard.press("Escape");
  await page.route("**/rest/v1/drafts*", (r) => (r.request().method() !== "GET" ? r.abort("internetdisconnected") : r.fallback()));
  await publishBtn().click();
  await sheet.waitFor({ timeout: 10000 }).catch(() => {});
  const text = clean(await sheet.innerText().catch(() => ""));
  const retryPill = await page.getByRole("button", { name: /Not saved · Retry/ }).isVisible();
  const none = stacksTitled(`Save fails ${RUN}`) === 0;
  await shot("v7-save-sheet");
  await page.unroute("**/rest/v1/drafts*");
  await sheet.getByRole("button", { name: "Try again" }).click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const row = sql(`select visibility from public.stacks where author_id = '${uid}' and title = 'Save fails ${RUN}'`);
  check(
    "V7-6. A draft save that fails: Couldn't publish with the save wording, Try again and Keep editing, Not saved · Retry, no Stack; Try again publishes exactly one Stack (Invite Only kept)",
    text === "📡 Couldn't publish Your latest changes couldn't be saved, so nothing was published. They're still here. Check your connection and try again. Try again Keep editing" &&
      retryPill && none && live && stacksTitled(`Save fails ${RUN}`) === 1 && row === "unlisted" && !draftExists(id6),
    JSON.stringify({ text, retryPill, none, live, row }),
  );
}

// V7-7 (AC-9.5, publish stage, #29): the publish's reply is lost and the check says still a draft: Couldn't publish,
// safe as a draft; Keep editing keeps everything; Try again publishes exactly one.
{
  const id7 = await openDraft(`Reply lost ${RUN}`, [pick("Los Cocuyos"), pick("El Huequito")], { description: "Two late spots", location: "Mexico City", isPlace: true });
  await page.route("**/rest/v1/rpc/publish_draft*", (r) => r.abort("internetdisconnected"), { times: 1 });
  await publishBtn().click();
  await sheet.waitFor({ timeout: 15000 }).catch(() => {});
  const text = clean(await sheet.innerText().catch(() => ""));
  await shot("v7-draft-sheet");
  const none = stacksTitled(`Reply lost ${RUN}`) === 0 && draftExists(id7);
  await sheet.getByRole("button", { name: "Keep editing" }).click();
  const card = clean(await page.locator("[data-preview-card]").innerText().catch(() => ""));
  const kept = !(await sheet.count()) && card.includes(`Reply lost ${RUN}`) && card.includes("Two late spots") && card.includes("Mexico City") && card.includes("El Huequito");
  await publishBtn().click();
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check(
    "V7-7. The publish's reply is lost and the check says still a draft: Couldn't publish · Your stack is safe as a draft. Check your connection and try again. with Try again and Keep editing; Keep editing returns to Finalize with everything kept; publishing again makes exactly one Stack",
    text === "📡 Couldn't publish Your stack is safe as a draft. Check your connection and try again. Try again Keep editing" && none && kept && live && stacksTitled(`Reply lost ${RUN}`) === 1,
    JSON.stringify({ text, none, kept, live }),
  );
}

// V7-10: three taps on Publish in the same moment, and Try again twice, make exactly one Stack.
{
  await openDraft(`Triple tap ${RUN}`, [pick("Tacos Los Alexis")]);
  const before = publishes;
  await publishBtn().evaluate((el) => {
    el.click();
    el.click();
    el.click();
  });
  const live = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  const sent = publishes - before;
  const one = stacksTitled(`Triple tap ${RUN}`) === 1;
  // Try again, twice at once, after a lost reply.
  await openDraft(`Try twice ${RUN}`, [pick("El Califa")]);
  await page.route("**/rest/v1/rpc/publish_draft*", (r) => r.abort("internetdisconnected"), { times: 1 });
  await publishBtn().click();
  await sheet.getByRole("button", { name: "Try again" }).waitFor({ timeout: 15000 });
  const before2 = publishes;
  await sheet.getByRole("button", { name: "Try again" }).evaluate((el) => {
    el.click();
    el.click();
  });
  const live2 = await page.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  const sent2 = publishes - before2;
  check(
    "V7-10. Three taps on Publish in the same moment send one publish and make one Stack; Try again tapped twice at once does the same",
    live && sent === 1 && one && live2 && sent2 === 1 && stacksTitled(`Try twice ${RUN}`) === 1,
    JSON.stringify({ live, sent, one, live2, sent2 }),
  );
}

// V7-11 (server): the same limits at the server, as this account (each rolled back). Already enforced before V7: the
// stacks table's write trigger (title 60, description 160), normalize_sections (items, sections, headings, tags) and
// check_publishable (title, items, empty sections, city).
{
  const asUser = (q) => {
    try {
      return execFileSync("psql", ["-X", "-At", "-q", "-v", "ON_ERROR_STOP=1", DB], {
        encoding: "utf8",
        input: `begin;\nset local role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) is not null as ok \\g /dev/null\n${q};\nrollback;\n`,
      }).trim();
    } catch (e) {
      return String(e.stderr || e.message);
    }
  };
  const lines = (n, extra = "") => JSON.stringify([{ label: null, lines: Array.from({ length: n }, (_, i) => ({ text: `Pick ${i + 1}`, format: "num" })) }]).replace("}]}]", `${extra}}]}]`);
  const tryPublish = (title, sections) =>
    asUser(
      `with d as (insert into public.drafts (id, owner_id, content) values (gen_random_uuid(), '${uid}', '{}'::jsonb) returning id) ` +
        `select public.publish_draft((select id from d), '${title}', '${sections}'::jsonb, null, 'numbered', null, 'public', null, null, null, false, array[]::text[])`,
    );
  const one = lines(1);
  const six = JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ label: `Section ${i + 1}`, lines: [{ text: `Pick ${i + 1}`, format: "num" }] })));
  const r = {
    title61: tryPublish("T".repeat(61), one),
    title60: tryPublish("T".repeat(60), one),
    edit61: asUser(`select public.apply_stack_edit('${stackId}', '${"E".repeat(61)}', '', '${one}'::jsonb)`),
    saveDesc: asUser(`select public.save_stack(null, 'Old app', '${one}'::jsonb, null, 'published', null, 'numbered', repeat('x', 200))`),
    items21: tryPublish("Too many", lines(21)),
    items20: tryPublish("Twenty", lines(20)),
    sub151: tryPublish("Long subheading", JSON.stringify([{ label: null, lines: [{ text: "Pick", format: "num", note: "s".repeat(151) }] }])),
    sections6: tryPublish("Too many sections", six),
    heading81: tryPublish("Long heading", JSON.stringify([{ label: null, lines: [{ text: "H".repeat(81), format: "num" }] }])),
    tags4: tryPublish("Tags", JSON.stringify([{ label: null, lines: [{ text: "Pick", format: "num", tags: ["a", "b", "c", "d"] }] }])),
  };
  const uuidLine = /^[0-9a-f-]{36}$/m;
  check(
    "V7-11. The server refuses a 61-character title (publish_draft and apply_stack_edit), a 200-character description published through save_stack, 21 items (20 since Dec 12), a 151-character subheading, 6 sections, an 81-character heading and 4 tags; it publishes a 60-character title and 20 items",
    r.title61.includes("titles are limited to 60 characters") && uuidLine.test(r.title60) && r.edit61.includes("titles are limited to 60 characters") &&
      r.saveDesc.includes("descriptions are limited to 160 characters") && r.items21.includes("at most 20 items") && uuidLine.test(r.items20) && r.sub151.includes("subheadings are limited to 150") &&
      r.sections6.includes("at most 5 sections") && r.heading81.includes("headings are limited to 80") && r.tags4.includes("at most 3 tags"),
    JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v.split("\n").find((l) => l.startsWith("ERROR")) ?? v.split("\n").pop()).slice(0, 90)]))),
  );
}

// V7-12: editing a published Stack with a problem: no list, Publish faded (V8; it was Save & exit), a tap toasts it and saves nothing.
{
  await page.goto(APP + `/create?edit=${stackId}`);
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 10000 });
  await page.getByLabel("Title", { exact: true }).fill("x".repeat(63));
  await page.getByRole("button", { name: "Finalize" }).click();
  await page.getByText("2/2 · Finalize").waitFor().catch(() => {});
  const save = page.getByRole("button", { name: "Publish", exact: true });
  const faded = (await save.getAttribute("aria-disabled")) === "true" && (await save.evaluate((el) => getComputedStyle(el).opacity)) === "0.4";
  await save.click({ force: true });
  await page.waitForTimeout(400);
  const t = await toastText();
  const title = sql(`select title from public.stacks where id = '${stackId}'`);
  check(
    "V7-12. Editing a published Stack with a 63-character title: no red box, Publish faded, a tap toasts Title is 3 over 60 characters. and the Stack keeps its title",
    (await noList()) && faded && t.includes("Title is 3 over 60 characters.") && title === "Late-night tacos in CDMX",
    JSON.stringify({ faded, t, title }),
  );
  // Back to the saved title, so leaving doesn't ask.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Late-night tacos in CDMX");
  await page.waitForTimeout(1600);
}

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
