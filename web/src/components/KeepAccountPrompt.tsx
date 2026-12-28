"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import d from "@/components/AccountDialog.module.css";
import { useRouter } from "@/lib/router";
import { createClient } from "@/lib/supabase/client";

const DAY = 24 * 60 * 60 * 1000;
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/**
 * Signing in to an account that's being deleted (within its 30 days) asks "Keep your account?" (settings pack):
 * Keep my account stops the deletion; Continue deleting signs out again. Nothing else can be done until one is chosen.
 */
export default function KeepAccountPrompt() {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  // When the signed-in account's deletion started, for that account only (another sign-in starts afresh).
  const [found, setFound] = useState<{ id: string; since: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = viewer?.id;

  useEffect(() => {
    if (!id) return;
    let live = true;
    createClient()
      .rpc("my_account_deletion")
      .then(({ data }) => live && setFound(typeof data === "string" ? { id, since: new Date(data).getTime() } : null));
    return () => {
      live = false;
    };
  }, [id]);
  const since = found && found.id === id ? found.since : null;
  useEffect(() => {
    if (since) box.current?.focus({ preventScroll: true });
  }, [since]);
  if (!since) return null;
  const erase = day(since + 30 * DAY);

  async function keep() {
    setBusy(true);
    const sb = createClient();
    const { data, error } = await sb.rpc("cancel_account_deletion");
    if (error) {
      setBusy(false);
      return toast("Couldn't keep your account. Try again.");
    }
    if (data !== true) {
      // The erase already has this account (its 30 days are up), so it can't be kept any more.
      await sb.auth.signOut();
      setBusy(false);
      setFound(null);
      toast("This account is already being erased, so it can't be kept.");
      router.push("/");
      router.refresh();
      return;
    }
    setBusy(false);
    setFound(null);
    toast("Welcome back. Your account is kept.");
    router.refresh();
  }

  async function leave() {
    setBusy(true);
    await createClient().auth.signOut();
    setBusy(false);
    setFound(null);
    toast(`Signed out. Your account will be erased on ${erase}.`);
    router.push("/");
    router.refresh();
  }

  return (
    <div className={d.scrim}>
      <div ref={box} className={d.card} role="alertdialog" aria-modal="true" aria-labelledby="keep-title" aria-describedby="keep-text" tabIndex={-1}>
        <h2 id="keep-title" className={d.title}>
          Keep your account?
        </h2>
        <p id="keep-text" className={d.text}>
          You asked to delete your account on {day(since)}. It&apos;s hidden from everyone, and it will be erased for good on <strong>{erase}</strong>.
        </p>
        <button type="button" className={d.primary} disabled={busy} onClick={() => void keep()}>
          Keep my account
        </button>
        <button type="button" className={d.secondary} disabled={busy} onClick={() => void leave()}>
          Continue deleting and sign out
        </button>
      </div>
    </div>
  );
}
