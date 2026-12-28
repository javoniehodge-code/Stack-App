"use client";

import { createClient as createSupabaseClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { normalizeHandle, handleProblem } from "@/lib/handles";
import { useRouter } from "@/lib/router";
import { useBackClose } from "@/lib/useBackClose";
import { TERMS_VERSION } from "@/lib/legal";
import { fetchProfile } from "@/lib/queries";
import { createClient } from "@/lib/supabase/client";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import type { Profile } from "@/lib/types";
import { useToast } from "./AppProviders";
import { GoogleIcon } from "./icons";
import LegalDoc, { type LegalKind } from "./LegalDoc";
import { TundraMark } from "./TundraLogo";
import s from "./AuthSheet.module.css";

// start: Google or email. email: email and password. codeEmail: the address for a code (a new account, or a
// forgotten password). code: the 6-digit code. password: choose a password. profile: name and username.
// google: back from Google, the Tundra password (or, for an account made with Google, choosing one) before signing in.
type Step = "start" | "email" | "codeEmail" | "code" | "password" | "profile" | "google";
/** Why a code is being sent: to create an account, or to set a new password for one. */
type CodeFor = "new" | "reset";
type HandleState = { state: "idle" | "bad" | "checking" | "ok"; msg: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_AFTER_MS = 30_000;
const MAX_TRIES = 5;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;
const NAME_MAX = 40;
/** What can take focus, for keeping Tab inside a sheet (also the profile menu's). */
export const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Posts JSON to one of Stack's own routes. */
const postJson = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });

/**
 * A Supabase client for one sign-in attempt. It keeps the session in memory only, so a verification that
 * finishes after the attempt was cancelled or replaced never signs the app in. The app's own client adopts the
 * session only once the attempt succeeds and is still the current one.
 */
const attemptClient = () =>
  createSupabaseClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `stack-attempt-${crypto.randomUUID()}` },
  });

