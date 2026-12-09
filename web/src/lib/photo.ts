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
 * `request` identifies this save; a lost answer is asked again with it, which changes nothing if it went through.
 * Once any attempt may have gone through, only an answer from the database settles it: a later refusal (an expired
 * sign-in, say) says nothing about the earlier attempt, so the result stays "unknown" and the upload is kept.
 */
export type PhotoSave = { kind: "done"; applied: boolean; replaced: string | null } | { kind: "refused" } | { kind: "unknown" };
type Answer = { applied: boolean; replaced: string | null };
export async function setPhoto(sb: SupabaseClient, request: string, path: string | null, tries = 3): Promise<PhotoSave> {
  let uncertain = false;
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, 400 * i));
    const res = await sb.rpc("set_profile_photo", { p_request: request, p_photo: path }).then(
      (r) => r,
      () => null,
    );
    if (res && !res.error) {
      const row = (Array.isArray(res.data) ? res.data[0] : res.data) as Answer | undefined;
      return { kind: "done", applied: row?.applied ?? true, replaced: row?.replaced ?? null };
    }
    // Refused before anything could have gone through: nothing changed.
    if (!uncertain && res?.error && res.status >= 400 && res.status < 500) return { kind: "refused" };
    // No answer, or a server error: it may have gone through.
    if (!res || !res.status || res.status >= 500) uncertain = true;
    else break; // A refusal after an uncertain attempt: stop asking, settle later.
  }
  return { kind: "unknown" };
}

/**
 * Saves whose outcome isn't known yet (kept in this browser, so a reload or a new sign-in still settles them). Their
 * uploads stay until settle_photo_save gives a final answer.
 */
type Unsettled = { user: string; request: string; path: string | null };
const KEY = "stack.photoSaves";
function readUnsettled(): Unsettled[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writeUnsettled(list: Unsettled[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {}
}
export const keepUnsettled = (u: Unsettled) => writeUnsettled([...readUnsettled().filter((x) => x.request !== u.request), u]);

/**
 * Settles `user`'s unknown saves: settle_photo_save answers for each, closing any that never arrived. Went through:
 * the photo it replaced goes. Didn't: its upload goes. No answer: kept for next time. True when one had gone through
 * (the profile's photo may have changed). Each runs once at a time per browser tab.
 */
let settling: Promise<boolean> | null = null;
export function settlePhotoSaves(sb: SupabaseClient, user: string): Promise<boolean> {
  settling ??= (async () => {
    let changed = false;
    for (const u of readUnsettled().filter((x) => x.user === user)) {
      const res = await sb.rpc("settle_photo_save", { p_request: u.request }).then(
        (r) => r,
        () => null,
      );
      if (!res || res.error) continue;
      const row = (Array.isArray(res.data) ? res.data[0] : res.data) as Answer | undefined;
      if (!row) continue;
      if (row.applied) {
        changed = true;
        if (row.replaced && row.replaced !== u.path) await removePhotoFile(sb, row.replaced);
      } else await removePhotoFile(sb, u.path);
      writeUnsettled(readUnsettled().filter((x) => x.request !== u.request));
    }
    return changed;
  })().finally(() => (settling = null));
  return settling;
}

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
