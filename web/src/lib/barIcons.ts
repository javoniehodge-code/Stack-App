/** The action bar's colours and icon shapes (docs/party-mode-build-plan.md › 10i), shared by the drawn icons
 *  (components/BarIcons.tsx) and the share images, which draw the same shapes on a canvas. */
export const BAR_GREY = "oklch(41.5% 0.035 300)";
export const BAR_PINK = "oklch(55% 0.22 350)";
export const BAR_INK = "oklch(22% 0.04 300)";

/** The shapes, also drawn on the share images (ShareImages.ts) from the same paths. */
export const BAR_PATHS = {
  comment: "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 15.5z",
  commentDots: [8.5, 12, 15.5],
  like: "M12 20.5s-7.5-4.6-9.2-9.3C1.7 8 3.6 4.5 7.1 4.5c2.1 0 3.6 1.2 4.9 3 1.3-1.8 2.8-3 4.9-3 3.5 0 5.4 3.5 4.3 6.7-1.7 4.7-9.2 9.3-9.2 9.3z",
  save: "M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z",
  repost: ["M17 2l4 4-4 4", "M3 11V9a3 3 0 0 1 3-3h15", "M7 22l-4-4 4-4", "M21 13v2a3 3 0 0 1-3 3H3"],
};

