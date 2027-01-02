// Saving picks to a list shows at once (Jan 1 2027, thread "Fix lag when saving items"): ticks and bookmarks change on
// tap, the server is told after in tap order, a failed save goes back on screen without needing a read, and a removal
// waits for the save before it. No database: this test runs its own stand-in for Supabase, which holds one Stack, two
// lists and your saved copies in memory and answers every write after DELAY ms. Start the app pointed at it:
//
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=anon npx next dev -p 3000
//   APP_URL=http://localhost:3000 [FAKE_PORT=54321] [DELAY=1500] [SHOTS=<dir>] node web/e2e/stack-save-instant.e2e.mjs
//
// SI-1 Select → Save: bookmarks show well before the server answers.
// SI-2 Offline: the save and the read after it both fail; the bookmark goes back and a note says so.
// SI-3 A failed save goes back while a save tapped after it (which works) stays.
// SI-4 Save, then remove it in select mode, then leave the Stack before the save answers: nothing is left saved.
// SI-5 Select → creator's profile → Back → Back: the last Back leaves the Stack (no dead step from select mode).
// SI-6 The top Back while selecting leaves the Stack in one tap.
//
// Exits 1 on any failed check or page error, 2 when the target is refused.
import http from "node:http";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const APP = process.env.APP_URL || refuse("set APP_URL");
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) refuse(`${APP} isn't local`);
const PORT = +(process.env.FAKE_PORT || 54321);
const DELAY = +(process.env.DELAY || 1500);
let delay = DELAY; // SI-4 waits longer, so there's time to remove and leave while the save is on its way
const SHOTS = process.env.SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ---- The stand-in for Supabase ----
const U = "11111111-1111-4111-8111-111111111111";
const pickId = (i) => `4444444${i}-4444-4444-8444-444444444444`;
const picks = ["A", "B", "C"].map((x, i) => ({ id: pickId(i), text: `Pick ${x}`, link: null, format: "num" }));
const stack = {
  id: "33333333-3333-4333-8333-333333333333",
  title: "Test Tacos",
  description: "",
  sections: [{ label: null, lines: picks }],
  style: "numbered",
  status: "published",
  forked_from_id: null,
  hidden_at: null,
  line_count: 3,
  likes_count: 0,
  saves_count: 0,
  forks_count: 0,
  comments_count: 0,
  reposts_count: 0,
  visibility: "public",
  location: "",
  theme_emoji: "🌮",
  theme_color: "#FFB4A2",
  is_place: false,
  categories: [],
  bold_heads: true,
  slug: "tacos",
  created_at: "2026-12-01T00:00:00Z",
  published_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  author: { id: "22222222-2222-4222-8222-222222222222", handle: "maya", name: "Maya", photo: null, allow_remix: true },
  comments: [],
};
const ITALY = "b1000000-0000-4000-8000-000000000001";
const WEEKEND = "b2000000-0000-4000-8000-000000000002";
const buckets = [
  { id: ITALY, name: "Italy summer", emoji: "🍝", color: "#F4C95D" },
  { id: WEEKEND, name: "Weekend", emoji: "🎉", color: "#9AD1D4" },
];
let items = [];
let made = 0;
const failPicks = new Set(); // add_bucket_picks fails for these (after DELAY)
const removed = []; // ids remove_bucket_items was asked for
const send = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-range": "0-0/*" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const later = (f) => setTimeout(f, delay);
const server = http
  .createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      const p = new URL(req.url, "http://x").pathname;
      if (req.method === "OPTIONS") return send(res, 200);
      const single = (req.headers.accept || "").includes("vnd.pgrst.object");
      if (p === "/auth/v1/user") return send(res, 200, { id: U, aud: "authenticated", role: "authenticated", email: "t@stack.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" });
      if (p === "/rest/v1/stacks") return send(res, 200, single ? stack : [stack]);
      if (p === "/rest/v1/profiles") return send(res, 200, single ? { id: U, handle: "tester", name: "Tester", bio: "", photo: null, socials: {}, featured_link_label: null, featured_link_url: null } : [{ id: U, handle: "tester", name: "Tester", photo: null }]);
      if (p === "/rest/v1/buckets") return send(res, 200, buckets);
      if (p === "/rest/v1/bucket_items") return send(res, 200, items.slice().reverse());
      if (p === "/rest/v1/rpc/add_bucket_picks") {
        const a = JSON.parse(b);
        return later(() => {
          if (a.p_picks.some((x) => failPicks.has(x.pick))) return send(res, 500, { code: "XX000", message: "boom" });
          const ids = [];
          const back = [];
          for (const x of a.p_picks) {
            if (items.some((i) => i.pick_id === x.pick && i.bucket_id === a.p_bucket)) continue;
            const o = items.find((i) => i.pick_id === x.pick);
            if (o) {
              back.push({ id: o.id, from: o.bucket_id, done: false, done_at: null, position: 1 });
              o.bucket_id = a.p_bucket;
              continue;
            }
            const id = `99999999-9999-4999-8999-${String(++made).padStart(12, "0")}`;
            items.push({ id, pick_id: x.pick, bucket_id: a.p_bucket, created_at: new Date().toISOString() });
            ids.push(id);
          }
          send(res, 200, { ids, back, moved: back.length });
        });
      }
      if (p === "/rest/v1/rpc/remove_bucket_items") {
        const a = JSON.parse(b);
        removed.push(...a.p_items);
        return later(() => {
          items = items.filter((i) => !a.p_items.includes(i.id));
          send(res, 200, a.p_items.length);
        });
      }
      if (p === "/rest/v1/rpc/undo_bucket_save") {
        const a = JSON.parse(b);
        return later(() => {
          items = items.filter((i) => !a.p_made.includes(i.id));
          for (const k of a.p_back) {
            const o = items.find((i) => i.id === k.id);
            if (o) o.bucket_id = k.from;
          }
          send(res, 200, null);
        });
      }
      if (p.startsWith("/rest/v1/rpc/")) return send(res, 200, p.endsWith("bucket_tiles") ? [] : null);
      return send(res, 200, single ? null : []);
    });
  })
  .listen(PORT);

// ---- Checks ----
const problems = [];
const check = (name, ok, got = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${got !== "" ? ` (${got})` : ""}`);
  if (!ok) problems.push(name);
};
const saved = (pick) => items.filter((i) => i.pick_id === pickId(pick)).map((i) => (i.bucket_id === ITALY ? "Italy" : "Weekend"));
const reset = () => {
  delay = DELAY;
  items = [];
  failPicks.clear();
  removed.length = 0;
};

const { chromium } = createRequire(import.meta.url)("playwright");
const b64 = (s) => Buffer.from(s).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = [b64(JSON.stringify({ alg: "HS256", typ: "JWT" })), b64(JSON.stringify({ sub: U, role: "authenticated", aud: "authenticated", exp })), "sig"].join(".");
const session = { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: U, aud: "authenticated", role: "authenticated", email: "t@stack.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" } };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await ctx.addCookies([{ name: `sb-${new URL(`http://localhost:${PORT}`).hostname.split(".")[0]}-auth-token`, value: "base64-" + b64(JSON.stringify(session)), domain: new URL(APP).hostname, path: "/" }]);
const page = await ctx.newPage();
page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
const mark = (pick) => page.getByRole("button", { name: `Pick ${pick}: in your lists` });
const open = async () => {
  await page.goto(`${APP}/maya/tacos`);
  await page.getByText("Pick C").waitFor();
  await page.waitForTimeout(800); // your lists read
};
/** Select → tick these → Save to list (the bar) → a list → Save to list (the sheet). */
const selectSave = async (names, list) => {
  await page.getByRole("button", { name: "Select" }).click();
  for (const n of names) await page.getByText(`Pick ${n}`).click();
  await page.locator("[data-stack-page]").getByRole("button", { name: "Save to list" }).click();
  await page.getByRole("checkbox", { name: new RegExp(list) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save to list" }).click();
};
const shot = (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

try {
  // SI-1
  reset();
  await open();
  let t = Date.now();
  await selectSave(["A", "B"], "Italy summer");
  await mark("A").waitFor({ timeout: DELAY });
  const ms = Date.now() - t;
  check("SI-1 bookmark shows before the server answers", ms < DELAY, `${ms} ms, server waits ${DELAY} ms`);
  check("SI-1 sheet closed at once", (await page.getByRole("dialog").count()) === 0);
  await page.waitForTimeout(DELAY + 1500);
  check("SI-1 server has both in Italy", saved(0).join() === "Italy" && saved(1).join() === "Italy", JSON.stringify(items.map((i) => i.pick_id.slice(7, 8))));
  await shot("si-1-saved");

  // SI-2: offline. The save and every read after it fail.
  reset();
  await open();
  // Offline requests fail after a moment (a phone on a dead connection), not at once.
  await page.route(`**/localhost:${PORT}/**`, (r) => setTimeout(() => r.abort("internetdisconnected").catch(() => {}), 800));
  await selectSave(["A"], "Italy summer");
  check("SI-2 bookmark shows at once offline", await mark("A").waitFor({ timeout: 700 }).then(() => true, () => false));
  await page.waitForTimeout(2500);
  check("SI-2 bookmark goes back after the save fails", (await mark("A").count()) === 0);
  check("SI-2 note says it didn't save", (await page.getByText("Couldn't save it. Try again.").count()) === 1);
  await shot("si-2-offline");
  await page.unroute(`**/localhost:${PORT}/**`);

  // SI-3: A's save fails (and so does the read after it); B, tapped right after, works and stays.
  reset();
  await open();
  failPicks.add(pickId(0));
  await page.route(/\/rest\/v1\/(bucket_items|buckets|rpc\/bucket_tiles)/, (r) => r.abort("internetdisconnected"));
  await selectSave(["A"], "Italy summer");
  await page.waitForTimeout(300);
  await selectSave(["B"], "Weekend");
  check("SI-3 both show at once", (await mark("A").isVisible()) && (await mark("B").isVisible()));
  await page.waitForTimeout(2 * DELAY + 1000);
  check("SI-3 failed A goes back", (await mark("A").count()) === 0);
  check("SI-3 B stays", (await mark("B").count()) === 1);
  check("SI-3 server: only B, in Weekend", saved(0).length === 0 && saved(1).join() === "Weekend", JSON.stringify(items));
  await page.unroute(/\/rest\/v1\/(bucket_items|buckets|rpc\/bucket_tiles)/);

  // SI-4: save, remove it in select mode, leave the Stack (inside the app) before the save answers.
  reset();
  delay = 4 * DELAY;
  await open();
  t = Date.now();
  await selectSave(["C"], "Italy summer");
  await mark("C").waitFor();
  await page.waitForTimeout(400); // the toast's sheet closing
  await page.getByRole("button", { name: "Select" }).click();
  await page.getByRole("checkbox", { name: /Pick C: saved/ }).click();
  await page.getByRole("button", { name: "Remove 1" }).click();
  await page.getByRole("link", { name: "Maya" }).first().click();
  await page.waitForURL((u) => !u.pathname.endsWith("/tacos"));
  check("SI-4 left before the save answered", Date.now() - t < delay, `${Date.now() - t} ms, save answers after ${delay} ms`);
  await page.waitForTimeout(2 * delay + 1000);
  check("SI-4 server has nothing saved for C", saved(2).length === 0, JSON.stringify(items));
  check("SI-4 removal named the copy the save made", removed.length === 1 && removed[0].startsWith("99999999-"), JSON.stringify(removed));
  await open();
  check("SI-4 back on the Stack, C isn't saved", (await mark("C").count()) === 0);

  // SI-5 (PR 316 review): the creator's link while selecting ends select mode and its history entry first, so
  // Select → creator → Back → Back leaves the Stack for the page before it (no dead Back step).
  reset();
  await page.goto(`${APP}/explore`);
  await open();
  await page.getByRole("button", { name: "Select" }).click();
  await page.getByText("0 selected").waitFor();
  await page.getByRole("link", { name: "Maya" }).first().click();
  await page.waitForURL((u) => u.pathname === "/maya");
  await page.goBack();
  await page.waitForURL((u) => u.pathname.endsWith("/tacos"));
  await page.getByText("Pick C").waitFor();
  check("SI-5 Back from the creator: the Stack, not selecting", (await page.getByText("0 selected").count()) === 0 && (await page.getByRole("button", { name: "Select" }).count()) === 1);
  await page.goBack();
  await page.waitForTimeout(1500);
  check("SI-5 the next Back leaves the Stack", new URL(page.url()).pathname === "/explore", page.url());

  // SI-6: the top Back while selecting leaves the Stack in one tap, with no selecting entry left behind.
  await open();
  await page.getByRole("button", { name: "Select" }).click();
  await page.getByText("0 selected").waitFor();
  await page.getByRole("button", { name: "Back" }).first().click();
  await page.waitForTimeout(1500);
  check("SI-6 the top Back leaves the Stack while selecting", new URL(page.url()).pathname === "/explore", page.url());
} catch (e) {
  problems.push(`threw: ${e.message}`);
  console.error(e);
} finally {
  await browser.close();
  server.close();
}
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nall passed");
process.exit(problems.length ? 1 : 0);
