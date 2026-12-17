// Task 9c (docs/party-mode-build-plan.md): the profile photo, PH-1 to PH-10 (PH-8's database side is in
// supabase/tests/profile_photo.test.sql; this runs the same rules through the storage service). Edit profile's photo
// sheet, Move and scale, Save (a 400×400 JPEG in your own folder, the previous file removed), Remove photo, files the
// browser can't use, the photo everywhere an avatar shows, the share images and the profile share card.
// Runs only against the disposable test environment (web/e2e/README.md, with the storage service), after the same
// read-only target checks as the other runners. It writes only to the accounts it creates (photo.<run>.*@stack.test),
// their Stacks and their photos, and removes them.
//
//   APP_URL API_URL MAILPIT_URL ANON_KEY JWT_SECRET TEST_DB TEST_ENV_TOKEN [SHOTS=<dir>]  node web/e2e/profile-photo.e2e.mjs
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyTestDatabase } from "./test-target.mjs";

const refuse = (why) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const env = (k) => process.env[k] || refuse(`set ${k}`);
const APP = env("APP_URL"), API = env("API_URL"), MAIL = env("MAILPIT_URL"), DB = env("TEST_DB"), TOKEN = env("TEST_ENV_TOKEN");
const ANON = env("ANON_KEY"), SECRET = env("JWT_SECRET");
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
if (sql("select count(*) from storage.buckets where id = 'avatars'") !== "1") refuse("the profile_photo migration isn't applied");
if (!(await fetch(`${API}/storage/v1/status`).then((r) => r.ok).catch(() => false))) refuse("the storage service isn't running");
console.log(`target verified: ${new URL(APP).host}, database ${sql("select current_database()")}`);

const created = [];
const uids = [];
const cleanup = () => {
  // Stored photos go with their owners' rows (storage's own guard allows this only when asked).
  if (uids.length)
    psql(`begin; set local storage.allow_delete_query = 'true'; delete from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] in (${uids.map((u) => `'${u}'`).join(",")}); commit;`, false);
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
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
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
  const email = `photo.${RUN}.${tag}@stack.test`;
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
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Username").fill(`ph${RUN}${tag}`.slice(0, 30));
  await page.getByText("✓ Available").waitFor();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const id = sql(`select id from auth.users where email = '${email}'`);
  uids.push(id);
  return id;
}

