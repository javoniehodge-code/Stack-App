import s from "@/app/explore/Explore.module.css";
import { ThemeEmoji } from "./ThemeEmoji";

/** One category tile (Explore, and Home's categories on a desktop): its emoji square and name; picking it opens the
 *  category's Stacks on Explore. `extra`: one of the ten beyond the first, hidden on a phone until More categories. */
export default function CategoryTile({ category: c, extra, onPick }: { category: { name: string; emoji: string; color: string }; extra?: boolean; onPick: (name: string) => void }) {
  return (
    <button type="button" className={s.catTile} data-extra={extra || undefined} onClick={() => onPick(c.name)}>
      <span className={s.catEmoji} style={{ background: c.color }} aria-hidden>
        <ThemeEmoji e={c.emoji} />
      </span>
      <span className={s.catName}>{c.name}</span>
    </button>
  );
}
