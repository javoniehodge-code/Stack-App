"use client";

import { useMemo, useState } from "react";
import { SettingsIcon } from "../parts";
import PageTop from "../PageTop";
import s from "../Pages.module.css";
import { SUPPORT_EMAIL } from "../support";

type Topic = "Basics" | "Sharing" | "Lists" | "Remix" | "Account" | "Safety";
const TOPICS: Topic[] = ["Basics", "Sharing", "Lists", "Remix", "Account", "Safety"];

/** The answers, written from how Tundra works today (settings pack: no promises about what isn't built). */
const QUESTIONS: { topic: Topic; q: string; a: string }[] = [
  { topic: "Basics", q: "What is a Stack?", a: "A short list of items worth remembering, with your notes on each one." },
  {
    topic: "Basics",
    q: "Who can see my Stacks?",
    a: "You choose for each Stack. Public shows it on your profile, in feeds, Explore and search. Invite Only means only people with its link can open it. Private is only you.",
  },
  {
    topic: "Basics",
    q: "How do I make a Stack?",
    a: "Tap + (Create a Stack on a computer), give it a title and add your items. Then choose its theme, who can see it and up to two categories, and tap Publish.",
  },
  { topic: "Basics", q: "Can I edit a Stack after publishing?", a: "Yes. Open it and choose Edit, change what you like, then tap Publish again. Its link stays the same." },
  { topic: "Sharing", q: "How do I share a Stack?", a: "Tap Share on the Stack. You can send its link or save an image of it to post anywhere." },
  { topic: "Sharing", q: "Can people without an account open my Stack?", a: "Yes. Public and Invite Only Stacks open from their link for anyone, signed in or not." },
  { topic: "Sharing", q: "How do I share my profile?", a: "On your profile, tap the round Share button at the top." },
  { topic: "Lists", q: "How do I save an item to a list?", a: "On a Stack, tap the bookmark on an item and choose one of your lists, or make a new one." },
  { topic: "Lists", q: "Where do I find my lists?", a: "On your profile, open Lists. Each list shows the items you saved and the Stack each one came from." },
  { topic: "Remix", q: "What is a remix?", a: "Your own copy of someone else's Stack that you can change. It links back to the original." },
  { topic: "Remix", q: "How do I remix a Stack?", a: "Tap Repost on the Stack, then Remix. Nothing is saved until you change something." },
  { topic: "Remix", q: "Can I stop people remixing my Stacks?", a: "Yes. In Settings, turn off Allow others to remix your Stacks." },
  { topic: "Account", q: "How do I change my username?", a: "On your profile, tap Edit profile, change your username and tap Save." },
  { topic: "Account", q: "How do I sign in?", a: "With Google, or with your email and a password. Both open the same account. You can see both in Settings, under Account and sign-in." },
  { topic: "Account", q: "Can I hide my follower counts?", a: "Yes. In Edit profile, turn off Show stack and follower counts. That hides them from everyone." },
  {
    topic: "Safety",
    q: "How do I block someone?",
    a: "Open their profile, tap ⋯ and choose Block. They can't see your Stacks or find your profile, and you won't see theirs. You can unblock them in Settings, under Blocked accounts.",
  },
  { topic: "Safety", q: "How do I report something?", a: "Tap ⋯ on a Stack or a profile, or the flag on a comment, and choose Report. They won't know it was you." },
];

/** Help center (settings pack 03 · 6): search, topic chips, questions that open on tap, and a way to write to us. */
export default function HelpScreen() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<Topic>("Basics");
  const [open, setOpen] = useState<string | null>(QUESTIONS[0].q);
  const q = query.trim().toLowerCase();
  // Searching looks through every question and answer; otherwise the chosen topic's questions.
  const shown = useMemo(() => (q ? QUESTIONS.filter((x) => `${x.q} ${x.a}`.toLowerCase().includes(q)) : QUESTIONS.filter((x) => x.topic === topic)), [q, topic]);

  return (
    <>
      <PageTop title="Help center" />
      <div className={s.scroll}>
        <label className={s.search}>
          <SettingsIcon name="search" />
          <input type="search" placeholder="How can we help?" aria-label="Search help" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {!q && (
          <div className={s.chips} role="tablist" aria-label="Topics">
            {TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={topic === t}
                className={s.chip}
                onClick={() => {
                  setTopic(t);
                  setOpen(null);
                }}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {q && (
          <div className={s.section} aria-live="polite">
            {shown.length ? `${shown.length} ${shown.length === 1 ? "answer" : "answers"}` : `No answers for “${query.trim()}”`}
          </div>
        )}
        {shown.length > 0 && (
          <div className={s.group}>
            {shown.map((x) => {
              const isOpen = open === x.q;
              return (
                <div key={x.q} className={s.faq}>
                  <button type="button" className={s.faqQ} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.q)}>
                    <span>{x.q}</span>
                    {!isOpen && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    )}
                  </button>
                  {isOpen && <p className={s.faqA}>{x.a}</p>}
                </div>
              );
            })}
          </div>
        )}
        <div className={s.stuck}>
          <div className={s.stuckTitle}>Still stuck?</div>
          <div className={s.stuckSub}>A real person replies within 2 business days.</div>
          <a className={s.stuckButton} href={`mailto:${SUPPORT_EMAIL}`}>
            <SettingsIcon name="mail" size={16} />
            Email us
          </a>
        </div>
      </div>
    </>
  );
}
