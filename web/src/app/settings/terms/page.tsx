import type { Metadata } from "next";
import TermsScreen from "./TermsScreen";

export const metadata: Metadata = { title: "Terms and privacy" };

export default function TermsPage() {
  return <TermsScreen />;
}
