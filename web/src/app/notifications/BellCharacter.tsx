/**
 * The bell character for an empty Inbox (empty Inbox pack, Dec 31): Javonie's drawing (bell-character.svg), put in the
 * page as is rather than in an <img>, so its arms, legs and shadow take the text colour (light in dark mode). Hidden
 * from screen readers; the words beside it say what it means.
 */
export default function BellCharacter({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" className={className} viewBox="27 0 322 180" fill="none">
      <ellipse cx="188" cy="172" rx="66" ry="6" fill="currentColor" opacity=".1"/>
      <path d="M160 136v34h-9M216 136v34h9" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M176 138a12 12 0 0 0 24 0z" fill="#f6c45d" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="188" cy="28" r="8" fill="#f6c45d" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M134 122c9-11 9-26 9-42a45 45 0 0 1 90 0c0 16 0 31 9 42 5 7 1 14-7 14H141c-8 0-12-7-7-14z" fill="#fff" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M134 122c2-2 3-4 4-7h100c1 3 2 5 4 7 5 7 1 14-7 14H141c-8 0-12-7-7-14z" fill="#f6c45d" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M174 105q12 8 24 0" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M142 100q-30 0-14-20l24-2M234 100q30 0 14-20l-24-2" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="176" y="68" width="24" height="12" fill="#17131f"/>
      <rect x="150" y="60" width="32" height="28" rx="8" fill="#17131f" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="194" y="60" width="32" height="28" rx="8" fill="#17131f" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="166" cy="74" r="10" fill="#a9c7ff"/>
      <circle cx="210" cy="74" r="10" fill="#a9c7ff"/>
      <path d="M160 72q2-4 6-5M204 72q2-4 6-5" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
      <rect x="138" y="74" width="16" height="11" rx="5.5" fill="#fff" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="222" y="74" width="16" height="11" rx="5.5" fill="#fff" stroke="#17131f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
