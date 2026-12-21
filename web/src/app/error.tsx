"use client";

import Link from "next/link";
import { useEffect } from "react";
import shell from "@/components/AppShell.module.css";
import LookOnLoad from "@/components/LookOnLoad";
import s from "./Feed.module.css";

/** A page that couldn't be read (the server or the connection failed): says so, with Try again, in the app's own look
 *  instead of the framework's bare error page. Laid out like Nothing here (not-found). */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className={`${shell.screen} ${s.empty}`} role="alert">
      <LookOnLoad />
      <div className={s.emptyTitle}>Couldn&apos;t load this page</div>
      <div className={s.emptyText}>Check your connection and try again.</div>
      <button type="button" className={s.emptyCta} onClick={() => retry()}>
        Try again
      </button>
      <Link href="/" className={s.errorHome}>
        Back to the feed
      </Link>
    </main>
  );
}
