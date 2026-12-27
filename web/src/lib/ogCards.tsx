import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { initials, themeHex } from "@/lib/format";
import { emojiImage } from "@/lib/ogEmoji";
import { TAGLINE } from "@/lib/linkMeta";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { GAP_SCALE, MARK } from "@/lib/tundraMark";

/**
 * Link previews (link previews pack, Dec 21): what a texted or posted Tundra link shows. A white card on a colour,
 * 1200 × 630, with the Tundra logo bottom right. Sizes and colours are the pack's reference HTML. Plain flexbox only
 * (next/og): every div with more than one child says display flex.
 */
export const OG_CARD = { width: 1200, height: 630 };
const C = { ink: "#1b1626", line: "#4a4358", muted: "#6e6680", check: "#17131f", lavender: "#c9b8ff", gold: "#f6c45d" };

/** Signed-out reads, so a preview can only ever show what anyone with the link can open. */
export const anonClient = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const font = (f: string) => readFile(join(process.cwd(), "assets/og-fonts", f));
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 700 | 800; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    // 400: a Stack's item names with its Bold turned off (stacks.bold_heads).
    ([400, 600, 700, 800] as const).flatMap((w) => [
      font(`dm-sans-latin-${w}-normal.woff`).then((data) => ({ name: "DM Sans", data, weight: w, style: "normal" as const })),
      font(`dm-sans-latin-ext-${w}-normal.woff`).then((data) => ({ name: "DM Sans", data, weight: w, style: "normal" as const })),
    ]).concat(font("ibm-plex-mono-latin-700-normal.woff").then((data) => ({ name: "Plex Mono", data, weight: 700 as const, style: "normal" as const }))),
  );
  return fonts;
}

/** The picture, with the pack's fonts; emoji in text are Twemoji, like the tiles. */
export async function cardResponse(el: ReactNode) {
  return new ImageResponse(el as React.ReactElement, { ...OG_CARD, fonts: await loadFonts(), emoji: "twemoji" });
}

// The gold bookmark with its white star, from the same paths as the app's logo (lib/tundraMark.ts).
const BOOKMARK = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><path d="${MARK.left.d}" fill="${MARK.left.fill}"/><path d="${MARK.right.d}" fill="${MARK.right.fill}"/><path d="${MARK.star.d}" fill="${MARK.star.fill}" stroke="${MARK.star.fill}" stroke-width="${MARK.star.stroke}" stroke-linejoin="round"/></svg>`,
).toString("base64")}`;

/** "Tundra" with the bookmark: word and icon sizes, the gap GAP_SCALE of the word's size (as TundraLogo). */
function Logo({ word, icon }: { word: number; icon: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: word, fontWeight: 800, letterSpacing: "-0.03em", color: C.ink }}>
      <span>Tundra</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img */}
      <img src={BOOKMARK} width={icon} height={icon} style={{ marginLeft: word * GAP_SCALE }} alt="" />
    </div>
  );
}

/** The emoji as a picture (Twemoji); when it couldn't be fetched the tile is drawn without it, so the picture still works. */
function Emoji({ src, size }: { src: string | null; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img
  return src ? <img src={src} width={size} height={size} alt="" /> : null;
}

/** The colour, the white card on it, and the logo at its bottom right. */
function Frame({ bg, children, centred = false }: { bg: string; children: ReactNode; centred?: boolean }) {
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", padding: "56px 64px", background: bg, fontFamily: "DM Sans", color: C.ink }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          position: "relative",
          width: 1072,
          height: 518,
          borderRadius: 40,
          background: "#ffffff",
          overflow: "hidden",
          ...(centred ? { justifyContent: "center", padding: "0 70px" } : { padding: "44px 52px" }),
        }}
      >
        {children}
        {!centred && (
          <div style={{ display: "flex", position: "absolute", right: 52, bottom: 40 }}>
            <Logo word={34} icon={42} />
          </div>
        )}
      </div>
    </div>
  );
}

const ONE_LINE = { display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } as const;

