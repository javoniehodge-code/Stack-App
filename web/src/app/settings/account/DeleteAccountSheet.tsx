"use client";

import { useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import d from "@/components/AccountDialog.module.css";
import { useRouter } from "@/lib/router";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import { useSheetFocus } from "@/lib/useSheetFocus";

/**
 * "Delete your account?" (settings pack 02, 03 · 3). Typing your @handle turns on Delete my account. Then the account
 * is hidden from everyone at once (request_account_deletion) and you're signed out; signing in within 30 days asks
 * whether to keep it (KeepAccountPrompt), and after that it's erased for good.
 */
export default function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const close = useBackClose("deleteAccount", onClose);
  const onKey = useSheetFocus(box, () => close());
  if (!viewer) return null;
  const want = `@${viewer.handle}`;
  const matches = typed.trim().replace(/^@?/, "@").toLowerCase() === want.toLowerCase();

  async function confirm() {
    if (!matches || busy) return;
    setBusy(true);
    setError("");
    const sb = createClient();
    const { error: failed } = await sb.rpc("request_account_deletion", { p_handle: typed.trim() });
    if (failed) {
      setBusy(false);
      return setError("Couldn't delete your account. Check your connection and try again.");
    }
    // Signed out on this device even if the server call fails (Supabase clears the session locally).
    await sb.auth.signOut();
    close(() => {
      toast("Account deleted. Sign in within 30 days to keep it.");
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className={d.scrim} onClick={() => !busy && close()}>
      <div ref={box} className={d.card} role="dialog" aria-modal="true" aria-labelledby="delete-title" tabIndex={-1} onKeyDown={onKey} onClick={(e) => e.stopPropagation()}>
        <h2 id="delete-title" className={d.title}>
          Delete your account?
        </h2>
        <p className={d.text}>
          Your profile is hidden right away. You have <strong>30 days</strong> to sign in and get it back. After that, this is gone for good:
        </p>
        <ul className={d.list}>
          <li>Your profile, photo and username</li>
          <li>All your Stacks, drafts and lists</li>
          <li>Your comments, likes, saves and reposts</li>
        </ul>
        <p className={d.small}>Items other people saved stay in their lists. Remixes stay theirs.</p>
        <label className={d.label} htmlFor="delete-confirm">
          Type {want} to confirm
        </label>
        <input
          id="delete-confirm"
          className={d.input}
          value={typed}
          placeholder={want}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setTyped(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => e.key === "Enter" && void confirm()}
        />
        {error && (
          <div className={d.error} role="alert">
            {error}
          </div>
        )}
        <button type="button" className={d.primary} disabled={!matches || busy} onClick={() => void confirm()}>
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <button type="button" className={d.secondary} disabled={busy} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}
