import { notFound } from "next/navigation";
import { cardResponse, defaultCard, ListCard, ProfileCard, StackCard } from "@/lib/ogCards";
import { emojiImage } from "@/lib/ogEmoji";

// A test route for the link preview pictures (e2e/link-previews.e2e.mjs): the pack's examples and the spec's edge
// cases, without database fixtures. /dev/link-preview/{card}. Only served when CARD_HARNESS=1 (never set on Vercel).
export const dynamic = "force-dynamic";

const LONG = "The Very Long Title Of A Stack That Goes On And On For Sixty Ch";

export async function GET(_: Request, { params }: { params: Promise<{ card: string }> }) {
  if (process.env.CARD_HARNESS !== "1") notFound();
  const { card } = await params;
  const e = (x: string) => emojiImage(x);
  const picks = (names: string[], regular = false) => names.map((name, i) => ({ num: String(i + 1).padStart(2, "0"), name, regular }));
  switch (card) {
    case "stack":
    case "stack-regular":
    case "stack-long":
      return cardResponse(
        <StackCard
          title={card === "stack-long" ? LONG : "Mexico City Bars"}
          emojiSrc={await e("🍜")}
          color="#f6c45d"
          category="Food & Drink"
          picks={7}
          by="Renata Díaz"
          first={card !== "stack-long" ? picks(["Licorería Limantour", "Departamento", "Hanky Panky"], card === "stack-regular") : picks(["A pick name that is far too long to fit on one line of the preview card at all", "Two", "Three"])}
        />,
      );
    case "profile":
    case "profile-empty": {
      const stacks =
        card === "profile"
          ? [
              { title: "Mexico City Bars", color: "#f6c45d", picks: 7, emojiSrc: await e("🍜") },
              { title: "2026 Concerts", color: "#ff9ecb", picks: 9, emojiSrc: await e("🎧") },
              { title: "Europe Hotel Bucket List", color: "#8fe0b8", picks: 5, emojiSrc: await e("✈️") },
            ]
          : [];
      return cardResponse(<ProfileCard name="Renata Díaz" handle="renata" photo={null} bio={card === "profile" ? "Mexico City · food, music, travel" : null} count={card === "profile" ? 12 : 0} stacks={stacks} />);
    }
    case "list":
    case "list-done":
      return cardResponse(
        <ListCard
          name="Tokyo eats"
          emojiSrc={await e("🍜")}
          color="#ffb199"
          ownerFirst="Renata"
          items={
            card === "list"
              ? [
                  { name: "Ichiran Ramen, Shibuya", done: false },
                  { name: "Tsukiji outer market breakfast", done: false },
                  { name: "Omoide Yokocho yakitori", done: true },
                  { name: "Afuri yuzu ramen", done: true },
                ]
              : [
                  { name: "Ichiran Ramen, Shibuya", done: true },
                  { name: "Tsukiji outer market breakfast", done: true },
                ]
          }
        />,
      );
    case "default":
      return defaultCard();
  }
  notFound();
}
