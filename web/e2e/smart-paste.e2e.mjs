// Smart paste (Javonie, Jan 2 2027; smart paste pack), in the signed-out editor (no database): a pasted list becomes
// items and sections with link names kept; the message and its Undo; the editor's Undo in one step; Paste as plain
// text; pasting into words already there; one line; paragraphs; the blank Stack's paste box (pastes, refused, nothing
// copied); the app's limits; Tips. With OUT set, a before (today's paste) and after picture for each app in the list.
//
//   APP_URL=http://localhost:3000 [OUT=<dir>/] node web/e2e/smart-paste.e2e.mjs
import { createRequire } from "node:module";
import { APPS } from "./smart-paste-fixtures.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const APP = process.env.APP_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(APP).hostname)) {
  console.error("refusing to run: APP_URL isn't local");
  process.exit(2);
}
const OUT = process.env.OUT || "";
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", m);
};
const b = await chromium.launch();

async function open({ phone = true, dark = false, clipboard = true } = {}) {
  const ctx = await b.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: 2,
    colorScheme: dark ? "dark" : "light",
  });
  if (clipboard) await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("page error:", e.message));
  await p.goto(APP + "/new", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(900);
  if (dark) await p.evaluate(() => document.documentElement.setAttribute("data-scheme", "dark"));
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  return { ctx, p };
}
/** A paste event with a formatted and a plain version, on the element `sel` (focused first). */
const paste = (p, sel, html, text) =>
  p.evaluate(
    ([sel, html, text]) => {
      const el = document.querySelector(sel);
      el.focus();
      const dt = new DataTransfer();
      if (html) dt.setData("text/html", html);
      dt.setData("text/plain", text);
      const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      // No smart paste: the browser's own paste would put the plain text in.
      if (!ev.defaultPrevented) document.execCommand("insertText", false, text);
    },
    [sel, html ?? null, text],
  );
/** The Stack as the guest draft keeps it. */
const draft = (p) =>
  p.evaluate(() => {
    const g = JSON.parse(localStorage.getItem("stack-guest-draft") || "{}");
    const c = g.content ?? g;
    return { title: c.title ?? "", sections: c.sections ?? [] };
  });
const summary = async (p) => {
  await p.waitForTimeout(1300);
  const d = await draft(p);
  const lines = d.sections.flatMap((s) => s.lines ?? []);
  return {
    title: d.title,
    sections: d.sections.filter((s) => s.label).map((s) => s.label),
    items: lines.map((l) => l.text),
    subs: lines.map((l) => l.note ?? l.sub ?? ""),
    links: lines.flatMap((l) => l.textLinks ?? []),
    lines,
  };
};
const headSel = '[aria-label="Item heading"]';

