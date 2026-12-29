// Links in the text, published (docs/party-mode-build-plan.md › 10d, PR A; checks WL-2 to WL-6). Two kinds (owner,
// Dec 13): a link on words (the words as they are, a blue underline) and a link in the text (its name, or its site and
// path, in blue, never broken across rows). No ↗ since Javonie, Dec 29. A pick's own links sit in the text at the end of its subheading;
// an older line's typed address sits in place; no pills; no pink.
//
// Runs only against the disposable test environment (web/e2e/README.md), after the same read-only target checks as the
// other runners. It writes only to the accounts it creates (wl.<run>.*@stack.test) and their drafts and Stacks, and
// removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/word-links.e2e.mjs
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
  const email = `wl.${RUN}.${label}@stack.test`;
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
  await page.getByLabel("Display name").fill(`Links ${label.toUpperCase()}`);
  await page.getByLabel("Username").fill(`l${RUN}${label}`.slice(0, 30));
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
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const ctxA = await browser.newContext(phone);
const pageA = await ctxA.newPage();
const uidA = await signUp(pageA, "a");
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await signUp(page, "b");
const shot = async (pg, name) => SHOTS && (await pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const uuid = () => sql("select gen_random_uuid()");
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);

// A's Stack: a link on words in a subheading; a pick with its link; a pick with two older links; an older line with a
// typed address; then the owner's three cases (Dec 13): words in the heading linked; a link next to the heading (short,
// and one too long for the row); a link next to the subheading's text.
const lines = [
  { id: uuid(), text: "Run Club Meetup", note: "Registration – Monday 7:00 pm", link: null, format: "num", textLinks: [{ in: "note", at: 0, words: "Registration", url: "https://runclubnj.com/register" }] },
  { id: uuid(), text: "Hoboken Harriers", note: "Saturday long runs", link: "https://hobokenharriers.org", links: [{ url: "https://hobokenharriers.org" }], format: "num" },
  { id: uuid(), text: "Old two links", note: "From before", link: "https://old.example/menu", linkName: "Menu", links: [{ url: "https://old.example/menu", name: "Menu" }, { url: "https://maps.example/old", name: "Map" }], format: "num" },
  { text: "Visit https://www.legacy.example/menu today", link: null, format: "num" },
  { id: uuid(), text: "PR Run Club", link: null, format: "num", textLinks: [{ in: "text", at: 0, words: "PR Run Club", url: "https://prrunclub.com" }] },
  { id: uuid(), text: "PR Run Club", link: null, format: "num", textLinks: [{ in: "text", at: 11, url: "https://www.prrunclub.com/join" }] },
  { id: uuid(), text: "PR Run Club meets every Saturday at Pier", link: null, format: "num", textLinks: [{ in: "text", at: 40, url: "https://prrunclub.com/saturday", name: "Saturday long run sign-up" }] },
  { id: uuid(), text: "PR Run Club", note: "Join us next Monday, registration link is here", link: null, format: "num", textLinks: [{ in: "note", at: 46, url: "https://prrunclub.com/register" }] },
];
const title = `Run clubs ${RUN}`;
const sid = psql(
  `insert into public.stacks (author_id, title, sections, status, published_at, line_count, visibility, theme_emoji, theme_color, categories) values ('${uidA}', '${title}', '${JSON.stringify([{ label: null, lines }]).replace(/'/g, "''")}', 'published', now(), 8, 'public', '🍜', '#f6c45d', '{}') returning id`,
  false,
).split("\n")[0];
// Saving gives every line an id; a line from before picks only exists in older rows, so take its id away directly.
psql(`set session_replication_role = replica; update public.stacks set sections = jsonb_set(sections, '{0,lines,3}', (sections #> '{0,lines,3}') - 'id') where id = '${sid}'; set session_replication_role = origin;`, false);
const saved = sql(`select sections::text from public.stacks where id = '${sid}'`);

