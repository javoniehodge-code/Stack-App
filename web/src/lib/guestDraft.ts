// A signed-out visitor's Stack (guest create, Dec 16): one per browser, kept only in this browser's localStorage, never
// on the server. When they sign in (Publish, Save draft, or any sign-in while it's here), the editor saves it to their
// account as a draft under this same id, so a retry can't make a second draft and no other draft is touched; the copy
// here is removed only once that save has landed (CreateScreen's adopt).
import { type DraftContent, type DraftStep, blankDraft, recordToDraft } from "./drafts";
import type { Draft } from "./types";

const KEY = "stack-guest-draft";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type GuestDraft = {
  v: 1;
  /** The draft's id, kept when it moves to an account. */
  id: string;
  content: DraftContent;
  step: DraftStep;
  /** Publish asked them to sign in: once it's in their account, they're told to tap Publish again. */
  publishAsked?: boolean;
  savedAt: string;
};

/** The guest draft in this browser, or null (none, unreadable, or storage off). */
export function readGuestDraft(): GuestDraft | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const g = JSON.parse(raw) as Partial<GuestDraft> | null;
    if (!g || typeof g.id !== "string" || !UUID.test(g.id) || typeof g.content !== "object" || !g.content) return null;
    return { v: 1, id: g.id, content: g.content, step: g.step === "review" ? "review" : "build", publishAsked: g.publishAsked === true, savedAt: String(g.savedAt ?? "") };
  } catch {
    return null;
  }
}

/** Saves it here. False when this browser can't keep it (storage off, blocked or full): it's then only on screen. */
export function writeGuestDraft(g: Omit<GuestDraft, "v" | "savedAt">): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...g, v: 1, savedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}

/** Removes it, only if it's still the one with `id` (another tab may have started a newer one). */
export function clearGuestDraft(id: string) {
  try {
    if (readGuestDraft()?.id === id) window.localStorage.removeItem(KEY);
  } catch {}
}

/** The editor's starting point for it. Its id is passed on its own (guestId): a draft with an id reads as saved to an
 *  account. */
export function guestToDraft(g: GuestDraft): Draft {
  const d = recordToDraft({ id: g.id, content: g.content, step: g.step, edit_of: null, base_version: null, remixed_from: null, updated_at: g.savedAt });
  return { ...d, id: null, forkedFromId: null, sections: d.sections.length ? d.sections : blankDraft().sections };
}
