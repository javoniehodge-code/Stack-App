"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { blockUser } from "@/lib/blocks";
import { setFollowing } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import b from "./Block.module.css";

/**
 * "Block @handle?" confirmation, opened from the visitor's ⋯ (P9). Blocked, it goes Home; `onBlocked` gets that step to
 * run after the overlay has stepped back over its own history entry.
 */
export default function BlockSheet({ profile, onClose, onBlocked }: { profile: Profile; onClose: () => void; onBlocked?: (goHome: () => void) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only this dialog, while it's open and for the same account, acts on the answer: one that arrives after it was
  // dismissed (Back, Escape) or after a change of account changes nothing on screen (the block itself is kept).
  const { viewer } = useAuth();
  const owner = useRef<string | null>(null);
  useEffect(() => {
    owner.current = viewer?.id ?? null;
    return () => {
      owner.current = null;
    };
  }, [viewer?.id]);

  async function block() {
    const me = owner.current;
    setBusy(true);
    setError(null);
    const err = await blockUser(createClient(), profile.id);
    if (me === null || owner.current !== me) return;
    if (err) {
      setBusy(false);
      setError(err);
      return;
    }
    setFollowing(profile.id, false);
    toast(`@${profile.handle} blocked`);
    const goHome = () => {
      router.replace("/");
      router.refresh();
    };
    if (onBlocked) onBlocked(goHome);
    else goHome();
  }

  return (
    <div className={b.scrim} onClick={busy ? undefined : onClose}>
      <div className={b.dialog} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby="block-title" aria-describedby="block-msg">
        <div id="block-title" className={b.title}>
          Block @{profile.handle}?
        </div>
        <div id="block-msg" className={b.message}>
          They won&apos;t be able to see your stacks or find your profile, and you won&apos;t see theirs. They won&apos;t be notified.
        </div>
        {error && <div className={b.error}>{error}</div>}
        <button type="button" className={b.block} onClick={block} disabled={busy}>
          {busy ? "Blocking…" : "Block"}
        </button>
        <button type="button" className={b.cancel} onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}
