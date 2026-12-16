"use client";

import { useEffect, useState } from "react";
import { blankDraft } from "@/lib/drafts";
import { type GuestDraft, guestToDraft, readGuestDraft } from "@/lib/guestDraft";
import CreateScreen from "../create/CreateScreen";

/**
 * A new Stack, for anyone (guest create, Dec 16). Signed out, it's a guest draft kept on this device; the one this
 * browser already has reopens (one per browser). Signed in with a guest draft still here (they signed in from
 * Publish, or from anywhere else), the editor opens it and moves it into their Drafts. The guest draft is only in
 * this browser, so it's read once mounted: until then the editor shows blank, then reopens on it.
 */
export default function NewStack({ startPick }: { startPick: string }) {
  const [guest, setGuest] = useState<GuestDraft | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this browser's storage after mount
    setGuest(readGuestDraft());
  }, []);
  if (guest) return <CreateScreen key={`guest-${guest.id}`} initial={guestToDraft(guest)} start={guest.step} guestable guestId={guest.id} guestAsked={guest.publishAsked} />;
  return <CreateScreen key="new" initial={blankDraft()} start="build" startPick={startPick} guestable />;
}
