import s from "./Hiker.module.css";

/**
 * The little hiker beside the "tundra." wordmark on Home (Javonie, Dec 19). Beanie, beard, rust jacket, a pack with a
 * bedroll, boots. Each time the feed loads he pops up, waves hi, then sits down cross-legged and stays still. Pure CSS
 * (no JS timers), so he never moves again until the feed mounts again; with reduced motion he is simply sitting.
 */
export default function Hiker() {
  return (
    <svg className={s.hiker} viewBox="4 2 40 54" aria-hidden focusable="false">
      <g className={s.fig}>
        {/* Legs first, so the jacket and pack sit over the hips. */}
        <g strokeLinecap="round">
          <g className={s.legL}>
            <line x1="21" y1="33" x2="21" y2="42" stroke="#4a4f5c" strokeWidth="4.2" />
            <g className={s.shinL}>
              <line x1="21" y1="42" x2="21" y2="49.5" stroke="#4a4f5c" strokeWidth="4" />
              <rect x="18.2" y="48.6" width="5.8" height="4.6" rx="1.8" fill="#7a4a26" />
              <rect x="18" y="52" width="6.2" height="1.5" rx="0.75" fill="#3b2415" />
            </g>
          </g>
          <g className={s.legR}>
            <line x1="27" y1="33" x2="27" y2="42" stroke="#4a4f5c" strokeWidth="4.2" />
            <g className={s.shinR}>
              <line x1="27" y1="42" x2="27" y2="49.5" stroke="#4a4f5c" strokeWidth="4" />
              <rect x="24" y="48.6" width="5.8" height="4.6" rx="1.8" fill="#7a4a26" />
              <rect x="23.8" y="52" width="6.2" height="1.5" rx="0.75" fill="#3b2415" />
            </g>
          </g>
        </g>
        {/* Pack, peeking out around the jacket, with a bedroll on top. */}
        <rect x="14.6" y="17.5" width="18.8" height="17" rx="4" fill="#5f6b3a" />
        <rect x="15.2" y="13.8" width="17.6" height="5" rx="2.5" fill="#c9a66b" />
        <path d="M19 14v4.6M29 14v4.6" stroke="#8d6f3f" strokeWidth="0.9" />
        {/* Still arm (his right). */}
        <line x1="18.6" y1="21" x2="17.4" y2="31.6" stroke="#b44a27" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="17.3" cy="33" r="1.7" fill="#e7b088" />
        {/* Jacket, zip and pack straps. */}
        <path d="M18.4 19.6Q24 17.8 29.6 19.6L30.6 33.2Q24 34.8 17.4 33.2Z" fill="#c4532d" />
        <path d="M24 20.4V33.6" stroke="#8f3618" strokeWidth="0.8" />
        <path d="M20.3 19.6L20.8 31M27.7 19.6L27.2 31" stroke="#3f4a24" strokeWidth="1.5" strokeLinecap="round" />
        {/* Waving arm (his left), shoulder then elbow. */}
        <g className={s.arm}>
          <line x1="29.4" y1="21" x2="30.3" y2="26.6" stroke="#b44a27" strokeWidth="3.4" strokeLinecap="round" />
          <g className={s.forearm}>
            <line x1="30.3" y1="26.6" x2="30.7" y2="31.6" stroke="#b44a27" strokeWidth="3.4" strokeLinecap="round" />
            <circle cx="30.8" cy="33" r="1.7" fill="#e7b088" />
          </g>
        </g>
        {/* Head: face, beanie with pom, bushy brows, eyes, nose, big beard. */}
        <g className={s.head}>
          <circle cx="24" cy="12" r="5.3" fill="#e7b088" />
          <path d="M18.5 11.4Q18.7 4.8 24 4.8Q29.3 4.8 29.5 11.4Z" fill="#2f5d6e" />
          <rect x="18.1" y="9.6" width="11.8" height="2.6" rx="1.3" fill="#24495a" />
          <circle cx="24" cy="4.4" r="1.6" fill="#e8dcc4" />
          <path d="M20.6 13.1l2.3-.5M27.4 13.1l-2.3-.5" stroke="#4a3220" strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="21.9" cy="14.3" r="0.75" fill="#2a1d14" />
          <circle cx="26.1" cy="14.3" r="0.75" fill="#2a1d14" />
          <path d="M18.8 13.6Q18.6 21.4 24 21.6Q29.4 21.4 29.2 13.6Q28.4 17.2 24 17.1Q19.6 17.2 18.8 13.6Z" fill="#6b4a2e" />
          <circle cx="24" cy="15.6" r="1.15" fill="#d6946a" />
          <path d="M22.4 18.4Q24 19.4 25.6 18.4" stroke="#2a1d14" strokeWidth="0.7" fill="none" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
