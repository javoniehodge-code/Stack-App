"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import s from "./ReadFailed.module.css";

/**
 * A list that couldn't be read: "Couldn't load {what}." with Try again, never the empty message (P4a). Anything already
 * on screen stays above it. Without `onRetry`, Try again reads the page again from the server.
 */
export default function ReadFailed({ what, onRetry }: { what: string; onRetry?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className={s.readFailed} role="alert">
      <div>{`Couldn't load ${what}.`}</div>
      <button type="button" className={s.retry} disabled={pending} onClick={() => (onRetry ? onRetry() : startTransition(() => router.refresh()))}>
        {pending ? "Loading…" : "Try again"}
      </button>
    </div>
  );
}
