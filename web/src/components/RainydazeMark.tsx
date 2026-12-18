/**
 * The Rainydaze cloud mark (Rainydaze logo pack, Dec 18): a smiling cloud with three raindrops, one light blue gradient
 * in light and dark alike. Shown on Home only; everywhere else the name is the word alone. Inlined so it needs no
 * request; the gradient and shadow ids are prefixed (rd-) so they can't clash with other SVGs on the page. The moving
 * version is kept for later at public/brand/rainydaze-mark-animated.svg.
 */
export default function RainydazeMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false">
      <defs><linearGradient id="rd-cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eef3ff"/><stop offset="1" stopColor="#bccdfb"/></linearGradient>
      <filter id="rd-sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="1.2" stdDeviation="1" floodColor="#5a6fb0" floodOpacity=".28"/></filter></defs><g transform="translate(0 -4)"><path d="M10 29a6 6 0 0 1-.6-12 8 8 0 0 1 15.4-2.2A6.5 6.5 0 1 1 30 29z" fill="url(#rd-cg)" filter="url(#rd-sh)"/><path d="M13.5 15.5a5.5 5.5 0 0 1 6-3.8" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".9"/><g><ellipse cx="16.5" cy="21" rx="1.55" ry="1.7" fill="#2a2140"/><ellipse cx="23.5" cy="21" rx="1.55" ry="1.7" fill="#2a2140"/><circle cx="17" cy="20.4" r=".5" fill="#fff"/><circle cx="24" cy="20.4" r=".5" fill="#fff"/><path d="M17.6 24.1q2.4 2.1 4.8 0" stroke="#2a2140" strokeWidth="1.5" fill="none" strokeLinecap="round"/><ellipse cx="13.8" cy="23.6" rx="1.9" ry="1.3" fill="#ff8fc0" opacity=".75"/><ellipse cx="26.2" cy="23.6" rx="1.9" ry="1.3" fill="#ff8fc0" opacity=".75"/></g></g><path d="M13 28c-2.2 3-3.4 4.9-3.4 6.4a3.4 3.4 0 0 0 6.8 0c0-1.5-1.2-3.4-3.4-6.4z" fill="url(#rd-cg)" filter="url(#rd-sh)"/><path d="M11.4 33.2c.2-.9.6-1.7 1.1-2.4" stroke="#fff" strokeWidth=".8" fill="none" strokeLinecap="round" opacity=".7"/><path d="M20.5 30c-2.2 3-3.4 4.9-3.4 6.4a3.4 3.4 0 0 0 6.8 0c0-1.5-1.2-3.4-3.4-6.4z" fill="url(#rd-cg)" filter="url(#rd-sh)"/><path d="M18.9 35.2c.2-.9.6-1.7 1.1-2.4" stroke="#fff" strokeWidth=".8" fill="none" strokeLinecap="round" opacity=".7"/><path d="M28 28c-2.2 3-3.4 4.9-3.4 6.4a3.4 3.4 0 0 0 6.8 0c0-1.5-1.2-3.4-3.4-6.4z" fill="url(#rd-cg)" filter="url(#rd-sh)"/><path d="M26.4 33.2c.2-.9.6-1.7 1.1-2.4" stroke="#fff" strokeWidth=".8" fill="none" strokeLinecap="round" opacity=".7"/>
    </svg>
  );
}
