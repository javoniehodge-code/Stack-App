"use client";

import m from "@/app/profile/ProfileMenu.module.css";

/** The Report row's flag. */
export function ReportFlag() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}

/**
 * A ⋯ menu sheet of rows (someone else's Stack: Report). Mount it inside a BackOverlay; each row closes the sheet first,
 * then acts.
 */
export default function MoreSheet({ label, rows, close }: { label: string; rows: { label: string; icon: React.ReactNode; act: () => void; danger?: boolean }[]; close: (then?: () => void) => void }) {
  return (
    <div className={m.scrim} onClick={() => close()}>
      <div className={m.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={label}>
        <div className={m.grabber} />
        <div className={m.group}>
          {rows.map((row) => (
            <button key={row.label} type="button" className={m.row} data-danger={row.danger || undefined} onClick={() => close(row.act)}>
              <span className={m.icon} aria-hidden>
                {row.icon}
              </span>
              <span className={m.label}>{row.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