// One screen for signing in and creating an account (spec Flow 10): Continue with Google, or email and a password.
// A new account, or a forgotten password, proves the email with a 6-digit code first and then chooses a password; a
// new account then picks a display name and username. Google leaves the page (see AppProviders), so the sheet only
// starts it; on return the app reopens the sheet where needed, with `notice` if it didn't work.
//
// Every sheet belongs to one sign-in attempt. `isCurrent` says whether that attempt is still the open one;
// `onSignedIn` completes it (runs its pending action once) and returns false if it was already cancelled or
// replaced. Results that arrive for a stale attempt are dropped, and their session is revoked.
export default function AuthSheet({
  message,
  notice = "",
  googleStep = false,
  onGoogle,
  isCurrent,
  onCancel,
  onSignedIn,
}: {
  message: string;
  notice?: string;
  /** Back from Google: open at the password step (lib/googleStep.ts). */
  googleStep?: boolean;
  /** Leaves for Google; resolves with an error message if that wasn't possible. */
  onGoogle: () => Promise<string | null>;
  isCurrent: () => boolean;
  onCancel: () => void;
  onSignedIn: (p: Profile) => boolean;
}) {
  const sb = createClient();
  const toast = useToast();
  const [client] = useState(attemptClient);
  // Which client holds this attempt's session: the attempt's own, or (for an account the app already had
  // signed in without a profile) the app's.
  const owner = useRef<SupabaseClient>(client);
  const adopted = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(googleStep ? "google" : "start");
  // The password step after Google: which kind (null while it's being read) and the Google account's address.
  const [gMode, setGMode] = useState<null | "password" | "new">(null);
  const [gEmail, setGEmail] = useState("");
  const gOpen = useRef(googleStep);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [codeFor, setCodeFor] = useState<CodeFor>("new");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [tries, setTries] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  // Server answer for a username: whether it's free (null while unknown, for example after a network error).
  const [avail, setAvail] = useState<{ handle: string; free: boolean | null } | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState("");
  // Creating an account: the Terms box (starts unchecked) and, while one is open, the policy being read in the sheet.
  const [agreed, setAgreed] = useState(false);
  const [reading, setReading] = useState<LegalKind | null>(null);
  const [busy, setBusy] = useState<null | "google" | "signing" | "sending" | "checking" | "saving" | "creating">(null);
  const [startError, setStartError] = useState(notice);
  // While Create account is saving, the sheet stays open: closing it then would leave the outcome unclear.
  const committing = useRef(false);
  // Back closes the sheet first, as it does every sheet: it has a history entry of its own while open. Signing in
  // steps back over that entry before the pending action runs (`leaving`), so no step is left behind. Back while
  // Create account is saving puts the entry back and keeps the sheet.
  const leaving = useRef(false);
  // Not in the editor (/new, /create, /drafts/{id}): it has its own Back rules (create flow v4), which a step back
  // from here would set off. Only those exact routes: a profile such as /newyork or /createlists is not the editor.
  const [ownBack] = useState(() => !isEditorPath(window.location.pathname));
  /** Drops the Google password step on the server (its sealed cookie, and any session it kept). */
  const cancelGoogle = () => {
    if (!gOpen.current) return;
    gOpen.current = false;
    fetch("/auth/google/cancel", { method: "POST", keepalive: true }).catch(() => {});
  };

  const backClose = useBackClose("authSheet", () => {
    if (leaving.current) return;
    if (committing.current) {
      window.history.pushState({ ...window.history.state, authSheet: true }, "");
      return;
    }
    // Closed at the Google password step: drop it on the server too (left alone, it expires in 10 minutes).
    cancelGoogle();
    onCancel();
  }, ownBack);
  const close = () => {
    if (!committing.current) backClose();
  };
  // "Trouble signing in? Get help" (Javonie, Dec 28): the Help center opens signed out, so it's here on every step
  // up to making the profile.
  const router = useRouter();
  const getHelp = () => {
    if (!committing.current) backClose(() => router.push("/settings/help"));
  };
  const [formError, setFormError] = useState("");

  /** Ends this attempt's session on the server without touching the app's (other devices stay signed in). */
  const revoke = () => {
    if (!adopted.current) owner.current.auth.signOut({ scope: "local" }).catch(() => {});
  };

  /** Signs the app in with this attempt's session and completes the attempt, or revokes it if it's stale. */
  async function complete(profile: Profile, session: Session | null) {
    if (!isCurrent()) return revoke();
    if (session && owner.current === client) {
      const { error } = await sb.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      if (error) {
        setFormError("Signed in, but the session couldn’t be saved. Try again.");
        return;
      }
    }
    adopted.current = true;
    // Off the sheet's history entry first, so the action (say, opening a page) starts from the page underneath.
    leaving.current = true;
    await new Promise<void>((done) => backClose(done));
    // Cancelled or replaced while the session was being saved: undo it.
    if (!onSignedIn(profile)) sb.auth.signOut({ scope: "local" }).catch(() => {});
  }

  // Closing the sheet (or replacing it) without finishing never leaves a session behind.
  useEffect(() => () => revoke(), []);

  // Back from Google: what the password step is for (kept on the server, see lib/googleStep.ts).
  useEffect(() => {
    if (!googleStep) return;
    let live = true;
    fetch("/auth/google/step", { cache: "no-store" })
      .then(async (r) => {
        if (!live) return;
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { mode: "password" | "new"; email: string };
        setGEmail(d.email);
        setGMode(d.mode);
      })
      .catch(() => {
        if (!live) return;
        gOpen.current = false;
        setStartError("That Google sign-in timed out. Try again.");
        setStep("start");
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function finishGoogle() {
    if (busy || !gMode) return;
    if (gMode === "new" && password.length < PASSWORD_MIN) return setPasswordError(`Use at least ${PASSWORD_MIN} characters.`);
    if (!password) return setPasswordError("Enter your password.");
    setBusy("signing");
    setPasswordError("");
    try {
      const res = await fetch("/auth/google/finish", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string };
      if (!isCurrent()) return;
      if (res.status === 410) {
        gOpen.current = false;
        setPassword("");
        setStartError("That Google sign-in timed out. Try again.");
        setStep("start");
        return;
      }
      if (res.status === 409) {
        setPassword("");
        setGMode("password");
        setPasswordError("This account already has a password. Enter it to continue.");
        return;
      }
      if (!res.ok || !body.access_token || !body.refresh_token) {
        setPasswordError(
          res.status === 429
            ? "Too many tries for now. Wait a few minutes, then try again."
            : res.status === 400 && body.error === "weak_password"
              ? "That password is too easy to guess. Try a longer one."
              : res.status === 400 && gMode === "password"
                ? "That password isn’t right. Try again, or tap Forgot password."
                : res.status === 400
                  ? `Use ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`
                  : "Couldn’t sign in. Check your connection and try again.",
        );
        return;
      }
      gOpen.current = false;
      const { data, error } = await client.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
      if (!isCurrent()) return revoke();
      if (error || !data.user) return setPasswordError("Couldn’t sign in. Check your connection and try again.");
      await finish(client, data.session, data.user.id, gEmail);
    } catch {
      if (isCurrent()) setPasswordError("Couldn’t sign in. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  // The app has a session for an account that never finished setting up a profile: continue at that step.
  // (Sign-ins from this sheet don't leave one behind, but older sessions might.)
  useEffect(() => {
    let live = true;
    sb.auth.getUser().then(async ({ data }) => {
      if (!live || !data.user) return;
      const p = await fetchProfile(sb, "id", data.user.id);
      if (!live) return;
      owner.current = sb;
      if (p) return complete(p, null);
      setVerifiedEmail(data.user.email ?? "");
      setStep("profile");
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readingRef = useRef(reading);
  useEffect(() => {
    readingRef.current = reading;
  }, [reading]);
  // Escape closes (or, while a policy is open, goes back to creating the account); Tab and Shift+Tab stay inside the sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return readingRef.current ? setReading(null) : close();
      if (e.key !== "Tab" || !dialog.current) return;
      const items = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!items.length) {
        e.preventDefault();
        dialog.current.focus();
        return;
      }
      const first = items[0], last = items[items.length - 1];
      const inside = dialog.current.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first || document.activeElement === dialog.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCancel]);

  // While checking a code or connecting to Google there's nothing to focus, so the sheet itself holds focus.
  useEffect(() => {
    if (busy === "checking" || busy === "google") dialog.current?.focus();
  }, [busy]);

  async function google() {
    if (busy) return;
    setBusy("google");
    setStartError("");
    const err = await onGoogle();
    // On success the browser is already on its way to Google; the sheet stays as it is until then.
    if (err) {
      setStartError(err);
      setBusy(null);
    }
  }

  // Ticks the resend countdown.
  useEffect(() => {
    if (step !== "code" || now > resendAt) return;
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [step, now, resendAt]);
  const resendLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  /** After a sign-in or a new password: completes the attempt, or asks for a name and username if there's no profile yet. */
  async function finish(db: SupabaseClient, session: Session | null, userId: string, userEmail: string) {
    const profile = await fetchProfile(db, "id", userId);
    if (!isCurrent()) return revoke();
    if (profile) return await complete(profile, session);
    setVerifiedEmail(userEmail);
    setStep("profile");
  }

  async function signIn() {
    if (busy) return;
    const addr = email.trim();
    if (!EMAIL_RE.test(addr)) return setEmailError(addr ? "That email doesn’t look right." : "Enter your email.");
    if (!password) return setPasswordError("Enter your password.");
    setBusy("signing");
    setEmailError("");
    setPasswordError("");
    try {
      // Stack's server signs in, so Gmail aliases reach the account that owns the inbox.
      const res = await postJson("/auth/password/sign-in", { email: addr, password });
      const tokens = res.ok ? ((await res.json()) as { access_token: string; refresh_token: string }) : null;
      const { data, error } = tokens ? await client.auth.setSession(tokens) : { data: { user: null, session: null }, error: null };
      if (!isCurrent()) return revoke();
      if (!res.ok || error || !data.user) {
        setPasswordError(
          res.status === 400
            ? "That email and password don’t match. Try again, or tap Forgot password."
            : res.status === 429
              ? "Too many tries for now. Wait a few minutes, then try again."
              : "Couldn’t sign in. Check your connection and try again.",
        );
        return;
      }
      await finish(client, data.session, data.user.id, addr);
    } catch {
      if (isCurrent()) setPasswordError("Couldn’t sign in. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  /** Opens the code path: Create account (`new`) or Forgot password (`reset`), keeping any address already typed. */
  const startCode = (why: CodeFor) => {
    setCodeFor(why);
    setEmailError("");
    setPasswordError("");
    setStep("codeEmail");
  };

  async function savePassword() {
    if (busy) return;
    if (password.length < PASSWORD_MIN) return setPasswordError(`Use at least ${PASSWORD_MIN} characters.`);
    if (password.length > PASSWORD_MAX) return setPasswordError(`Use at most ${PASSWORD_MAX} characters.`);
    setBusy("saving");
    setPasswordError("");
    try {
      const db = owner.current;
      const { data, error } = await db.auth.updateUser({ password });
      if (!isCurrent()) return revoke();
      // Choosing the password the account already has is fine: it's set either way.
      if (error && error.code !== "same_password") {
        setPasswordError(
          error.code === "weak_password"
            ? "That password is too easy to guess. Try a longer one."
            : "Couldn’t save your password. Check your connection and try again.",
        );
        return;
      }
      const user = data.user ?? (await db.auth.getUser()).data.user;
      if (!user) return setPasswordError("Couldn’t save your password. Check your connection and try again.");
      const { data: sess } = await db.auth.getSession();
      await finish(db, sess.session, user.id, email.trim());
    } catch {
      if (isCurrent()) setPasswordError("Couldn’t save your password. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function sendCode(isResend = false) {
    const addr = email.trim();
    if (!EMAIL_RE.test(addr)) return setEmailError(addr ? "That email doesn’t look right." : "Enter your email.");
    setBusy("sending");
    setEmailError("");
    setCodeError("");
    try {
      // Stack's server sends the code, so Gmail aliases reach the account that owns the inbox.
      const res = await postJson("/auth/email-code/send", { email: addr });
      if (!isCurrent()) return;
      if (!res.ok) {
        const msg =
          res.status === 429
            ? "Too many codes requested. Wait a minute, then try again."
            : "Couldn’t send a code. Check your connection and try again.";
        if (isResend) setCodeError(msg);
        else setEmailError(msg);
        return;
      }
      setCode("");
      setTries(0);
      setResendAt(Date.now() + RESEND_AFTER_MS);
      setNow(Date.now());
      setStep("code");
      if (isResend) toast(`New code sent to ${addr}`);
    } catch {
      if (isCurrent()) (isResend ? setCodeError : setEmailError)("Couldn’t send a code. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function verify(token: string) {
    if (busy) return;
    setBusy("checking");
    setCodeError("");
    try {
      const res = await postJson("/auth/email-code/verify", { email: email.trim(), code: token });
      const tokens = res.ok ? ((await res.json()) as { access_token: string; refresh_token: string }) : null;
      // The session lives only in this attempt's client until the attempt completes.
      const { data, error } = tokens ? await client.auth.setSession(tokens) : { data: { user: null, session: null }, error: null };
      // Cancelled or replaced while the code was being checked: drop the result and end its session.
      if (!isCurrent()) return revoke();
      if (!res.ok || error || !data.user) {
        setCode("");
        // A dropped connection, rate limit or server error isn't a wrong guess, so it doesn't count as a try.
        if (res.status !== 400 || error) {
          setCodeError(res.status === 429 ? "Too many tries for now. Wait a minute, then try again." : "Couldn’t check the code. Check your connection and try again.");
          return;
        }
        const n = tries + 1;
        setTries(n);
        // Supabase answers the same way for a wrong code and an expired one.
        if (n >= MAX_TRIES) setCodeError("Too many tries. Send a new code.");
        else setCodeError("That code isn’t right or has expired. Check the email and try again, or send a new code.");
        return;
      }
      // The email is proven: next, a password (the code path always ends by setting one).
      setPassword("");
      setPasswordError("");
      setShowPassword(false);
      setStep("password");
    } catch {
      if (isCurrent()) setCodeError("Couldn’t check the code. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const onCode = (v: string) => {
    if (tries >= MAX_TRIES) return;
    const c = v.replace(/\D/g, "").slice(0, 6);
    setCode(c);
    setCodeError("");
    if (c.length === 6) verify(c);
  };

  // Checks the username as it's typed: the rules here, availability on the server.
  const problem = handleProblem(handle);
  useEffect(() => {
    if (step !== "profile" || problem) return;
    let live = true;
    const t = setTimeout(async () => {
      const { data, error } = await owner.current.rpc("handle_available", { p_handle: handle });
      if (live) setAvail({ handle, free: error ? null : !!data });
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle, step, problem]);
  const handleState: HandleState = problem
    ? { state: handle ? "bad" : "idle", msg: problem }
    : avail?.handle !== handle
      ? { state: "checking", msg: "Checking…" }
      : avail.free === false
        ? { state: "bad", msg: `@${handle} is taken. Try another.` }
        : { state: avail.free ? "ok" : "idle", msg: `Your profile will be tundra-app.com/${handle}` };

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    const nm = name.trim();
    if (!nm) return setFormError("Add a display name.");
    if (problem || handleState.state === "bad") return;
    if (!agreed) return setFormError("Check the box to agree to the Terms of Service.");
    committing.current = true;
    setBusy("creating");
    setFormError("");
    try {
      const db = owner.current;
      // The database records which Terms were agreed to, and when (migration 20270119000000_terms_acceptance). Until
      // that migration is applied, only the older create_profile exists.
      let { data, error } = await db.rpc("create_profile", { p_name: nm, p_handle: handle, p_terms_version: TERMS_VERSION });
      if (error?.code === "PGRST202") ({ data, error } = await db.rpc("create_profile", { p_name: nm, p_handle: handle }));
      // Cancelled or replaced meanwhile: the profile may exist now, but this attempt doesn't sign in.
      if (!isCurrent()) return revoke();
      if (error) {
        if (error.hint === "handle_taken" || error.hint === "handle_reserved" || error.hint === "handle_invalid") setAvail({ handle, free: false });
        else if (error.hint === "name") setFormError("Use 1–50 characters for your name.");
        else if (error.hint === "terms") setFormError("The Terms changed while you were signing up. Reload the page and try again.");
        else setFormError("Couldn’t create your account. Check your connection and try again.");
        return;
      }
      const p = await fetchProfile(db, "id", (data as { id: string }).id);
      if (!isCurrent()) return revoke();
      if (!p) return setFormError("Your account was created, but it couldn’t be loaded. Try again.");
      const { data: sess } = await db.auth.getSession();
      await complete(p, sess.session);
    } catch {
      if (isCurrent()) setFormError("Couldn’t create your account. Check your connection and try again.");
    } finally {
      committing.current = false;
      setBusy(null);
    }
  }

  const back = () => {
    if (step === "google") cancelGoogle();
    setStep(step === "code" ? "codeEmail" : step === "codeEmail" ? "email" : "start");
    setCode("");
    setCodeError("");
    setPasswordError("");
  };
  const backButton = (
    <button type="button" className={s.back} onClick={back} aria-label="Back">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 5.5L8 12l6.5 6.5" />
      </svg>
    </button>
  );
  const canCreate = !!name.trim() && handleState.state === "ok" && agreed && !busy;
  /** A policy link: opens the text inside the sheet (a new tab still works with a modifier key or long press). */
  const legalLink = (kind: LegalKind, label: string) => (
    <a
      href={`/${kind}`}
      className={s.legalLink}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        setReading(kind);
        dialog.current?.scrollTo({ top: 0 });
      }}
    >
      {label}
    </a>
  );


  return (
    <div className={s.scrim} onClick={close}>
      <div ref={dialog} tabIndex={-1} className={s.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="auth-title" aria-busy={busy === "creating"}>
        <div className={s.grabber} aria-hidden="true" />

        {busy === "checking" || busy === "google" || (step === "google" && !gMode) ? (
          <div className={s.busy} role="status">
            <span aria-hidden="true" className={s.bounce}>
              {busy === "checking" ? "✉️" : "🔐"}
            </span>
            <div className={s.busyLabel} id="auth-title">
              {busy === "checking" ? "Checking your code…" : "Connecting to Google…"}
            </div>
          </div>
        ) : step === "start" ? (
          <>
            <div className={s.badgeWrap}>
              <TundraMark size={56} />
            </div>
            <h2 id="auth-title" className={`${s.title} ${s.center}`}>
              Sign in or join Tundra
            </h2>
            <p className={`${s.text} ${s.center}`}>{message}</p>
            {startError && (
              <div role="alert" className={`${s.error} ${s.center}`} style={{ marginBottom: 14 }}>
                {startError}
              </div>
            )}
            <div className={s.choices}>
              <button type="button" className={s.google} onClick={google} autoFocus>
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
              <button type="button" className={s.primary} onClick={() => setStep("email")}>
                <span aria-hidden="true">✉️</span>
                <span>Continue with email</span>
              </button>
            </div>
            <p className={s.fine}>New here? We’ll set up your account. Already have one? You’ll go straight in.</p>
            <button type="button" className={s.quiet} onClick={close}>
              Not now
            </button>
          </>
        ) : step === "google" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              finishGoogle();
            }}
            noValidate
          >
            {backButton}
            <div className={s.verified}>✓ Google: {gEmail}</div>
            <h2 id="auth-title" className={s.title}>
              {gMode === "new" ? "Create a Tundra password" : "Enter your Tundra password"}
            </h2>
            <p className={s.text}>
              {gMode === "new"
                ? `You’ll type it after Google each time you sign in, so no one else using this device can get in with your Google account alone. Use at least ${PASSWORD_MIN} characters.`
                : "Tundra asks for it after Google too, so no one else using this device can get in with your Google account alone."}
            </p>
            {/* For password managers: the account this password belongs to. */}
            <input type="email" autoComplete="username" value={gEmail} readOnly hidden />
            <span className={`${s.field} ${s.passwordField} ${passwordError ? s.fieldBad : ""}`}>
              <input
                className={s.passwordInput}
                type={showPassword ? "text" : "password"}
                autoComplete={gMode === "new" ? "new-password" : "current-password"}
                placeholder={gMode === "new" ? "New password" : "Password"}
                aria-label={gMode === "new" ? "New password" : "Password"}
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? "auth-password-error" : undefined}
                value={password}
                maxLength={PASSWORD_MAX}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError("");
                }}
                autoFocus
              />
              <button type="button" className={s.show} onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
            {passwordError && (
              <div id="auth-password-error" role="alert" className={s.error}>
                {passwordError}
              </div>
            )}
            <button type="submit" className={s.primary} style={{ marginTop: 18 }} disabled={busy === "signing"} aria-disabled={gMode === "new" ? password.length < PASSWORD_MIN : !password}>
              {busy === "signing" ? "Signing in…" : "Continue"}
            </button>
            {gMode === "password" && (
              <div className={s.row}>
                <button
                  type="button"
                  className={s.link}
                  onClick={() => {
                    cancelGoogle();
                    setEmail(gEmail);
                    startCode("reset");
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}
          </form>
        ) : step === "email" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              signIn();
            }}
            noValidate
          >
            {backButton}
            <h2 id="auth-title" className={s.title}>
              Sign in with email
            </h2>
            <input
              className={`${s.field} ${emailError ? s.fieldBad : ""}`}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="you@example.com"
              aria-label="Email address"
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "auth-email-error" : undefined}
              value={email}
              maxLength={120}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError("");
              }}
              autoFocus
            />
            {emailError && (
              <div id="auth-email-error" role="alert" className={s.error}>
                {emailError}
              </div>
            )}
            <span className={`${s.field} ${s.passwordField} ${passwordError ? s.fieldBad : ""}`} style={{ marginTop: 12 }}>
              <input
                className={s.passwordInput}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Password"
                aria-label="Password"
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? "auth-password-error" : undefined}
                value={password}
                maxLength={PASSWORD_MAX}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError("");
                }}
              />
              <button type="button" className={s.show} onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
            {passwordError && (
              <div id="auth-password-error" role="alert" className={s.error}>
                {passwordError}
              </div>
            )}
            <button type="submit" className={s.primary} style={{ marginTop: 18 }} disabled={busy === "signing"} aria-disabled={!email.trim() || !password}>
              {busy === "signing" ? "Signing in…" : "Sign in"}
            </button>
            <div className={s.row}>
              <button type="button" className={s.link} onClick={() => startCode("reset")}>
                Forgot password?
              </button>
              <button type="button" className={s.link} onClick={() => startCode("new")}>
                Create account
              </button>
            </div>
            <p className={s.fine} style={{ textAlign: "left" }}>
              Signed in with a code before? Tap Forgot password to set one.
            </p>
          </form>
        ) : step === "codeEmail" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCode();
            }}
            noValidate
          >
            {backButton}
            <h2 id="auth-title" className={s.title}>
              {codeFor === "new" ? "Create your account" : "Reset your password"}
            </h2>
            <p className={s.text}>
              {codeFor === "new"
                ? "We’ll email you a 6-digit code to confirm it’s you. Then you’ll choose a password."
                : "We’ll email you a 6-digit code. Then you’ll choose a new password."}
            </p>
            <input
              className={`${s.field} ${emailError ? s.fieldBad : ""}`}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="you@example.com"
              aria-label="Email address"
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "auth-email-error" : undefined}
              value={email}
              maxLength={120}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError("");
              }}
              autoFocus
            />
            {emailError && (
              <div id="auth-email-error" role="alert" className={s.error}>
                {emailError}
              </div>
            )}
            <button type="submit" className={s.primary} style={{ marginTop: 18 }} disabled={busy === "sending"} aria-disabled={!email.trim()}>
              {busy === "sending" ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : step === "password" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePassword();
            }}
            noValidate
          >
            <div className={s.verified}>✓ {email.trim()} verified</div>
            <h2 id="auth-title" className={s.title}>
              {codeFor === "new" ? "Create a password" : "Choose a new password"}
            </h2>
            <p className={s.text}>Use at least {PASSWORD_MIN} characters. You’ll sign in with your email and this password.</p>
            {/* For password managers: the account this password belongs to. */}
            <input type="email" autoComplete="username" value={email.trim()} readOnly hidden />
            <span className={`${s.field} ${s.passwordField} ${passwordError ? s.fieldBad : ""}`}>
              <input
                className={s.passwordInput}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="New password"
                aria-label="New password"
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? "auth-password-error" : undefined}
                value={password}
                maxLength={PASSWORD_MAX}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError("");
                }}
                autoFocus
              />
              <button type="button" className={s.show} onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
            {passwordError && (
              <div id="auth-password-error" role="alert" className={s.error}>
                {passwordError}
              </div>
            )}
            <button type="submit" className={s.primary} style={{ marginTop: 18 }} disabled={busy === "saving"} aria-disabled={password.length < PASSWORD_MIN}>
              {busy === "saving" ? "Saving…" : "Continue"}
            </button>
          </form>
        ) : step === "code" ? (
          <div>
            {backButton}
            <h2 id="auth-title" className={s.title}>
              Check your email
            </h2>
            <p className={s.text}>
              Enter the 6-digit code we sent to <b className={s.strong}>{email.trim()}</b>.
            </p>
            <label className={s.codeWrap}>
              <input
                className={s.codeInput}
                value={code}
                onChange={(e) => onCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                aria-label="6-digit code"
                aria-invalid={!!codeError}
                aria-describedby={codeError ? "auth-code-error" : undefined}
                disabled={tries >= MAX_TRIES}
                autoFocus
              />
              <span aria-hidden="true" className={s.boxes}>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className={`${s.box} ${codeError ? s.boxBad : i === code.length ? s.boxNext : ""} ${code[i] ? s.boxFilled : ""}`}>
                    {code[i] ?? ""}
                  </span>
                ))}
              </span>
            </label>
            {codeError && (
              <div id="auth-code-error" role="alert" className={s.error}>
                {codeError}
              </div>
            )}
            <div className={s.row}>
              <button type="button" className={s.link} disabled={resendLeft > 0 || busy === "sending"} onClick={() => sendCode(true)}>
                {resendLeft > 0 ? `Resend code in ${resendLeft}s` : busy === "sending" ? "Sending…" : "Resend code"}
              </button>
              <button type="button" className={s.linkQuiet} onClick={back}>
                Wrong email?
              </button>
            </div>
            <p className={s.fine} style={{ textAlign: "left" }}>
              Codes expire after 10 minutes.
            </p>
          </div>
        ) : reading ? (
          <div className={s.reader}>
            <button type="button" className={s.back} onClick={() => setReading(null)} aria-label="Back to creating your account" autoFocus>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14.5 5.5L8 12l6.5 6.5" />
              </svg>
            </button>
            <div id="auth-title">
              <LegalDoc kind={reading} />
            </div>
            <button type="button" className={`${s.primary} ${s.readerBack}`} onClick={() => setReading(null)}>
              Back to your account
            </button>
          </div>
        ) : (
          <form onSubmit={createAccount} noValidate>
            <div className={s.verified}>✓ {verifiedEmail} verified</div>
            <h2 id="auth-title" className={s.title}>
              Make it yours
            </h2>
            <p className={s.text}>This is how people find you and see your stacks.</p>
            <div className={s.preview} aria-hidden="true">
              <span className={s.avatar}>{(name.trim().charAt(0) || "?").toUpperCase()}</span>
              <span className={s.previewText}>
                <span className={s.previewName}>{name.trim() || "Your name"}</span>
                <span className={s.previewUrl}>tundra-app.com/{handle || "username"}</span>
              </span>
            </div>
            <label className={s.label} htmlFor="auth-name">
              Display name
            </label>
            <input
              id="auth-name"
              className={s.field}
              autoComplete="name"
              placeholder="Your name"
              value={name}
              maxLength={NAME_MAX}
              onChange={(e) => {
                setName(e.target.value.replace(/\s+/g, " "));
                setFormError("");
              }}
              autoFocus
            />
            <label className={s.label} htmlFor="auth-handle" style={{ marginTop: 16 }}>
              Username
            </label>
            <span className={`${s.field} ${s.handleField} ${handleState.state === "bad" ? s.fieldBad : ""}`}>
              <span aria-hidden="true" className={s.at}>
                @
              </span>
              <input
                id="auth-handle"
                className={s.handleInput}
                placeholder="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={handle}
                maxLength={31}
                aria-invalid={handleState.state === "bad"}
                aria-describedby="auth-handle-hint"
                onChange={(e) => setHandle(normalizeHandle(e.target.value))}
              />
              {handleState.state === "ok" && <span className={s.ok}>✓ Available</span>}
            </span>
            <div id="auth-handle-hint" aria-live="polite" className={`${s.hint} ${handleState.state === "bad" ? s.hintBad : handleState.state === "ok" ? s.hintOk : ""}`}>
              {handleState.msg}
            </div>
            <label className={s.agree}>
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  setFormError("");
                }}
              />
              <span>I agree to Tundra’s {legalLink("terms", "Terms of Service")}.</span>
            </label>
            <p className={s.privacyLine}>{legalLink("privacy", "Read our Privacy Policy")}</p>
            {formError && (
              <div role="alert" className={s.error}>
                {formError}
              </div>
            )}
            <button type="submit" className={s.primary} style={{ marginTop: 20 }} aria-disabled={!canCreate} disabled={busy === "creating"}>
              {busy === "creating" ? "Creating account…" : "Create account"}
            </button>
            <p role="status" className={s.fine}>
              {busy === "creating" ? "Setting up your profile. Keep this open." : ""}
            </p>
          </form>
        )}
        {step !== "profile" && !(busy === "checking" || busy === "google" || (step === "google" && !gMode)) && (
          <p className={s.help}>
            Trouble signing in?{" "}
            <button type="button" className={s.helpLink} onClick={getHelp}>
              Get help
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/** The editor's routes: /new, /create (?edit=…) and /drafts/{id}. */
export const isEditorPath = (path: string) => path === "/new" || path === "/create" || /^\/drafts\/[^/]+$/.test(path);
