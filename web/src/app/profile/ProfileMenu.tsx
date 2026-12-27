"use client";

import { useRouter } from "@/lib/router";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { FOCUSABLE } from "@/components/AuthSheet";
import BackOverlay from "@/components/BackOverlay";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { fetchMyBlocks } from "@/lib/blocks";
import { fetchAuthorStacks, fetchFollowCounts } from "@/lib/queries";
import { useVisibilityLookup } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Stack } from "@/lib/types";
import { ShareIcon } from "@/components/icons";
import m from "./ProfileMenu.module.css";

/** Marks the history entry the open menu adds, so Back closes the menu before it leaves Profile. */
const MENU = "profileMenu";

/** One save of the counts switch at a time, whichever menu (Profile's ⋯ or the sidebar's) started it (Javonie's review, Dec 27). */
const countsSave = { busy: false };

/**
 * Your profile's ⋯ circle and its menu (Profile v2, P1a/P1b; screenshots 24–25): Edit profile, Share profile; Account
 * and sign-in; Allow others to remix your stacks and Show stack and follower counts (switches) and Blocked accounts;
 * then Log out. Each row opens what it
 * opened before. Notifications, Help and Terms stay out until they have real destinations (decided Dec 1). Back,
 * Escape or the backdrop close it.
 *
 * `trigger` (desktop sidebar, Javonie Dec 27): your name at the sidebar's foot opens this same menu on any page, in
 * place of the Share and ⋯ circles. Without `publicStacks` and `follow`, Share profile reads them when it's chosen.
 */
