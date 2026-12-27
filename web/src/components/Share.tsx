"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BackOverlay from "./BackOverlay";
import { InOverlayHost } from "./OverlayHost";
import { useVisibility } from "@/lib/store";
import type { Stack } from "@/lib/types";
import { useToast } from "./AppProviders";
import { ShareIcon } from "./icons";
import { ShareActions, ShareHead, shareFilesAndLink } from "./ShareActions";
import { drawShareImage, layoutShare, PAGE_H, PAGE_W, resolveFonts, shareColours, shareImagePng, type ShareImageSet } from "./ShareImages";
import ShareImageMeasure, { shareSections } from "./ShareImageMeasure";
import ss from "./ShareSheet.module.css";
import { flatten, stackTheme } from "@/lib/format";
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
 * The Stack share sheet (profile share pack, Dec 22; pictures 02, 03: one view, no tabs): ✕ and "Share Stack", the
 * share images in a row that snaps image by image (arrows and "1 / 2" when there are several; the images themselves
 * are the share image pack's, unchanged), then Share (the images to the system share sheet, with the link), Save image
 * and Copy link. An Invite Only Stack keeps its note above the buttons.
 */
export function ShareSheet({ stack, onClose }: { stack: Stack; onClose: () => void }) {
  const toast = useToast();
  const unlisted = useVisibility(stack) === "unlisted";
  const [images, setImages] = useState<ShareImageSet | null>(null);
  const [busy, setBusy] = useState(false);
  // The image the row is on, for the arrows (Dec 14).
  const [at, setAt] = useState(0);
  const pagesRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const url = stackUrl(stack);
  const theme = stackTheme(stack);
  const lines = useMemo(() => flatten(stack), [stack]);
  const base = stack.slug || slug(stack.title) || "stack";

  // The images are measured from the off-screen card once the page fonts it uses have loaded.
  useEffect(() => {
    let live = true;
    const root = measureRef.current;
    if (!root) return;
    (async () => {
      const fonts = resolveFonts();
      // The pick numbers' mono font isn't preloaded: ask for it, then wait for every font the layout uses.
      const mono = getComputedStyle(root).getPropertyValue("--mono").trim();
      await Promise.all(["600 10.5px", "400 12px"].map((f) => document.fonts.load(`${f} ${mono || "monospace"}`).catch(() => [])));
      await document.fonts.ready;
      // The creator's photo in the measured avatar is waited for, so the image has it (initials if none or it fails).
      // So are the star ratings' stars in the picks (pictures: TagLabel).
      await Promise.all(Array.from([...(headRef.current?.querySelectorAll("img") ?? []), ...root.querySelectorAll("img")], (im) => im.decode().catch(() => undefined)));
      if (!live || !measureRef.current || !headRef.current) return;
      // The share image pack (Dec 17): the page's colours, white or black, and the picks placed page by page.
      setImages({
        colours: shareColours(headRef.current),
        layout: layoutShare(headRef.current, measureRef.current, shareSections(lines).map((x) => x.start)),
        title: stack.title,
        theme,
        fonts,
      });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured once per Stack
  }, [stack]);

  const n = images?.layout.pages.length ?? 1;

  /** One image's step in the row: its width and the gap. */
  const step = () => {
    const row = pagesRef.current;
    const first = row?.firstElementChild as HTMLElement | null;
    return row && first ? first.offsetWidth + (parseFloat(getComputedStyle(row).columnGap) || 0) : 1;
  };
  const go = (d: number) => pagesRef.current?.scrollBy({ left: d * step(), behavior: "smooth" });

  async function blobs() {
    if (!images) return null;
    return Promise.all(images.layout.pages.map((_, i) => shareImagePng(images, i)));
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

  /** Share: the images to the system share sheet with the link (TikTok, Instagram and the rest are there); downloads
   *  them where the browser can't share. */
  async function shareFiles() {
    if (busy) return;
    setBusy(true);
    try {
      const files = await blobs();
      if (!files) return;
      const list = files.map((b, i) => new File([b], names()[i], { type: "image/png" }));
      const r = await shareFilesAndLink(list, url, systemShare, () => saveFiles(files));
      if (r === "shared") onClose();
      else if (r === "failed") toast("Couldn't open sharing");
    } catch {
      toast("Couldn't open sharing");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ss.scrim} onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="stack-share-title">
      <ShareImageMeasure headRef={headRef} picksRef={measureRef} stack={stack} lines={lines} color={theme.color} />
      <ShareHead title="Share Stack" id="stack-share-title" onClose={onClose} />
      <div className={ss.stage}>
        <div className={ss.row} data-single={n === 1 ? "" : undefined}>
          <div ref={pagesRef} className={ss.pages} onScroll={(ev) => setAt(Math.round(ev.currentTarget.scrollLeft / step()))}>
            {images ? (
              images.layout.pages.map((_, i) => (
                <div key={i} className={ss.pageWrap}>
                  <div className={ss.page} onClick={(ev) => ev.stopPropagation()}>
                    <ShareCanvas images={images} index={i} label={`Share image ${i + 1} of ${n}: ${stack.title}`} picks={images.layout.pages[i].picks} />
                  </div>
                  {n > 1 && <div className={ss.counter}>{`${i + 1} / ${n}`}</div>}
                </div>
              ))
            ) : (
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
      </div>
      <ShareActions
        url={url}
        ready={!!images}
        busy={busy}
        saveLabel={n > 1 ? "Save images" : "Save image"}
        onShare={shareFiles}
        onSave={save}
        note={unlisted ? "🔗 Invite Only: only people with this link can open the page." : undefined}
      />
    </div>
  );
}

/** One share image, drawn at the screen's pixel density. */
function ShareCanvas({ images, index, label, picks }: { images: ShareImageSet; index: number; label: string; picks: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const w = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
    canvas.width = w;
    canvas.height = Math.round((w * PAGE_H) / PAGE_W);
    drawShareImage(canvas, images, index);
  }, [images, index]);
  // data-picks: which picks (by place in the Stack) the image holds, for the tests.
  return <canvas ref={ref} className={ss.canvas} role="img" aria-label={label} data-picks={picks.join(",")} />;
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
