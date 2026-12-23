"use client";

import { useState, useSyncExternalStore } from "react";
import { ShareButton, ShareSheet } from "@/components/Share";
import { SPORTS_EMOJI } from "@/lib/format";
import type { Line, Stack } from "@/lib/types";

/*
 * The share image pack's Stacks (docs/packs/share-image/images: 01 NFL, 02-03 art, 04 Europe), a long one (15 picks with
 * notes and tags, to show pages) and one with every kind of line, opened in the real share sheet. For
 * e2e/share-image-pack.e2e.mjs; served only with CARD_HARNESS=1.
 */
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000 - 3600000).toISOString();
let seq = 0;
const pick = (text: string, o: Partial<Line> & { url?: string; name?: string } = {}): Line => {
  const { url, name, ...rest } = o;
  return { id: `pick-${++seq}`, text, link: url ?? null, links: url ? [{ url, name: name ?? "" }] : [], tags: [], ...rest };
};

function stack(key: string, o: { title: string; description: string; emoji: string; color: string; category: string; author: string; ago: number; sections: Stack["sections"]; style?: Stack["style"] }): Stack {
  return {
    id: `00000000-0000-4000-8000-00000000${String(key.length).padStart(4, "0")}`,
    author_id: "00000000-0000-4000-8000-0000000000aa",
    title: o.title,
    description: o.description,
    sections: o.sections,
    style: o.style ?? "numbered",
    status: "published",
    visibility: "public",
    forked_from_id: null,
    line_count: o.sections.reduce((n, s) => n + s.lines.length, 0),
    likes_count: 0,
    saves_count: 0,
    forks_count: 0,
    comments_count: 0,
    comment_count: 0,
    reposts_count: 0,
    theme_emoji: o.emoji,
    theme_color: o.color,
    categories: [o.category],
    slug: key,
    created_at: daysAgo(o.ago),
    published_at: daysAgo(o.ago),
    author: { id: "00000000-0000-4000-8000-0000000000aa", handle: o.author.toLowerCase(), name: o.author },
    liked: false,
    saved: false,
  } as unknown as Stack;
}

/** 80 characters (the longest heading a pick can have). */
const LONG_HEADING = "The Complete Illustrated Guide to Every Single Bakery in the Old Town District 1";
const LONG_PHRASE = "this extremely long linked phrase that keeps going well past the edge of the column";
const LONG_NOTE = `Read ${LONG_PHRASE} before you go.`;

const at = (date: string, start: string) => ({ when: { date, start } });

