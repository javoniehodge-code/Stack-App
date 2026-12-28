import type { Metadata } from "next";
import HelpScreen from "./HelpScreen";

export const metadata: Metadata = { title: "Help center" };

export default function HelpPage() {
  return <HelpScreen />;
}
