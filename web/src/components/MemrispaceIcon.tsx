/**
 * The Memrispace icon (Memrispace logo pack § 3, assets/memrispace-icon.svg as is): two stacked photos, a landscape
 * and a pink heart. Home's top bar only, right of the word. Same colours in light and dark. Ids are prefixed (ms-) so
 * they can't clash with other inline SVGs on the page.
 */
export default function MemrispaceIcon({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false">
      <defs>
        <linearGradient id="ms-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9e9ff" />
          <stop offset="1" stopColor="#8fb8ff" />
        </linearGradient>
        <linearGradient id="ms-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9ff0c8" />
          <stop offset="1" stopColor="#5fcf9a" />
        </linearGradient>
        <filter id="ms-sh" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="1" floodColor="#5a4fb0" floodOpacity=".28" />
        </filter>
      </defs>
      <g filter="url(#ms-sh)">
        <g transform="rotate(-12 20 20)">
          <rect x="8" y="6" width="22" height="26" rx="3" fill="#ffe3ef" />
        </g>
        <g transform="rotate(7 20 20)">
          <rect x="9" y="6.5" width="22" height="26" rx="3" fill="#fff" />
          <rect x="11.5" y="9" width="17" height="15" rx="1.5" fill="url(#ms-a)" />
          <path d="M11.5 24v-3.5l5-4.5 4 3.5 3-2.5 5 4.5V24z" fill="url(#ms-b)" />
          <circle cx="24.5" cy="13" r="2.2" fill="#ffd166" />
          <path
            d="M17.3 28.4c.9-1.6 3.4-1 2.7.8-.4.9-2.7 2.2-2.7 2.2s-2.3-1.3-2.7-2.2c-.7-1.8 1.8-2.4 2.7-.8z"
            fill="#ff7fb8"
            transform="translate(3 -1.2) scale(.95)"
          />
        </g>
      </g>
    </svg>
  );
}