// A signed token for the storage checks (the same secret the test API uses).
const jwtFor = (sub) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b64({ alg: "HS256", typ: "JWT" });
  const b = b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${b}.${crypto.createHmac("sha256", SECRET).update(`${h}.${b}`).digest("base64url")}`;
};

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

// Test images, drawn in the browser: an 800×600 PNG (left half green, right half magenta), a 900×900 JPEG (blue), a
// file over 10 MB and one that isn't an image.
const dir = mkdtempSync(join(tmpdir(), "photo-e2e-"));
{
  const ctx = await browser.newContext();
  const pg = await ctx.newPage();
  const draw = (type, w, h, fills) =>
    pg.evaluate(
      ({ type, w, h, fills }) => {
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const c = cv.getContext("2d");
        for (const f of fills) {
          c.fillStyle = f.color;
          c.fillRect(f.x * w, 0, f.w * w, h);
        }
        return cv.toDataURL(type, 0.95).split(",")[1];
      },
      { type, w, h, fills },
    );
  writeFileSync(join(dir, "split.png"), Buffer.from(await draw("image/png", 800, 600, [{ x: 0, w: 0.5, color: "rgb(0,200,0)" }, { x: 0.5, w: 0.5, color: "rgb(220,0,220)" }]), "base64"));
  writeFileSync(join(dir, "blue.jpg"), Buffer.from(await draw("image/jpeg", 900, 900, [{ x: 0, w: 1, color: "rgb(20,60,230)" }]), "base64"));
  await ctx.close();
}
writeFileSync(join(dir, "big.jpg"), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(10 * 1024 * 1024 + 10)]));
writeFileSync(join(dir, "broken.jpg"), Buffer.from("this is not an image at all"));

// A (Renata) gets a photo; B (Bo) never has one. A owns a Stack with B's comment and a Public bucket; B follows A.
const ctxA = await browser.newContext(phone);
const page = await ctxA.newPage();
const uidA = await signUp(page, "a", "Renata Díaz");
const ctxB = await browser.newContext(phone);
const pageB = await ctxB.newPage();
const uidB = await signUp(pageB, "b", "Bo Kim");
const handleA = sql(`select handle from public.profiles where id = '${uidA}'`);
const handleB = sql(`select handle from public.profiles where id = '${uidB}'`);
const line = (t) => `{"id":"${crypto.randomUUID()}","text":"${t}","link":null,"format":"num"}`;
const addStack = (owner, title, slug) =>
  psql(`insert into public.stacks (author_id, title, slug, sections, status, visibility, line_count, published_at) values ('${owner}', '${title}', '${slug}', '[{"label":null,"lines":[${line("One")}]}]', 'published', 'public', 1, now()) returning id`, false).split("\n")[0];
const sidA = addStack(uidA, `Photo A ${RUN}`, `photo-a-${RUN}`);
addStack(uidB, `Photo B ${RUN}`, `photo-b-${RUN}`);
const asUser = (uid, q) => psql(`begin; set local "request.jwt.claims" = '{"sub":"${uid}","role":"authenticated"}'; set local role authenticated; ${q}; commit;`, false);
asUser(uidA, `select public.create_bucket('Photo trip', '🍜', '#f6c45d', 'public')`);
const pathA = `/${handleA}/photo-a-${RUN}`;

const settle = (pg, ms = 500) => pg.waitForTimeout(ms);
const shot = async (pg, name) => SHOTS && pg.screenshot({ path: `${SHOTS}/${name}.png` });
const toastText = (pg) => pg.getByRole("status").first().innerText({ timeout: 3000 }).catch(() => "");
const editSheet = (pg) => pg.getByRole("dialog", { name: "Edit profile" });
const photoSheet = (pg) => pg.getByRole("dialog", { name: "Profile photo" });
const cropper = (pg) => pg.getByRole("dialog", { name: "Move and scale" });
async function openEdit(pg) {
  await pg.goto(APP + "/profile");
  await pg.getByRole("button", { name: "Profile menu" }).click();
  await pg.getByRole("dialog", { name: "Profile menu" }).getByRole("button", { name: /Edit profile/ }).click();
  await editSheet(pg).waitFor();
}
const pickFile = (pg, file, which = "Choose from library") => photoSheet(pg).getByText(which).locator("input[type=file]").setInputFiles(join(dir, file));
const photoOf = (uid) => sql(`select coalesce(photo, '') from public.profiles where id = '${uid}'`);
const filesOf = (uid) => sql(`select coalesce(string_agg(name, ',' order by name), '') from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] = '${uid}'`);
// The avatar images inside `scope` (a locator): their src's last part and alt.
const avatarImgs = (loc) => loc.locator("img[src*='/avatars/']").evaluateAll((els) => els.map((e) => ({ file: e.getAttribute("src").split("/avatars/")[1], alt: e.getAttribute("alt"), ok: e.complete && e.naturalWidth > 0 })));
// The colour at the middle of the first avatar image in `scope`, as drawn.
const colourAt = (pg, src, x, y) =>
  pg.evaluate(
    async ({ src, x, y }) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = src;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      const c = cv.getContext("2d");
      c.drawImage(img, 0, 0);
      const d = c.getImageData(Math.round(x * img.naturalWidth), Math.round(y * img.naturalHeight), 1, 1).data;
      return { w: img.naturalWidth, h: img.naturalHeight, rgb: [d[0], d[1], d[2]] };
    },
    { src, x, y },
  );
const near = (rgb, want, tol = 40) => rgb.every((v, i) => Math.abs(v - want[i]) <= tol);

// ── PH-1: Edit profile's photo, Add photo, the sheet. ──
await openEdit(page);
const ph1 = {};
ph1.initials = (await editSheet(page).getByRole("button", { name: "Add profile photo" }).innerText()).replace(/\s+/g, " ").trim();
ph1.addLabel = await editSheet(page).getByText("Add photo", { exact: true }).isVisible();
await editSheet(page).getByText("Add photo", { exact: true }).click();
await photoSheet(page).waitFor();
ph1.rows = (await photoSheet(page).innerText()).split("\n").map((s) => s.trim()).filter(Boolean);
ph1.capture = await photoSheet(page).getByText("Take photo").locator("input[type=file]").getAttribute("capture");
ph1.accept = await photoSheet(page).getByText("Choose from library").locator("input[type=file]").getAttribute("accept");
await shot(page, "ph-1-sheet");
await photoSheet(page).getByRole("button", { name: "Cancel" }).click();
ph1.closed = (await photoSheet(page).count()) === 0 && (await editSheet(page).isVisible());
check(
  "PH-1. Edit profile shows your initials with Add photo; tapping opens Profile photo: Choose from library, Take photo (the camera), no Remove photo without one, the note, Cancel (back to Edit profile)",
  ph1.initials.startsWith("RD") && ph1.addLabel &&
    JSON.stringify(ph1.rows) === JSON.stringify(["Profile photo", "🖼️", "Choose from library", "📷", "Take photo", "JPG, PNG or HEIC, up to 10 MB. Your photo is public on your profile.", "Cancel"]) &&
    ph1.capture === "user" && ph1.accept === "image/*" && ph1.closed,
  ph1,
);

// ── PH-5: over 10 MB, and a file that isn't an image: a toast, nothing changes. ──
const ph5 = {};
await editSheet(page).getByRole("button", { name: "Add profile photo" }).click();
await pickFile(page, "big.jpg");
ph5.big = await toastText(page);
ph5.bigCrop = await cropper(page).count();
await settle(page, 1900);
await pickFile(page, "broken.jpg");
ph5.broken = await toastText(page);
ph5.brokenCrop = await cropper(page).count();
ph5.photo = photoOf(uidA);
ph5.files = filesOf(uidA);
check(
  "PH-5. A file over 10 MB: \"That photo is over 10 MB. Try a smaller one.\"; a file the browser can't open: \"Couldn’t open that photo. Try another.\"; neither opens Move and scale or changes anything",
  ph5.big === "That photo is over 10 MB. Try a smaller one." && ph5.broken === "Couldn’t open that photo. Try another." && ph5.bigCrop === 0 && ph5.brokenCrop === 0 && ph5.photo === "" && ph5.files === "",
  ph5,
);

// ── PH-2: Move and scale; Use photo shows the crop; nothing saved; Cancel in Edit profile drops it. ──
const ph2 = {};
await pickFile(page, "split.png");
await cropper(page).waitFor();
const frame = cropper(page).locator("[data-crop-frame]");
const imgBox = () => cropper(page).locator("img").evaluate((e) => ({ left: parseFloat(e.style.left), top: parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) }));
ph2.ui = {
  title: await cropper(page).getByRole("heading").innerText(),
  cancel: await cropper(page).getByRole("button", { name: "Cancel" }).isVisible(),
  use: await cropper(page).getByRole("button", { name: "Use photo" }).isVisible(),
  zoom: await cropper(page).getByRole("slider", { name: "Zoom" }).evaluate((e) => [e.min, e.max, e.value].join("/")),
  ring: await cropper(page).locator("[class*=ring]").evaluate((e) => getComputedStyle(e).borderRadius),
  frame: await frame.evaluate((e) => [e.offsetWidth, e.offsetHeight].join("×")),
};
ph2.start = await imgBox();
const fb = await frame.boundingBox();
await page.mouse.move(fb.x + 140, fb.y + 140);
await page.mouse.down();
await page.mouse.move(fb.x + 200, fb.y + 160, { steps: 5 });
await page.mouse.up();
ph2.dragged = await imgBox();
await cropper(page).getByRole("slider", { name: "Zoom" }).fill("200");
ph2.zoomed = await imgBox();
await shot(page, "ph-2-crop");
// Cancel closes Move and scale; nothing changes.
await cropper(page).getByRole("button", { name: "Cancel" }).click();
ph2.cancelled = (await cropper(page).count()) === 0 && (await photoSheet(page).count()) === 0;
await editSheet(page).getByRole("button", { name: "Add profile photo" }).click();
await pickFile(page, "split.png");
await cropper(page).getByRole("button", { name: "Use photo" }).click();
await cropper(page).waitFor({ state: "detached" });
ph2.toast = await toastText(page);
ph2.preview = await editSheet(page).getByRole("button", { name: "Change profile photo" }).locator("img").getAttribute("src");
ph2.change = await editSheet(page).getByText("Change photo", { exact: true }).isVisible();
ph2.notSaved = { photo: photoOf(uidA), files: filesOf(uidA) };
await shot(page, "ph-2-draft");
await editSheet(page).getByRole("button", { name: "Cancel" }).click();
await editSheet(page).waitFor({ state: "detached" });
await openEdit(page);
ph2.afterCancel = { initials: await editSheet(page).getByRole("button", { name: "Add profile photo" }).count(), photo: photoOf(uidA), files: filesOf(uidA) };
check(
  "PH-2. A PNG opens Move and scale (a 280 px circle, Cancel, Use photo, Zoom 100–300); dragging moves the image but never past the circle's edge, zoom scales it 2×; Use photo shows the crop with Change photo and saves nothing; Cancel in Edit profile drops it",
  ph2.ui.title === "Move and scale" && ph2.ui.cancel && ph2.ui.use && ph2.ui.zoom === "100/300/100" && ph2.ui.ring === "50%" && ph2.ui.frame === "280×280" &&
    ph2.start.h === 280 && Math.round(ph2.start.w) === 373 && ph2.dragged.left > ph2.start.left + 40 && Math.abs(ph2.dragged.left) < 0.01 && ph2.dragged.top === ph2.start.top &&
    Math.round(ph2.zoomed.h) === 560 && ph2.cancelled && ph2.toast === "Looks good · tap Save to update your profile" && ph2.preview?.startsWith("blob:") && ph2.change &&
    ph2.notSaved.photo === "" && ph2.notSaved.files === "" && ph2.afterCancel.initials === 1 && ph2.afterCancel.photo === "" && ph2.afterCancel.files === "",
  ph2,
);

// ── PH-3: Save; the photo shows at once and for another account; a 400×400 JPEG in your folder; the old one goes. ──
const ph3 = {};
await editSheet(page).getByRole("button", { name: "Add profile photo" }).click();
await pickFile(page, "split.png");
await cropper(page).getByRole("button", { name: "Use photo" }).click();
await editSheet(page).getByRole("button", { name: "Save" }).click();
await editSheet(page).waitFor({ state: "detached" });
await settle(page, 800);
ph3.first = photoOf(uidA);
ph3.filesFirst = filesOf(uidA);
ph3.header = await avatarImgs(page.locator("main"));
ph3.meta = sql(`select metadata->>'mimetype' || ' ' || (metadata->>'size') from storage.objects where bucket_id = 'avatars' and name = '${ph3.first}'`);
const url1 = `${API}/storage/v1/object/public/avatars/${ph3.first}`;
const signedOut = await fetch(url1);
ph3.public = { status: signedOut.status, type: signedOut.headers.get("content-type") };
// The crop is centred: green on the left, magenta on the right.
ph3.left = await colourAt(page, url1, 0.2, 0.5);
ph3.right = await colourAt(page, url1, 0.8, 0.5);
await pageB.goto(`${APP}/${handleA}`);
await settle(pageB);
ph3.visitor = await avatarImgs(pageB.locator("main"));
await shot(page, "ph-3-profile");
// Change it: the blue JPEG replaces it, and the first file goes.
await openEdit(page);
await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
await pickFile(page, "blue.jpg");
await cropper(page).getByRole("button", { name: "Use photo" }).click();
await editSheet(page).getByRole("button", { name: "Save" }).click();
await editSheet(page).waitFor({ state: "detached" });
await settle(page, 800);
ph3.second = photoOf(uidA);
ph3.filesSecond = filesOf(uidA);
ph3.blue = await colourAt(page, `${API}/storage/v1/object/public/avatars/${ph3.second}`, 0.5, 0.5);
ph3.oldGone = (await fetch(url1)).status;
check(
  "PH-3. Save: the photo shows on your profile at once and for another account; it's a 400×400 JPEG at {your id}/{new}.jpg that anyone can read; changing it stores the new one and removes the old file",
  new RegExp(`^${uidA}/[0-9a-f-]{36}\\.jpg$`).test(ph3.first) && ph3.filesFirst === ph3.first && ph3.header.some((i) => i.file === ph3.first && i.ok) &&
    /^image\/jpeg \d+$/.test(ph3.meta) && +ph3.meta.split(" ")[1] < 1048576 && ph3.public.status === 200 && ph3.public.type === "image/jpeg" &&
    ph3.left.w === 400 && ph3.left.h === 400 && near(ph3.left.rgb, [0, 200, 0]) && near(ph3.right.rgb, [220, 0, 220]) &&
    ph3.visitor.some((i) => i.file === ph3.first && i.ok) &&
    ph3.second !== ph3.first && ph3.filesSecond === ph3.second && near(ph3.blue.rgb, [20, 60, 230]) && ph3.oldGone >= 400,
  ph3,
);

// PH-3b: saving the profile fails (a taken username): the new upload is removed and the photo stays as it was.
const ph3b = {};
await openEdit(page);
await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
await pickFile(page, "split.png");
await cropper(page).getByRole("button", { name: "Use photo" }).click();
await editSheet(page).getByLabel("Username").fill(handleB);
await editSheet(page).getByRole("button", { name: "Save" }).click();
ph3b.error = await editSheet(page).getByRole("alert").innerText();
await settle(page, 800);
ph3b.photo = photoOf(uidA);
ph3b.files = filesOf(uidA);
await editSheet(page).getByRole("button", { name: "Cancel" }).click();
await editSheet(page).waitFor({ state: "detached" });
check(
  "PH-3b. If saving the profile fails (a taken username), the new photo's file is removed and the profile keeps its photo",
  ph3b.error === "That handle is taken." && ph3b.photo === ph3.second && ph3b.files === ph3.second,
  ph3b,
);

// PH-12: the save goes through but its answer is lost (the connection drops as it comes back). The app settles what
// happened before deleting anything: the new photo stays loadable and the one it replaced is removed.
const ph12 = {};
{
  let dropped = 0;
  // The photo's save, in either form (the function, or before it a profiles update carrying `photo`): sent to the
  // database, then the connection drops before the app gets the answer.
  await page.route("**/rest/v1/**", async (route) => {
    const rq = route.request();
    const isPhotoSave = rq.url().includes("/rpc/set_profile_photo") || (rq.method() === "PATCH" && rq.url().includes("/profiles") && (rq.postData() ?? "").includes('"photo"'));
    if (!isPhotoSave || dropped) return route.continue();
    dropped++;
    await route.fetch();
    await route.abort("connectionreset");
  });
  const before = photoOf(uidA);
  await openEdit(page);
  await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
  await pickFile(page, "split.png");
  await cropper(page).getByRole("button", { name: "Use photo" }).click();
  await editSheet(page).getByRole("button", { name: "Save" }).click();
  await Promise.race([editSheet(page).waitFor({ state: "detached", timeout: 10000 }), editSheet(page).getByRole("alert").waitFor({ timeout: 10000 })]).catch(() => {});
  await settle(page, 1000);
  await page.unroute("**/rest/v1/**");
  ph12.dropped = dropped;
  ph12.closed = (await editSheet(page).count()) === 0;
  ph12.active = photoOf(uidA);
  ph12.changed = ph12.active !== before;
  ph12.files = filesOf(uidA);
  ph12.load = (await fetch(`${API}/storage/v1/object/public/avatars/${ph12.active}`)).status;
  await page.goto(APP + "/profile");
  await settle(page, 800);
  ph12.header = (await avatarImgs(page.locator("main"))).map((i) => i.ok);
}
check(
  "PH-12. A save that goes through but whose answer is lost: the profile points at the new photo, it still loads (on the profile and from storage), and only it is left in your folder",
  ph12.dropped === 1 && ph12.closed && ph12.changed && ph12.files === ph12.active && ph12.load === 200 && ph12.header.length === 1 && ph12.header[0] === true,
  ph12,
);

// PH-13: two tabs open Edit profile on the same photo and each replaces it, one after the other. Only the last one's
// photo is left in storage.
const ph13 = {};
{
  const tab2 = await ctxA.newPage();
  const start = photoOf(uidA);
  await openEdit(page);
  await openEdit(tab2);
  for (const [pg, file] of [[page, "split.png"], [tab2, "blue.jpg"]]) {
    await editSheet(pg).getByRole("button", { name: "Change profile photo" }).click();
    await pickFile(pg, file);
    await cropper(pg).getByRole("button", { name: "Use photo" }).click();
  }
  await editSheet(page).getByRole("button", { name: "Save" }).click();
  await editSheet(page).waitFor({ state: "detached" });
  ph13.first = photoOf(uidA);
  await editSheet(tab2).getByRole("button", { name: "Save" }).click();
  await editSheet(tab2).waitFor({ state: "detached" });
  await settle(tab2, 800);
  ph13.final = photoOf(uidA);
  ph13.files = filesOf(uidA);
  ph13.distinct = new Set([start, ph13.first, ph13.final]).size === 3;
  ph13.blue = await colourAt(tab2, `${API}/storage/v1/object/public/avatars/${ph13.final}`, 0.5, 0.5);
  await tab2.close();
}
check(
  "PH-13. Two tabs replace the same starting photo, one after the other: the profile ends on the second tab's photo and it's the only file left in your folder (the first tab's is removed too)",
  ph13.distinct && ph13.files === ph13.final && near(ph13.blue.rgb, [20, 60, 230]),
  ph13,
);
// PH-14: the first save goes through but its answer is lost; the retry is refused (401, the sign-in expired). That
// refusal says nothing about the first attempt, so the new upload stays (the profile points at it) until the database
// settles the save, which happens after signing in again: the photo it replaced is removed then.
const ph14 = {};
{
  // Until signing in again, every photo request is refused as an expired sign-in would be (saving and settling).
  const PHOTO_RPC = "**/rest/v1/rpc/{set_profile_photo,settle_photo_save}";
  let first = true;
  ph14.settleAsked = 0;
  await page.route(PHOTO_RPC, async (route) => {
    if (route.request().url().includes("settle_photo_save")) ph14.settleAsked++;
    else if (first) {
      first = false;
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ code: "PGRST301", message: "JWT expired", details: null, hint: null }) });
  });
  const before = photoOf(uidA);
  await openEdit(page);
  await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
  await pickFile(page, "blue.jpg");
  await cropper(page).getByRole("button", { name: "Use photo" }).click();
  await editSheet(page).getByRole("button", { name: "Save" }).click();
  ph14.error = await editSheet(page).getByRole("alert").innerText({ timeout: 15000 }).catch(() => "");
  await settle(page, 500);
  ph14.active = photoOf(uidA);
  ph14.committed = ph14.active !== before;
  ph14.filesAfterError = filesOf(uidA).split(",").sort().join(",");
  ph14.load = (await fetch(`${API}/storage/v1/object/public/avatars/${ph14.active}`)).status;
  ph14.kept = await page.evaluate(() => localStorage.getItem("stack.photoSaves"));
  await editSheet(page).getByRole("button", { name: "Cancel" }).click();
  await editSheet(page).waitFor({ state: "detached" });
  // Sign out and back in.
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("button", { name: "Sign in / Create account" }).waitFor({ timeout: 10000 }).catch(() => page.goto(APP + "/profile"));
  ph14.signedOutKept = await page.evaluate(() => localStorage.getItem("stack.photoSaves"));
  ph14.filesWhileExpired = filesOf(uidA).split(",").length;
  await page.unroute(PHOTO_RPC);
  await page.goto(APP + "/profile");
  await page.getByRole("button", { name: "Sign in / Create account" }).click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  const emailA = `photo.${RUN}.a@stack.test`;
  await page.getByLabel("Email address").fill(emailA);
  const after = Date.now() - 1000;
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(emailA, after));
  await page.getByLabel("New password", { exact: true }).fill("test-password-1");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  for (let i = 0; i < 40 && filesOf(uidA) !== ph14.active; i++) await settle(page, 250);
  ph14.filesAfterSignIn = filesOf(uidA);
  ph14.settled = await page.evaluate(() => localStorage.getItem("stack.photoSaves"));
  // (Before settle_photo_save there's no applied column: recorded as missing.)
  ph14.record = (() => {
    try {
      return sql(`select applied || ' ' || coalesce(new_photo, '') from public.photo_saves where owner_id = '${uidA}' and new_photo = '${ph14.active}'`);
    } catch {
      return "no settle record";
    }
  })();
  await page.goto(APP + "/profile");
  await settle(page, 800);
  ph14.header = await avatarImgs(page.locator("main"));
  ph14.before = before;
}
check(
  "PH-14. First save goes through, its answer is lost, the retry gets a 401: the error shows, the upload is kept (the active photo loads); after signing in again the save is settled: the photo it replaced is removed and only the active one is left",
  ph14.error === "Couldn’t save your photo. Check your connection and try again." && ph14.committed && ph14.load === 200 &&
    ph14.filesAfterError === [ph14.before, ph14.active].sort().join(",") && ph14.kept?.includes(ph14.active) && ph14.settleAsked >= 1 && ph14.signedOutKept?.includes(ph14.active) && ph14.filesWhileExpired === 2 &&
    ph14.filesAfterSignIn === ph14.active && ph14.settled === null && ph14.record === `true ${ph14.active}` &&
    ph14.header.length === 1 && ph14.header[0].file === ph14.active && ph14.header[0].ok,
  ph14,
);
// PH-15: replacing A with B succeeds, but removing A fails once (Storage unreachable). A stays on the list of removals
// to confirm; on the next visit it's removed, and B is untouched and loads throughout.
const ph15 = {};
{
  let failed = 0;
  await page.route("**/storage/v1/object/avatars", async (route) => {
    if (route.request().method() === "DELETE" && !failed) {
      failed++;
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  ph15.a = photoOf(uidA);
  await openEdit(page);
  await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
  await pickFile(page, "blue.jpg");
  await cropper(page).getByRole("button", { name: "Use photo" }).click();
  await editSheet(page).getByRole("button", { name: "Save" }).click();
  await editSheet(page).waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  await settle(page, 500);
  await page.unroute("**/storage/v1/object/avatars");
  ph15.failed = failed;
  ph15.saved = (await editSheet(page).count()) === 0;
  ph15.b = photoOf(uidA);
  ph15.filesAfterSave = filesOf(uidA).split(",").sort().join(",");
  ph15.pending = await page.evaluate(() => localStorage.getItem("stack.photoTrash"));
  ph15.bLoads = (await fetch(`${API}/storage/v1/object/public/avatars/${ph15.b}`)).status;
  // Recovery: the next visit tries the removal again.
  await page.goto(APP + "/profile");
  for (let i = 0; i < 40 && filesOf(uidA) !== ph15.b; i++) await settle(page, 250);
  ph15.filesAfterRecovery = filesOf(uidA);
  ph15.pendingAfter = await page.evaluate(() => localStorage.getItem("stack.photoTrash"));
  ph15.bLoadsAfter = (await fetch(`${API}/storage/v1/object/public/avatars/${ph15.b}`)).status;
  ph15.header = await avatarImgs(page.locator("main"));
}
check(
  "PH-15. Replacing A with B succeeds while removing A fails once: B is live and loads, A stays listed for removal; on the next visit A is removed, the list is empty, and B still loads",
  ph15.failed === 1 && ph15.saved && ph15.b !== ph15.a && ph15.filesAfterSave === [ph15.a, ph15.b].sort().join(",") && ph15.pending === JSON.stringify([ph15.a]) && ph15.bLoads === 200 &&
    ph15.filesAfterRecovery === ph15.b && ph15.pendingAfter === null && ph15.bLoadsAfter === 200 && ph15.header.length === 1 && ph15.header[0].file === ph15.b && ph15.header[0].ok,
  ph15,
);
ph3.second = photoOf(uidA);

// ── PH-9: alt text. ──
const ph9 = {};
ph9.header = (await avatarImgs(page.locator("main")))[0]?.alt;
// ── PH-6: everywhere an avatar shows. ──
const ph6 = {};
const has = (list) => list.some((i) => i.file === ph3.second && i.ok);
// B comments on A's Stack and follows A; A comments on B's Stack; B mentions A.
psql(`insert into public.comments (stack_id, author_id, body) values ('${sidA}', '${uidB}', 'From Bo ${RUN}')`, false);
psql(`insert into public.comments (stack_id, author_id, body) values ('${sidA}', '${uidA}', 'From Renata ${RUN}')`, false);
asUser(uidB, `insert into public.follows (follower_id, followee_id) values ('${uidB}', '${uidA}')`);
asUser(uidA, `insert into public.follows (follower_id, followee_id) values ('${uidA}', '${uidB}')`);
// The Stack page: the author, and comments (Renata's photo, Bo's initial).
await pageB.goto(APP + pathA);
await settle(pageB, 800);
ph6.stackPage = has(await avatarImgs(pageB.locator("main")));
await pageB.getByRole("button", { name: "2 comments", exact: true }).first().click();
const comments = pageB.getByRole("dialog", { name: "Comments" });
await comments.getByText(`From Renata ${RUN}`).waitFor();
await settle(pageB);
ph6.comments = has(await avatarImgs(comments));
ph6.boInitial = await comments.locator("[class*=commentAvatar], [class*=fcInitial]").evaluateAll((els) => els.map((e) => (e.querySelector("img") ? "img" : e.textContent.trim())));
// @mention suggestions.
await comments.getByRole("textbox").fill(`@${handleA.slice(0, 6)}`);
await settle(pageB, 900);
ph6.mention = has(await avatarImgs(pageB.locator("[role=listbox], [class*=mention]").first()));
await shot(pageB, "ph-6-comments");
await pageB.keyboard.press("Escape");
// Feed (Following) and search cards.
await pageB.goto(`${APP}/explore?q=${encodeURIComponent(`Photo A ${RUN}`)}`);
await pageB.getByText(`Photo A ${RUN}`).first().waitFor();
await settle(pageB, 800);
ph6.search = has(await avatarImgs(pageB.locator("main")));
await pageB.goto(`${APP}/?tab=following`);
await settle(pageB, 1500);
ph6.feed = has(await avatarImgs(pageB.locator("main")));
// Inbox: A's follow and comment.
await pageB.goto(`${APP}/notifications`);
await pageB.getByText("Renata Díaz").first().waitFor({ timeout: 8000 }).catch(() => {});
await settle(pageB, 1200);
ph6.inbox = has(await avatarImgs(pageB.locator("main")));
// Followers list of B (A follows B), and B's Following.
await pageB.goto(`${APP}/u/${handleB}/followers`);
await settle(pageB, 800);
ph6.followers = has(await avatarImgs(pageB.locator("main")));
// The bucket page and the signed-out link page.
await pageB.goto(`${APP}/${handleA}/buckets/photo-trip`);
await settle(pageB, 800);
ph6.bucket = has(await avatarImgs(pageB.locator("main")));
const ctxOut = await browser.newContext(phone);
const out = await ctxOut.newPage();
await out.goto(APP + pathA);
await settle(out, 1000);
ph6.linkPage = has(await avatarImgs(out.locator("body")));
await shot(out, "ph-6-link-page");
// Settings › Blocked accounts: B blocks A (last: it hides A from B everywhere else).
asUser(uidB, `insert into public.blocks (blocker_id, blocked_id) values ('${uidB}', '${uidA}')`);
await pageB.goto(`${APP}/settings/blocked`);
await pageB.getByText("Renata Díaz").waitFor();
await settle(pageB, 800);
ph6.blocked = has(await avatarImgs(pageB.locator("main")));
asUser(uidB, `delete from public.blocks where blocker_id = '${uidB}' and blocked_id = '${uidA}'`);
// Bo has no photo: initials on his profile.
await page.goto(`${APP}/${handleB}`);
await settle(page, 800);
ph6.boProfile = { imgs: (await avatarImgs(page.locator("main"))).length, text: await page.locator("main [class*=heroAvatar]").first().innerText() };
check(
  "PH-6. The photo shows on the Stack page's author, comments, @mention suggestions, search and Following cards, Inbox, the followers list, the bucket page, the signed-out link page and Blocked accounts; Bo (no photo) shows initials",
  Object.entries(ph6).every(([k, v]) => (k === "boInitial" ? v.includes("img") && v.some((t) => t === handleB[0].toUpperCase()) : k === "boProfile" ? v.imgs === 0 && v.text === "BK" : v === true)),
  ph6,
);
ph9.card = (await avatarImgs(pageB.locator("main")))[0]?.alt;
check(
  "PH-9. The profile header's photo is named (\"Renata Díaz\"); next to the name (cards, lists) it has empty alt text",
  ph9.header === "Renata Díaz" && ph9.card === "",
  ph9,
);

// ── PH-7: the share images (preview and saved PNG) and the profile share card draw the photo; initials without. ──
const ph7 = {};
// The avatar's middle on image 1, in page units: the card's content starts at (38, 104); the avatar is the first box.
const avatarSpot = (pg) =>
  pg.evaluate(() => {
    const root = document.querySelector("[data-share-measure]");
    const o = root.getBoundingClientRect();
    const a = root.querySelector("[data-sb] [class*=mAvatar]").getBoundingClientRect();
    return { x: a.left - o.left + a.width / 2 + 38, y: a.top - o.top + a.height / 2 + 104 };
  });
const pixel = (pg, src, spot) =>
  pg.evaluate(
    async ({ src, spot }) => {
      let ctx, k;
      if (src === "preview") {
        const cv = document.querySelector("[data-end] canvas");
        ctx = cv.getContext("2d");
        k = cv.width / 405;
      } else {
        const img = new Image();
        img.src = src;
        await img.decode();
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0);
        k = img.width / 405;
      }
      const d = ctx.getImageData(Math.round(spot.x * k), Math.round(spot.y * k), 1, 1).data;
      return [d[0], d[1], d[2]];
    },
    { src, spot },
  );
async function shareImages(pg, path) {
  await pg.goto(APP + path);
  await pg.getByRole("button", { name: "Share", exact: true }).first().click();
  await pg.locator("[data-end]").first().waitFor({ timeout: 15000 });
  await settle(pg, 800);
  const spot = await avatarSpot(pg);
  const preview = await pixel(pg, "preview", spot);
  const dl = pg.waitForEvent("download");
  await pg.getByRole("dialog", { name: "Share stack" }).getByRole("button", { name: /^Save (1 )?image/ }).click();
  const file = await (await dl).path();
  const saved = await pixel(pg, `data:image/png;base64,${readFileSync(file).toString("base64")}`, spot);
  if (SHOTS) writeFileSync(`${SHOTS}/ph-7-${path.split("/")[1]}.png`, readFileSync(file));
  return { preview, saved };
}
ph7.withPhoto = await shareImages(page, pathA);
ph7.without = await shareImages(page, `/${handleB}/photo-b-${RUN}`);
// The profile share card: Save image, the avatar's middle (x 160, y 50 in its 320-wide layout, ×3).
async function profileCard(pg, handle) {
  await pg.goto(`${APP}/profile`);
  await pg.getByRole("button", { name: "Profile menu" }).click();
  await pg.getByRole("dialog", { name: "Profile menu" }).getByRole("button", { name: /Share profile/ }).click();
  const dl = pg.waitForEvent("download");
  await pg.getByRole("dialog", { name: "Share profile" }).getByRole("button", { name: "Save image" }).click();
  const file = await (await dl).path();
  if (SHOTS) writeFileSync(`${SHOTS}/ph-7-card-${handle}.png`, readFileSync(file));
  return pg.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    const c = cv.getContext("2d");
    c.drawImage(img, 0, 0);
    const d = c.getImageData(160 * 3, 50 * 3, 1, 1).data;
    return [d[0], d[1], d[2]];
  }, `data:image/png;base64,${readFileSync(file).toString("base64")}`);
}
ph7.cardA = await profileCard(page, handleA);
ph7.cardB = await profileCard(pageB, handleB);
const BLUE = [20, 60, 230];
check(
  "PH-7. The share images (preview and saved PNG) draw the author's photo; without one the avatar isn't blue; the profile share card draws the photo, and initials on orange without one",
  near(ph7.withPhoto.preview, BLUE) && near(ph7.withPhoto.saved, BLUE) && !near(ph7.without.preview, BLUE) && !near(ph7.without.saved, BLUE) &&
    near(ph7.cardA, BLUE) && !near(ph7.cardB, BLUE),
  ph7,
);

// ── PH-8 (storage service): only you write in your folder; JPEG only, up to 1 MB; signed out can't upload; anyone reads. ──
const ph8 = {};
const put = (path, body, type, token) =>
  fetch(`${API}/storage/v1/object/avatars/${path}`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${token ?? ANON}`, "content-type": type }, body }).then((r) => r.status);
