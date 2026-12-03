"use client";

import { useRef, useState } from "react";
import { useBackClose } from "@/lib/useBackClose";
import { useSheetFocus } from "@/app/profile/StackActions";
import m from "@/app/profile/ProfileMenu.module.css";

/**
 * Someone else's profile: the ⋯ circle and its menu (P9; the owner's visitor view, Dec 3): Share profile and Block.
 * Report waits for its own step (there is no report flow yet). Each row closes the menu first, then acts. Back, Escape
 * and the backdrop close it.
 */
export default function VisitorMenu({ onShare, onBlock, buttonRef }: { onShare: () => void; onBlock: () => void; buttonRef?: React.RefObject<HTMLButtonElement | null> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={buttonRef} type="button" className={m.more} aria-label="More options" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && <Menu onClose={() => setOpen(false)} onShare={onShare} onBlock={onBlock} />}
    </>
  );
}

function Menu({ onClose, onShare, onBlock }: { onClose: () => void; onShare: () => void; onBlock: () => void }) {
  const close = useBackClose("visitorMenu", onClose);
  const box = useRef<HTMLDivElement>(null);
  const keys = useSheetFocus(box, () => close());
  return (
    <div className={m.scrim} onClick={() => close()}>
      <div ref={box} tabIndex={-1} className={m.sheet} onClick={(e) => e.stopPropagation()} onKeyDown={keys} role="dialog" aria-modal="true" aria-label="More options">
        <div className={m.grabber} />
        <div className={m.group}>
          <button type="button" className={m.row} onClick={() => close(onShare)}>
            <span className={m.icon} aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 17L17 7" />
                <path d="M8 7h9v9" />
              </svg>
            </span>
            <span className={m.label}>Share profile</span>
            <span className={m.chevron} aria-hidden>
              ›
            </span>
          </button>
          <button type="button" className={m.row} data-danger onClick={() => close(onBlock)}>
            <span className={m.icon} aria-hidden>
              🚫
            </span>
            <span className={m.label}>Block</span>
          </button>
        </div>
      </div>
    </div>
  );
}
