"use client";

import { useEffect, useRef, useState } from "react";
import { useToast } from "./AppProviders";
import { canvasPng } from "./LinkShareImages";
import { saveImageFile, systemShare } from "./Share";
import { ShareActions, ShareHead, shareFilesAndLink } from "./ShareActions";
import ss from "./ShareSheet.module.css";

/**
 * The share screen for a profile or a list (profile share pack, Dec 22; pictures 02, 03), the same frame as a Stack's:
 * ✕ and the title ("Share profile", "Share list"), the image(s) large (a long list is split into pages, "1 / 2"), then
 * Share (the images to the system share sheet, with the link), Save image and Copy link.
 */
export default function LinkShareSheet({
  title,
  path,
  fileBase,
  render,
  onClose,
}: {
  title: string;
  path: string;
  /** The saved files' name, without "-1.png". */
  fileBase: string;
  /** Draws the images (full size); called once when the sheet opens. */
  render: () => Promise<HTMLCanvasElement[]>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [images, setImages] = useState<HTMLCanvasElement[] | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}${path}`;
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
  const share = () =>
    run(async () => {
      const files = await blobs();
      const list = files.map((b, i) => new File([b], names()[i], { type: "image/png" }));
      const r = await shareFilesAndLink(list, url, systemShare, () => saveFiles(files));
      if (r === "shared") onClose();
      else if (r === "failed") toast("Couldn't open sharing");
    }, "Couldn't open sharing");

  return (
    <div className={ss.scrim} onClick={onClose} data-link-share role="dialog" aria-modal="true" aria-labelledby="link-share-title">
      <ShareHead title={title} id="link-share-title" onClose={onClose} />
      <div className={ss.stage}>
        <div className={ss.row} data-single={n === 1 ? "" : undefined}>
          <div className={ss.pages}>
            {images ? (
              images.map((im, i) => (
                <div key={i} className={ss.pageWrap}>
                  <div className={ss.page} onClick={(ev) => ev.stopPropagation()}>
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
      </div>
      <ShareActions url={url} ready={!!images} busy={busy} saveLabel={n > 1 ? "Save images" : "Save image"} onShare={share} onSave={save} />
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