/** What the picks show: each pick's head and subheading, with their links (text, href, class) in order. */
const picksOf = (pg, root) =>
  pg.evaluate((root) => {
    // Colours as pixels: computed styles mix lab() and oklch(), so compare what is drawn.
    const px = (c) => {
      const cv = document.createElement("canvas").getContext("2d");
      cv.fillStyle = c;
      cv.fillRect(0, 0, 1, 1);
      return [...cv.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const near = (a, b) => px(a).every((v, i) => Math.abs(v - px(b)[i]) <= 3);
    const scope = document.querySelector(root);
    // The look's link blue (--link: #1a73e8 in white since the plain look; it was oklch(42% 0.17 255)).
    const probe = document.createElement("span");
    probe.style.color = "var(--link)";
    scope.appendChild(probe);
    const blue = getComputedStyle(probe).color;
    probe.remove();
    // The share image's picks column (the dense image, Dec 17) has its own pieces: body, head and note.
    const share = scope.hasAttribute("data-share-measure");
    const rows = [...scope.querySelectorAll(share ? "[data-piece^='pick-'] > [class*=__body]" : "[class*=pmLineBody], [class*=__mBody]")];
    return rows.map((r) => {
      const head = r.querySelector(share ? "[class*=__head]" : "[class*=pmHead], [class*=mHead]");
      const sub = r.querySelector(share ? "[class*=__note]" : "[class*=pmSub], [class*=mSub]");
      const linksIn = (el) =>
        el
          ? [...el.querySelectorAll(share ? "a, .word-link, .inline-link" : "a")].map((a) => {
              const cs = getComputedStyle(a);
              return {
                text: a.textContent.replace("↗", "").trim(),
                href: a.getAttribute("href"),
                kind: a.className,
                arrow: !!a.querySelector("[class*=arrow]") && a.textContent.trim().endsWith("↗"),
                blue: near(cs.color, blue),
                arrowBlue: !!a.querySelector("[class*=arrow]") && near(getComputedStyle(a.querySelector("[class*=arrow]")).color, blue),
                underline: cs.textDecorationLine.includes("underline") || cs.borderBottomStyle === "solid",
                // Where it sits: one piece (never broken across rows), inside its field, on the field's first row or below.
                whole: a.getClientRects().length === 1 && a.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1,
                row: Math.round((a.getBoundingClientRect().top - el.getBoundingClientRect().top) / parseFloat(getComputedStyle(el).lineHeight || "20")),
                newTab: a.target === "_blank" && a.rel === "noopener noreferrer nofollow ugc",
              };
            })
          : [];
      return {
        head: head?.textContent.replace(/\s+/g, " ").trim(),
        sub: sub?.textContent.replace(/\s+/g, " ").trim() ?? "",
        headLinks: linksIn(head),
        subLinks: linksIn(sub),
        // Anything linked outside the heading and subheading: a pill.
        pills: [...r.querySelectorAll("a")].filter((a) => !head?.contains(a) && !sub?.contains(a)).length,
      };
    });
  }, root);

// The Stack page.
await page.goto(APP + `/s/${sid}`);
await page.getByText("Run Club Meetup").waitFor({ timeout: 15000 });
await shot(page, "wl-stack-page");
const sp = await picksOf(page, "[class*=pmCard]");
const p1 = sp[0], p2 = sp[1], p3 = sp[2], p4 = sp[3];
check(
  "WL-2. On the Stack page a link on words shows in place: Registration as it is with a blue underline, no ↗ (new tab), then the rest of the subheading; nothing under the pick",
  p1.sub === "Registration – Monday 7:00 pm" && p1.subLinks.length === 1 && p1.subLinks[0].text === "Registration" && p1.subLinks[0].href === "https://runclubnj.com/register" &&
    p1.subLinks[0].kind === "word-link" && !p1.subLinks[0].blue && !p1.subLinks[0].arrow && p1.subLinks[0].underline && !p1.subLinks[0].arrow && p1.subLinks[0].newTab && p1.headLinks.length === 0 && p1.pills === 0,
  JSON.stringify(p1),
);
check(
  "WL-3. A pick's link sits in line at the end of its subheading on its site and path (blue, underlined, no ↗, new tab); its name is plain; no pills under any pick",
  p2.headLinks.length === 0 && p2.head === "Hoboken Harriers" && p2.sub === "Saturday long runs hobokenharriers.org" && p2.subLinks.length === 1 && p2.subLinks[0].href === "https://hobokenharriers.org" &&
    p2.subLinks[0].kind === "inline-link" && p2.subLinks[0].blue && !p2.subLinks[0].arrow && p2.subLinks[0].underline && p2.subLinks[0].newTab && sp.every((p) => p.pills === 0),
  JSON.stringify(p2),
);
check(
  "WL-4. Existing picks: two older links sit at the end of the subheading, Menu then Map; an older line's typed address shows in place on its domain; the database is unchanged",
  p3.headLinks.length === 0 && p3.sub === "From before Menu Map" && p3.subLinks.map((k) => k.href).join() === "https://old.example/menu,https://maps.example/old" &&
    p4.head === "Visit legacy.example/menu today" && p4.headLinks.length === 1 && p4.headLinks[0].href === "https://www.legacy.example/menu" && p4.headLinks[0].kind === "inline-link" &&
    sql(`select sections::text from public.stacks where id = '${sid}'`) === saved,
  JSON.stringify({ p3, p4 }),
);

const [p5, p6, p7, p8] = sp.slice(4);
check(
  "WL-6. The owner's cases (Dec 13): words linked in a heading look like a linked name (as they are, blue underline, no ↗); a link next to a heading shows its short address on the same row; one too long for the row goes to the next row whole; a link after the subheading's words sits next to them",
  p5.head === "PR Run Club" && p5.headLinks[0]?.kind === "word-link" && !p5.headLinks[0].blue && !p5.headLinks[0].arrow && p5.headLinks[0].href === "https://prrunclub.com" &&
    p6.head === "PR Run Club prrunclub.com/join" && p6.headLinks[0]?.kind === "inline-link" && p6.headLinks[0].blue && p6.headLinks[0].row === 0 && p6.headLinks[0].whole &&
    p7.headLinks[0]?.text === "Saturday long run sign-up" && p7.headLinks[0].row >= 1 && p7.headLinks[0].whole &&
    p8.sub === "Join us next Monday, registration link is here prrunclub.com/register" && p8.subLinks[0]?.kind === "inline-link" && p8.subLinks[0].whole,
  JSON.stringify({ p5, p6, p7, p8 }),
);

// The feed card: a link opens the site in a new tab, not the Stack.
await page.goto(APP + "/");
const fc = page.locator("article").filter({ has: page.getByText(title, { exact: true }) }).first();
await fc.waitFor({ timeout: 15000 });
const feed = await picksOf(page, `article:has(a[href="https://runclubnj.com/register"])`);
await ctx.route("https://runclubnj.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Run club</title>" }));
const popup = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await fc.locator("a.word-link").first().click();
const tab = await popup;
const opened = tab ? tab.url() : null;
await tab?.close().catch(() => {});
await page.waitForTimeout(500);
const stayed = new URL(page.url()).pathname === "/";
check(
  "WL-2b. On the feed card the link is in place too (no pills), and tapping it opens the site in a new tab, not the Stack",
  feed[0]?.subLinks[0]?.text === "Registration" && feed.every((p) => p.pills === 0) && /runclubnj\.com/.test(opened ?? "") && stayed,
  JSON.stringify({ first: feed[0], opened, url: page.url() }),
);

