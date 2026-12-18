import { useId } from "react";
import s from "./TundraLogo.module.css";

/**
 * The Tundra logo (Javonie, Dec 18; the left version of "tundra feed 3 versions"): the word "Tundra" and, to its right,
 * a mountain with a sun, redrawn as a crisp vector: a lavender back ridge, a blue peak with white snow caps and a
 * yellow sun. It replaces the "stack." wordmark; the word takes the size and colour of the spot it sits in.
 */
export function TundraLogo({ className }: { className?: string }) {
  return (
    <span className={`${s.logo} ${className ?? ""}`} aria-label="Tundra" role="img">
      <span className={s.word} aria-hidden>
        Tundra
      </span>
      <TundraMark className={s.mark} />
    </span>
  );
}

/** The mountain and sun alone (48 × 40). */
export function TundraMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 48 40" aria-hidden focusable="false">
      <defs>
        <radialGradient id={`${id}sun`} cx="0.38" cy="0.34" r="0.7">
          <stop offset="0" stopColor="#ffe9a6" />
          <stop offset="0.55" stopColor="#fcd36b" />
          <stop offset="1" stopColor="#f2b544" />
        </radialGradient>
        <linearGradient id={`${id}back`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b7a6f2" />
          <stop offset="1" stopColor="#9b88e6" />
        </linearGradient>
        <linearGradient id={`${id}front`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9db8f7" />
          <stop offset="1" stopColor="#7d98ea" />
        </linearGradient>
      </defs>
      <circle cx="37.5" cy="7.5" r="6.5" fill={`url(#${id}sun)`} />
      {/* The ridge behind: lavender, showing at both sides and as the small peak on the left. */}
      <path d="M1 38.5 L13.4 18.2 Q14.5 16.6 15.6 18.2 L20.5 25.5 L24 15 L47 38.5 Z" fill={`url(#${id}back)`} />
      {/* The main peak. */}
      <path d="M7.5 38.5 L22.9 10.2 Q24 8.2 25.1 10.2 L43 38.5 Z" fill={`url(#${id}front)`} />
      {/* Snow caps, with a thin blue edge so they read on a white page. */}
      <g fill="#fff" stroke="#b4c5f5" strokeWidth="0.55" strokeLinejoin="round">
        <path d="M22.9 10.2 Q24 8.2 25.1 10.2 L29 16.4 L27.2 15.3 L25.4 17.3 L23.5 15.4 L21.5 16.9 L19.2 17 Z" />
        <path d="M13.4 18.2 Q14.5 16.6 15.6 18.2 L17.2 20.7 L15.9 20.2 L14.5 21.6 L13.2 20.5 L11.5 21.3 Z" />
      </g>
    </svg>
  );
}
