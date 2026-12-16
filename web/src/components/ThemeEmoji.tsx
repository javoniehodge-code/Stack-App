import { SPORTS_EMOJI } from "@/lib/format";

/**
 * A theme emoji as text, except Sports' "⚾🏈🏀", drawn as one cluster (Explore pack § 4): a baseball top left, a
 * football top right and a basketball bottom centre, each about half the emoji's size. It sizes with the font, so it
 * drops in wherever the emoji's text went.
 */
export function ThemeEmoji({ e }: { e: string }) {
  if (e !== SPORTS_EMOJI) return <>{e}</>;
  return (
    <span className="sportsCluster" role="img" aria-label="Sports">
      <span aria-hidden>⚾</span>
      <span aria-hidden>🏈</span>
      <span aria-hidden>🏀</span>
    </span>
  );
}
