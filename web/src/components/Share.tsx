"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BackOverlay from "./BackOverlay";
import { InOverlayHost } from "./OverlayHost";
import { useEngagement, useVisibility } from "@/lib/store";
import type { Stack } from "@/lib/types";
import { useToast } from "./AppProviders";
import { ShareIcon } from "./icons";
import { drawShareImage, layoutPlain, loadAvatar, measureShareCard, PAGE_H, PAGE_W, paginate, plainColours, resolveFonts, shareImagePng, type ShareImageSet } from "./ShareImages";
import ss from "./ShareSheet.module.css";
import sc from "./ShareCard.module.css";
import { CardIntro, CardPicks } from "./ShareCard";
import { DescriptionText } from "./StackView";
import { DateRange } from "./PickDates";
import Avatar from "./Avatar";
import { flatten, fmtCount, stackDates, stackDays, stackTheme, timeAgo, type FlatLine } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { photoUrl } from "@/lib/photo";

const stackUrl = (stack: Stack) => `${window.location.origin}${stackPath(stack)}`;

/**
 * The share arrow in an action row; opens the share sheet. For your own private
 * stack it calls `onPrivate` instead (to offer making it shareable).
 */
export function ShareButton({ stack, className, size = 16, onPrivate, label }: { stack: Stack; className: string; size?: number; onPrivate?: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const visibility = useVisibility(stack);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} className={className} onClick={() => (visibility === "private" && onPrivate ? onPrivate() : setOpen(true))} aria-label="Share">
        {label}
        <ShareIcon size={size} />
      </button>
      {/* Back, Escape and the backdrop close it where it was opened (the feed stays on the same Stack). */}
      {open && (
        <InOverlayHost>
          <BackOverlay name="shareSheet" onClosed={() => setOpen(false)} returnTo={button}>
            {(close) => <ShareSheet stack={stack} onClose={() => close()} />}
          </BackOverlay>
        </InOverlayHost>
      )}
    </>
  );
}

/**
 * The share sheet (Dec 6 handoff, project/party-mode/sharing-dec6): 📸 Images and 🔗 Link tabs, opening on Images.
 * Images: the share images in a row that snaps image by image, then Share… and Save (safe zones and the caption
 * removed, Dec 14).
 * Link: a browser-frame preview of the link page at about 90%, then the address as a blue link that copies (Open page
 * removed, Dec 14; Add to bio, Dec 6).
 */
