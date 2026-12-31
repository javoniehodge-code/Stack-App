"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { commissionWords, type Commission } from "@/lib/commission";
import { createClient } from "@/lib/supabase/client";
import d from "./AccountDialog.module.css";
import c from "./Commission.module.css";

/** The small coin on the tag and Finalize's row. */
export function CoinIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M14.8 9.2c-.5-.9-1.5-1.4-2.8-1.4-1.6 0-2.7.8-2.7 2s1 1.7 2.7 2.1c1.8.4 2.8 1 2.8 2.2s-1.2 2.1-2.8 2.1c-1.4 0-2.5-.6-2.9-1.6M12 6.2v1.6M12 16.2v1.6" />
    </svg>
  );
}

/**
 * A commission dialog (commission pack): the app's sheet from the bottom on a phone, a centred card on a desktop
 * (AccountDialog.module.css). Escape or a tap outside closes it (`onClose`); taps inside don't reach what's under it.
 */
export function CommissionDialog({ title, text, onClose, children }: { title: string; text: string; onClose: () => void; children: React.ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div
      className={d.scrim}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={stop}
      onPointerDown={stop}
      data-commission-dialog
    >
      <div ref={box} className={d.card} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} tabIndex={-1}>
        <h2 id={`${id}-t`} className={d.title}>
          {title}
        </h2>
        <p id={`${id}-d`} className={d.text}>
          {text}
        </p>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The "Earns commission" tag, at the right end of the creator's row. Tapping it explains it, naming the creator (and,
 * when links an earlier creator earns from came in through a remix, those creators, read when it opens: "the original
 * creator" once an account is gone). The tap never opens the Stack. `preview` (Finalize) only shows it.
 */
export function CommissionTag({ commission, preview = false }: { commission: Commission; preview?: boolean }) {
  const [open, setOpen] = useState(false);
  // The earlier creators' names (remixes): undefined until read; null for any that can't be.
  const ids = commission.earners.join(",");
  const [earlier, setEarlier] = useState<(string | null)[] | undefined>(commission.origin && ids ? undefined : []);
  useEffect(() => {
    if (!open || earlier !== undefined || !ids) return;
    let live = true;
    const list = ids.split(",");
    createClient()
      .from("profiles")
      .select("id, name, handle")
      .in("id", list)
      .then(({ data }) => {
        if (!live) return;
        const rows = (data ?? []) as { id: string; name?: string | null; handle: string }[];
        setEarlier(list.map((id) => {
          const p = rows.find((r) => r.id === id);
          return p ? p.name || p.handle : null;
        }));
      });
    return () => {
      live = false;
    };
  }, [open, earlier, ids]);

  const label = (
    <>
      <CoinIcon size={11} />
      Earns commission
    </>
  );
  if (preview)
    return (
      <span className={c.tag} data-commission-tag>
        {label}
      </span>
    );
  const words = earlier === undefined ? null : commissionWords(commission, earlier);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <>
      <button
        type="button"
        className={c.tag}
        data-commission-tag
        aria-haspopup="dialog"
        aria-label="Earns commission. The creator may earn from links in this Stack. Learn more"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        onKeyDown={stop}
        onPointerDown={stop}
      >
        {label}
      </button>
      {open && words && (
        <CommissionDialog title={words.title} text={words.body} onClose={() => setOpen(false)}>
          <button type="button" className={c.ok} onClick={() => setOpen(false)}>
            Got it
          </button>
        </CommissionDialog>
      )}
    </>
  );
}
