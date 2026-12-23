"use client";

import { useRef, useState } from "react";
import { useToast } from "./AppProviders";
import { ShareIcon } from "./icons";
import ss from "./ShareSheet.module.css";

/**
 * The share sheet's top row: a round ✕ at the top left that closes it (Javonie, Dec 23), and the sheet's name for screen
 * readers. Tapping outside the image, Back and Escape close it too.
 */
export function ShareHead({ title, id, onClose }: { title: string; id: string; onClose: () => void }) {
  return (
    // The sheet's backdrop closes it too: keep this tap from reaching it, so onClose runs once.
    <div className={ss.top} onClick={(ev) => ev.stopPropagation()}>
      <h2 className="sr-only" id={id}>
        {title}
      </h2>
      <button type="button" className={ss.close} onClick={(ev) => {
          ev.stopPropagation();
          onClose();
        }} aria-label="Close" data-share-close>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}

/**
 * The share sheet's bottom (profile share pack, pictures 02, 03): Share (dark), Save image and Copy link, side by side.
 * Copy link copies the address and shows "✓ Link copied" just above the buttons for about 2 seconds. `note` (an Invite
 * Only Stack's) sits above the buttons.
 */
export function ShareActions({
  url,
  ready,
  busy,
  saveLabel,
  onShare,
  onSave,
  note,
}: {
  url: string;
  ready: boolean;
  busy: boolean;
  saveLabel: string;
  onShare: () => void;
  onSave: () => void;
  note?: React.ReactNode;
}) {
  const toast = useToast();
  // A new key each copy restarts the pill's fade.
  const [copied, setCopied] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied((n) => n + 1);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(0), 2200);
    } catch {
      toast("Couldn't copy the link");
    }
  }

  return (
    <div className={ss.foot} onClick={(ev) => ev.stopPropagation()}>
      {copied > 0 && (
        <div key={copied} className={ss.toast} role="status">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          Link copied
        </div>
      )}
      {note && <div className={ss.note}>{note}</div>}
      <div className={ss.buttons}>
        <button type="button" className={ss.btn} data-dark="" onClick={onShare} disabled={!ready || busy}>
          <ShareIcon size={21} />
          Share
        </button>
        <button type="button" className={ss.btn} onClick={onSave} disabled={!ready || busy}>
          <SaveIcon />
          {saveLabel}
        </button>
        <button type="button" className={ss.btn} onClick={copy}>
          <LinkIcon />
          Copy link
        </button>
      </div>
    </div>
  );
}

function SaveIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3.5v12" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </svg>
  );
}

/**
 * Share: the image files to the system share sheet with the link as text where the system takes both; the files alone
 * where it takes only files; the link alone where it can't share files; and a download where it can't share at all.
 */
export async function shareFilesAndLink(
  files: File[],
  url: string,
  systemShare: (d: ShareData) => Promise<"shared" | "cancelled" | "failed" | "unsupported">,
  fallback: () => Promise<void>,
): Promise<"shared" | "cancelled" | "failed" | "fallback"> {
  if (navigator.canShare?.({ files, text: url })) {
    const r = await systemShare({ files, text: url });
    return r === "unsupported" ? "failed" : r;
  }
  if (navigator.canShare?.({ files })) {
    const r = await systemShare({ files });
    return r === "unsupported" ? "failed" : r;
  }
  if ("share" in navigator) {
    const r = await systemShare({ url });
    return r === "unsupported" ? "failed" : r;
  }
  await fallback();
  return "fallback";
}
