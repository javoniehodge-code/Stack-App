"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BackOverlay from "./BackOverlay";
import { InOverlayHost } from "./OverlayHost";
import { useEngagement, useVisibility } from "@/lib/store";
import type { Stack } from "@/lib/types";
import { useToast } from "./AppProviders";
import { ShareIcon } from "./icons";
import { drawShareImage, measureShareCard, PAGE_H, PAGE_W, paginate, resolveFonts, shareImagePng, type ShareImageSet } from "./ShareImages";
import { sortTags } from "./ThemedStack";
import ss from "./ShareSheet.module.css";
import { flatten, fmtCount, initials, richParts, stackTheme, tagInfo, timeAgo, type FlatLine } from "@/lib/format";
import { stackPath } from "@/lib/links";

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
 * Images: the share images in a row that snaps image by image, safe zones to preview, Copy caption, Share… and Save.
 * Link: the address with Copy, Open page and Add to bio.
 */
export function ShareSheet({ stack, onClose }: { stack: Stack; onClose: () => void }) {
  const toast = useToast();
  const unlisted = useVisibility(stack) === "unlisted";
  const e = useEngagement(stack);
  const [tab, setTab] = useState<"images" | "link">("images");
  const [images, setImages] = useState<ShareImageSet | null>(null);
  const [safe, setSafe] = useState(false);
  const [busy, setBusy] = useState(false);
  const measureRef = useRef<HTMLDivElement>(null);
  const url = stackUrl(stack);
  const shortUrl = url.replace(/^https?:\/\//, "");
  const theme = stackTheme(stack);
  const lines = useMemo(() => flatten(stack), [stack]);
  const comments = stack.comments?.length ?? stack.comment_count ?? 0;
  const { likes, saves, reposts } = e;
  const base = stack.slug || slug(stack.title) || "stack";

  // The images are measured from the off-screen card once the page fonts it uses have loaded.
  useEffect(() => {
    let live = true;
    const root = measureRef.current;
    if (!root) return;
    (async () => {
      const fonts = resolveFonts();
      await Promise.all([`800 24px ${fonts.display}`, `800 18px ${fonts.display}`, `900 17px ${fonts.display}`, `400 12px ${getComputedStyle(root).getPropertyValue("--mono") || "monospace"}`].map((f) => document.fonts.load(f).catch(() => [])));
      await document.fonts.ready;
      if (!live || !measureRef.current) return;
      const m = measureShareCard(measureRef.current);
      setImages({
        pages: paginate(m),
        ops: m.ops,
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
  const caption = shareCaption(stack, theme.emoji, lines.length, base);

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
      <ShareCardMeasure ref={measureRef} stack={stack} lines={lines} />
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
        {tab === "images" && (
          <>
            {/* Only an image itself keeps the sheet open: the dark space beside and between them closes it. */}
            <div className={ss.pages} onClick={(ev) => ev.target !== ev.currentTarget && ev.stopPropagation()}>
              {images
                ? images.pages.map((_, i) => (
                    <div key={i} className={ss.pageWrap} data-start={images.pages[i].start} data-end={images.pages[i].end} data-card-h={images.pages[i].cardH}>
                      <div className={ss.page}>
                        <ShareCanvas images={images} index={i} label={`Share image ${i + 1} of ${n}: ${stack.title}`} />
                        {safe && (
                          <div className={ss.safe} aria-hidden>
                            <span className={ss.safeRight} />
                            <span className={ss.safeBottom}>App buttons and caption sit here</span>
                          </div>
                        )}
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
            <div className={ss.info} onClick={(ev) => ev.stopPropagation()}>
              <span>
                {n} {n === 1 ? "image" : "images"} · 1080×1920
              </span>
              <button type="button" className={ss.safeToggle} onClick={() => setSafe((v) => !v)} aria-pressed={safe}>
                {safe ? "Hide safe zones" : "Show safe zones"}
              </button>
            </div>
          </>
        )}
      </div>
      <div className={ss.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="Share stack">
        {tab === "images" ? (
          <>
            <div className={ss.caption}>
              <span className={ss.captionText}>{caption}</span>
              <button type="button" className={ss.captionCopy} onClick={() => copyText(caption, "Caption copied", "Couldn't copy the caption")}>
                Copy caption
              </button>
            </div>
            <div className={ss.buttons}>
              <button type="button" className={ss.outline} onClick={shareFiles} disabled={!images || busy}>
                Share…
              </button>
              <button type="button" className={ss.dark} onClick={save} disabled={!images || busy}>
                {n > 1 ? `Save ${n} images` : "Save image"}
              </button>
            </div>
          </>
        ) : (
          <>
            {unlisted && (
              <div className={ss.unlisted}>
                <span aria-hidden>🔗</span> Invite Only: only people with this link can open the page.
              </div>
            )}
            <div className={ss.urlRow}>
              <span className={ss.url}>{shortUrl}</span>
              <button type="button" className={ss.urlCopy} onClick={() => copyText(url, `Link copied · ${shortUrl}`, "Couldn't copy the link")}>
                Copy
              </button>
            </div>
            <div className={ss.buttons}>
              <button type="button" className={ss.outline} onClick={() => window.open(url, "_blank", "noopener")}>
                Open page
              </button>
              <button
                type="button"
                className={ss.dark}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    onClose();
                    toast("Link copied. Paste it into your bio");
                  } catch {
                    toast("Couldn't copy the link");
                  }
                }}
              >
                Add to bio
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The caption (handoff § 2): "{title} {emoji} {N} picks, full list + links in bio. #stack #{slug} #{up to 2 tags}". */
export function shareCaption(stack: Stack, emoji: string, picks: number, base: string) {
  const present = sortTags([...new Set(flatten(stack).flatMap((l) => l.tags ?? []))]);
  const tags = present
    .slice(0, 2)
    .map((t) => "#" + tagInfo(t).name.replace(/[^A-Za-z]/g, "").toLowerCase())
    .filter((t) => t.length > 2);
  return `${stack.title} ${emoji} ${picks} ${picks === 1 ? "pick" : "picks"}, full list + links in bio. ${["#stack", "#" + base.replace(/-/g, "").slice(0, 20), ...tags].join(" ")}`;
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

/**
 * The long card the images are cut from, laid out off screen at the images' content width (329 px) with the share
 * card's styles: the author, title and description, then every pick with all its tags and no link arrows.
 */
function ShareCardMeasure({ ref, stack, lines }: { ref: React.Ref<HTMLDivElement>; stack: Stack; lines: FlatLine[] }) {
  return (
    <div ref={ref} className={ss.measure} aria-hidden data-share-measure>
      <div data-sb className={ss.mIntro}>
        <div className={ss.mAuthor}>
          <span className={ss.mAvatar}>{initials(stack.author.name)}</span>
          <span className={ss.mName}>{stack.author.name}</span>
          <span className={ss.mHandle}>@{stack.author.handle}</span>
        </div>
        <div className={ss.mTitle}>{stack.title}</div>
        {stack.description && <div className={ss.mDesc}>{stack.description}</div>}
      </div>
      {lines.map((l, i) => {
        const endOfSection = i === lines.length - 1 || !!lines[i + 1].label;
        return (
          <div key={i} data-sb data-titled={l.label ? "" : undefined}>
            {l.label && (
              <div className={ss.mSec} data-nocut data-first={i === 0 || undefined}>
                <span className={ss.mSecBar} />
                <span className={ss.mSecLabel}>{l.label}</span>
              </div>
            )}
            <div className={ss.mLine} data-last={endOfSection || undefined}>
              {l.format === "num" && <span className={ss.mNum}>{l.num}</span>}
              {l.format === "bullet" && (
                <span className={ss.mBullet}>
                  <span />
                </span>
              )}
              <div className={ss.mBody}>
                {l.head && (
                  <div className={l.format === "text" ? ss.mPara : l.format === "bold" ? ss.mBold : ss.mHead}>
                    {l.plain ? l.head : richParts(l.head).map((p, k) => (p.bold ? <b key={k}>{p.text}</b> : <span key={k}>{p.text}</span>))}
                  </div>
                )}
                {l.note && <div className={ss.mSub}>{l.note}</div>}
                {!!l.tags?.length && (
                  <div className={ss.mTags}>
                    {sortTags(l.tags).map((tag) => (
                      <span key={tag} data-pill className={ss.mTag} data-group={tagInfo(tag).group || "own"}>
                        {tagInfo(tag).emoji ? `${tagInfo(tag).emoji} ` : ""}
                        {tagInfo(tag).name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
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