export default function ProfileMenu({
  profile,
  publicStacks,
  follow,
  trigger,
}: {
  profile: Profile;
  publicStacks?: Stack[];
  follow?: { followers: number; following: number };
  trigger?: { className: string; title: string; label: string; children: ReactNode };
}) {
  const router = useRouter();
  const toast = useToast();
  const { viewer, setViewer } = useAuth();
  const [open, setOpen] = useState(false);
  // "Show stack and follower counts": off unless you turned it on (P1c). Off hides all three counts from everyone.
  // One setting for every copy of this menu (Profile's ⋯ and the sidebar's): read from you, the signed-in profile, so a
  // change in one is what the other, and Share profile's image, show (Javonie's review, Dec 27).
  const counts = !!profile.show_follow_counts;
  // Shown inside the open menu when a switch's save fails (a toast would sit behind the menu's backdrop).
  const [menuError, setMenuError] = useState<string | null>(null);
  // Whose menu this is, while it's on screen: a save that finishes after Log out, a change of account or the menu
  // going away (unmount) is ignored, so it can't put the old profile back as the signed-in one.
  const owner = useRef<string | null>(viewer?.id ?? null);
  const openNow = useRef(false);
  useEffect(() => {
    owner.current = viewer?.id ?? null;
  }, [viewer]);
  useEffect(
    () => () => {
      owner.current = null;
      openNow.current = false;
    },
    [],
  );
  useEffect(() => {
    openNow.current = open;
  }, [open]);
  const [sharing, setSharing] = useState(false);
  // Share profile's Stacks and counts: given on Profile, read on demand from the sidebar.
  const visibilityOf = useVisibilityLookup();
  const [loaded, setLoaded] = useState<{ stacks: Stack[]; counts: { followers: number; following: number } } | null>(null);
  const shareData = publicStacks && follow ? { stacks: publicStacks, counts: follow } : loaded;
  // From the sidebar, Share profile keeps the menu open with "Loading…" while it reads; closing the menu or leaving the
  // page first cancels it, so the share screen never opens over another page (Javonie's review, Dec 27).
  const [shareLoading, setShareLoading] = useState(false);
  const shareRequest = useRef(0);
  const cancelShare = useCallback(() => {
    shareRequest.current++;
    setShareLoading(false);
  }, []);
  const pathname = usePathname();
  useEffect(() => cancelShare, [pathname, cancelShare]);
  const [blocked, setBlocked] = useState<number | null>(null);
  // Reviewers only (reports MVP): Reports inbox in this menu. The inbox checks again on the server and in the database.
  const [reviewer, setReviewer] = useState(false);
  // The sidebar's copy is on every page (and hidden on phones), so it only asks once it's opened.
  const checkReviewer = !trigger || open;
  useEffect(() => {
    if (!checkReviewer) return;
    let live = true;
    createClient()
      .rpc("am_moderator")
      .then(({ data }) => live && setReviewer(data === true));
    return () => {
      live = false;
    };
  }, [profile.id, checkReviewer]);
  const [busy, setBusy] = useState(false);
  // The sidebar's menu opens beside your name, above it (Javonie's review, Dec 27); Profile's ⋯ menu stays a sheet.
  const anchored = !!trigger;
  const [anchor, setAnchor] = useState<{ left: number; bottom: number; maxHeight: number } | null>(null);
  const placeAnchor = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (r) setAnchor({ left: r.left, bottom: window.innerHeight - r.top + 8, maxHeight: r.top - 16 });
  }, []);
  const openMenu = () => {
    if (trigger) placeAnchor();
    setOpen(true);
  };
  const button = useRef<HTMLButtonElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // Closes without touching history (the entry is already gone, or was never added); focus goes back to ⋯.
  const dismiss = useCallback(() => {
    setOpen(false);
    setMenuError(null);
    cancelShare();
    // Only if nothing else took focus meanwhile: a sheet opened from the menu (Share profile) keeps it.
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (!now || now === document.body || !now.isConnected) button.current?.focus();
    });
  }, [cancelShare]);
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

  // The sidebar hides below 900px wide: its menu and Share screen close with it, so nothing unseen is left holding the
  // page still (Javonie's review, Dec 27).
  useEffect(() => {
    if (!anchored || !open) return;
    return onSidebarGone(() => close());
  }, [anchored, open, close]);

  async function startShare() {
    if (publicStacks && follow) return close(() => setSharing(true));
    if (shareLoading) return;
    const id = ++shareRequest.current;
    setShareLoading(true);
    setMenuError(null);
    const sb = createClient();
    try {
      const [mine, counts] = await Promise.all([fetchAuthorStacks(sb, profile.id, profile.id, true), fetchFollowCounts(sb, profile.id)]);
      // Closed, another page, logged out or another account since: cancelled.
      if (id !== shareRequest.current || owner.current !== profile.id) return;
      setLoaded({ stacks: mine.filter((st) => visibilityOf(st) === "public"), counts });
      setShareLoading(false);
      close(() => setSharing(true));
    } catch {
      if (id !== shareRequest.current) return;
      setShareLoading(false);
      setMenuError("Couldn't load. Try again.");
    }
  }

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
      const first = items[0],
        last = items[items.length - 1];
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
    if (anchored) window.addEventListener("resize", placeAnchor);
    sheet.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    fetchMyBlocks(createClient()).then((list) => setBlocked(list.length));
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", placeAnchor);
    };
  }, [open, dismiss, close, anchored, placeAnchor]);

  /**
   * Turns one of the Privacy switches on or off (remixing of your Stacks, or the counts on your profile); a failed
   * save puts the switch back, and a save that finishes after Log out or another account is ignored.
   */
  async function toggleSetting(field: "show_follow_counts", now: boolean) {
    if (countsSave.busy) return;
    countsSave.busy = true;
    setMenuError(null);
    const next = !now;
    const id = profile.id;
    // Straight onto you (the signed-in profile), so every menu and Share profile see it at once. The answer is applied
    // to you as you are when it arrives, even if this menu has closed or gone (Javonie's review, Dec 27): a failed save
    // always puts the switch back, unless another account is signed in by then.
    const setIfSame = (value: boolean) => setViewer((v) => (v && v.id === id ? { ...v, [field]: value } : v));
    setIfSame(next);
    const { error } = await createClient()
      .from("profiles")
      .update({ [field]: next })
      .eq("id", id);
    countsSave.busy = false;
    if (error) {
      setIfSame(now);
      if (openNow.current) return setMenuError("Couldn't save. Try again.");
      return toast("Couldn't save. Try again.");
    }
  }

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
    owner.current = null;
    close(() => {
      toast("Logged out");
      router.push("/");
      router.refresh();
    });
  }

  return (
    <>
      {trigger ? (
        <button ref={button} type="button" className={trigger.className} title={trigger.title} aria-label={trigger.label} aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}>
          {trigger.children}
        </button>
      ) : (
        <>
          {/* Plain look (pack 03): Share profile as its own round button beside ⋯. */}
          <button ref={shareButton} type="button" className={m.plShare} data-bar="share" aria-label="Share profile" aria-haspopup="dialog" onClick={() => setSharing(true)}>
            <ShareIcon size={18} color="currentColor" />
          </button>
          <button ref={button} type="button" className={m.more} data-bar="more" aria-label="Profile menu" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>
        </>
      )}
      {open && (
        <div className={anchor && trigger ? `${m.scrim} ${m.anchored}` : m.scrim} onClick={() => close()}>
          <div
            ref={sheet}
            className={m.sheet}
            style={anchor && trigger ? { left: anchor.left, bottom: anchor.bottom, maxHeight: anchor.maxHeight } : undefined}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Profile menu"
          >
            <div className={m.grabber} />
            <div className={m.group}>
              {/* Plain look: Edit profile is the button on the profile itself (Javonie, Dec 15). */}
              <Row
                icon={
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 17L17 7" />
                    <path d="M8 7h9v9" />
                  </svg>
                }
                label="Share profile"
                value={shareLoading ? "Loading…" : undefined}
                busy={shareLoading}
                onClick={() => void startShare()}
              />
            </div>
            <div className={m.groupLabel}>Account</div>
            <div className={m.group}>
              <Row icon="👤" label="Account and sign-in" onClick={() => close(() => router.push("/settings/account"))} />
            </div>
            <div className={m.groupLabel}>Privacy</div>
            <div className={m.group}>
              <button type="button" role="switch" aria-checked={counts} className={m.row} onClick={() => toggleSetting("show_follow_counts", counts)}>
                <span className={m.icon} aria-hidden>
                  🔢
                </span>
                <span className={m.label}>Show stack and follower counts</span>
                <span className={m.switch} data-on={counts} aria-hidden>
                  <span className={m.knob} />
                </span>
              </button>
              <Row icon="🚫" label="Blocked accounts" value={blocked ? String(blocked) : undefined} onClick={() => close(() => router.push("/settings/blocked"))} />
            </div>
            {reviewer && (
              <>
                <div className={m.groupLabel}>Moderation</div>
                <div className={m.group}>
                  <Row icon="🚩" label="Reports inbox" onClick={() => close(() => router.push("/admin/reports"))} />
                </div>
              </>
            )}
            {menuError && (
              <div className={m.error} role="alert">
                {menuError}
              </div>
            )}
            <button type="button" className={m.logOut} onClick={logOut} disabled={busy}>
              Log out
            </button>
          </div>
        </div>
      )}
      {sharing && shareData && (
        <BackOverlay name="profileShare" onClosed={() => setSharing(false)} returnTo={button}>
          {(close) => (
            <>
              {anchored && <CloseWithSidebar close={close} />}
              <ProfileShareSheet profile={profile} stacks={[...shareData.stacks].sort((a, b) => (a.pin ?? 4) - (b.pin ?? 4))} counts={shareData.counts} onClose={() => close()} />
            </>
          )}
        </BackOverlay>
      )}
    </>
  );
}

/** Runs `then` when the window narrows below 900px, where the sidebar is hidden; returns the unsubscribe. */
function onSidebarGone(then: () => void) {
  const wide = window.matchMedia("(min-width: 900px)");
  const changed = () => !wide.matches && then();
  wide.addEventListener("change", changed);
  return () => wide.removeEventListener("change", changed);
}

/** Closes the sidebar's Share screen when the sidebar goes away. */
function CloseWithSidebar({ close }: { close: () => void }) {
  useEffect(() => onSidebarGone(close), [close]);
  return null;
}

/** A menu row: icon, label, an optional value (say, a count) and ›. */
function Row({ icon, label, value, busy, onClick }: { icon: React.ReactNode; label: string; value?: string; busy?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={m.row} aria-busy={busy || undefined} onClick={onClick}>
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
