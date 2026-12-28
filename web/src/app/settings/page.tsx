import type { Metadata } from "next";
import AccountScreen from "./account/AccountScreen";

export const metadata: Metadata = { title: "Settings" };

/** Settings: on a phone the list (from the layout); on desktop the list with Account and sign-in open beside it. */
export default function SettingsPage() {
  return <AccountScreen />;
}
