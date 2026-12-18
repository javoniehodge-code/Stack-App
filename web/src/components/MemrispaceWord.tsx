import s from "./MemrispaceWord.module.css";

/**
 * The Memrispace word (Memrispace logo pack § 2): lower case, "memri" heavy in the main text colour and "space"
 * lighter in purple, one element with nothing between the two parts. The host sets the size; weights and colours stay.
 */
export default function MemrispaceWord({ className }: { className?: string }) {
  return (
    <span className={`${s.word} ${className ?? ""}`} role="img" aria-label="Memrispace">
      memri<span className={s.space}>space</span>
    </span>
  );
}
