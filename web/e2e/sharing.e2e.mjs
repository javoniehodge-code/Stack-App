// Sharing profiles and buckets (docs/sharing-spec.md): checks and pictures for the link pages (§ 4, 5), and from PR B
// on the share screens and images. Same test environment and cookie sign-in as plain-look-shots.e2e.mjs; it writes
// only the people it creates (share.<who>@stack.test) and their data, and removes them at the end (KEEP=1 keeps them,
// for looking at the pages by hand).
//
//   APP_URL API_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN SHOTS=<dir> [SCHEME=light|dark] \
//     node web/e2e/sharing.e2e.mjs
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"),
  API = env("API_URL"),
  DB = env("TEST_DB"),
  TOKEN = env("TEST_ENV_TOKEN");
const SECRET = env("JWT_SECRET"),
  SHOTS = env("SHOTS");
const LOOK = process.env.LOOK || "",
  SCHEME = process.env.SCHEME || "";
const psql = (q, readOnly) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB, "-c", q], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: readOnly ? "-c default_transaction_read_only=on" : "" },
  }).trim();
const sql = (q) => psql(q, true);
const write = (q) => psql(q, false);
for (const u of [APP, API]) if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) refuse(`${u} isn't local`);
verifyTestDatabase({ conn: DB, token: TOKEN, read: sql, refuse });
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got: ${String(got).slice(0, 300)})`}`);
  if (!ok) problems.push(name);
};

// ---- Seed ---------------------------------------------------------------------------------------------------------
const created = [];
const cleanup = () => {
  if (!created.length || process.env.KEEP) return;
  const ids = created.map((u) => `'${u}'`).join(",");
  write(`delete from public.stacks where author_id in (${ids}); delete from auth.users where id in (${ids})`);
};
const leftover = sql(`select coalesce(string_agg(quote_literal(id::text), ','), '') from auth.users where email ~ '^share\\.[a-z]+@stack\\.test$'`);
if (leftover) write(`delete from public.stacks where author_id in (${leftover}); delete from auth.users where id in (${leftover})`);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const person = (tag, name, bio = "") => {
  const id = crypto.randomUUID();
  created.push(id);
  write(`insert into auth.users (id, email) values ('${id}', 'share.${tag}@stack.test')`);
  write(
    `insert into public.profiles (id, handle, name, bio) values ('${id}', 'share${tag}', ${q(name)}, ${q(bio)})
     on conflict (id) do update set handle = excluded.handle, name = excluded.name, bio = excluded.bio`,
  );
  return id;
};
const ren = person("ren", "Renata Díaz", "Bars, tacos and museums. Three trips a year, one long list.");
const vis = person("vis", "Vic Ortega", "");
const handle = (id) => sql(`select handle from public.profiles where id = '${id}'`);
const pick = (text, note) => ({ id: crypto.randomUUID(), text, note, link: null, format: "num" });
const stack = (author, title, emoji, color, ago, picks, visibility = "public", category = null) =>
  write(
    `insert into public.stacks (author_id, title, sections, status, visibility, line_count, published_at, theme_emoji, theme_color${category ? ", categories" : ""})
     values ('${author}', ${q(title)}, ${q(JSON.stringify([{ label: null, lines: picks }]))}, 'published', '${visibility}', ${picks.length},
       now() - interval '${ago} minutes', ${q(emoji)}, ${q(color)}${category ? `, array[${q(category)}]` : ""})
     returning id`,
  ).split("\n")[0];