const jpeg = readFileSync(join(dir, "blue.jpg"));
ph8.othersFolder = await put(`${uidA}/${crypto.randomUUID()}.jpg`, jpeg, "image/jpeg", jwtFor(uidB));
ph8.png = await put(`${uidB}/${crypto.randomUUID()}.png`, readFileSync(join(dir, "split.png")), "image/png", jwtFor(uidB));
ph8.tooBig = await put(`${uidB}/${crypto.randomUUID()}.jpg`, Buffer.concat([jpeg, Buffer.alloc(1048576)]), "image/jpeg", jwtFor(uidB));
ph8.signedOut = await put(`${uidB}/${crypto.randomUUID()}.jpg`, jpeg, "image/jpeg");
ph8.replace = await fetch(`${API}/storage/v1/object/avatars/${ph3.second}`, { method: "PUT", headers: { apikey: ANON, Authorization: `Bearer ${jwtFor(uidB)}`, "content-type": "image/jpeg", "x-upsert": "true" }, body: jpeg }).then((r) => r.status);
await fetch(`${API}/storage/v1/object/avatars`, { method: "DELETE", headers: { apikey: ANON, Authorization: `Bearer ${jwtFor(uidB)}`, "content-type": "application/json" }, body: JSON.stringify({ prefixes: [ph3.second] }) });
ph8.stillThere = filesOf(uidA) === ph3.second;
ph8.own = await put(`${uidB}/${crypto.randomUUID()}.jpg`, jpeg, "image/jpeg", jwtFor(uidB));
ph8.read = (await fetch(`${API}/storage/v1/object/public/avatars/${ph3.second}`)).status;
ph8.pointElsewhere = await fetch(`${API}/rest/v1/profiles?id=eq.${uidB}`, { method: "PATCH", headers: { apikey: ANON, Authorization: `Bearer ${jwtFor(uidB)}`, "content-type": "application/json" }, body: JSON.stringify({ photo: ph3.second }) }).then((r) => r.status);
check(
  "PH-8. Through storage: B can't write in A's folder, replace or delete A's photo; a PNG, a file over 1 MB and a signed-out upload are refused; B's own JPEG uploads; anyone reads A's; B can't point his profile at A's file",
  ph8.othersFolder >= 400 && ph8.png >= 400 && ph8.tooBig >= 400 && ph8.signedOut >= 400 && ph8.replace >= 400 && ph8.stillThere && ph8.own === 200 && ph8.read === 200 && ph8.pointElsewhere >= 400,
  ph8,
);

