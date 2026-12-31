"use client";

import { useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import sh from "@/components/Sheet.module.css";
import type { Profile } from "@/lib/types";
import { ConnectTab } from "./ProfileTabs";
import p from "./Profile.module.css";

/**
 * The pieces of your profile from the plain look's pack (pack 03, plan PR 11): the buttons under the bio.
 */

/** Edit profile and Connect, side by side under the bio. Connect opens your links in a sheet. */
export function PlainActions({ profile, onEdit, onEditLinks }: { profile: Profile; onEdit: () => void; onEditLinks: () => void }) {
  return (
    <div className={p.plActions}>
      <button type="button" className={p.plPrimary} onClick={onEdit}>
        Edit profile
      </button>
      <PlainConnect profile={profile} onEditLinks={onEditLinks} />
    </div>
  );
}

/** Connect ▾: the profile's links in a sheet (with Edit links on your own). */
export function PlainConnect({ profile, onEditLinks }: { profile: Profile; onEditLinks?: () => void }) {
  const [connect, setConnect] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className={p.plSecondary} aria-haspopup="dialog" onClick={() => setConnect(true)}>
        Connect
        <Caret />
      </button>
      {connect && (
        <BackOverlay name="profileConnect" onClosed={() => setConnect(false)} returnTo={button}>
          {(close) => (
            <div className={sh.scrim} onClick={() => close()}>
              <div className={`${sh.sheet} ${p.plConnectSheet}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="pl-connect-title">
                <div className={sh.grabber} />
                <div id="pl-connect-title" className={p.plSheetTitle}>
                  Connect
                </div>
                <ConnectTab profile={profile} onEditLinks={onEditLinks && (() => close(onEditLinks))} />
              </div>
            </div>
          )}
        </BackOverlay>
      )}
    </>
  );
}

/** ▾ beside a label that opens a menu or sheet (Connect, the selected Stacks, Drafts or Private pill); it turns up
 *  while the menu is open. */
function Caret({ open = false }: { open?: boolean }) {
  return (
    <svg className={p.plCaret} data-open={open || undefined} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