const BARS = stack(ren, "Mexico City Bars", "🍜", "#f6c45d", 300, [
  pick("Licorería Limantour", "No menu, just tell them what you like"),
  pick("Departamento", "Rooftop, arrive before 8pm"),
  pick("Baltra Bar", "Small, dark, perfect"),
  pick("Hanky Panky", "Hidden speakeasy"),
  pick("Bósforo", "Mezcal only"),
  pick("El Moro churros", ""),
  pick("Contramar", "Tuna tostadas, book lunch"),
]);
stack(ren, "Tacos worth the line", "🍜", "#ffb199", 60, [pick("El Califa", ""), pick("Los Cocuyos", "")]);
stack(ren, "CDMX in 4 days", "✈️", "#ff9ecb", 120, [pick("Zócalo", "")]);
stack(ren, "Small museums, big rooms", "🎨", "#a9c7ff", 180, [pick("Anahuacalli", "")]);
stack(ren, "Markets I go back to", "👗", "#dde07c", 240, [pick("La Merced", "")]);
stack(ren, "Secret list", "🎨", "#8fe0b8", 30, [pick("Nobody", "")], "private");
write(`insert into public.profile_pins (owner_id, stack_id, position) values ('${ren}', '${BARS}', 1)`);
write(`insert into public.follows (follower_id, followee_id) values ('${vis}', '${ren}')`);
const asRen = (s) => write(`begin; set local "request.jwt.claims" = '{"sub":"${ren}","role":"authenticated"}'; set local role authenticated; ${s}; commit;`);
asRen(`select public.create_bucket('Mexico City trip', '🍜', '#f6c45d')`);
const MX = sql(`select id from public.buckets where owner_id = '${ren}' and name = 'Mexico City trip'`);
const picks = JSON.parse(sql(`select json_agg(l->>'id') from public.stacks s, jsonb_array_elements(s.sections) x, jsonb_array_elements(x->'lines') l where s.id = '${BARS}'`));
asRen(`select public.add_bucket_picks('${MX}', ${q(JSON.stringify(picks.map((p) => ({ stack: BARS, pick: p }))))})`);
// Three done, on Dec 3, 4 and 5 (by date, so the page's dates are fixed).
picks.slice(1, 4).forEach((p, i) => write(`update public.bucket_items set done_at = '2026-12-0${3 + i}T15:00:00Z' where bucket_id = '${MX}' and pick_id = '${p}'`));
// A long bucket: 16 picks, half with notes, five done; its image takes more than one page.
const LONG = stack(
  ren,
  "Sixteen stops",
  "🎨",
  "#8fe0b8",
  400,
  Array.from({ length: 16 }, (_, i) => pick(`Stop number ${i + 1}`, i % 2 ? "A note to go with it" : "")),
);
asRen(`select public.create_bucket('Long list', '🎨', '#8fe0b8')`);
const LB = sql(`select id from public.buckets where owner_id = '${ren}' and name = 'Long list'`);
const longPicks = JSON.parse(sql(`select json_agg(l->>'id') from public.stacks s, jsonb_array_elements(s.sections) x, jsonb_array_elements(x->'lines') l where s.id = '${LONG}'`));
asRen(`select public.add_bucket_picks('${LB}', ${q(JSON.stringify(longPicks.map((p) => ({ stack: LONG, pick: p }))))})`);
write(`update public.bucket_items set done_at = '2026-12-01T12:00:00Z' where bucket_id = '${LB}' and pick_id in (${longPicks.slice(11).map(q).join(",")})`);
const renHandle = handle(ren);
const mxSlug = sql(`select slug from public.buckets where id = '${MX}'`);
const PROFILE = `/${renHandle}`,
  BUCKET = `/${renHandle}/lists/${mxSlug}`;
const LONG_URL = `/${renHandle}/lists/${sql(`select slug from public.buckets where id = '${LB}'`)}`;

