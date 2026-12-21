import { defaultCard, OG_CARD } from "@/lib/ogCards";

// The home page's link preview, and every page's without its own (link previews pack, 05).
export const size = OG_CARD;
export const contentType = "image/png";
export const alt = "Tundra: short lists of anything worth remembering";

export default function Image() {
  return defaultCard();
}