// ── Each app: what it becomes (and before / after pictures) ──
for (const [app, f] of Object.entries(APPS)) {
  // Before: today's paste (the plain text, lines joined) into the first item.
  if (OUT) {
    const { ctx, p } = await open();
    await p.locator("[data-line-box], [data-row-id]").first().click();
    await p.locator(headSel).first().waitFor();
    await p.keyboard.down("Control");
    await p.keyboard.down("Shift");
    await p.keyboard.press("v");
    await p.keyboard.up("Shift");
    await p.keyboard.up("Control");
    await paste(p, headSel, f.html, f.text);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}${app}-before.png` });
    await ctx.close();
  }
  const { ctx, p } = await open();
  await paste(p, '[data-fid="title"]', f.html, f.text);
  await p.waitForTimeout(400);
  const s = await summary(p);
  const e = f.expect;
  ok(s.items.length === e.items && s.sections.length === e.sections && s.links.length + s.lines.filter((l) => /https?:\/\//.test(l.text + (l.note ?? ""))).length === e.links && s.title === e.title, `${app}: ${e.items} items, ${e.sections} sections, ${e.links} links, title "${e.title}" (${JSON.stringify({ t: s.title, sec: s.sections, items: s.items, subs: s.subs, links: s.links.length })})`);
  ok(await p.evaluate(() => !window.__pwned), `${app}: no script from the copy ran`);
  ok(!s.items.concat(s.subs).some((t) => /SECRET|<|>|javascript:/i.test(t)), `${app}: no hidden words or code got in`);
  ok(s.links.every((k) => /^https?:\/\//.test(k.url)), `${app}: only http(s) links`);
  if (OUT) await p.screenshot({ path: `${OUT}${app}-after.png` });
  await ctx.close();
}

// ── The pack's example, the message, Undo ──
{
  const { ctx, p } = await open();
  const f = APPS["google-docs"];
  await paste(p, '[data-fid="title"]', f.html, f.text);
  await p.waitForTimeout(400);
  const note = p.locator("[data-paste-note]");
  ok((await note.innerText()).replace(/\s+/g, " ").trim() === "Your list is ready 7 items in 3 sections, links included Undo", `message: "${(await note.innerText()).replace(/\s+/g, " ")}"`);
  ok((await note.getAttribute("role")) === "status" && (await note.getAttribute("aria-live")) === "polite", "message: screen readers hear it (status, polite)");
  let s = await summary(p);
  const garage = s.lines.find((l) => l.text === "Gothic Seasonal Garage");
  ok(garage && (garage.note ?? garage.sub) === "needs Tractor Mod" && garage.textLinks?.[0]?.words === "Gothic Seasonal Garage", `linked name - note: name + note (${JSON.stringify(garage)})`);
  ok(s.lines.find((l) => l.text === "Sounds of the Valley")?.textLinks?.[0]?.url === "https://www.nexusmods.com/stardewvalley/mods/5765", "Google's redirect link: the real address kept");
  ok(s.items.includes("Medieval Stable") && s.items.includes("Back up your save first"), "bullets and numbers dropped");
  ok(s.items.includes("https://example.com/mods/4542"), "a bare address stays as written (shown shortened)");
  const nb = await note.boundingBox();
  const fb = await p.getByRole("button", { name: /Finalize/ }).boundingBox();
  ok(nb.y + nb.height <= fb.y, `message sits above Finalize (${Math.round(nb.y + nb.height)} <= ${Math.round(fb.y)})`);
  if (OUT) await p.screenshot({ path: `${OUT}example-phone-message.png` });
  // The message's Undo: back to the blank Stack, then the text pasted the ordinary way.
  await note.getByRole("button", { name: "Undo" }).click();
  await p.waitForTimeout(300);
  s = await summary(p);
  ok(!(await note.count()) && s.sections.length === 0 && (await p.locator('[data-fid="title"]').inputValue()).startsWith("Audio Sounds of the Valley Buildings"), `message Undo: list gone, text pasted the ordinary way (title "${(await p.locator('[data-fid="title"]').inputValue()).slice(0, 40)}…")`);
  await ctx.close();
}
{
  // The editor's own Undo (⌘Z): one step.
  const { ctx, p } = await open({ phone: false });
  await p.locator("[data-row-id]").first().click();
  await p.locator(headSel).first().waitFor();
  await paste(p, headSel, APPS["apple-notes"].html, APPS["apple-notes"].text);
  await p.waitForTimeout(300);
  ok((await summary(p)).items.length === 5, "into the first (empty) item: 5 items");
  await p.locator("body").click({ position: { x: 5, y: 400 } });
  await p.keyboard.press("Control+z");
  await p.waitForTimeout(300);
  let s = await summary(p);
  ok(s.items.filter(Boolean).length === 0 && !s.title, `⌘Z undoes the whole paste in one step (${JSON.stringify(s.items)}, "${s.title}")`);
  await p.keyboard.press("Control+Shift+z");
  s = await summary(p);
  ok(s.items.length === 5, "⌘⇧Z brings it back");
  await ctx.close();
}
{
  // Message timing, and it doesn't cover the item being edited (it sits above the bottom bar).
  const { ctx, p } = await open();
  await paste(p, '[data-fid="title"]', null, "one\ntwo\nthree");
  await p.waitForTimeout(6500);
  ok((await p.locator("[data-paste-note]").count()) === 1, "message still up at 6.5 s");
  await p.waitForTimeout(2200);
  ok((await p.locator("[data-paste-note]").count()) === 0, "message gone by 8.7 s");
  await ctx.close();
}

// ── When it runs, and when it doesn't ──
{
  const { ctx, p } = await open();
  // Paste as plain text: as today.
  await p.keyboard.press("Control+Shift+v").catch(() => {});
  await paste(p, '[data-fid="title"]', null, "alpha\nbeta\ngamma");
  let s = await summary(p);
  ok(s.title === "alpha beta gamma" && s.items.filter(Boolean).length === 0, `Paste as plain text (⌘⇧V): ordinary paste ("${s.title}")`);
  await ctx.close();
}
{
  const { ctx, p } = await open();
  // Paragraphs aren't split.
  const para = "We spent a whole week wandering around the old town, eating far too much and walking everywhere we could.\nThe second half of the trip was quieter: long mornings, the beach, and a lot of reading in the shade.";
  await p.locator("[data-row-id]").first().click();
  await paste(p, headSel, null, para);
  let s = await summary(p);
  ok(s.items.length === 1 && s.items[0].startsWith("We spent a whole week") && s.items[0].includes("The second half"), "paragraphs: pasted as today (one item)");
  await ctx.close();
}
{
  const { ctx, p } = await open();
  // One line that's a named link: one item, name kept.
  await p.locator("[data-row-id]").first().click();
  await paste(p, headSel, `<a href="https://www.nexusmods.com/stardewvalley/mods/5765">Sounds of the Valley</a>`, "Sounds of the Valley");
  let s = await summary(p);
  ok(s.items.length === 1 && s.items[0] === "Sounds of the Valley" && s.links[0]?.words === "Sounds of the Valley", `one line: one item, link name kept (${JSON.stringify(s.lines[0])})`);
  // Into the middle of words already there: as today, link name kept.
  await p.locator(headSel).first().evaluate((e) => e.setSelectionRange(7, 7));
  await paste(p, headSel, `<a href="https://a.example.com/x">big</a> `, "big ");
  s = await summary(p);
  ok(s.items[0] === "Sounds big of the Valley" && s.links.length === 1, `mid-item: words in as today; inside linked words they join that link (${JSON.stringify(s.lines[0])})`);
  await ctx.close();
}
{
  const { ctx, p } = await open();
  await p.locator("[data-row-id]").first().click();
  await p.locator(headSel).first().fill("Ramen spots");
  await p.locator(headSel).first().evaluate((e) => e.setSelectionRange(11, 11));
  await paste(p, headSel, `<p><a href="https://fuunji.com">Fuunji</a></p><p>Ichiran</p>`, "Fuunji\nIchiran");
  const s = await summary(p);
  ok(s.items.length === 1 && s.items[0] === "Ramen spotsFuunji Ichiran" && s.links[0]?.words === "Fuunji", `list into an item with words: one line as today, link name kept (${JSON.stringify(s.lines[0])})`);
  await ctx.close();
}

// ── Limits ──
{
  const { ctx, p } = await open();
  const many = Array.from({ length: 25 }, (_, i) => `Item ${i + 1}`).join("\n");
  await paste(p, '[data-fid="title"]', null, many);
  await p.waitForTimeout(300);
  let s = await summary(p);
  ok(s.items.length === 20 && s.items[19] === "Item 20", `25 items: the first 20 added (${s.items.length})`);
  ok((await p.locator("[data-paste-note]").innerText()).includes("Added the first 20 of 25 items"), "message: Added the first 20 of 25 items");
  await ctx.close();
}
{
  const { ctx, p } = await open();
  const secs = Array.from({ length: 7 }, (_, i) => `Part ${i + 1}:\nthing ${i + 1}`).join("\n");
  await paste(p, '[data-fid="title"]', null, secs);
  await p.waitForTimeout(300);
  const s = await summary(p);
  ok(s.sections.length === 5 && s.items.length === 7, `7 sections: 5 added, every item kept (${JSON.stringify(s.sections)}, ${s.items.length})`);
  ok((await p.locator("[data-paste-note]").innerText()).includes("Only 5 sections fit"), "message says only 5 sections fit");
  await ctx.close();
}
{
  const { ctx, p } = await open();
  await paste(p, '[data-fid="title"]', null, "a https://a.com https://b.com https://c.com https://d.com\nAn item heading that is a fairly long list line and certainly goes past the eighty character limit\nc");
  await p.waitForTimeout(300);
  const s = await summary(p);
  ok(s.items[0] === "a https://a.com https://b.com https://c.com", `past 3 links: later address left out (${s.items[0]})`);
  ok((await p.locator("[data-paste-note]").innerText()).includes("Some links were left out"), "message says some links were left out");
  ok(s.items[1].length <= 80 && (s.items[1] + " " + s.subs[1]) === "An item heading that is a fairly long list line and certainly goes past the eighty character limit", `long line: heading up to 80, the rest in the subheading ("${s.items[1]}" | "${s.subs[1]}")`);
  await ctx.close();
}

// ── Javonie's review (Jan 2 2027) ──
{
  // The message's Undo can't take later edits back: any edit after the paste takes the message away.
  const { ctx, p } = await open();
  await paste(p, '[data-fid="title"]', APPS["google-docs"].html, APPS["google-docs"].text);
  await p.waitForTimeout(300);
  ok((await p.locator("[data-paste-note]").count()) === 1, "review 1: message up after the paste");
  await p.locator('[data-fid="title"]').click();
  await p.keyboard.type("My mods");
  await p.waitForTimeout(300);
  ok((await p.locator("[data-paste-note]").count()) === 0, "review 1: editing the title takes the message (and its Undo) away");
  const s = await summary(p);
  ok(s.title === "My mods" && s.items.length === 7, `review 1: the new title and the list both stay ("${s.title}", ${s.items.length})`);
  await ctx.close();
}
{
  // A link shown as its address without https:// ("example.com/path") keeps its link.
  const { ctx, p } = await open();
  await paste(p, '[data-fid="title"]', `<p><a href="https://example.com/path">example.com/path</a></p><p><a href="https://www.example.org/">https://www.example.org/</a></p><p>Third</p>`, "example.com/path\nhttps://www.example.org/\nThird");
  await p.waitForTimeout(300);
  const s = await summary(p);
  const first = s.lines[0];
  ok(first.text === "example.com/path" && first.textLinks?.[0]?.url === "https://example.com/path" && first.textLinks[0].words === "example.com/path", `review 2: "example.com/path" keeps its link (${JSON.stringify(first)})`);
  ok(s.lines[1].text === "https://www.example.org/" && !(s.lines[1].textLinks ?? []).length, "review 2: a full address stays as written (counted as a link by itself)");
  await ctx.close();
}
{
  // A 100-character unbroken heading is cut to 80; the rest starts the subheading.
  const { ctx, p } = await open();
  const word = "Supercalifragilistic".repeat(5);
  await paste(p, '[data-fid="title"]', null, `${word}\nsecond`);
  await p.waitForTimeout(300);
  const s = await summary(p);
  ok(s.items[0].length === 80 && s.items[0] + s.subs[0] === word, `review 3: unbroken 100-character heading cut at 80 (${s.items[0].length} + ${s.subs[0].length})`);
  await ctx.close();
}
{
  // A fourth named link on one line: its words stay, without the link, and the message says so.
  const { ctx, p } = await open();
  const four = ["One", "Two", "Three", "Four"].map((w, i) => `<a href="https://l${i}.example.com/">${w}</a>`).join(" and ");
  await paste(p, '[data-fid="title"]', `<p>${four}</p><p>Next</p>`, "One and Two and Three and Four\nNext");
  await p.waitForTimeout(300);
  const s = await summary(p);
  ok(s.items[0] === "One and Two and Three and Four" && (s.lines[0].textLinks ?? []).length === 3, `review 3: 4 named links: 3 kept, the words of the 4th stay (${JSON.stringify(s.lines[0].textLinks?.map((k) => k.words))})`);
  ok((await p.locator("[data-paste-note]").innerText()).includes("Some links were left out"), "review 3: message says some links were left out");
  // The same into an item's words (one line): the app's links message.
  await p.locator("[data-row-id]").last().click();
  await p.locator(headSel).last().waitFor();
  await p.locator(headSel).last().evaluate((e) => e.setSelectionRange(e.value.length, e.value.length));
  await paste(p, `${headSel}:focus`, four, "One and Two and Three and Four");
  await p.waitForTimeout(200);
  ok(await p.getByText("A pick can have up to 3 links").isVisible(), "review 3: pasting a 4th named link into words says the limit");
  await ctx.close();
}