/** The 76 tile or photo, then the kicker and the line under it (left out when empty). */
function Header({ tile, kicker, line }: { tile: ReactNode; kicker: string; line: string | null }) {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      {tile}
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 20, width: 840 }}>
        <div style={{ ...ONE_LINE, fontSize: 22, fontWeight: 700, letterSpacing: "0.08em", color: C.muted }}>{kicker.toUpperCase()}</div>
        {line && <div style={{ ...ONE_LINE, marginTop: 4, fontSize: 24, fontWeight: 600, color: C.line }}>{line}</div>}
      </div>
    </div>
  );
}

function Tile({ size, radius, color, src, emojiSize }: { size: number; radius: number; color: string; src: string | null; emojiSize: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: size, height: size, borderRadius: radius, background: themeHex(color) }}>
      <Emoji src={src} size={emojiSize} />
    </div>
  );
}

// DM Sans 800's advance widths (per 1000 units) for " " to "~"; anything else counts as an average letter.
const W800 = [
  232, 315, 374, 862, 606, 913, 786, 201, 408, 408, 517, 582, 252, 579, 258, 430, 706, 369, 578, 604, 655, 623, 635, 537, 635, 635, 260, 283, 582, 582, 582, 540, 1050, 713, 641, 740, 709, 585, 558,
  780, 717, 276, 545, 660, 562, 890, 733, 785, 618, 785, 634, 606, 601, 687, 709, 1023, 676, 640, 581, 383, 430, 383, 682, 732, 237, 590, 658, 610, 657, 605, 374, 600, 622, 277, 277, 586, 271, 946, 621,
  612, 658, 657, 413, 535, 437, 621, 569, 826, 578, 609, 493, 475, 276, 475, 582,
];
const TITLE = { size: 66, width: 968 };
const wordWidth = (w: string) => [...w].reduce((n, ch) => n + ((W800[(ch.codePointAt(0) ?? 0) - 32] ?? 640) / 1000 - 0.03) * TITLE.size, 0);
/** How many lines the title takes (word wrap, as the picture does it): a 2-line title leaves room for 2 rows, not 3. */
export function titleLines(t: string) {
  const space = wordWidth(" ");
  let lines = 1,
    x = 0;
  for (const w of t.split(/\s+/).filter(Boolean)) {
    const ww = wordWidth(w);
    if (x && x + space + ww > TITLE.width) {
      lines++;
      x = ww;
    } else x += (x ? space : 0) + ww;
  }
  return lines;
}

function Title({ text }: { text: string }) {
  return (
    <div style={{ display: "block", marginTop: 26, fontSize: TITLE.size, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.05, lineClamp: 2, overflow: "hidden" }}>{text}</div>
  );
}

const rowCount = (title: string) => (titleLines(title) > 1 ? 2 : 3);