export const STACKS: Record<string, () => Stack> = {
  nfl: () =>
    stack("nfl", {
      title: "Top NFL Games - Week 14",
      description: "Our favorites for the upcoming week",
      emoji: SPORTS_EMOJI,
      color: "#a9c7ff",
      category: "Sports",
      author: "MEMRI",
      ago: 1,
      sections: [
        {
          label: "Sunday",
          lines: [
            pick("Chiefs vs Bengals", { note: "Big game. Will determine who is the AFC’s wild card.", ...at("2026-12-13", "13:00") }),
            pick("Colts vs Eagles", at("2026-12-13", "13:00")),
            pick("Rams vs 49ers", { note: "Love this breakdown of this upcoming game at", url: "https://www.espn.com/nfl/game", name: "www.espn.com", ...at("2026-12-13", "16:25") }),
            pick("Giants vs Seahawks", at("2026-12-13", "16:25")),
            pick("Bills vs Packers", at("2026-12-13", "20:20")),
          ],
        },
        { label: "Monday", lines: [pick("Steelers vs. Jaguars", at("2026-12-14", "20:15"))] },
      ],
    }),
  art: () =>
    stack("art", {
      title: "6 Resources I Recommend to Any Aspiring Artist",
      description: "The courses and channels that actually moved my drawing forward, free and paid.",
      emoji: "🎨",
      color: "#dde07c",
      category: "Art & Design",
      author: "Examples",
      ago: 3,
      sections: [
        {
          label: "Courses",
          lines: [
            pick("Schoolism", { note: "Online art courses across disciplines, taught by industry insiders.", url: "https://schoolism.com", tags: ["Must do"] }),
            pick("Concept Design Academy", { note: "Specialized, hands-on classes. Pricey but focused.", url: "https://conceptdesignacad.com" }),
            pick("Proko", { note: "Anatomy and figure drawing, clear and practical.", url: "https://proko.com", tags: ["Must do"] }),
          ],
        },
        {
          label: "Free practice",
          lines: [
            pick("FZD Design Cinema", { note: "In-depth art lessons on YouTube.", url: "https://www.youtube.com/@FZDSCHOOL", name: "FZD YouTube channel", tags: ["Beginner", "Eye-opening"] }),
            pick("Line of Action", { note: "Free timed figure drawing sessions.", url: "https://line-of-action.com", tags: ["Beginner"] }),
            pick("Ctrl+Paint", { note: "Free digital painting lessons, start to finish.", url: "https://ctrlpaint.com" }),
          ],
        },
      ],
    }),
  europe: () =>
    stack("europe", {
      title: "Europe Hotel Bucket List",
      description: "Our favorite Google Map Saves",
      emoji: "✈️",
      color: "#c9b8ff",
      category: "Travel",
      author: "Stack",
      ago: 2,
      sections: [
        {
          label: null,
          lines: [
            pick("Borgo Egnazia in Puglia, Italy", { url: "https://instagram.com/borgoegnazia", tags: ["Must do", "$$$"] }),
            pick("Splendido Mare in Portofino, Italy", { url: "https://instagram.com/splendidomare", tags: ["Book ahead"] }),
            pick("Airelles Saint-Tropez in France", { url: "https://airelles.com/en/destination/chateau-de-la-messardiere-hotel", name: "Château de La Messardière" }),
            pick("Torel 1884 in Porto, Portugal", { url: "https://guide.michelin.com/en/porto/torel-1884", name: "Michelin Guide - Torel 1884" }),
            pick("Manon Les Suites in Copenhagen, Denmark", { url: "https://instagram.com/manonlessuites" }),
          ],
        },
      ],
    }),
  long: () =>
    stack("long", {
      title: "15 Coffee Shops Worth the Trip in Mexico City",
      description: "Three years of mornings, ranked loosely. Bring cash for the small ones.",
      emoji: "🍜",
      color: "#ffb199",
      category: "Food & Drink",
      author: "Renata Díaz",
      ago: 5,
      sections: [
        {
          label: "Roma Norte",
          lines: [
            pick("Café Avellaneda", { note: "Tiny bar, serious pour-overs. Ask for the seasonal Oaxaca.", url: "https://instagram.com/cafeavellaneda", tags: ["Must do", "$$"] }),
            pick("Panadería Rosetta", { note: "The guava roll alone is worth the line out the door.", tags: ["Hidden gem", "$"] }),
            pick("Buna", { note: "Roasts in house; the cold brew is the best in the city.", url: "https://buna.mx", tags: ["Beginner"] }),
            pick("Almanegra Café", { note: "Dark roasts and a quiet back room for working.", tags: ["$$"] }),
            pick("Quentin Café", { note: "Natural light, natural wine at night, flat whites by day.", url: "https://quentin.mx", tags: ["Must do"] }),
          ],
        },
        {
          label: "Condesa",
          lines: [
            pick("Chiquitito Café", { note: "Four stools and the friendliest baristas around.", tags: ["Hidden gem"] }),
            pick("Blend Station", { note: "Big tables, fast wifi, solid espresso.", url: "https://blendstation.mx", tags: ["$$", "Book ahead"] }),
            pick("Cardinal Casa de Café", { note: "Single origins on a rotating board; ask what just landed.", tags: ["Must do", "$$$"] }),
            pick("Ojo de Agua", { note: "Juice and coffee on the plaza, perfect for a slow start.", url: "https://ojodeagua.mx", tags: ["Outdoors"] }),
            pick("Café Nin", { note: "Pastries from the Rosetta team in an old house.", tags: ["$$"] }),
          ],
        },
        {
          label: "Coyoacán",
          lines: [
            pick("Café El Jarocho", { note: "Since 1953. Cash only, standing room, great churros nearby.", tags: ["Must do", "$"] }),
            pick("Café de Raíz", { note: "Organic beans from Veracruz, roasted out back.", url: "https://cafederaiz.mx", tags: ["Hidden gem"] }),
            pick("Avenida Café", { note: "Quiet garden and very good cortados.", tags: ["Outdoors", "$$"] }),
            pick("Tierra Garat", { note: "The chocolate drinks are as good as the coffee.", tags: ["$$"] }),
            pick("Cafetería Gabi's", { note: "Old-school diner coffee, a neighbourhood institution.", url: "https://instagram.com/gabis", tags: ["$"] }),
          ],
        },
      ],
    }),
  // Links wider than the column (Javonie, Dec 17): an 80-character heading linked in full, a long linked phrase in a
  // note, and a pick link whose name has no spaces.
  longlinks: () =>
    stack("longlinks", {
      title: "Links That Are Longer Than the Image Is Wide",
      description: "Every link here is wider than the content column.",
      emoji: "🔬",
      color: "#a9c7ff",
      category: "Tech",
      author: "Ana Lopes",
      ago: 1,
      sections: [
        {
          label: null,
          lines: [
            pick(LONG_HEADING, { textLinks: [{ in: "text", at: 0, words: LONG_HEADING, url: "https://example.com/a-very-long-article-name" }], note: "The whole name above is one link." }),
            pick("A short name", { note: LONG_NOTE, textLinks: [{ in: "note", at: LONG_NOTE.indexOf(LONG_PHRASE), words: LONG_PHRASE, url: "https://example.com/phrase" }], tags: ["Must do"] }),
            pick("An unbroken link name", { url: "https://example.com/x", name: "Averyveryverylonglinknamewithnospacesatallthatcannotfitononeline" }),
          ],
        },
      ],
    }),
  mixed: () =>
    stack("mixed", {
      title: "A Weekend in Lisbon",
      description: "Every kind of line: numbered, bulleted, a paragraph and a bold line, and dated picks without day sections.",
      emoji: "✈️",
      color: "#ff9ecb",
      category: "Travel",
      author: "Ana Lopes",
      ago: 9,
      sections: [
        {
          label: "Plan",
          lines: [
            pick("Pastéis de Belém", { note: "Go early.", ...at("2026-12-19", "09:00"), tags: ["Must do"] }),
            pick("Tram 28", { note: "Board at Martim Moniz.", ...at("2026-12-19", "11:30") }),
            pick("Time Out Market", { ...at("2026-12-20", "13:00") }),
            { ...pick("Pack light: the hills are steep and the streets are cobbled."), format: "text" },
            { ...pick("Bring a jacket"), format: "bold" },
            { ...pick("Sunset at Miradouro da Graça", { note: "Best view in town." }), format: "bullet" },
            { ...pick("LX Factory", { note: "Sunday market." }), format: "bullet" },
          ],
        },
      ],
    }),
};

export default function ShareImageHarness({ which, button }: { which: string; button?: boolean }) {
  const [stack] = useState(() => (STACKS[which] ?? STACKS.nfl)());
  // The sheet reads the address, so it's only drawn in the browser.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  if (!ready) return null;
  if (button) return <ShareButton stack={stack} className="" label="Open share" />;
  return <ShareSheet stack={stack} onClose={() => {}} />;
}
