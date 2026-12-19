"use client";

import type { UserIdentity } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { GoogleIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import p from "../../profile/Profile.module.css";
import SettingsHeader from "../SettingsHeader";
import s from "../Settings.module.css";

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

// What /auth/callback reports after Connect Google (?google=<result>).
const CONNECT_RESULT: Record<string, string> = {
  connected: "Google connected · same account, same profile",
  cancelled: "",
  taken: "That Google account already signs in to a different Tundra account.",
  failed: "Couldn’t connect Google. Try again.",
};

/**
 * Account and sign-in (spec: Settings, D-8): the account email and the ways to sign in. Connect Google links a
 * Google account to this account while signed in, so Continue with Google opens it even when Google reports the
 * address differently (for example a Gmail address without its dots). Linking needs both proofs: this account's
 * session and a sign-in on Google's own page. Password
 * sets or changes the password used with the account email.
 */
export default function AccountScreen() {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [google, setGoogle] = useState<UserIdentity | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Password: closed, or open with what's typed.
  const [editingPassword, setEditingPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!viewer) return;
    const sb = createClient();
    sb.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? "");
      setGoogle(data.user?.identities?.find((i) => i.provider === "google") ?? null);
    });
  }, [viewer]);

  // Back from Google: say how connecting went, then drop the result from the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("google");
    if (!result) return;
    url.searchParams.delete("google");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const msg = CONNECT_RESULT[result] ?? CONNECT_RESULT.failed;
    // Errors stay up longer (a toast with a button does), so there's time to read them.
    if (result === "connected") toast(msg);
    else if (msg) toast(msg, { label: "OK", run: () => {} });
  }, [toast]);

  if (!viewer) {
    return (
      <main className={`${shell.screen} ${p.gate}`}>
        <h1 className={p.gateTitle}>Sign in to see your account</h1>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Sign in to change your settings.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  async function connectGoogle() {
    if (busy) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.linkIdentity({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?mode=link&next=${encodeURIComponent("/settings/account")}` },
    });
    // On success the browser is on its way to Google.
    if (error) {
      setBusy(false);
      setError("Couldn’t reach Google. Check your connection and try again.");
    }
  }

  const closePassword = () => {
    setEditingPassword(false);
    setPassword("");
    setPasswordError("");
    setShowPassword(false);
  };

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (savingPassword) return;
    if (password.length < PASSWORD_MIN) return setPasswordError(`Use at least ${PASSWORD_MIN} characters.`);
    if (password.length > PASSWORD_MAX) return setPasswordError(`Use at most ${PASSWORD_MAX} characters.`);
    setSavingPassword(true);
    setPasswordError("");
    const { error } = await createClient().auth.updateUser({ password });
    setSavingPassword(false);
    if (error && error.code !== "same_password") {
      setPasswordError(
        error.code === "weak_password"
          ? "That password is too easy to guess. Try a longer one."
          : error.code === "reauthentication_needed"
            ? "For your safety, log out and sign back in, then change it."
            : "Couldn’t save your password. Check your connection and try again.",
      );
      return;
    }
    closePassword();
    toast("Password saved");
  }

  const googleEmail = typeof google?.identity_data?.email === "string" ? google.identity_data.email : "";

  return (
    <main className={shell.screen}>
      <SettingsHeader title="Account and sign-in" />
      <div className={s.scroll}>
        <div className={s.section}>Account email</div>
        <div className={s.group}>
          <div className={s.row}>
            <span className={s.rowLabel}>{email || " "}</span>
            {email && <span className={s.verified}>✓ Verified</span>}
          </div>
        </div>
        <div className={s.section}>Ways to sign in</div>
        <div className={s.group}>
          <div className={s.row}>
            <span className={s.methodIcon} aria-hidden="true">
              <GoogleIcon />
            </span>
            <span className={s.method}>
              <span className={s.methodName}>Google</span>
              <span className={s.methodSub}>{google ? googleEmail || "Connected" : "Sign in with your Google account"}</span>
            </span>
            {google === undefined ? null : google ? (
              <span className={s.connected}>Connected</span>
            ) : (
              <button type="button" className={s.connect} onClick={connectGoogle} disabled={busy}>
                {busy ? "Connecting…" : "Connect"}
              </button>
            )}
          </div>
          <div className={s.row}>
            <span className={s.methodIcon} aria-hidden="true">
              🔑
            </span>
            <span className={s.method}>
              <span className={s.methodName}>Email and password</span>
              <span className={s.methodSub}>Sign in with your account email and a password</span>
            </span>
            {!editingPassword && (
              <button type="button" className={s.connect} onClick={() => setEditingPassword(true)}>
                Change
              </button>
            )}
          </div>
          {editingPassword && (
            <form className={s.passwordForm} onSubmit={savePassword} noValidate>
              {/* For password managers: the account this password belongs to. */}
              <input type="email" autoComplete="username" value={email} readOnly hidden />
              <span className={`${s.passwordField} ${passwordError ? s.passwordBad : ""}`}>
                <input
                  className={s.passwordInput}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="New password"
                  aria-label="New password"
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? "account-password-error" : "account-password-hint"}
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
              {passwordError ? (
                <div id="account-password-error" role="alert" className={s.passwordError}>
                  {passwordError}
                </div>
              ) : (
                <div id="account-password-hint" className={s.passwordHint}>
                  At least {PASSWORD_MIN} characters. This replaces any password you had.
                </div>
              )}
              <div className={s.passwordButtons}>
                <button type="button" className={s.passwordCancel} onClick={closePassword}>
                  Cancel
                </button>
                <button type="submit" className={s.connect} disabled={savingPassword} aria-disabled={password.length < PASSWORD_MIN}>
                  {savingPassword ? "Saving…" : "Save password"}
                </button>
              </div>
            </form>
          )}
        </div>
        {error && (
          <div role="alert" className={s.alert}>
            {error}
          </div>
        )}
        <p className={s.note}>Both open this same account. Signing in with either never creates a second profile.</p>
      </div>
    </main>
  );
}
