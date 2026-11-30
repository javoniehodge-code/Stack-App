"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/AppProviders";
import { FOCUSABLE } from "@/components/AuthSheet";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { fetchMyBlocks } from "@/lib/blocks";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import EditProfileSheet from "./EditProfileSheet";
import m from "./ProfileMenu.module.css";

/** Marks the history entry the open menu adds, so Back closes the menu before it leaves Profile. */
const MENU = "profileMenu";

/**
 * Your profile's ⋯ circle and its menu (Profile v2, P1a; screenshot 24): Edit profile, Share profile; Account and
 * sign-in; Blocked accounts; then Log out. Each row opens what it opened before. Notifications, the remix switch, Help
 * and Terms join in P1b, when they have real destinations. Back, Escape or the backdrop close it.
 */
export default function ProfileMenu({ profile, publicCount }: { profile: Profile; publicCount: number }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // Closes without touching history (the entry is already gone, or was never added); focus goes back to ⋯.
  const dismiss = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  }, []);
  /** Closes the menu, stepping back over its history entry first, then runs `then` (say, opening a screen). */
  const close = useCallback(
    (then?: () => void) => {
      if (window.history.state?.[MENU]) {
        window.addEventListener("popstate", () => setTimeout(() => then?.(), 0), { once: true });
        window.history.back();
      } else {
        dismiss();
        then?.();
      }
    },
    [dismiss],
  );

  useEffect(() => {
    if (!open) return;
    // Back closes the menu first: an entry of its own while it's open.
    if (!window.history.state?.[MENU]) window.history.pushState({ ...window.history.state, [MENU]: true }, "");
    const onPop = () => {
      if (!window.history.state?.[MENU]) dismiss();
    };
    // Escape closes; Tab and Shift+Tab stay inside the menu (as in AuthSheet).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        return close();
      }
      if (e.key !== "Tab" || !sheet.current) return;
      const items = [...sheet.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const inside = sheet.current.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    sheet.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    fetchMyBlocks(createClient()).then((list) => setBlocked(list.length));
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, dismiss, close]);

  async function logOut() {
    if (busy) return;
    setBusy(true);
    const sb = createClient();
    const { error } = await sb.auth.signOut();
    // A failed sign-out request still ends the session on this device (Supabase clears it locally), so that's a log
    // out. Only a session that's still here means it didn't work.
    const still = error ? (await sb.auth.getSession()).data.session : null;
    setBusy(false);
    if (still) return toast("Couldn't log out. Try again.");
    close(() => {
      toast("Logged out");
      router.push("/");
      router.refresh();
    });
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={m.more}
        aria-label="Profile menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div className={m.scrim} onClick={() => close()}>
          <div ref={sheet} className={m.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Profile menu">
            <div className={m.grabber} />
            <div className={m.group}>
              <Row icon="✏️" label="Edit profile" onClick={() => close(() => setEditing(true))} />
              <Row
                icon={
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 17L17 7" />
                    <path d="M8 7h9v9" />
                  </svg>
                }
                label="Share profile"
                onClick={() => close(() => setSharing(true))}
              />
            </div>
            <div className={m.groupLabel}>Account</div>
            <div className={m.group}>
              <Row icon="👤" label="Account and sign-in" onClick={() => close(() => router.push("/settings/account"))} />
            </div>
            <div className={m.groupLabel}>Privacy</div>
            <div className={m.group}>
              <Row icon="🚫" label="Blocked accounts" value={blocked ? String(blocked) : undefined} onClick={() => close(() => router.push("/settings/blocked"))} />
            </div>
            <button type="button" className={m.logOut} onClick={logOut} disabled={busy}>
              Log out
            </button>
          </div>
        </div>
      )}
      {sharing && <ProfileShareSheet profile={profile} stackCount={publicCount} onClose={() => setSharing(false)} />}
      {editing && <EditProfileSheet onClose={() => setEditing(false)} />}
    </>
  );
}

/** A menu row: icon, label, an optional value (say, a count) and ›. */
function Row({ icon, label, value, onClick }: { icon: React.ReactNode; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" className={m.row} onClick={onClick}>
      <span className={m.icon} aria-hidden>
        {icon}
      </span>
      <span className={m.label}>{label}</span>
      {value && <span className={m.value}>{value}</span>}
      <span className={m.chevron} aria-hidden>
        ›
      </span>
    </button>
  );
}