// The link page (signed out) and the share images.
const out = await (await browser.newContext(phone)).newPage();
await out.goto(APP + `/${handleA}/${sql(`select slug from public.stacks where id = '${sid}'`)}`);
await out.getByText("Run Club Meetup").waitFor({ timeout: 15000 });
const lp = await picksOf(out, "main article");
await shot(out, "wl-link-page");
await page.goto(APP + `/s/${sid}`);
await page.getByText("Run Club Meetup").waitFor({ timeout: 15000 });
await pageA.goto(APP + `/s/${sid}`);
await pageA.getByText("Run Club Meetup").waitFor({ timeout: 15000 });
await pageA.getByRole("button", { name: "Share", exact: true }).first().click();
await pageA.locator("[data-share-measure]").first().waitFor({ state: "attached", timeout: 10000 });
const img = await picksOf(pageA, "[data-share-measure]:has([data-piece])");
await pageA.keyboard.press("Escape");
check(
  "WL-2c. The link page and the share images show the links in place the same way (the words underlined, no ↗; the pick's link at the end of its subheading), with no pills",
  lp[0]?.subLinks[0]?.text === "Registration" && !lp[0].subLinks[0].arrow && lp[1]?.subLinks[0]?.href === "https://hobokenharriers.org" && lp.every((p) => p.pills === 0) &&
    // The image's painter draws the underline under each .word-link / .inline-link itself (ShareImages.ts), so the
    // measuring column carries the class, not a CSS underline.
    img[0]?.subLinks[0]?.text === "Registration" && img[0].subLinks[0].kind === "word-link" && !img[0].subLinks[0].arrow && img.every((p) => p.pills === 0),
  JSON.stringify({ lp: lp.slice(0, 2), img: img.slice(0, 1) }),
);