// ── PH-4: Remove photo, then Save: initials again, the file is gone. ──
const ph4 = {};
await openEdit(page);
await editSheet(page).getByRole("button", { name: "Change profile photo" }).click();
await photoSheet(page).getByRole("button", { name: "Remove photo" }).click();
ph4.toast = await toastText(page);
ph4.draft = (await editSheet(page).getByRole("button", { name: "Add profile photo" }).innerText()).trim().slice(0, 2);
ph4.beforeSave = photoOf(uidA) === ph3.second;
await editSheet(page).getByRole("button", { name: "Save" }).click();
await editSheet(page).waitFor({ state: "detached" });
await settle(page, 800);
ph4.photo = photoOf(uidA);
ph4.files = filesOf(uidA);
ph4.header = (await avatarImgs(page.locator("main"))).length;
await pageB.goto(APP + pathA);
await settle(pageB, 800);
ph4.elsewhere = (await avatarImgs(pageB.locator("main"))).length;
check(
  "PH-4. Remove photo (\"Photo removed · tap Save to keep it\"), then Save: initials on your profile and for others, the profile has no photo and the file is gone",
  ph4.toast === "Photo removed · tap Save to keep it" && ph4.draft === "RD" && ph4.beforeSave && ph4.photo === "" && ph4.files === "" && ph4.header === 0 && ph4.elsewhere === 0,
  ph4,
);

