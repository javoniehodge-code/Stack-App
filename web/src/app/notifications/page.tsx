import type { Metadata } from "next";
import NotificationsScreen from "./NotificationsScreen";

export const metadata: Metadata = { title: "Inbox" };

export default function NotificationsPage() {
  return <NotificationsScreen />;
}