// Finalize's preview, from a draft with a link on words.
const did = uuid();
const draft = { v: 2, title: `Draft ${RUN}`, description: "", sections: [{ label: "", lines: [lines[0]] }] };
psql(`insert into public.drafts (id, owner_id, content, step) values ('${did}', '${uidA}', '${JSON.stringify(draft).replace(/'/g, "''")}', 'review')`, false);
await pageA.goto(APP + `/drafts/${did}`);
await pageA.locator("[data-preview-card]").waitFor({ timeout: 15000 });
const pv = await picksOf(pageA, "[data-preview-card]");
// Back in the editor: the Link icon is ink like the other tools (plain look), and editing the heading keeps the link on the
// subheading's words.
psql(`update public.drafts set step = 'build' where id = '${did}'`, false);
await pageA.goto(APP + `/drafts/${did}`);
await pageA.getByText("Run Club Meetup").first().click();
await pageA.locator("[role=toolbar][aria-label=Format]").waitFor({ timeout: 15000 });
await pageA.keyboard.press("End");
await pageA.keyboard.type(" 5K");
await pageA.waitForTimeout(2500);
const kept = JSON.parse(sql(`select content->'sections'->0->'lines'->0 from public.drafts where id = '${did}'`));
const icon = await pageA.locator("[role=toolbar][aria-label=Format] button[class*=toolLink] svg").evaluate(
  (el) => getComputedStyle(el).color === getComputedStyle(el.closest("[role=toolbar]").querySelector("button")).color,
);
check(
  "WL-2d. Finalize's preview shows the link in place; back in the editor the toolbar's Link icon is ink like the other tools (plain look) and editing the heading keeps the link",
  pv[0]?.subLinks[0]?.text === "Registration" && !pv[0].subLinks[0].arrow && icon && kept.text === "Run Club Meetup 5K" && kept.textLinks?.[0]?.words === "Registration" && kept.textLinks[0].url === "https://runclubnj.com/register",
  JSON.stringify({ pv: pv[0], icon, kept }),
);