// ── PH-10: at 320 px Move and scale fits; the slider and buttons are on screen. ──
const ph10 = {};
await page.setViewportSize({ width: 320, height: 568 });
await openEdit(page);
await editSheet(page).getByRole("button", { name: "Add profile photo" }).click();
await pickFile(page, "split.png");
await cropper(page).waitFor();
const inView = (loc) => loc.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
});
ph10.use = await inView(cropper(page).getByRole("button", { name: "Use photo" }));
ph10.cancel = await inView(cropper(page).getByRole("button", { name: "Cancel" }));
ph10.slider = await inView(cropper(page).getByRole("slider", { name: "Zoom" }));
ph10.frame = await inView(cropper(page).locator("[data-crop-frame]"));
ph10.scroll = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
// The title keeps clear of Cancel and Use photo.
ph10.titleClear = await cropper(page).evaluate((el) => {
  const r = (q) => el.querySelector(q).getBoundingClientRect();
  const t = el.querySelector("h2").getBoundingClientRect();
  const btns = [...el.querySelectorAll("button")].slice(0, 2).map((b) => b.getBoundingClientRect());
  return btns.every((b) => b.right + 4 <= t.left || t.right + 4 <= b.left);
});
await shot(page, "ph-10-320");
// PH-16: Cancel, Use photo and the zoom row aren't shaded by the circle's dimmed surround: the pixels in the middle of
// Use photo are its own yellow, and Cancel's text is near-white.
const ph16 = {};
{
  const probe = async (loc) => {
    const b = await loc.boundingBox();
    const buf = await page.screenshot({ clip: { x: b.x + b.width / 2 - 2, y: b.y + b.height / 2 - 2, width: 4, height: 4 } });
    return page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      const c = cv.getContext("2d");
      c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, img.width, img.height).data;
      let max = 0;
      for (let i = 0; i < d.length; i += 4) max = Math.max(max, (d[i] + d[i + 1] + d[i + 2]) / 3);
      return Math.round(max);
    }, `data:image/png;base64,${buf.toString("base64")}`);
  };
  ph16.use = await probe(cropper(page).getByRole("button", { name: "Use photo" }));
  ph16.cancel = await probe(cropper(page).getByRole("button", { name: "Cancel" }));
}
check("PH-16. Move and scale's Use photo and Cancel aren't shaded by the dimmed surround (their brightest pixels stay bright)", ph16.use > 170 && ph16.cancel > 170, ph16);
await cropper(page).getByRole("button", { name: "Cancel" }).click();
check("PH-10. At 320 × 568, Move and scale fits: the circle, the Zoom slider, Cancel and Use photo are all on screen and clear of the title, with no sideways scroll", Object.values(ph10).every(Boolean), ph10);

await browser.close();
cleanup();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
