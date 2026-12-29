import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./supabase/env";

/**
 * Profile photos (9c): a public `avatars` bucket; each person writes only in their own folder, `{id}/{uuid}.jpg`, with
 * a small copy beside it, `{id}/{uuid}-small.jpg` (Dec 29): the little circles on cards, comments and the Inbox load
 * that one, so they don't download the full photo.
 */
export const AVATARS = "avatars";
/** The largest file you can pick; the saved crop is a small JPEG. */
export const MAX_PICK = 10 * 1024 * 1024;
/** The saved crop is a square this many pixels wide. */
export const PHOTO_SIZE = 400;
/** The small copy's width: sharp up to about 42 px circles on a 3x phone screen. */
export const SMALL_SIZE = 128;

/** Where a photo's small copy is stored. */
export const smallPath = (path: string) => path.replace(/\.jpg$/, "-small.jpg");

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

/** Shrinks a saved crop to the small copy's size. */
async function shrink(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const cv = document.createElement("canvas");
  cv.width = cv.height = SMALL_SIZE;
  const cx = cv.getContext("2d")!;
  cx.imageSmoothingQuality = "high";
  cx.drawImage(bmp, 0, 0, SMALL_SIZE, SMALL_SIZE);
  bmp.close();
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("shrink"))), "image/jpeg", 0.85));
}

/** Uploads a crop and its small copy to your folder and returns the crop's path. Both go up, or neither stays. */
export async function uploadPhoto(sb: SupabaseClient, userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const small = await shrink(blob);
  const opts = { contentType: "image/jpeg", cacheControl: "31536000", upsert: false };
  const bucket = sb.storage.from(AVATARS);
  const { error } = await bucket.upload(path, blob, opts);
  if (error) throw error;
  const second = await bucket.upload(smallPath(path), small, opts).then(
    (r) => r.error,
    (e) => e,
  );
  if (second) {
    await discardPhoto(sb, path);
    throw second;
  }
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
 * the photo it replaced goes. Didn't: its upload goes. No answer: kept for next time. Then retries removals that
 * Storage hasn't confirmed yet. True when one had gone through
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
        if (row.replaced && row.replaced !== u.path) await discardPhoto(sb, row.replaced);
      } else await discardPhoto(sb, u.path);
      writeUnsettled(readUnsettled().filter((x) => x.request !== u.request));
    }
    await flushTrash(sb, user);
    return changed;
  })().finally(() => (settling = null));
  return settling;
}

/**
 * Photos the database has said are no longer used (one a save replaced, or an upload that never went live), kept in
 * this browser until Storage confirms each is gone: removed now, or already absent from your folder. A failed removal
 * stays on the list and is tried again on the next save, a reload or after signing in.
 */
const TRASH = "stack.photoTrash";
function readTrash(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(TRASH) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeTrash(list: string[]) {
  try {
    if (list.length) localStorage.setItem(TRASH, JSON.stringify(list));
    else localStorage.removeItem(TRASH);
  } catch {}
}

/**
 * Whether Storage confirms `path` and its small copy are gone: each reported removed, or your folder's listing no
 * longer has it.
 */
async function removeConfirmed(sb: SupabaseClient, path: string) {
  const both = [path, smallPath(path)];
  const res = await sb.storage.from(AVATARS).remove(both).then(
    (r) => r,
    () => null,
  );
  if (!res || res.error) return false;
  const left = both.filter((x) => !(res.data ?? []).some((o) => o.name === x));
  if (!left.length) return true;
  // Not reported removed: gone only if the folder (readable by you alone) doesn't list it.
  const [folder, file] = path.split("/");
  const listed = await sb.storage.from(AVATARS).list(folder, { search: file.replace(/\.jpg$/, "") }).then(
    (r) => r,
    () => null,
  );
  return !!listed && !listed.error && !left.some((x) => (listed.data ?? []).some((o) => `${folder}/${o.name}` === x));
}

/** Removes a photo the database has said is unused, keeping it on the list until Storage confirms it's gone. */
export async function discardPhoto(sb: SupabaseClient, path: string | null | undefined) {
  if (!path) return;
  writeTrash([...readTrash().filter((x) => x !== path), path]);
  if (await removeConfirmed(sb, path)) writeTrash(readTrash().filter((x) => x !== path));
}

/** Tries `user`'s listed removals again; only their own folder (Storage refuses anyone else's anyway). */
async function flushTrash(sb: SupabaseClient, user: string) {
  for (const path of readTrash().filter((x) => x.startsWith(`${user}/`))) {
    if (await removeConfirmed(sb, path)) writeTrash(readTrash().filter((x) => x !== path));
  }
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
