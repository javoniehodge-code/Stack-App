import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./supabase/env";

/** Profile photos (9c): a public `avatars` bucket; each person writes only in their own folder, `{id}/{uuid}.jpg`. */
export const AVATARS = "avatars";
/** The largest file you can pick; the saved crop is a small JPEG. */
export const MAX_PICK = 10 * 1024 * 1024;
/** The saved crop is a square this many pixels wide. */
export const PHOTO_SIZE = 400;

/** Where anyone, signed out too, reads a stored photo. Each upload has a new name, so it never goes stale. */
export const photoUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/${AVATARS}/${path}`;

/** Opens a picked file as an image, or rejects when the browser can't read it (a HEIC outside Safari, a broken file). */
export function readImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => (img.naturalWidth && img.naturalHeight ? resolve(img) : reject(new Error("empty")));
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

/** Draws `img` as placed in a `frame`-px square (left, top, width, height) into a 400×400 JPEG. */
export function cropToJpeg(img: HTMLImageElement, frame: number, place: { left: number; top: number; width: number; height: number }): Promise<Blob> {
  const k = PHOTO_SIZE / frame;
  const cv = document.createElement("canvas");
  cv.width = cv.height = PHOTO_SIZE;
  const cx = cv.getContext("2d")!;
  // A PNG's see-through parts would turn black in a JPEG.
  cx.fillStyle = "#fff";
  cx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  cx.imageSmoothingQuality = "high";
  cx.drawImage(img, place.left * k, place.top * k, place.width * k, place.height * k);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("crop"))), "image/jpeg", 0.88));
}

/** Uploads a crop to your folder and returns its path. */
export async function uploadPhoto(sb: SupabaseClient, userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(AVATARS).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return path;
}

/**
 * Points your profile at `path` (null: initials) through set_profile_photo, which answers with the path it really
 * replaced: the only file that may be deleted (another tab may have replaced the photo since this one opened).
 * `request` identifies this save: when an answer is lost the same request is asked again, which changes nothing if it
 * went through and answers from the database's record. "unknown": no answer after retries, so the upload may be live
 * and mustn't be deleted.
 */
export type PhotoSave = { kind: "done"; replaced: string | null } | { kind: "refused" } | { kind: "unknown" };
export async function setPhoto(sb: SupabaseClient, request: string, path: string | null, tries = 3): Promise<PhotoSave> {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, 400 * i));
    const res = await sb.rpc("set_profile_photo", { p_request: request, p_photo: path }).then(
      (r) => r,
      () => null,
    );
    if (res && !res.error) {
      const row = (Array.isArray(res.data) ? res.data[0] : res.data) as { replaced: string | null } | undefined;
      return { kind: "done", replaced: row?.replaced ?? null };
    }
    // A refusal from the database (a 4xx with its code) is an answer: nothing changed. Anything else (no response,
    // a gateway error) might have gone through, so ask again.
    if (res?.error && res.status >= 400 && res.status < 500 && res.error.code) return { kind: "refused" };
  }
  return { kind: "unknown" };
}

/** A save whose answer never came (per tab): asked again before the next one, so its result is settled first. */
let unsettled: { user: string; request: string; path: string | null } | null = null;
export const photoUnsettled = (user: string) => (unsettled?.user === user ? unsettled : null);
export const setPhotoUnsettled = (v: typeof unsettled) => {
  unsettled = v;
};

/** Removes a stored photo; a failure leaves only an unused file, so it's ignored. */
export async function removePhotoFile(sb: SupabaseClient, path: string | null | undefined) {
  if (!path) return;
  await sb.storage.from(AVATARS).remove([path]).catch(() => {});
}

/** Loads a photo for drawing on a canvas (share images), or null when there's none or it won't load. */
export function loadPhoto(path: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!path) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = photoUrl(path);
  });
}

/** Draws a loaded photo filling the circle at (cx, cy) with radius r. */
export function drawCircle(c: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, r: number) {
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.closePath();
  c.clip();
  const s = Math.max((2 * r) / img.naturalWidth, (2 * r) / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  c.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  c.restore();
}