// ---- Browser ------------------------------------------------------------------------------------------------------
const sign = (claims) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }),
    p = b(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`;
};
const sessionCookie = (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const email = `share.${uid.slice(0, 4)}@stack.test`;
  const access_token = sign({ sub: uid, role: "authenticated", aud: "authenticated", email, exp, iat: exp - 3600, session_id: crypto.randomUUID() });
  const user = { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {} };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "local", user };
  const ref = new URL(API).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: APP };
};
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 420, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const look = (path) => {
  const u = new URL(path, APP);
  if (LOOK) u.searchParams.set("look", LOOK);
  if (SCHEME) u.searchParams.set("scheme", SCHEME);
  return u.toString();
};
const errors = [];
const context = async (uid) => {
  const c = await browser.newContext(phone);
  if (uid) await c.addCookies([sessionCookie(uid)]);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
  return p;
};
const go = (p, path) => p.goto(look(path), { waitUntil: "networkidle" });
const tag = `${LOOK || "plain"}${SCHEME === "dark" ? "-dark" : ""}`;

try {
  // § 4: the profile link page, signed out.
  const out = await context(null);
  await go(out, PROFILE);
  check("signed out profile: Sign in at the top", await out.getByRole("button", { name: "Sign in" }).isVisible());
  check("signed out profile: Join free bar", (await out.locator("[data-join-bar]").innerText()).includes("Make your own Stacks"));
  check(
    "signed out profile: no tab bar",
    !(await out
      .locator("[data-tab-bar]")
      .isVisible()
      .catch(() => false)),
  );
  // Javonie, Dec 22: Back where the logo was, as on every profile.
  check(
    "signed out profile: Back, no Tundra logo",
    (await out.getByRole("button", { name: "Back" }).count()) === 1 && (await out.locator("header [aria-label=Tundra]").count()) === 0,
  );
  const titles = await out
    .locator("main")
    .getByText(/^(Mexico City Bars|Tacos worth the line|CDMX in 4 days|Small museums, big rooms|Markets I go back to|Secret list)$/)
    .allInnerTexts();
  check("signed out profile: public Stacks only, pinned first", titles[0] === "Mexico City Bars" && titles.length === 5 && !titles.includes("Secret list"), titles.join(", "));
  check("signed out profile: counts hidden while the owner hides them", (await out.getByText(/Followers?$/).count()) === 0);
  check("signed out profile: no Reposts or Buckets pills", (await out.getByRole("tab", { name: /Reposts|Buckets/ }).count()) + (await out.getByRole("button", { name: /^(Reposts|Buckets)$/ }).count()) === 0);
  const ogTitle = await out.locator('meta[property="og:title"]').getAttribute("content");
  check('profile Open Graph title is "{Name} on Tundra"', ogTitle === "Renata Díaz on Tundra", ogTitle);
  await out.screenshot({ path: `${SHOTS}/04-profile-link-${tag}.png` });
  await out.getByRole("button", { name: "Follow", exact: true }).filter({ visible: true }).first().click();
  check(
    "signed out profile: Follow asks to sign in",
    await out
      .getByText("Sign in to follow people")
      .isVisible()
      .catch(() => false),
  );
  await out.keyboard.press("Escape");
  write(`update public.profiles set show_follow_counts = true where id = '${ren}'`);
  await go(out, PROFILE);
  check(
    "signed out profile: counts shown once the owner shows them",
    (await out
      .getByText(/Followers?$/)
      .filter({ visible: true })
      .count()) > 0,
  );
  write(`update public.profiles set show_follow_counts = false where id = '${ren}'`);

  // A Stack's link page follows the profile's (Javonie, Dec 16): logo and Sign in, the Join free bar, no "Save these
  // picks" and no Back.
  await go(out, `/${renHandle}/${sql(`select slug from public.stacks where id = '${BARS}'`)}`);
  check(
    "signed out Stack: Sign in and the Join free bar like the profile",
    (await out.getByRole("button", { name: "Sign in" }).isVisible()) && (await out.locator("[data-join-bar]").innerText()).includes("Make your own Stacks"),
  );
  check("signed out Stack: no Save these picks, no Back", (await out.getByText(/Save these picks/).count()) === 0 && (await out.getByRole("button", { name: "Back" }).count()) === 0);
  await out.screenshot({ path: `${SHOTS}/stack-link-${tag}.png` });
  const joinBg = async () => out.locator("[data-join-bar] button").evaluate((el) => getComputedStyle(el).backgroundImage + getComputedStyle(el).backgroundColor);
  const stackJoin = await joinBg();

  // § 5: the bucket link page, signed out.
  await go(out, BUCKET);
  check("signed out bucket: Sign in and Join free", (await out.getByRole("button", { name: "Sign in" }).isVisible()) && (await out.locator("[data-join-bar]").innerText()).includes("Make your own list"));
  check(
    "signed out bucket: no tab bar",
    !(await out
      .locator("[data-tab-bar]")
      .isVisible()
      .catch(() => false)),
  );
  const body = await out.locator("main").innerText();
  check("signed out bucket: name, count and progress", /Mexico City trip/.test(body) && /7 items/.test(body) && /3 of 7 done/.test(body), body.slice(0, 200));
  check("signed out bucket: To do · 4 then Done · 3", /To do · 4[\s\S]*Done · 3/i.test(body), body);
  check("signed out bucket: done dates", /Dec 3[\s\S]*Dec 4[\s\S]*Dec 5/.test(body) || /Dec 5[\s\S]*Dec 4[\s\S]*Dec 3/.test(body), body);
  const struck = await out.locator("main *").evaluateAll((els) => els.filter((e) => getComputedStyle(e).textDecorationLine.includes("line-through")).length);
  check("signed out bucket: nothing struck through", struck === 0, struck);
  const bucketOg = await out.locator('meta[property="og:title"]').getAttribute("content");
  check("bucket Open Graph title", bucketOg === "Mexico City trip · Renata Díaz's list", bucketOg);
  await out.screenshot({ path: `${SHOTS}/08-bucket-link-${tag}.png` });
  check("the Join free button looks the same on Stack and bucket link pages", (await joinBg()) === stackJoin, stackJoin);
  await out.screenshot({ path: `${SHOTS}/08-bucket-link-${tag}-full.png`, fullPage: true });
  await out.locator("[data-bucket-item]").first().click();
  check(
    "signed out bucket: an item opens its sheet with the From card",
    await out
      .locator("[data-bucket-item-sheet]")
      .getByText("From")
      .first()
      .isVisible()
      .catch(() => false),
  );
  check(
    "signed out bucket: the sheet has no owner actions",
    (await out
      .locator("[data-bucket-item-sheet]")
      .getByRole("button", { name: /Mark done|Delete|Move/ })
      .count()) === 0,
  );
  await out.keyboard.press("Escape");
  await out.getByRole("button", { name: "Follow", exact: true }).click();
  check(
    "signed out bucket: Follow asks to sign in",
    await out
      .getByText("Sign in to follow people")
      .isVisible()
      .catch(() => false),
  );
  await out.keyboard.press("Escape");
  await go(out, `/${renHandle}/lists/no-such-bucket`);
  check("signed out: an unknown bucket says Not available", (await out.locator("main").innerText()).includes("Not available"));
  await go(out, `/${renHandle}/lists/unsorted`);
  check("signed out: Unsorted says Not available", (await out.locator("main").innerText()).includes("Not available"));
  await out.context().close();

  // ?preview=link, signed in as the owner: the link pages, not their own screens.
  const own = await context(ren);
  await go(own, `${PROFILE}?preview=link`);
  check("owner ?preview=link profile: the link page (no redirect to /profile)", new URL(own.url()).pathname === PROFILE && (await own.locator('[data-link-page="preview"]').count()) === 1, own.url());
  check("owner preview: only public Stacks", (await own.getByText("Secret list").count()) === 0);
  await go(own, `${BUCKET}?preview=link`);
  check("owner ?preview=link bucket: the link page", (await own.locator('[data-link-page="preview"]').count()) === 1);
  await go(own, BUCKET);
  const ownStruck = await own.locator("[data-bucket-item]").evaluateAll((els) => els.filter((e) => [...e.querySelectorAll("*")].some((x) => getComputedStyle(x).textDecorationLine.includes("line-through"))).length);
  check("owner's own bucket keeps the strikethrough on done items", ownStruck === 3, ownStruck);
  await go(own, PROFILE);
  check("owner at their address (no preview) goes to /profile", new URL(own.url()).pathname === "/profile", own.url());
  await own.context().close();

  // A signed-in visitor: the app's own pages; done items in full, with dates.
  const v = await context(vis);
  await go(v, PROFILE);
  check("signed-in visitor profile: the app's page (Back, no Join free)", (await v.getByRole("button", { name: "Back" }).count()) > 0 && (await v.locator("[data-join-bar]").count()) === 0);
  await go(v, BUCKET);
  const vStruck = await v.locator("[data-bucket-item]").evaluateAll((els) => els.filter((e) => [...e.querySelectorAll("*")].some((x) => getComputedStyle(x).textDecorationLine.includes("line-through"))).length);
  check("signed-in visitor bucket: done items not struck through", vStruck === 0, vStruck);
  check("signed-in visitor bucket: done dates", /Done Dec 3/.test(await v.locator("main").innerText()));
  await v.context().close();

  // Follow from a link page, signed out, through Continue with Google: on return the page is the app's own screen
  // (BucketScreen / the visitor profile), and the follow still completes. Google and Auth's callback are played here:
  // the authorize request is answered with the callback's redirect (?signin=google) after giving the context Vic's
  // session cookie, as the real callback would.
  for (const [what, path] of [
    ["bucket", BUCKET],
    ["profile", PROFILE],
  ]) {
    write(`delete from public.follows where follower_id = '${vis}' and followee_id = '${ren}'`);
    const c = await browser.newContext(phone);
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
    await c.route(`${API}/auth/v1/authorize**`, async (route) => {
      const to = new URL(route.request().url()).searchParams.get("redirect_to");
      const back = new URL(new URL(to).searchParams.get("next"), APP);
      back.searchParams.set("signin", "google");
      await c.addCookies([sessionCookie(vis)]);
      await route.fulfill({ status: 302, headers: { location: back.href } });
    });
    await go(p, path);
    await p
      .locator("[data-link-page]")
      .getByRole("button", { name: /^Follow/ })
      .first()
      .click();
    await p.getByRole("button", { name: /Continue with Google/ }).click();
    await p.waitForURL((u) => !u.searchParams.has("signin") && u.pathname === path, { timeout: 15000 });
    await p.waitForLoadState("networkidle");
    let followed = "";
    for (let i = 0; i < 20 && followed !== "1"; i++) {
      await p.waitForTimeout(250);
      followed = sql(`select count(*) from public.follows where follower_id = '${vis}' and followee_id = '${ren}'`);
    }
    const linkPage = await p.locator("[data-link-page]").count();
    check(`Google sign-in from the ${what} link page's Follow: back on the app's page, followed`, followed === "1" && linkPage === 0, `follows=${followed} linkPage=${linkPage}`);
    await c.close();
  }
  // The same with the email code: the page stays put, so the follow runs from memory, then the page turns into the
  // app's own screen. Stack's code routes are played here (no mail server): any code signs in as Vic.
  for (const [what, path] of [
    ["bucket", BUCKET],
    ["profile", PROFILE],
  ]) {
    write(`delete from public.follows where follower_id = '${vis}' and followee_id = '${ren}'`);
    const c = await browser.newContext(phone);
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]));
    await c.route(`${APP}/auth/email-code/send`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await c.route(`${APP}/auth/email-code/verify`, async (route) => {
      const cookie = JSON.parse(Buffer.from(sessionCookie(vis).value.slice(7), "base64url").toString());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ access_token: cookie.access_token, refresh_token: "local" }) });
    });
    await go(p, path);
    await p
      .locator("[data-link-page]")
      .getByRole("button", { name: /^Follow/ })
      .first()
      .click();
    await p.getByRole("button", { name: /with email/i }).click();
    await p.getByRole("textbox", { name: "Email address" }).fill("vic@stack.test");
    await p.getByRole("button", { name: "Send code" }).click();
    await p.getByRole("textbox", { name: "6-digit code" }).fill("123456");
    let followed = "";
    for (let i = 0; i < 40 && followed !== "1"; i++) {
      await p.waitForTimeout(250);
      followed = sql(`select count(*) from public.follows where follower_id = '${vis}' and followee_id = '${ren}'`);
    }
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(800);
    const linkPage = await p.locator("[data-link-page]").count();
    check(`email code sign-in from the ${what} link page's Follow: followed, then the app's page`, followed === "1" && linkPage === 0, `follows=${followed} linkPage=${linkPage}`);
    await c.close();
  }
  write(`delete from public.follows where follower_id = '${vis}' and followee_id = '${ren}'`);

  // Step 20: plain for everyone with no address flags, following the phone until Settings → Appearance picks.
  if (!LOOK) {
    for (const cs of ["light", "dark"]) {
      const c = await browser.newContext({ ...phone, colorScheme: cs });
      await c.addInitScript(() => {
        try {
          if (!sessionStorage.getItem("seeded")) (localStorage.setItem("stack-look", "party"), sessionStorage.setItem("seeded", "1"));
        } catch {}
      });
      const p = await c.newPage();
      await p.goto(APP + PROFILE, { waitUntil: "networkidle" });
      const d = await p.evaluate(() => ({ look: document.documentElement.dataset.look, scheme: document.documentElement.dataset.scheme }));
      check(`no flags, phone ${cs}, old party choice stored: plain ${cs}`, d.look === "plain" && d.scheme === cs, JSON.stringify(d));
      await c.close();
    }
    // Step 21: the party look is gone; an old ?look=party address shows plain.
    {
      const c = await browser.newContext({ ...phone, colorScheme: "light" });
      const p = await c.newPage();
      await p.goto(APP + PROFILE + "?look=party", { waitUntil: "networkidle" });
      const d = await p.evaluate(() => document.documentElement.dataset.look);
      check("?look=party shows plain", d === "plain", d);
      await c.close();
    }
    const c = await browser.newContext({ ...phone, colorScheme: "light" });
    await c.addCookies([sessionCookie(vis)]);
    const p = await c.newPage();
    await p.goto(APP + "/settings", { waitUntil: "networkidle" });
    const sys = p.getByRole("radio", { name: "System" });
    check("Settings → Appearance: System picked by default", (await sys.getAttribute("aria-checked")) === "true");
    await p.getByRole("radio", { name: "Dark" }).click();
    await p.reload({ waitUntil: "networkidle" });
    const after = await p.evaluate(() => document.documentElement.dataset.scheme);
    check("Settings → Appearance: Dark sticks after a reload", after === "dark" && (await p.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")) === "true", after);
    await p.screenshot({ path: `${SHOTS}/settings-appearance-dark.png` });
    await p.getByRole("radio", { name: "System" }).click();
    check("Settings → Appearance: System goes back to the phone's light", (await p.evaluate(() => document.documentElement.dataset.scheme)) === "light");
    await c.close();
  }
  // PR B (§ 1, 2): Share profile.
  const sp = await context(ren);
  await sp.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await go(sp, "/profile");
  // Plain has a Share button at the top; party's Share profile is in the ⋯ menu.
  const openShare = async () => {
    const direct = sp.getByRole("button", { name: "Share profile" }).filter({ visible: true });
    if (await direct.count()) return direct.first().click();
    await sp.getByRole("button", { name: "Profile menu" }).click();
    await sp.getByText("Share profile", { exact: true }).filter({ visible: true }).first().click();
  };
  await openShare();
  const sheet = sp.locator("[data-link-share]");
  await sheet.waitFor();
  check(
    "Share profile: named for screen readers, no tabs or top row (Dec 22)",
    (await sp.getByRole("dialog", { name: "Share profile" }).count()) === 1 && (await sheet.getByRole("tab").count()) === 0,
  );
  const img = sheet.locator("[data-share-image]");
  await img.waitFor();
  const label = await img.getAttribute("aria-label");
  // Profile share pack: no counts box when the profile hides its counts, like the page; up to six public Stacks.
  check("profile image: no counts when the profile hides them", label.includes(`@${renHandle}`) && !/Followers/.test(label), label);
  check(
    "profile image: the public Stacks in profile order (six fit, so no + N more)",
    /Mexico City Bars( \(pinned\))?, Tacos worth the line( \(pinned\))?, CDMX in 4 days( \(pinned\))?, Small museums, big rooms( \(pinned\))?, /.test(label) && !label.includes("more") && !label.includes("Secret"),
    label,
  );
  await sp.screenshot({ path: `${SHOTS}/02-profile-share-image-${tag}.png` });
  const [dl] = await Promise.all([sp.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  const file = await dl.path();
  const png = readFileSync(file);
  const dims = `${png.subarray(1, 4).toString()} ${png.readUInt32BE(16)} ${png.readUInt32BE(20)}`;
  check("Save image downloads a 1080 × 1920 PNG", dims === "PNG 1080 1920", dims);
  writeFileSync(`${SHOTS}/01-profile-share-image-${tag}.png`, png);
  await openShare();
  check("Share profile: Share, Save image and Copy link; no link page preview", JSON.stringify((await sheet.getByRole("button").allInnerTexts()).map((t) => t.trim()).filter((t) => t && t !== "Close")) === '["Share","Save image","Copy link"]' && (await sheet.locator("iframe").count()) === 0);
  await sheet.getByRole("button", { name: "Copy link" }).click();
  check("Copy link shows ✓ Link copied", await sheet.getByRole("status").filter({ hasText: "Link copied" }).waitFor({ timeout: 3000 }).then(() => true).catch(() => false));
  await sp.screenshot({ path: `${SHOTS}/03-profile-share-link-copied-${tag}.png` });
  const copied = await sp.evaluate(() => navigator.clipboard.readText());
  check("Copy link copies the profile address", copied === `${APP}${PROFILE}`, copied);
  await sp.context().close();
  const sv = await context(vis);
  await go(sv, PROFILE);
  const svDirect = sv.getByRole("button", { name: "Share profile" }).filter({ visible: true });
  if (await svDirect.count()) await svDirect.first().click();
  else {
    await sv.getByRole("button", { name: "More options" }).click();
    await sv.getByText("Share profile", { exact: true }).filter({ visible: true }).first().click();
  }
  await sv.locator("[data-link-share]").waitFor();
  check("a visitor's Share profile has no Block (it's in the ⋯ menu, Dec 17)", !(await sv.locator("[data-link-share]").getByRole("button", { name: "Block" }).count()));
  await sv.context().close();
  // The link preview's image (§ 4).
  const og = await fetch(new URL(`${PROFILE}/opengraph-image`, APP));
  const ogBuf = Buffer.from(await og.arrayBuffer());
  check("profile Open Graph image is a 1080 × 1920 PNG", og.ok && ogBuf.readUInt32BE(16) === 1080 && ogBuf.readUInt32BE(20) === 1920, `${og.status} ${og.headers.get("content-type")}`);
  writeFileSync(`${SHOTS}/og-profile.png`, ogBuf);

  // PR C (§ 1, 3): Share bucket.
  const sb = await context(ren);
  await sb.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await go(sb, BUCKET);
  // From the ⋯ menu (party opens it from the who-can-see pill).
  const fromMenu = async () => {
    await sb
      .getByRole("button", { name: /List menu$/ })
      .filter({ visible: true })
      .first()
      .click();
    await sb.getByRole("button", { name: "Share", exact: true }).filter({ visible: true }).last().click();
  };
  await fromMenu();
  const bs = sb.locator("[data-link-share]");
  await bs.waitFor();
  check(
    "Share bucket from the ⋯ menu: named for screen readers, no tabs",
    (await sb.getByRole("dialog", { name: "Share list" }).count()) === 1 && (await bs.getByRole("tab").count()) === 0,
  );
  const bl = await bs.locator("[data-share-image]").first().getAttribute("aria-label");
  check("bucket image: whose, name, ring", bl.includes("Renata's list, Mexico City trip, 3/7 done, page 1 / 1"), bl);
  check("bucket image: To do, then Done pills with dates", /to do: Licorería Limantour.*to do: Contramar, done: Departamento \(Dec 3\), done: Baltra Bar \(Dec 4\), done: Hanky Panky \(Dec 5\)$/.test(bl), bl);
  await sb.screenshot({ path: `${SHOTS}/06-bucket-share-image-${tag}.png` });
  const [bd] = await Promise.all([sb.waitForEvent("download"), bs.getByRole("button", { name: "Save image" }).click()]);
  const bpng = readFileSync(await bd.path());
  check("bucket Save image: a 1080 × 1920 PNG", bpng.readUInt32BE(16) === 1080 && bpng.readUInt32BE(20) === 1920);
  writeFileSync(`${SHOTS}/05-bucket-share-image-${tag}.png`, bpng);
  await fromMenu();
  check("bucket: no link page preview and no private message (buckets open by link)", (await bs.locator("iframe").count()) === 0 && (await bs.getByText(/is private/).count()) === 0);
  await bs.getByRole("button", { name: "Copy link" }).click();
  await sb.waitForTimeout(400);
  await sb.screenshot({ path: `${SHOTS}/07-bucket-share-link-copied-${tag}.png` });
  check("bucket Copy copies its address", (await sb.evaluate(() => navigator.clipboard.readText())) === `${APP}${BUCKET}`);
  await sb.keyboard.press("Escape");
  // The long bucket splits into pages.
  await go(sb, LONG_URL);
  await fromMenu();
  const pages = sb.locator("[data-link-share] [data-share-image]");
  await pages.first().waitFor();
  const labels = await pages.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  check(
    "a long bucket splits into pages, To do first, header on each",
    labels.length >= 2 && labels.every((l, i) => l.includes(`Long list, 5/16 done, page ${i + 1} / ${labels.length}`)) && labels[labels.length - 1].includes("done: Stop number 16"),
    labels.join(" | "),
  );
  await sb.screenshot({ path: `${SHOTS}/06-bucket-share-pages-${tag}.png` });
  const downloads = [];
  sb.on("download", (d) => downloads.push(d));
  await sb
    .locator("[data-link-share]")
    .getByRole("button", { name: labels.length > 1 ? "Save images" : "Save image" })
    .click();
  await sb.waitForTimeout(1500);
  check("a long bucket saves every page", downloads.length === labels.length, downloads.length);
  for (const [i, d] of downloads.entries()) writeFileSync(`${SHOTS}/05-bucket-long-${i + 1}-${tag}.png`, readFileSync(await d.path()));
  await sb.context().close();
  // A visitor shares from the bucket's top.
  const vb = await context(vis);
  await go(vb, BUCKET);
  await vb.getByRole("button", { name: "Share" }).filter({ visible: true }).first().click();
  check("a visitor's Share opens Share bucket", await vb.getByRole("dialog", { name: "Share list" }).waitFor({ timeout: 5000 }).then(() => true).catch(() => false));
  await vb.context().close();
  const bog = await fetch(new URL(`${BUCKET}/opengraph-image`, APP));
  const bogBuf = Buffer.from(await bog.arrayBuffer());
  check("bucket Open Graph image is a 1080 × 1920 PNG", bog.ok && bogBuf.readUInt32BE(16) === 1080 && bogBuf.readUInt32BE(20) === 1920, `${bog.status}`);
  writeFileSync(`${SHOTS}/og-bucket.png`, bogBuf);
} catch (e) {
  problems.push(`stopped: ${String(e.message).split("\n")[0]}`);
  console.error(e);
}
await browser.close();
cleanup();
if (errors.length) problems.push(...errors.map((e) => `page error: ${e}`));
if (problems.length) {
  console.log(`\nFAILED: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nOK: every sharing check passed");
