// Editor tips pack (Dec 17): the Tips setting for a signed-in person (profiles.editor_tips) against a stand-in for
// Supabase that this script runs itself, so no database or real account is touched. Start the app pointing at it:
//
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x npx next dev -p 3000
//   APP_URL=http://localhost:3000 FAKE_PORT=54321 node web/e2e/editor-tips-sync.e2e.mjs
//
// Checks: the Tips button and ✕ write the profile; a second device reads it; before the migration the setting stays on
// the device; and (PR 219 review) a slow first profile read never undoes a Tips tap made while it was on its way.
import http from "node:http";
import { createRequire } from "node:module";

const APP = process.env.APP_URL || "http://localhost:3000";
const PORT = Number(process.env.FAKE_PORT || 54321);
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const { chromium } = createRequire(import.meta.url)("playwright");

// ── The stand-in: auth answers one user; REST answers that user's profile, with an optional delay on the tips read ──
const UID = "11111111-1111-4111-8111-111111111111";
const state = { editor_tips: true, missingColumn: false, delayMs: 0, patches: 0 };
const user = { id: UID, aud: "authenticated", role: "authenticated", email: "tips@stack.test", app_metadata: {}, user_metadata: {} };
const profile = () => ({ id: UID, handle: "tipsy", name: "Tips Tester", bio: "", socials: {}, featured_link_label: null, featured_link_url: null, show_follow_counts: true, allow_remix: true, links: [], photo: null, ...(state.missingColumn ? {} : { editor_tips: state.editor_tips }) });
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const send = (code, b, extra = {}) => {
      res.writeHead(code, { "content-type": "application/json", ...cors, ...extra });
      res.end(b === undefined ? "" : JSON.stringify(b));
    };
    const u = new URL(req.url, "http://x");
    const one = (req.headers.accept || "").includes("vnd.pgrst.object");
    if (req.method === "OPTIONS") return send(204);
    if (u.pathname.startsWith("/auth/v1/.well-known")) return send(200, { keys: [] });
    if (u.pathname === "/auth/v1/user") return send(200, user);
    if (u.pathname.startsWith("/auth/v1/")) return send(200, {});
    if (u.pathname === "/rest/v1/profiles") {
      const tipsRead = (u.searchParams.get("select") || "") === "editor_tips";
      if (req.method === "PATCH") {
        if (state.missingColumn) return send(400, { code: "PGRST204", message: "no editor_tips column" });
        const b = JSON.parse(body || "{}");
        if (typeof b.editor_tips === "boolean") (state.editor_tips = b.editor_tips), state.patches++;
        return send(204);
      }
      if (state.missingColumn && tipsRead) return send(400, { code: "42703", message: "column profiles.editor_tips does not exist" });
      // The answer is what the profile said when it was asked, sent after the delay (a slow connection).
      const answer = one ? profile() : [profile()];
      return void setTimeout(() => send(200, answer), tipsRead ? state.delayMs : 0);
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return send(200, null);
    if (u.pathname.startsWith("/rest/v1/")) return one ? send(406, { code: "PGRST116", message: "no rows" }) : send(200, [], { "content-range": "*/0" });
    send(200, []);
  });
});
await new Promise((r, j) => server.once("error", j).listen(PORT, "127.0.0.1", r));

// ── A signed-in browser (a session cookie for the stand-in's user) ──
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: UID, role: "authenticated", aud: "authenticated", exp: now + 3600, iat: now })}.sig`;
const session = { access_token: jwt, refresh_token: "r", expires_in: 3600, expires_at: now + 3600, token_type: "bearer", user };
const cookie = { name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: new URL(APP).hostname, path: "/" };
const browser = await chromium.launch();
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 } });
  await ctx.addCookies([cookie]);
  return ctx.newPage();
}
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m);
};
const tips = (p) => p.locator("button[aria-label=Tips]");
/** Opens the editor with one item open (the toolbar and the hint line showing). */
async function openEditor(p, { wait = true } = {}) {
  await p.goto(APP + "/create", { waitUntil: wait ? "networkidle" : "domcontentloaded" });
  await p.locator("textarea").first().click();
  await p.keyboard.type("Jersey run clubs");
  await p.getByRole("button", { name: /Add item/ }).click();
  await tips(p).waitFor();
}

// TS-1: the Tips button and ✕ write the profile; a second device reads it.
Object.assign(state, { editor_tips: true, delayMs: 0, missingColumn: false, patches: 0 });
const A = await device();
await openEditor(A);
await A.waitForTimeout(500);
ok((await tips(A).getAttribute("data-tips")) === "on", "TS-1a. Tips on by default");
await tips(A).click();
await A.waitForTimeout(500);
ok(state.editor_tips === false, "TS-1b. the Tips button writes the profile (off)");
const B = await device();
await openEditor(B);
await B.waitForTimeout(800);
ok((await tips(B).getAttribute("data-tips")) === "off", "TS-1c. a second device reads it from the profile");
await tips(B).click();
await B.waitForTimeout(300);
await B.locator('button[aria-label="Turn off tips"]').click();
await B.waitForTimeout(500);
ok(state.editor_tips === false && state.patches === 3, "TS-1d. the ✕ writes the profile too");

// TS-2 (PR 219 review): the first profile read is slow (3 s) and says on; the person taps Tips off before it arrives.
// The late answer must not switch tips back on, clear their retired hints, or disagree with what was saved.
Object.assign(state, { editor_tips: true, delayMs: 3000, patches: 0 });
const C = await device();
await C.goto(APP + "/create", { waitUntil: "domcontentloaded" });
await C.evaluate((uid) => localStorage.setItem(`stack-editor-tips:retired:${uid}`, "copy"), UID);
const asked = Date.now();
await openEditor(C, { wait: false });
ok((await tips(C).getAttribute("data-tips")) === "on" && Date.now() - asked < 3000, "TS-2a. tapping Tips before the slow profile read answers");
await tips(C).click();
await C.waitForTimeout(4000);
const retired = await C.evaluate((uid) => localStorage.getItem(`stack-editor-tips:retired:${uid}`), UID);
ok((await tips(C).getAttribute("data-tips")) === "off", "TS-2b. Tips stays off after the late answer (on) arrives");
ok(state.editor_tips === false, "TS-2c. the profile holds the choice (off), matching the screen");
ok(retired === "copy", "TS-2d. retired hints aren't cleared by the late answer");
ok((await C.locator("[data-editor-hint]").count()) === 0, "TS-2e. no hint line");

// TS-3: before the editor_tips migration (no column), the setting is kept on the device.
Object.assign(state, { missingColumn: true, delayMs: 0 });
const D = await device();
await openEditor(D);
await D.waitForTimeout(500);
ok((await tips(D).getAttribute("data-tips")) === "on", "TS-3a. no column: on by default");
await tips(D).click();
await D.reload({ waitUntil: "networkidle" });
ok((await D.evaluate((uid) => localStorage.getItem(`stack-editor-tips:on:${uid}`), UID)) === "0", "TS-3b. no column: off is kept on the device after a reload");

await browser.close();
server.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