// WL-7: positions count as JavaScript counts them (UTF-16; an emoji is 2), in the editor's draft, through publishing
// (the database's normalising) and after a reload: a link after "🎉 Go" stays after it, and links among several emoji
// stay where they were put.
const did7 = uuid();
const emojiLines = [
  { id: uuid(), text: "🎉 Go", link: null, format: "num", textLinks: [{ in: "text", at: 5, url: "https://prrunclub.com/go" }] },
  { id: uuid(), text: "Party night", note: "🎉🎉 Party 🥳 time", link: null, format: "num", textLinks: [{ in: "note", at: 10, url: "https://prrunclub.com/party" }, { in: "note", at: 14, words: "time", url: "https://prrunclub.com/time" }] },
];
psql(
  `insert into public.drafts (id, owner_id, content, step) values ('${did7}', '${uidA}', '${JSON.stringify({ v: 2, title: `Emoji ${RUN}`, description: "", sections: [{ label: "", lines: emojiLines }] }).replace(/'/g, "''")}', 'review')`,
  false,
);
await pageA.goto(APP + `/drafts/${did7}`);
await pageA.locator("[data-preview-card]").waitFor({ timeout: 15000 });
const pv7 = await picksOf(pageA, "[data-preview-card]");
const catTab = pageA.locator("[data-fz-tab=category]");
await catTab.waitFor({ timeout: 5000 }).catch(() => {});
if ((await catTab.count()) && (await catTab.innerText()).includes("None")) {
  await catTab.click();
  await pageA.locator("#fz-panel").getByRole("button", { name: "Food & Drink" }).click();
  await pageA.keyboard.press("Escape");
}
const city = pageA.getByLabel("City");
if ((await city.isVisible().catch(() => false)) && !(await city.inputValue())) await pageA.getByRole("radio", { name: "No" }).click();
await pageA.getByRole("button", { name: "Publish", exact: true }).click();
const live7 = await pageA.getByText("Your Stack is live").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
const pub7 = JSON.parse(sql(`select sections from public.stacks where id = '${did7}'`) || "[]").flatMap((x) => x.lines);
await pageA.goto(APP + `/s/${did7}`);
await pageA.getByText("Party night").waitFor({ timeout: 15000 });
const shown7 = await picksOf(pageA, "[class*=pmCard]");
await pageA.reload();
await pageA.getByText("Party night").waitFor({ timeout: 15000 });
const again7 = await picksOf(pageA, "[class*=pmCard]");
await shot(pageA, "wl-emoji");
const looks7 = (v) =>
  v[0]?.head === "🎉 Go prrunclub.com/go" && v[0].headLinks[0]?.href === "https://prrunclub.com/go" &&
  v[1]?.sub === "🎉🎉 Party prrunclub.com/party 🥳 time" && v[1].subLinks.map((k) => k.href).join() === "https://prrunclub.com/party,https://prrunclub.com/time" && v[1].subLinks[1].kind === "word-link";
check(
  "WL-7. Positions after emoji: a link after \"🎉 Go\" stays after it, and among several emoji (\"🎉🎉 Party 🥳 time\") a link after Party and a link on time stay put: in Finalize's preview, saved as published (at 5, 10 and 14), on the Stack page and after a reload",
  looks7(pv7) && live7 && JSON.stringify(pub7.map((l) => (l.textLinks ?? []).map((k) => k.at))) === "[[5],[10,14]]" && looks7(shown7) && looks7(again7),
  JSON.stringify({ preview: pv7.slice(0, 2).map((p) => [p.head, p.sub]), live7, saved: pub7.map((l) => l.textLinks), shown: shown7.map((p) => [p.head, p.sub]), again: again7.map((p) => [p.head, p.sub]) }),
);

// WL-5: links are the original blue: no link on these pages is pink.
const pinks = async (pg) =>
  pg.evaluate(() => {
    const cv = document.createElement("canvas").getContext("2d");
    const px = (c) => (cv.clearRect(0, 0, 1, 1), (cv.fillStyle = c), cv.fillRect(0, 0, 1, 1), [...cv.getImageData(0, 0, 1, 1).data.slice(0, 3)]);
    const pink = px("oklch(55% 0.22 350)");
    return [...document.querySelectorAll("a.word-link, a.inline-link, a.word-link *, a.inline-link *")].filter((el) => px(getComputedStyle(el).color).every((v, i) => Math.abs(v - pink[i]) <= 3)).length;
  });
const pinkCount = { page: await pinks(page), out: await pinks(out) };
check("WL-5. Links are the original blue: no link on the Stack page or the link page is pink", Object.values(pinkCount).every((n) => n === 0), JSON.stringify(pinkCount));
check("WL-0. No page errors", errors.length === 0, errors.join(" | "));

await browser.close();
cleanup();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