export function ShareSheet({ stack, onClose }: { stack: Stack; onClose: () => void }) {
  const toast = useToast();
  const unlisted = useVisibility(stack) === "unlisted";
  const e = useEngagement(stack);
  const [tab, setTab] = useState<"images" | "link">("images");
  const [images, setImages] = useState<ShareImageSet | null>(null);
  const [busy, setBusy] = useState(false);
  // The image the row is on, for the arrows (Dec 14).
  const [at, setAt] = useState(0);
  const pagesRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const url = stackUrl(stack);
  const shortUrl = url.replace(/^https?:\/\//, "");
  const theme = stackTheme(stack);
  const lines = useMemo(() => flatten(stack), [stack]);
  const comments = stack.comments?.length ?? stack.comment_count ?? 0;
  const { likes, saves, reposts } = e;
  const base = stack.slug || slug(stack.title) || "stack";
  // Read once when Share opens: the images follow the look this browser is in.
  const [plainLook] = useState(() => typeof document !== "undefined" && document.documentElement.dataset.look === "plain");

  // The images are measured from the off-screen card once the page fonts it uses have loaded.
  useEffect(() => {
    let live = true;
    const root = measureRef.current;
    if (!root) return;
    (async () => {
      const fonts = resolveFonts();
      await Promise.all([`800 24px ${fonts.display}`, `800 18px ${fonts.display}`, `900 17px ${fonts.display}`, `400 12px ${getComputedStyle(root).getPropertyValue("--mono") || "monospace"}`].map((f) => document.fonts.load(f).catch(() => [])));
      await document.fonts.ready;
      // The author's photo (9c): drawn once it has loaded; one that fails leaves the avatar's circle.
      if (measureRef.current) await Promise.all([...measureRef.current.querySelectorAll("img"), ...(headRef.current?.querySelectorAll("img") ?? [])].map((im) => im.decode().catch(() => {})));
      // Plain draws the creator's avatar itself: their photo is loaded here and waited for (initials if none or it fails).
      const avatar = plainLook ? await loadAvatar(stack.author.photo ? photoUrl(stack.author.photo) : null) : null;
      if (!live || !measureRef.current) return;
      // The plain look (plan row 9, pack 06, 07, 37): the look's own colours, white or black, and its own layout.
      const plain = plainLook ? plainColours(measureRef.current, stack, theme.color, avatar) : null;
      const plainLayout = plainLook && headRef.current ? layoutPlain(headRef.current, measureRef.current) : null;
      const m = plainLayout ? null : measureShareCard(measureRef.current);
      setImages({
        plain,
        plainLayout,
        title: stack.title,
        pages: plainLayout ? plainLayout.pages.map((pg) => ({ start: 0, end: 0, first: pg.first, last: pg.last, cardH: 0 })) : paginate(m!),
        ops: m?.ops ?? [],
        theme,
        picks: lines.length,
        ago: timeAgo(stack.published_at),
        counts: { comments: fmtCount(comments), likes: fmtCount(likes), saves: fmtCount(saves), reposts: fmtCount(reposts) },
        fonts,
      });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured once per Stack and count change
  }, [stack, likes, saves, reposts, comments]);

  const n = images?.pages.length ?? 1;

  /** One image's step in the row: its width and the gap. */
  const step = () => {
    const row = pagesRef.current;
    const first = row?.firstElementChild as HTMLElement | null;
    return row && first ? first.offsetWidth + (parseFloat(getComputedStyle(row).columnGap) || 0) : 1;
  };
  const go = (d: number) => pagesRef.current?.scrollBy({ left: d * step(), behavior: "smooth" });

  async function copyText(text: string, ok: string, fail: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(ok);
      return true;
    } catch {
      toast(fail);
      return false;
    }
  }

  async function blobs() {
    if (!images) return null;
    return Promise.all(images.pages.map((_, i) => shareImagePng(images, i)));
  }
  const names = () => Array.from({ length: n }, (_, i) => `${base}-${i + 1}.png`);

  /** The images to Photos: the share sheet with the files on phones, a download each on desktop. */
  async function saveFiles(files: Blob[]) {
    const r = await saveImageFiles(files, names());
    if (r === "downloaded") {
      onClose();
      toast(n > 1 ? `${n} images saved` : "Image saved");
    } else if (r === "shared") onClose();
    else if (r === "failed") toast(n > 1 ? "Couldn't save the images" : "Couldn't save the image");
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const files = await blobs();
      if (files) await saveFiles(files);
    } catch {
      toast(n > 1 ? "Couldn't save the images" : "Couldn't save the image");
    } finally {
      setBusy(false);
    }
  }

  /** Share…: all the images to the system share sheet (TikTok, Instagram and the rest are there); downloads them where
   *  the browser can't share files. */
  async function shareFiles() {
    if (busy) return;
    setBusy(true);
    try {
      const files = await blobs();
      if (!files) return;
      const list = files.map((b, i) => new File([b], names()[i], { type: "image/png" }));
      if (navigator.canShare?.({ files: list })) {
        const r = await systemShare({ files: list });
        if (r === "shared") onClose();
        else if (r === "failed") toast("Couldn't open sharing");
      } else {
        await saveFiles(files);
      }
    } catch {
      toast("Couldn't open sharing");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ss.scrim} onClick={onClose}>
      <ShareCardMeasure ref={measureRef} headRef={headRef} stack={stack} lines={lines} plain={plainLook} />
      {/* The dark space around the close button and tabs closes the sheet too. */}
      <div className={ss.top}>
        <button type="button" className={ss.close} onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className={ss.tabs} role="tablist" aria-label="Share as" onClick={(ev) => ev.stopPropagation()}>
          <button type="button" role="tab" aria-selected={tab === "images"} className={ss.tab} onClick={() => setTab("images")}>
            <span aria-hidden>📸</span> Images
          </button>
          <button type="button" role="tab" aria-selected={tab === "link"} className={ss.tab} onClick={() => setTab("link")}>
            <span aria-hidden>🔗</span> Link
          </button>
        </div>
      </div>
      <div className={ss.stage}>
        {tab === "link" && (
          // The link page as visitors get it, in a browser frame at about 90% (Dec 14; was 77%). It scrolls.
          <div className={ss.browser} onClick={(ev) => ev.stopPropagation()}>
            <div className={ss.browserBar}>
              <span aria-hidden>🔒</span>
              <span className={ss.browserUrl}>{shortUrl}</span>
            </div>
            <div className={ss.browserView}>
              <iframe className={ss.browserFrame} src={`${stackPath(stack)}?preview=link`} title="Link page preview" tabIndex={-1} />
            </div>
          </div>
        )}
        {tab === "images" && (
          <>
            <div className={ss.row}>
              {/* Only an image itself keeps the sheet open: the dark space beside and between them closes it. */}
              <div
                ref={pagesRef}
                className={ss.pages}
                onClick={(ev) => ev.target !== ev.currentTarget && ev.stopPropagation()}
                onScroll={(ev) => setAt(Math.round(ev.currentTarget.scrollLeft / step()))}
              >
                {images
                  ? images.pages.map((_, i) => (
                      <div key={i} className={ss.pageWrap} data-start={images.pages[i].start} data-end={images.pages[i].end} data-card-h={images.pages[i].cardH}>
                        <div className={ss.page}>
                          <ShareCanvas images={images} index={i} label={`Share image ${i + 1} of ${n}: ${stack.title}`} />
                        </div>
                        <div className={ss.counter}>{n > 1 ? `${i + 1} / ${n}` : "1 image"}</div>
                      </div>
                    ))
                  : (
                      <div className={ss.pageWrap}>
                        <div className={ss.page} aria-busy="true" />
                      </div>
                    )}
              </div>
              {/* Small arrows so it's clear the images swipe left and right (Dec 14). */}
              {images && at > 0 && (
                <button type="button" className={`${ss.arrow} ${ss.arrowPrev}`} onClick={(ev) => (ev.stopPropagation(), go(-1))} aria-label="Previous image">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
              )}
              {images && at < n - 1 && (
                <button type="button" className={`${ss.arrow} ${ss.arrowNext}`} onClick={(ev) => (ev.stopPropagation(), go(1))} aria-label="Next image">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              )}
            </div>
            <div className={ss.info} onClick={(ev) => ev.stopPropagation()}>
              {n} {n === 1 ? "image" : "images"} · 1080×1920
            </div>
          </>
        )}
      </div>
      <div className={ss.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="Share stack">
        {tab === "images" ? (
          <div className={ss.buttons}>
            <button type="button" className={ss.outline} onClick={shareFiles} disabled={!images || busy}>
              Share…
            </button>
            <button type="button" className={ss.dark} onClick={save} disabled={!images || busy}>
              {n > 1 ? `Save ${n} images` : "Save image"}
            </button>
          </div>
        ) : (
          <>
            {unlisted && (
              <div className={ss.unlisted}>
                <span aria-hidden>🔗</span> Invite Only: only people with this link can open the page.
              </div>
            )}
            {/* The whole row copies the link; "Copy" is its label on the right. */}
            <button type="button" className={ss.urlRow} onClick={() => copyText(url, `Link copied · ${shortUrl}`, "Couldn't copy the link")} aria-label={`Copy link ${shortUrl}`}>
              <svg className={ss.urlIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
                <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
              </svg>
              <span className={ss.url}>{shortUrl}</span>
              <span className={ss.urlCopy} aria-hidden>
                Copy
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** One share image, drawn at the screen's pixel density. */
function ShareCanvas({ images, index, label }: { images: ShareImageSet; index: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const w = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
    canvas.width = w;
    canvas.height = Math.round((w * PAGE_H) / PAGE_W);
    drawShareImage(canvas, images, index);
  }, [images, index]);
  return <canvas ref={ref} className={ss.canvas} role="img" aria-label={label} />;
}

/** The long card the images are cut from, laid out off screen at the images' content width (329 px): the author,
 *  title and description, then every pick with all its tags and no links. */
function ShareCardMeasure({ ref, headRef, stack, lines, plain }: { ref: React.Ref<HTMLDivElement>; headRef: React.Ref<HTMLDivElement>; stack: Stack; lines: FlatLine[]; plain: boolean }) {
  // Party's images keep the party palette in every look (data-palette). The plain look's (plan row 9, pack 06, 07, 37)
  // follow the Stack page: its head (kicker, title, description, dates, creator) is measured on its own, over the
  // picks, which are measured without the intro and drawn in a box.
  if (!plain)
    return (
      <div ref={ref} className={sc.measure} aria-hidden data-share-measure data-palette="party">
        <CardIntro stack={stack} block dates={stackDates(lines)} days={stackDays(lines)} />
        <CardPicks lines={lines} />
      </div>
    );
  const theme = stackTheme(stack);
  const city = stack.is_place ? (stack.location ?? "").trim() : "";
  const kicker = [(stack.categories ?? [])[0], `${lines.length} ${lines.length === 1 ? "pick" : "picks"}`, city && `📍 ${city}`].filter(Boolean).join(" · ");
  const ago = timeAgo(stack.published_at);
  return (
    <>
      <div ref={headRef} className={sc.phHead} aria-hidden data-share-measure data-share-look="plain">
        {/* Upper case in the text itself: the image draws the characters it reads, not the CSS transform. */}
        <div className={sc.phKicker}>{kicker.toUpperCase()}</div>
        <div className={sc.phTitle}>{stack.title}</div>
        {stack.description && (
          <div className={sc.phDesc}>
            <DescriptionText text={stack.description} mentions={stack.description_mentions} />
          </div>
        )}
        {stackDates(lines) && (
          <div className={sc.phDates}>
            <DateRange text={stackDates(lines)} days={stackDays(lines)} />
          </div>
        )}
        <div className={sc.phWho}>
          <Avatar className={sc.phAvatar} name={stack.author.name || stack.author.handle} photo={stack.author.photo} style={{ background: theme.color }} />
          <span className={sc.phName}>{stack.author.name || stack.author.handle}</span>
          {ago && <span className={sc.phAgo}>· {ago}</span>}
        </div>
      </div>
      <div ref={ref} className={sc.measure} aria-hidden data-share-measure data-share-look="plain">
        <CardPicks lines={lines} />
      </div>
    </>
  );
}

type ShareResult = "shared" | "cancelled" | "failed" | "unsupported";

/** Opens the system share sheet. Closing it isn't an error. */
export async function systemShare(data: ShareData): Promise<ShareResult> {
  if (!navigator.share) return "unsupported";
  try {
    await navigator.share(data);
    return "shared";
  } catch (e) {
    return (e as Error).name === "AbortError" ? "cancelled" : "failed";
  }
}

/** Phones: hand the image to the share sheet so it can go to Photos. Desktop: download it. */
export async function saveImageFile(blob: Blob, name: string): Promise<ShareResult | "downloaded"> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) return systemShare({ files: [file] });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return "downloaded";
}

/** Several images: one share sheet with all of them on phones, otherwise a download each. */
async function saveImageFiles(blobs: Blob[], names: string[]): Promise<ShareResult | "downloaded"> {
  if (blobs.length === 1) return saveImageFile(blobs[0], names[0]);
  const files = blobs.map((b, i) => new File([b], names[i], { type: "image/png" }));
  if (navigator.canShare?.({ files })) return systemShare({ files });
  blobs.forEach((b, i) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = names[i];
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  return "downloaded";
}

const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function ellipsize(c: CanvasRenderingContext2D, text: string, max: number) {
  if (c.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && c.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

export function wrap(c: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width <= max || !line) line = next;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out.map((l) => ellipsize(c, l, max));
}