function Rows({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", flexDirection: "column", marginTop: 24 }}>{children}</div>;
}

/** The row's name: 30 / 700, one line (400 for a Stack whose Bold is off). */
function RowName({ text, color = C.ink, regular = false }: { text: string; color?: string; regular?: boolean }) {
  return <div style={{ ...ONE_LINE, flexShrink: 1, fontSize: 30, fontWeight: regular ? 400 : 700, color }}>{text}</div>;
}

/** `regular`: the Stack's Bold is off (Javonie, Dec 27), so its item names aren't bold here either. */
export type CardPick = { num: string; name: string; regular?: boolean };
/** A Stack's link preview (pack 02). */
export function StackCard({ title, emojiSrc, color, category, picks, by, first }: { title: string; emojiSrc: string | null; color: string; category: string | null; picks: number; by: string; first: CardPick[] }) {
  const kicker = [category, `${picks} ${picks === 1 ? "pick" : "picks"}`].filter(Boolean).join(" · ");
  return (
    <Frame bg={themeHex(color)}>
      <Header tile={<Tile size={76} radius={22} color={color} src={emojiSrc} emojiSize={42} />} kicker={kicker} line={`by ${by}`} />
      <Title text={title} />
      <Rows>
        {first.slice(0, rowCount(title)).map((p, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", padding: "9px 0" }}>
            <div style={{ display: "flex", flexShrink: 0, width: 34, marginRight: 20, fontFamily: "Plex Mono", fontSize: 22, fontWeight: 700, color: C.muted }}>{p.num}</div>
            <RowName text={p.name} regular={p.regular} />
          </div>
        ))}
      </Rows>
    </Frame>
  );
}

export type CardStack = { title: string; emojiSrc: string | null; color: string; picks: number };
/** A profile's link preview (pack 03): their first Public Stacks, pinned first. */
export function ProfileCard({ name, handle, photo, bio, count, stacks }: { name: string; handle: string; photo: string | null; bio: string | null; count: number; stacks: CardStack[] }) {
  const avatar = photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img
    <img src={photo} width={76} height={76} style={{ borderRadius: 38, objectFit: "cover", flexShrink: 0 }} alt="" />
  ) : (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: 76, height: 76, borderRadius: 38, background: C.lavender, fontSize: 28, fontWeight: 800, color: C.check }}>
      {initials(name)}
    </div>
  );
  return (
    <Frame bg={C.lavender}>
      <Header tile={avatar} kicker={`@${handle} · ${count} ${count === 1 ? "Stack" : "Stacks"}`} line={bio} />
      <Title text={name} />
      <Rows>
        {stacks.length === 0 && (
          <div style={{ display: "flex", padding: "7px 0" }}>
            <RowName text="No Stacks yet" color={C.muted} />
          </div>
        )}
        {stacks.slice(0, rowCount(name)).map((st, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", padding: "7px 0" }}>
            <Tile size={40} radius={12} color={st.color} src={st.emojiSrc} emojiSize={22} />
            <div style={{ display: "flex", alignItems: "center", marginLeft: 18, maxWidth: 900 }}>
              <RowName text={st.title} />
              <div style={{ display: "flex", flexShrink: 0, marginLeft: 18, fontSize: 22, fontWeight: 600, color: C.muted }}>{`${st.picks} ${st.picks === 1 ? "pick" : "picks"}`}</div>
            </div>
          </div>
        ))}
      </Rows>
    </Frame>
  );
}

export type CardItem = { name: string; done: boolean };
/** A list's link preview (pack 04): to-dos first, then done ones, never struck through. */
export function ListCard({ name, emojiSrc, color, ownerFirst, items }: { name: string; emojiSrc: string | null; color: string; ownerFirst: string; items: CardItem[] }) {
  const hex = themeHex(color);
  const done = items.filter((i) => i.done).length;
  return (
    <Frame bg={hex}>
      <Header tile={<Tile size={76} radius={22} color={color} src={emojiSrc} emojiSize={42} />} kicker={`List · ${done} of ${items.length} done`} line={`${ownerFirst}’s list`} />
      <Title text={name} />
      <Rows>
        {items.slice(0, rowCount(name)).map((it, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", padding: "8px 0" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                width: 30,
                height: 30,
                borderRadius: 15,
                border: `2.5px solid ${it.done ? hex : C.ink}`,
                background: it.done ? hex : "#ffffff",
                marginRight: 18,
              }}
            >
              {it.done && (
                <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={C.check} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </div>
            <RowName text={it.name} />
          </div>
        ))}
      </Rows>
    </Frame>
  );
}

const DEFAULT_TILES: [string, string][] = [
  ["🍜", "#f6c45d"],
  ["🎧", "#ff9ecb"],
  ["✈️", "#8fe0b8"],
  ["🍜", "#ffb199"],
  ["📚", "#a9c7ff"],
  ["🌿", "#dde07c"],
];
/** The home page's and every other page's preview (pack 05); also what a private or missing thing shows. */
export async function defaultCard() {
  const srcs = await Promise.all(DEFAULT_TILES.map(([e]) => emojiImage(e)));
  return cardResponse(
    <Frame bg={C.gold} centred>
      <Logo word={92} icon={115} />
      <div style={{ display: "flex", marginTop: 22, fontSize: 40, fontWeight: 600, letterSpacing: "-0.01em", color: C.line }}>{TAGLINE}</div>
      <div style={{ display: "flex", marginTop: 46 }}>
        {DEFAULT_TILES.map(([, color], i) => (
          <div key={i} style={{ display: "flex", marginRight: 14 }}>
            <Tile size={64} radius={18} color={color} src={srcs[i]} emojiSize={34} />
          </div>
        ))}
      </div>
    </Frame>,
  );
}
