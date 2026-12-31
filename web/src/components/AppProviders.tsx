"use client";

import { createContext, type Dispatch, type SetStateAction, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/router";
import { clearPending, savePending, takePending, type PendingSignIn } from "@/lib/pendingSignIn";
import { createClient } from "@/lib/supabase/client";
import { settlePhotoSaves } from "@/lib/photo";
import { fetchProfile } from "@/lib/queries";
import { resetStore } from "@/lib/store";
import { useModalScrollLock } from "@/lib/useModalScrollLock";
import type { Profile } from "@/lib/types";
import AuthSheet from "./AuthSheet";
import styles from "./AppShell.module.css";

type AuthCtx = {
  viewer: Profile | null;
  /** React's setter: takes a value, or a function of the latest viewer (used where a save finishes later). */
  setViewer: Dispatch<SetStateAction<Profile | null>>;
  /**
   * Runs `action` now if signed in; otherwise asks the viewer to sign in first. `resume` names the action for a
   * sign-in that leaves the page (Google): a component registers it with useResume, so it can be finished on return.
   */
  requireAuth: (action: (() => void) | null, message: string, resume?: string) => void;
};
const AuthContext = createContext<AuthCtx | null>(null);
// googleStep: back from Google, the sheet opens at the Tundra password step (lib/googleStep.ts).
type Attempt = { id: number; message: string; action: (() => void) | null; resume: string | null; notice: string; opener: HTMLElement | null; googleStep?: boolean };

/**
 * Finishes a named action after a sign-in that left the page. `rest` is what follows the registered key in the
 * action's name (for `reply:<stack>` registered and `reply:<stack>:<comment>` resumed, it's the comment id);
 * `state` is what `stash` returned before leaving. It runs once, with the viewer signed in, and must do the work
 * directly rather than through requireAuth.
 */
type Resumer = { run: (rest: string, state: unknown) => void; stash?: () => unknown };
// Several components can register the same key (a page's own and the app-wide one): the newest wins, and when it
// goes the one before it is back in place.
type Resumers = Map<string, Resumer[]>;
const ResumeContext = createContext<Resumers | null>(null);

/** Registers how to finish the action named `key` (see Resumer). Null registers nothing. */
export function useResume(key: string | null, run: Resumer["run"], stash?: Resumer["stash"]) {
  const map = useContext(ResumeContext);
  const latest = useRef({ run, stash });
  useEffect(() => {
    latest.current = { run, stash };
  });
  useEffect(() => {
    if (!map || !key) return;
    const r: Resumer = { run: (rest, state) => latest.current.run(rest, state), stash: () => latest.current.stash?.() };
    map.set(key, [...(map.get(key) ?? []), r]);
    return () => {
      const left = (map.get(key) ?? []).filter((x) => x !== r);
      if (left.length) map.set(key, left);
      else map.delete(key);
    };
  }, [map, key]);
}

/** The registered resumer whose key is the longest `:`-separated prefix of `name`, and the rest of the name. */
function findResumer(map: Resumers, name: string): [Resumer, string] | null {
  const parts = name.split(":");
  for (let i = parts.length; i > 0; i--) {
    const r = map.get(parts.slice(0, i).join(":"))?.at(-1);
    if (r) return [r, parts.slice(i).join(":")];
  }
  return null;
}

// What the sign-in sheet says when it reopens after Google.
const GOOGLE_NOTICE: Record<string, string> = {
  cancelled: "",
  existing: "This Gmail inbox already has a Tundra account. Continue with email to sign in to it. To use Google next time, connect it in Settings › Account and sign-in.",
  failed: "Couldn’t sign in with Google. Try again, or continue with email.",
};
/** A button on a toast, such as Undo. */
export type ToastAction = { label: string; run: () => void };
/** An emoji in a coloured circle at the start of a toast (plain look only; pack 25: "Added to {bucket}"). */
export type ToastIcon = { emoji: string; color: string };
/** `ms`: how long it stays (default 2 s; a bucket's Undo stays 5 s, bucket tools § 9). */
const ToastContext = createContext<(msg: string, action?: ToastAction, icon?: ToastIcon, ms?: number) => void>(() => {});
const BackContext = createContext<(fallback?: unknown) => void>(() => {});
const LeaveContext = createContext<(skip: string | string[], fallback: string) => void>(() => {});
type Where = { behind: number; at: (k: number) => string | null };
const WhereContext = createContext<() => Where>(() => ({ behind: 0, at: () => null }));
const JumpContext = createContext<(steps: number) => void>(() => {});

export const useAuth = () => useContext(AuthContext)!;
export const useToast = () => useContext(ToastContext);
/**
 * Retraces in-app navigation, or goes to the feed (or `fallback`, a path) when the viewer arrived from elsewhere.
 * It can be passed straight to onClick; anything but a string is ignored.
 */
export const useBack = () => useContext(BackContext);
/**
 * Leaves the current screen for the one the viewer came from, also skipping the one before it when that's `skip` (a
 * path, or any of several: a Stack page has its readable address and the older /s/{id}): Save & exit in the editor skips the Stack's own page when Edit was opened from it, so it lands where the
 * viewer was before (say, their profile). With nowhere in the app to go back to, it goes to `fallback`.
 */
export const useLeave = () => useContext(LeaveContext);
/**
 * Whether there's an app page behind this one to go Back to: false when the viewer landed here from a link (or another
 * site). Always false on the server and the first render; checked after the provider has noted the new page.
 */
export function useCanGoBack() {
  const where = useContext(WhereContext);
  const pathname = usePathname();
  const [can, setCan] = useState(false);
  useEffect(() => {
    // The provider's own effect (which notes this page) runs after this one: wait for it.
    const t = setTimeout(() => setCan(where().behind > 0));
    return () => clearTimeout(t);
  }, [where, pathname]);
  return can;
}

/** How many pages back the viewer entered this section (pages at or under `section`), when they did so from `page`. */
function stepsToPage(w: Where, section: string, page: string) {
  for (let k = 0; k <= w.behind; k++) {
    const path = w.at(k);
    if (path === page) return k;
    if (path !== section && !path?.startsWith(`${section}/`)) return null;
  }
  return null;
}
const noChanges = () => () => {};
/**
 * Back to `page` when this section was opened from it, however many of the section's pages were opened since; null when
 * it was opened from anywhere else (and on the server). Settings from your profile: its list on desktop has this Back.
 */
export function useBackOut(section: string, page: string) {
  const where = useContext(WhereContext);
  const jump = useContext(JumpContext);
  // While the section is first drawn the browser is still on `page` (0 steps), so the answer is right from the start.
  const from = useSyncExternalStore(noChanges, () => stepsToPage(where(), section, page) !== null, () => false);
  return from ? () => jump(stepsToPage(where(), section, page) ?? 0) : null;
}

export default function AppProviders({ initialViewer, children }: { initialViewer: Profile | null; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [viewer, setViewer] = useState(initialViewer);
  // One sign-in attempt per sheet: its message, the action to run after signing in, and what opened it (for
  // returning focus). Only the current attempt can complete; a cancelled or replaced one is ignored.
  const [sheet, setSheet] = useState<Attempt | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const attempts = useRef(0);
  const [toast, setToast] = useState<{ msg: string; action?: ToastAction; icon?: ToastIcon } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [resumers] = useState<Resumers>(() => new Map());
  useModalScrollLock();

  // Profile photo saves whose outcome isn't known (9c): settled once you're signed in (on load and after signing in),
  // and the profile re-read when one had gone through.
  const viewerId = viewer?.id ?? null;
  useEffect(() => {
    if (!viewerId) return;
    let live = true;
    const sb = createClient();
    settlePhotoSaves(sb, viewerId).then(async (changed) => {
      if (!changed || !live) return;
      const fresh = await fetchProfile(sb, "id", viewerId);
      if (live && fresh) setViewer(fresh);
    });
    return () => {
      live = false;
    };
  }, [viewerId]);

  // Where the viewer is in the app's history, for Back and useLeave: how many app pages are behind this one, and the
  // path k pages back. The browser's own list (the Navigation API: Safari 26, Chrome, Firefox 147) answers exactly,
  // including after Back, Forward and a jump of two. Without it, a list kept here: a new page drops anything ahead of
  // the current one; Back, Forward and our own jumps move the position.
  const track = useRef<{ entries: string[]; pos: number; popped: boolean; jump: number }>({ entries: [], pos: -1, popped: false, jump: 0 });
  useEffect(() => {
    // Only a Back or Forward to another page counts. Closing a sheet or menu with Back (useBackClose) pops an entry on
    // the same page: the pathname doesn't change, so the effect below wouldn't run and a stale mark would make the next
    // new page look like a jump to an unknown one, forgetting everything behind it (its Back then went to the feed).
    const onPop = () => {
      const t = track.current;
      if (window.location.pathname !== t.entries[t.pos]) t.popped = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const t = track.current;
    if (!t.popped) {
      t.entries = [...t.entries.slice(0, t.pos + 1), pathname].slice(-50);
      t.pos = t.entries.length - 1;
    } else if (t.jump) t.pos = Math.max(0, t.pos - t.jump);
    else if (t.entries[t.pos - 1] === pathname) t.pos--;
    else if (t.entries[t.pos + 1] === pathname) t.pos++;
    else {
      t.entries = [pathname];
      t.pos = 0;
    }
    t.popped = false;
    t.jump = 0;
  }, [pathname]);
  const where = useCallback(() => {
    type Nav = { currentEntry?: { index: number } | null; entries(): { url: string | null }[] };
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    if (nav?.currentEntry && nav.currentEntry.index >= 0) {
      const list = nav.entries();
      const i = nav.currentEntry.index;
      return { behind: i, at: (k: number) => (list[i - k]?.url ? new URL(list[i - k].url!).pathname : null) };
    }
    const t = track.current;
    return { behind: Math.max(0, t.pos), at: (k: number) => t.entries[t.pos - k] ?? null };
  }, []);
  // iPhone and iPad Safari zoom the page in when a text box under 16px is tapped (the editor's are 13–15px), and the
  // zoom stays for every later screen, since the app never loads a new page: the Stack page then runs off the screen
  // until you pinch out. maximum-scale=1 stops that zoom there; Safari still lets people pinch-zoom (it ignores the
  // limit for gestures, for accessibility). Not on other phones: Android browsers would block pinch-zoom with it.
  // Next.js rewrites the viewport tag when the screen changes, so it's watched and put back each time.
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    const apply = () => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (meta && !/maximum-scale/.test(meta.content)) meta.content = `${meta.content}, maximum-scale=1`;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { subtree: true, childList: true, attributes: true, attributeFilter: ["content"] });
    return () => watch.disconnect();
  }, []);
  const jump = useCallback((steps: number) => {
    if (steps < 1) return;
    track.current.jump = steps;
    window.history.go(-steps);
  }, []);
  const back = useCallback(
    (fallback?: unknown) => {
      if (where().behind > 0) router.back();
      else router.push(typeof fallback === "string" ? fallback : "/");
    },
    [router, where],
  );

  const leave = useCallback(
    (skip: string | string[], fallback: string) => {
      const w = where();
      const prev = w.at(1);
      const steps = prev !== null && [skip].flat().includes(prev) ? 2 : 1;
      if (w.behind >= steps) {
        // The page landed on shows what was just saved. Both skipped pages are left behind: the position moves back
        // two, and the next new page replaces them.
        window.addEventListener("popstate", () => setTimeout(() => router.refresh(), 0), { once: true });
        jump(steps);
      } else router.replace(fallback);
    },
    [router, where, jump],
  );

  // Signed in or out is the server's answer: every page reads it from the session cookie on each request, while the
  // app's viewer came from the first page load. When a session ends without this tab doing it (Log out on another
  // site that shares the accounts, such as a preview; an expired or revoked session, whose cookie the server then
  // clears), the pages turned signed out but the app stayed signed in: Sign in buttons did nothing (requireAuth thought
  // you were signed in) and Inbox couldn't load (Dec 29). So the viewer follows the server's answer whenever the
  // layout is read again, and the tab's own session is compared with the viewer on every page change, when the tab
  // comes back into view, and on every session change; a difference makes the app read the server's answer again.
  const serverViewerId = useRef(initialViewer?.id ?? null);
  useEffect(() => {
    const id = initialViewer?.id ?? null;
    if (id === serverViewerId.current) return;
    serverViewerId.current = id;
    setViewer(initialViewer);
    if (!id) resetStore();
  }, [initialViewer]);

  const shownId = useRef(viewerId);
  useEffect(() => {
    shownId.current = viewerId;
  }, [viewerId]);
  // The last difference acted on, so a difference the server doesn't settle (a session with no profile yet) is asked
  // about once, not on every check.
  const settling = useRef<string | null>(null);
  const reconcile = useCallback(
    (sessionId: string | null) => {
      // A sign-in under way signs the app in itself when it finishes.
      if (attempt.current) return;
      const shown = shownId.current;
      if (sessionId === shown) {
        settling.current = null;
        return;
      }
      const key = `${shown}>${sessionId}`;
      if (settling.current === key) return;
      settling.current = key;
      if (!sessionId) {
        setViewer(null);
        resetStore();
      }
      router.refresh();
    },
    [router],
  );
  const check = useCallback(() => {
    createClient()
      .auth.getSession()
      .then(({ data }) => reconcile(data.session?.user.id ?? null))
      .catch(() => {});
  }, [reconcile]);

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        setViewer(null);
        resetStore();
      }
      // Later, so a sign-in that just saved its session has opened its attempt's completion first.
      setTimeout(() => reconcile(session?.user.id ?? null), 0);
    });
    const onShow = () => document.visibilityState === "visible" && check();
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [check, reconcile]);
  // Each page is the server's answer for that moment (its proxy may just have cleared an ended session).
  useEffect(() => {
    check();
  }, [pathname, check]);

  /** Opens the sign-in sheet for a new attempt, replacing any open one. */
  const openAttempt = useCallback((message: string, action: (() => void) | null, resume: string | null, notice = "", googleStep = false) => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const a: Attempt = { id: ++attempts.current, message, action, resume, notice, opener, googleStep };
    attempt.current = a;
    setSheet(a);
  }, []);

  const requireAuth = useCallback(
    (action: (() => void) | null, message: string, resume?: string) => {
      if (viewer) {
        action?.();
        return;
      }
      openAttempt(message, action, resume ?? null);
    },
    [viewer, openAttempt],
  );

  /**
   * Continue with Google for attempt `a`: saves what's needed to finish its action on return, then leaves for
   * Google. Resolves with an error message if Google couldn't be reached (the page stays).
   */
  const startGoogle = async (a: Attempt): Promise<string | null> => {
    const path = window.location.pathname + window.location.search;
    const found = a.resume ? findResumer(resumers, a.resume) : null;
    savePending({ path, message: a.message, resume: a.resume, state: found?.[0].stash?.() ?? null });
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(path)}` },
    });
    if (!error) return null;
    clearPending();
    return "Couldn’t reach Google. Check your connection and try again.";
  };

  const runResume = (p: PendingSignIn) => {
    const found = p.resume ? findResumer(resumers, p.resume) : null;
    found?.[0].run(found[1], p.state);
  };

  // Back from Google (the callback adds ?signin=<result>): finish the saved action, or reopen the sheet. Any other
  // page load drops a saved action, since the visitor left the sign-in. Runs after the page's own effects, so the
  // page's resumers are registered by then.
  useEffect(() => {
    const pending = takePending();
    const url = new URL(window.location.href);
    const result = url.searchParams.get("signin");
    if (!result) return;
    url.searchParams.delete("signin");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const resume = pending?.resume ? () => runResume(pending) : null;
    // Signed in to an account with a profile: the page already shows it signed in.
    if (result === "google" && initialViewer) return resume?.();
    // Google said yes: the sheet asks for the Tundra password (or, for an account made with Google, has one chosen)
    // before signing in. Otherwise it starts over, with what went wrong.
    openAttempt(pending?.message ?? "Sign in or create an account.", resume, pending?.resume ?? null, GOOGLE_NOTICE[result] ?? "", result === "google");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  /** Puts focus back on what opened the sheet, once the sheet is gone, if it's still on the page. */
  const refocus = (a: Attempt) =>
    requestAnimationFrame(() => {
      if (a.opener?.isConnected) a.opener.focus({ preventScroll: true });
    });

  const cancelAttempt = useCallback((id: number) => {
    const a = attempt.current;
    if (!a || a.id !== id) return;
    attempt.current = null;
    setSheet(null);
    refocus(a);
  }, []);

  // Every toast, with an action or not, stays 2 s (owner, Dec 13: they stayed too long); a bucket's Undo, 5 s.
  const showToast = useCallback((msg: string, action?: ToastAction, icon?: ToastIcon, ms = 2000) => {
    setToast({ msg, action, icon });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /** Completes attempt `id`: signs the app in and runs its action once. False if that attempt is no longer open. */
  const completeAttempt = (id: number, profile: Profile) => {
    const a = attempt.current;
    if (!a || a.id !== id) return false;
    attempt.current = null;
    setViewer(profile);
    setSheet(null);
    resetStore();
    a.action?.();
    router.refresh();
    refocus(a);
    return true;
  };

  return (
    <AuthContext.Provider value={{ viewer, setViewer, requireAuth }}>
      <ResumeContext.Provider value={resumers}>
      <ToastContext.Provider value={showToast}>
        <BackContext.Provider value={back}>
        <WhereContext.Provider value={where}>
        <JumpContext.Provider value={jump}>
        <LeaveContext.Provider value={leave}>
          {children}
          {toast && (
            <div className={`${styles.toast} ${toast.action ? styles.toastAction : ""}`} data-icon={toast.icon ? "" : undefined} role="status">
              {toast.icon && (
                <span className={styles.toastIcon} style={{ background: toast.icon.color }} aria-hidden>
                  {toast.icon.emoji}
                </span>
              )}
              <span>{toast.msg}</span>
              {toast.action && (
                <button
                  className={styles.toastButton}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    clearTimeout(toastTimer.current);
                    setToast(null);
                    toast.action?.run();
                  }}
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          )}
          {sheet && (
            <AuthSheet
              key={sheet.id}
              message={sheet.message}
              notice={sheet.notice}
              googleStep={sheet.googleStep}
              onGoogle={() => startGoogle(sheet)}
              isCurrent={() => attempt.current?.id === sheet.id}
              onCancel={() => cancelAttempt(sheet.id)}
              onSignedIn={(p) => completeAttempt(sheet.id, p)}
            />
          )}
        </LeaveContext.Provider>
        </JumpContext.Provider>
        </WhereContext.Provider>
        </BackContext.Provider>
      </ToastContext.Provider>
      </ResumeContext.Provider>
    </AuthContext.Provider>
  );
}
