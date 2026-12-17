"use client";

import type { UserIdentity } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import type { OAuthProvider } from "@/components/AppProviders";
import { AppleIcon, GoogleIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import p from "../../profile/Profile.module.css";
import SettingsHeader from "../SettingsHeader";
import s from "../Settings.module.css";

const NAME: Record<OAuthProvider, string> = { google: "Google", apple: "Apple" };
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

// What /auth/callback reports after Connect Google or Apple (?google=<result> or ?apple=<result>).
const connectResult = (name: string): Record<string, string> => ({
  connected: `${name} connected · same account, same profile`,
  cancelled: "",
  taken: `That ${name} account already signs in to a different Stack account.`,
  failed: `Couldn’t connect ${name}. Try again.`,
});

/**
 * Account and sign-in (spec: Settings, D-8): the account email and the ways to sign in. Connect Google (or Apple)
 * links that account to this one while signed in, so Continue with Google (or Apple) opens it even when the
 * provider reports the address differently (for example a Gmail address without its dots, or Apple's Hide My Email
 * address). Linking needs both proofs: this account's session and a sign-in on the provider's own page. Password
 * sets or changes the password used with the account email.
 */
export default function AccountScreen() {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [google, setGoogle] = useState<UserIdentity | null | undefined>(undefined);
  const [apple, setApple] = useState<UserIdentity | null | undefined>(undefined);
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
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
      setApple(data.user?.identities?.find((i) => i.provider === "apple") ?? null);
    });
  }, [viewer]);

  // Back from Google or Apple: say how connecting went, then drop the result from the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const provider = (["google", "apple"] as const).find((p) => url.searchParams.has(p));
    if (!provider) return;
    const result = url.searchParams.get(provider) ?? "failed";
    url.searchParams.delete(provider);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const msgs = connectResult(NAME[provider]);
    const msg = msgs[result] ?? msgs.failed;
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

  async function connect(provider: OAuthProvider) {
    if (busy) return;
    setBusy(provider);
    setError("");
    const tag = provider === "apple" ? "&provider=apple" : "";
    const { error } = await createClient().auth.linkIdentity({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?mode=link&next=${encodeURIComponent("/settings/account")}${tag}` },
    });
    // On success the browser is on its way to the provider.
    if (error) {
      setBusy(null);
      setError(`Couldn’t reach ${NAME[provider]}. Check your connection and try again.`);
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

  const identityEmail = (i: UserIdentity | null | undefined) => (typeof i?.identity_data?.email === "string" ? i.identity_data.email : "");

  const providerRow = (provider: OAuthProvider, identity: UserIdentity | null | undefined, icon: React.ReactNode) => (
    <div className={s.row}>
      <span className={s.methodIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={s.method}>
        <span className={s.methodName}>{NAME[provider]}</span>
        <span className={s.methodSub}>{identity ? identityEmail(identity) || "Connected" : `Sign in with your ${NAME[provider]} account`}</span>
      </span>
      {identity === undefined ? null : identity ? (
        <span className={s.connected}>Connected</span>
      ) : (
        <button type="button" className={s.connect} onClick={() => connect(provider)} disabled={!!busy}>
          {busy === provider ? "Connecting…" : "Connect"}
        </button>
      )}
    </div>
  );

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
          {providerRow("apple", apple, <AppleIcon />)}
          {providerRow("google", google, <GoogleIcon />)}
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
        <p className={s.note}>Every way here opens this same account. Signing in with any of them never creates a second profile.</p>
      </div>
    </main>
  );
}
