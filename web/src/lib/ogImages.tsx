import { initials, SPORTS_EMOJI, themeHex } from "@/lib/format";

/**
 * Link previews in messages and social apps (sharing pack § 4, 5): the share images drawn on the server, in the white
 * look (the pictures' colours; a link preview has no look of its own). Portrait 1080 × 1920 like the saved images.
 * Plain flexbox only (next/og): colours as hex.
 */
export const OG_SIZE = { width: 1080, height: 1920 };
const K = OG_SIZE.width / 390;
const px = (n: number) => Math.round(n * K);
export const W = { page: "#ffffff", card: "#ffffff", border: "#e8e7ea", text: "#1b1626", text2: "#4a4358", muted: "#6e6680", pink: "#e0257f", pinkTint: "#fbe0ec", solid: "#1b1626", onSolid: "#ffffff", ink: "#17131f" };

export type OgStack = { title: string; emoji: string; color: string; picks: number; category: string | null; emojiSrc?: string | null };

/**
 * An emoji as a data: image (Twemoji, as next/og draws them), fetched here so a missing one can't break the picture:
 * null when it can't be had (the tile is then drawn without it).
 */
export async function emojiImage(emoji: string): Promise<string | null> {
  if (emoji === SPORTS_EMOJI) return sportsImage();
  const svg = await twemoji(emoji);
  return svg && `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function twemoji(emoji: string): Promise<string | null> {
  const cps = [...emoji].map((c) => c.codePointAt(0)!.toString(16));
  const code = (emoji.includes("\u200d") ? cps : cps.filter((c) => c !== "fe0f")).join("-");
  try {
    const r = await fetch(`https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${code}.svg`, { signal: AbortSignal.timeout(2500), cache: "force-cache" });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Sports' three balls (Explore pack § 4) as one picture: each a little over half size, top left, top right, bottom centre. */
async function sportsImage(): Promise<string | null> {
  const balls = await Promise.all(["⚾", "🏈", "🏀"].map(twemoji));
  if (balls.some((b) => !b)) return null;
  const at = [
    [0, 0],
    [15, 0],
    [7.5, 15],
  ];
  const inner = balls.map((b, i) => b!.replace(/<\?xml[^>]*>/, "").replace("<svg ", `<svg x="${at[i][0]}" y="${at[i][1]}" width="21" height="21" `)).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">${inner}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function Emoji({ src, size }: { src?: string | null; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img
  return src ? <img src={src} width={px(size)} height={px(size)} alt="" /> : null;
}

export function FootPill({ before, accent }: { before: string; accent: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", height: px(40), padding: `0 ${px(20)}px`, borderRadius: px(20), background: W.solid, fontSize: px(13), fontWeight: 700 }}>
      <span style={{ color: W.onSolid }}>{before}</span>
      <span style={{ color: W.pink, marginLeft: px(4) }}>{accent}</span>
    </div>
  );
}

/** The profile image (§ 2, picture 01). */
export function ProfileOg({ name, handle, photo, stacks, url }: { name: string; handle: string; photo: string | null; stacks: OgStack[]; url: string }) {
  const shown = stacks.slice(0, 4);
  const more = stacks.length - shown.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: "100%", background: W.page, color: W.text, fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", width: "100%", height: px(5), background: W.pink }} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          width: px(354),
          marginTop: px(35),
          padding: `${px(24)}px ${px(16)}px ${px(22)}px`,
          borderRadius: px(26),
          border: `${px(1)}px solid ${W.border}`,
          background: W.card,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px(64), height: px(64), borderRadius: px(32), border: `${px(3)}px solid ${W.pink}`, background: W.card }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img
            <img src={photo} width={px(54)} height={px(54)} style={{ borderRadius: px(27) }} alt="" />
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px(54), height: px(54), borderRadius: px(27), background: W.pinkTint, fontSize: px(21), fontWeight: 800 }}>
              {initials(name)}
            </div>
          )}
        </div>
        <div style={{ display: "flex", marginTop: px(16), fontSize: px(22), fontWeight: 800 }}>{name}</div>
        <div style={{ display: "flex", marginTop: px(4), fontSize: px(13.5), color: W.text2 }}>{`@${handle} · ${stacks.length} ${stacks.length === 1 ? "Stack" : "Stacks"}`}</div>
        <div style={{ display: "flex", alignSelf: "flex-start", marginTop: px(26), marginLeft: px(2), marginBottom: px(10), fontSize: px(10.5), fontWeight: 700, letterSpacing: px(1.2), color: W.muted }}>MY STACKS</div>
        {shown.length === 0 && <div style={{ display: "flex", padding: px(12), fontSize: px(14), color: W.text2 }}>No Stacks yet</div>}
        {shown.map((st, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              height: px(56),
              marginTop: i ? px(9) : 0,
              borderRadius: px(14),
              border: `${px(1)}px solid ${W.border}`,
              borderLeft: `${px(5)}px solid ${themeHex(st.color)}`,
              paddingLeft: px(11),
              paddingRight: px(14),
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px(34), height: px(34), borderRadius: px(9), background: themeHex(st.color) }}>
              <Emoji src={st.emojiSrc} size={18} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: px(12), overflow: "hidden" }}>
              <div style={{ display: "flex", fontSize: px(14.5), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{st.title}</div>
              <div style={{ display: "flex", fontSize: px(12), color: W.text2 }}>{`${st.picks} ${st.picks === 1 ? "pick" : "picks"}${st.category ? ` · ${st.category}` : ""}`}</div>
            </div>
            <div style={{ display: "flex", fontSize: px(16), color: W.muted }}>›</div>
          </div>
        ))}
        {more > 0 && <div style={{ display: "flex", marginTop: px(14), fontSize: px(13), fontWeight: 600, color: W.text2 }}>{`+ ${more} more`}</div>}
      </div>
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", marginBottom: px(70) }}>
        <FootPill before="See them all at" accent={url} />
      </div>
    </div>
  );
}

export type OgBucketItem = { heading: string; note: string | null; done: string | null };

/** The bucket image's first page (§ 3, picture 05): what fits of To do, then Done. */
export function BucketOg({ name, emojiSrc, color, ownerFirst, items, url }: { name: string; emojiSrc: string | null; color: string; ownerFirst: string; items: OgBucketItem[]; url: string }) {
  const hex = themeHex(color);
  const todo = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  // Room for about 430 units of rows on the first page.
  const todoShown: OgBucketItem[] = [];
  const doneShown: OgBucketItem[] = [];
  let room = 430;
  for (const i of todo) {
    room -= i.note ? 52 : 40;
    if (room < 0) break;
    todoShown.push(i);
  }
  if (todoShown.length) room -= 30;
  for (const i of done) {
    room -= 46;
    if (room < 0) break;
    doneShown.push(i);
  }
  const label = (t: string) => <div style={{ display: "flex", marginTop: px(16), marginBottom: px(6), fontSize: px(10.5), fontWeight: 700, letterSpacing: px(1.1), color: W.muted }}>{t}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: "100%", background: W.page, color: W.text, fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", width: "100%", height: px(5), background: hex }} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: px(354),
          marginTop: px(35),
          padding: `${px(28)}px ${px(16)}px ${px(16)}px`,
          borderRadius: px(26),
          border: `${px(1)}px solid ${W.border}`,
          background: W.card,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", padding: `0 ${px(2)}px` }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px(46), height: px(46), borderRadius: px(12), background: hex }}>
            <Emoji src={emojiSrc} size={24} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: px(14) }}>
            <div style={{ display: "flex", fontSize: px(10), fontWeight: 700, letterSpacing: px(1.1), color: W.muted }}>{`${ownerFirst.toUpperCase()}'S BUCKET LIST`}</div>
            <div style={{ display: "flex", fontSize: px(21), fontWeight: 800 }}>{name}</div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: px(64),
              height: px(64),
              borderRadius: px(32),
              border: `${px(6)}px solid ${done.length ? hex : "#f1f0f3"}`,
            }}
          >
            <div style={{ display: "flex", fontSize: px(16), fontWeight: 800 }}>{`${done.length}/${items.length}`}</div>
            <div style={{ display: "flex", fontSize: px(8), color: W.muted }}>DONE</div>
          </div>
        </div>
        {todoShown.length > 0 && label(`STILL TO DO · ${todo.length}`)}
        {todoShown.map((i, k) => (
          <div key={k} style={{ display: "flex", alignItems: "center", minHeight: px(i.note ? 52 : 40), borderTop: k ? `${px(1)}px solid ${W.border}` : "none", padding: `0 ${px(2)}px` }}>
            <div style={{ display: "flex", width: px(19), height: px(19), borderRadius: px(10), border: `${px(1.3)}px solid ${W.muted}` }} />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: px(14) }}>
              <div style={{ display: "flex", fontSize: px(14.5), fontWeight: 700 }}>{i.heading}</div>
              {i.note && <div style={{ display: "flex", fontSize: px(12), color: W.text2 }}>{i.note}</div>}
            </div>
          </div>
        ))}
        {doneShown.length > 0 && label(`DONE · ${done.length}`)}
        {doneShown.map((i, k) => (
          <div key={k} style={{ display: "flex", alignItems: "center", height: px(40), marginTop: k ? px(6) : 0, padding: `0 ${px(14)}px 0 ${px(12)}px`, borderRadius: px(14), background: hex, color: W.ink }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px(20), height: px(20), borderRadius: px(10), background: W.ink }}>
              <svg width={px(12)} height={px(12)} viewBox="0 0 24 24" fill="none" stroke={hex} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <div style={{ display: "flex", flex: 1, marginLeft: px(12), fontSize: px(14.5), fontWeight: 700 }}>{i.heading}</div>
            <div style={{ display: "flex", fontSize: px(12), fontWeight: 700 }}>{i.done}</div>
          </div>
        ))}
        {items.length === 0 && <div style={{ display: "flex", padding: px(16), fontSize: px(14), color: W.text2 }}>Nothing in this bucket yet.</div>}
      </div>
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", marginBottom: px(70) }}>
        <FootPill before="Make your own bucket list at" accent={url} />
      </div>
    </div>
  );
}