// ── The paste box ──
for (const [name, opts] of [
  ["phone", { phone: true }],
  ["desktop", { phone: false }],
  ["phone-dark", { phone: true, dark: true }],
  ["desktop-dark", { phone: false, dark: true }],
]) {
  const { ctx, p } = await open(opts);
  const box = p.locator("[data-paste-box]");
  ok((await box.innerText()).replace(/\s+/g, " ").trim() === "Paste a list you already have From Notes, Docs or a text. We'll turn it into items, up to 20 items in 5 sections.", `${name}: box words (${(await box.innerText()).replace(/\s+/g, " ")})`);
  const ab = await p.getByRole("button", { name: /Add item/ }).boundingBox();
  const bb = await box.boundingBox();
  ok(bb.y > ab.y + ab.height, `${name}: box under Add item`);
  if (OUT) await p.screenshot({ path: `${OUT}box-${name}.png` });
  // Nothing copied.
  await p.evaluate(() => navigator.clipboard.writeText(""));
  await box.click();
  await p.waitForTimeout(300);
  ok(await p.getByText("Copy a list first, then tap here").isVisible(), `${name}: nothing copied: "Copy a list first, then tap here"`);
  // A formatted list on the clipboard.
  const f = APPS["google-docs"];
  await p.evaluate(([h, t]) => navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([h], { type: "text/html" }), "text/plain": new Blob([t], { type: "text/plain" }) })]), [f.html, f.text]);
  await box.click();
  await p.waitForTimeout(500);
  const s = await summary(p);
  ok(s.items.length === 7 && s.sections.length === 3, `${name}: the box pastes the list (${s.items.length} items)`);
  ok(!(await box.count()), `${name}: box gone once there are items`);
  if (OUT) await p.screenshot({ path: `${OUT}pasted-${name}.png` });
  // Keyboard: the box is a button (focusable, Enter works) — checked on a fresh page.
  await ctx.close();
}
{
  // Refused: the cursor goes to the first item and the message says to paste there.
  const { ctx, p } = await open({ clipboard: false });
  await p.evaluate(() => {
    navigator.clipboard.read = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await p.locator("[data-paste-box]").click();
  await p.waitForTimeout(400);
  ok(await p.getByText("Now paste your list here").isVisible(), 'refused: "Now paste your list here"');
  ok(await p.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Item heading"), "refused: cursor in the first item");
  // Then pasting there works.
  await paste(p, headSel, null, "one\ntwo");
  ok((await summary(p)).items.length === 2, "refused, then pasted into the item: 2 items");
  ok((await p.locator("[data-paste-box]").count()) === 0, "box gone with items");
  // Deleting them all brings the box back.
  await p.keyboard.press("Control+z");
  await p.waitForTimeout(300);
  await p.locator("body").click({ position: { x: 5, y: 700 } });
  await p.waitForTimeout(300);
  ok((await p.locator("[data-paste-box]").count()) === 1, "box back once the Stack is empty again");
  await ctx.close();
}
{
  // Keyboard: Tab reaches the box; Enter pastes.
  const { ctx, p } = await open({ phone: false });
  await p.evaluate(([h, t]) => navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([h], { type: "text/html" }), "text/plain": new Blob([t], { type: "text/plain" }) })]), [APPS.notion.html, APPS.notion.text]);
  await p.locator("[data-paste-box]").focus();
  await p.keyboard.press("Enter");
  await p.waitForTimeout(500);
  ok((await summary(p)).items.length === 4, "keyboard: Enter on the box pastes");
  await ctx.close();
}

// ── Tips ──
for (const phone of [false, true]) {
  const { ctx, p } = await open({ phone });
  if (phone) {
    await p.locator("[data-row-id]").first().click();
    await p.getByRole("button", { name: "Tips" }).click();
    await p.waitForTimeout(300);
  }
  const tips = p.locator("#editor-tips, [id*=tips]").first();
  const first = (await tips.innerText()).split("\n").map((t) => t.trim()).filter(Boolean);
  ok(first.includes("Paste") && first.indexOf("Paste") < first.indexOf("Enter"), `${phone ? "phone" : "desktop"} Tips: Paste at the top (${first.slice(0, 4).join(" | ")})`);
  ok(await tips.getByText("Paste a whole list and each line becomes an item").isVisible(), `${phone ? "phone" : "desktop"} Tips: its words`);
  if (OUT) await p.screenshot({ path: `${OUT}tips-${phone ? "phone" : "desktop"}.png` });
  await ctx.close();
}

await b.close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
