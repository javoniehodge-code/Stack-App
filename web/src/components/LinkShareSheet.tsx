"use client";

import { useEffect, useRef, useState } from "react";
import { useToast } from "./AppProviders";
import { ShareIcon } from "./icons";
import { canvasPng } from "./LinkShareImages";
import { saveImageFile, systemShare } from "./Share";
import ss from "./ShareSheet.module.css";
import ls from "./LinkShareSheet.module.css";

/**
 * The share screen for a profile or a bucket (sharing pack § 1; pictures 02, 03, 06, 07), built on the Stack share
 * sheet: a title ("Share profile", "Share bucket"), ✕, and 📸 Image / 🔗 Link tabs, opening on Image.
 * Image: the image(s), large (a long bucket is split into pages, "1 / 2"), then Save image and Share… (the files to the
 * system share sheet; downloads where it can't share files).
 * Link: the link page as a signed-out visitor gets it, live from `{path}?preview=link` in a browser frame; the address
 * (blue, underlined, ends in "…" when long) with Copy; then Share link…. `below`: a row under the buttons (a visitor's
 * Block, on a profile).
 */
export default function LinkShareSheet({
  title,
  path,
  fileBase,
  render,
  shareTitle,
  below,
  onClose,
}: {
  title: string;
  path: string;
  /** The saved files' name, without "-1.png". */
  fileBase: string;
  /** Draws the images (full size); called once when the sheet opens. */
  render: () => Promise<HTMLCanvasElement[]>;
  /** The system share sheet's title for the link. */
  shareTitle: string;
  below?: React.ReactNode;
  onClose: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"image" | "link">("image");
  const [images, setImages] = useState<HTMLCanvasElement[] | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}${path}`;
  const shortUrl = url.replace(/^https?:\/\//, "");
  const n = images?.length ?? 1;

  useEffect(() => {
    let live = true;
    render()
      .then((c) => live && setImages(c))
      .catch(() => live && toast("Couldn't make the image"));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawn once per opening
  }, []);

  const names = () => Array.from({ length: n }, (_, i) => (n > 1 ? `${fileBase}-${i + 1}.png` : `${fileBase}.png`));
  const blobs = () => Promise.all((images ?? []).map(canvasPng));

  async function saveFiles(files: Blob[]) {
    let r: Awaited<ReturnType<typeof saveImageFile>>;
    if (files.length === 1) r = await saveImageFile(files[0], names()[0]);
    else {
      const list = files.map((b, i) => new File([b], names()[i], { type: "image/png" }));
      if (navigator.canShare?.({ files: list })) r = await systemShare({ files: list });
      else {
        for (let i = 0; i < files.length; i++) await saveImageFile(files[i], names()[i]);
        r = "downloaded";
      }
    }
    if (r === "downloaded") {
      onClose();
      toast(n > 1 ? `${n} images saved` : "Image saved");
    } else if (r === "shared") onClose();
    else if (r === "failed") toast(n > 1 ? "Couldn't save the images" : "Couldn't save the image");
  }

  async function run(what: () => Promise<void>, fail: string) {
    if (busy || !images) return;
    setBusy(true);
    try {
      await what();
    } catch {
      toast(fail);
    } finally {
      setBusy(false);
    }
  }
  const save = () => run(async () => saveFiles(await blobs()), n > 1 ? "Couldn't save the images" : "Couldn't save the image");
  const shareImages = () =>
    run(async () => {
      const files = await blobs();
      const list = files.map((b, i) => new File([b], names()[i], { type: "image/png" }));
      if (!navigator.canShare?.({ files: list })) return saveFiles(files);
      const r = await systemShare({ files: list });
      if (r === "shared") onClose();
      else if (r === "failed") toast("Couldn't open sharing");
    }, "Couldn't open sharing");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }
  async function shareLink() {
    const r = await systemShare({ title: shareTitle, url });
    if (r === "unsupported") void copy();
    else if (r === "failed") toast("Couldn't open sharing");
    else if (r === "shared") onClose();
  }

  return (
    <div className={ss.scrim} onClick={onClose} data-link-share>
      <div className={ls.head}>
        <button type="button" className={ss.close} onClick={onClose} aria-label="Close">
          ×
        </button>
        <h2 className={ls.title} id="link-share-title">
          {title}
        </h2>
      </div>
      <div className={ls.tabsRow}>
        <div className={ss.tabs} role="tablist" aria-label="Share as" onClick={(ev) => ev.stopPropagation()}>
          <button type="button" role="tab" aria-selected={tab === "image"} className={ss.tab} onClick={() => setTab("image")}>
            <span aria-hidden>📸</span> Image
          </button>
          <button type="button" role="tab" aria-selected={tab === "link"} className={ss.tab} onClick={() => setTab("link")}>
            <span aria-hidden>🔗</span> Link
          </button>
        </div>
      </div>
      <div className={ss.stage}>
        {tab === "link" ? (
          <div className={ss.browser} onClick={(ev) => ev.stopPropagation()}>
            <div className={ss.browserBar}>
              <span aria-hidden>🔒</span>
              <span className={ss.browserUrl}>{shortUrl}</span>
            </div>
            <div className={ss.browserView}>
              <iframe className={ss.browserFrame} src={`${path}?preview=link`} title="Link page preview" tabIndex={-1} />
            </div>
          </div>
        ) : (
          <div className={ss.row}>
            <div className={ss.pages} onClick={(ev) => ev.target !== ev.currentTarget && ev.stopPropagation()}>
              {images ? (
                images.map((im, i) => (
                  <div key={i} className={ss.pageWrap}>
                    <div className={ss.page}>
                      <CanvasView source={im} label={`Share image${n > 1 ? ` ${i + 1} of ${n}` : ""}: ${title.replace(/^Share /, "")}`} />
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
          </div>
        )}
      </div>
      <div className={ss.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="link-share-title">
        {tab === "image" ? (
          <div className={ss.buttons}>
            <button type="button" className={`${ss.outline} ${ls.gap}`} onClick={save} disabled={!images || busy}>
              <DownloadIcon /> {n > 1 ? `Save ${n} images` : "Save image"}
            </button>
            <button type="button" className={`${ss.dark} ${ls.gap}`} onClick={shareImages} disabled={!images || busy}>
              <ShareIcon size={16} color="currentColor" /> Share…
            </button>
          </div>
        ) : (
          <>
            <div className={ss.urlRow}>
              <svg className={ss.urlIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
                <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
              </svg>
              <span className={ss.url}>{shortUrl}</span>
              <button type="button" className={ls.copy} onClick={copy} aria-label={`Copy link ${shortUrl}`}>
                Copy
              </button>
            </div>
            <button type="button" className={`${ss.dark} ${ls.gap}`} onClick={shareLink}>
              <ShareIcon size={16} color="currentColor" /> Share link…
            </button>
          </>
        )}
        {below}
      </div>
    </div>
  );
}

/** A drawn image shown at the screen's size (the full-size canvas copied in). */
function CanvasView({ source, label }: { source: HTMLCanvasElement; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const w = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)) || source.width;
    canvas.width = w;
    canvas.height = Math.round((w * source.height) / source.width);
    canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  }, [source]);
  return <canvas ref={ref} className={ss.canvas} role="img" aria-label={source.dataset.label ? `${label}. ${source.dataset.label}` : label} data-share-image />;
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 4v11" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </svg>
  );
}
