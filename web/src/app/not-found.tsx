import Link from "next/link";
import shell from "@/components/AppShell.module.css";
import LookOnLoad from "@/components/LookOnLoad";
import s from "./Feed.module.css";

export default function NotFound() {
  return (
    // data-wide: on desktop (900+) the page opens beside the sidebar with no column lines, so the message is centred in
    // the whole space, like the signed-out Profile and Inbox prompt (Javonie, Dec 29). Below 900 nothing changes.
    <main className={`${shell.screen} ${s.empty}`} data-wide>
      <LookOnLoad />
      <div className={s.emptyTitle}>Nothing here</div>
      <div className={s.emptyText}>This stack or profile doesn&apos;t exist, or it hasn&apos;t been published.</div>
      <Link href="/" className={s.emptyCta}>
        Back to the feed
      </Link>
    </main>
  );
}
