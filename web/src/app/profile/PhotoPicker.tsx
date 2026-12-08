"use client";

import { useRef, useState } from "react";
import { useToast } from "@/components/AppProviders";
import { cropToJpeg, MAX_PICK, readImage } from "@/lib/photo";
import p from "./PhotoPicker.module.css";

/** The circle guide's size in Move and scale (it fits a 320 px screen). */
const FRAME = 280;

/**
 * Edit profile's photo sheet (9c; spec: Flow 8 › Profile photo): Choose from library, Take photo, Remove photo (only
 * with a photo) and Cancel. A picked image opens Move and scale; Use photo hands back a 400×400 JPEG. Nothing is saved
 * here: Edit profile's Save does that.
 */
export function PhotoMenu({ hasPhoto, onClose, onCrop, onRemove }: { hasPhoto: boolean; onClose: () => void; onCrop: (jpeg: Blob) => void; onRemove: () => void }) {
  const toast = useToast();
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  async function pick(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    if (f.size > MAX_PICK) return toast("That photo is over 10 MB. Try a smaller one.");
    try {
      setImg(await readImage(f));
    } catch {
      toast("Couldn’t open that photo. Try another.");
    }
  }

  if (img)
    return (
      <Cropper
        img={img}
        onCancel={() => {
          URL.revokeObjectURL(img.src);
          setImg(null);
        }}
        onUse={(jpeg) => {
          URL.revokeObjectURL(img.src);
          onCrop(jpeg);
        }}
      />
    );

  return (
    <div
      className={p.scrim}
      onClick={(ev) => {
        ev.stopPropagation();
        onClose();
      }}
    >
      <div className={p.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="photo-title">
        <div className={p.grabber} />
        <h2 id="photo-title" className={p.title}>
          Profile photo
        </h2>
        <div className={p.list}>
          <label className={p.row}>
            <span aria-hidden>🖼️</span>Choose from library
            <input type="file" accept="image/*" onChange={pick} className={p.file} />
          </label>
          <label className={p.row}>
            <span aria-hidden>📷</span>Take photo
            <input type="file" accept="image/*" capture="user" onChange={pick} className={p.file} />
          </label>
          {hasPhoto && (
            <button type="button" className={`${p.row} ${p.remove}`} onClick={onRemove}>
              <span aria-hidden>🗑️</span>Remove photo
            </button>
          )}
        </div>
        <p className={p.note}>JPG, PNG or HEIC, up to 10 MB. Your photo is public on your profile.</p>
        <button type="button" className={p.cancel} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Move and scale: drag to place the image under the circle, a zoom slider from 1× to 3×. */
function Cropper({ img, onCancel, onUse }: { img: HTMLImageElement; onCancel: () => void; onUse: (jpeg: Blob) => void }) {
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ id: number; px: number; py: number; x: number; y: number } | null>(null);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const base = Math.max(FRAME / w, FRAME / h);
  const place = (v: typeof view) => {
    const dw = w * base * v.z;
    const dh = h * base * v.z;
    const mx = (dw - FRAME) / 2;
    const my = (dh - FRAME) / 2;
    const x = Math.max(-mx, Math.min(mx, v.x));
    const y = Math.max(-my, Math.min(my, v.y));
    return { x, y, width: dw, height: dh, left: (FRAME - dw) / 2 + x, top: (FRAME - dh) / 2 + y };
  };
  const at = place(view);

  async function use() {
    setBusy(true);
    try {
      onUse(await cropToJpeg(img, FRAME, at));
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className={p.crop} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="crop-title">
      <div className={p.cropTop}>
        <button type="button" className={p.cropCancel} onClick={onCancel}>
          Cancel
        </button>
        <h2 id="crop-title" className={p.cropTitle}>
          Move and scale
        </h2>
        <button type="button" className={p.use} onClick={use} disabled={busy}>
          Use photo
        </button>
      </div>
      <div className={p.stage}>
        <div
          className={p.frame}
          style={{ width: FRAME, height: FRAME }}
          aria-label="Drag to reposition"
          data-crop-frame
          onPointerDown={(ev) => {
            drag.current = { id: ev.pointerId, px: ev.clientX, py: ev.clientY, x: at.x, y: at.y };
            ev.currentTarget.setPointerCapture?.(ev.pointerId);
          }}
          onPointerMove={(ev) => {
            const d = drag.current;
            if (!d || d.id !== ev.pointerId) return;
            const next = place({ z: view.z, x: d.x + ev.clientX - d.px, y: d.y + ev.clientY - d.py });
            setView({ z: view.z, x: next.x, y: next.y });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- the picked file, from a local object URL */}
          <img src={img.src} alt="" draggable={false} className={p.cropImg} style={{ left: at.left, top: at.top, width: at.width, height: at.height }} />
          <div className={p.ring} aria-hidden />
        </div>
      </div>
      <div className={p.zoomRow}>
        <span aria-hidden>➖</span>
        <input
          type="range"
          min={100}
          max={300}
          value={Math.round(view.z * 100)}
          aria-label="Zoom"
          className={p.zoom}
          onChange={(ev) => {
            const z = (+ev.target.value || 100) / 100;
            const next = place({ z, x: view.x, y: view.y });
            setView({ z, x: next.x, y: next.y });
          }}
        />
        <span aria-hidden>➕</span>
      </div>
      <p className={p.hint}>Drag to reposition · slide to zoom</p>
    </div>
  );
}
