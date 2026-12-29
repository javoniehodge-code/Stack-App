import type { Metadata } from "next";
import FeedbackScreen from "./FeedbackScreen";

export const metadata: Metadata = { title: "Give feedback" };

export default function FeedbackSettingsPage() {
  return <FeedbackScreen />;
}
