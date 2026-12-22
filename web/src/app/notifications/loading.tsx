import LoadingScreen from "@/components/LoadingScreen";

// Shown the moment the Inbox tab is tapped, while the server reads it.
export default function Loading() {
  return <LoadingScreen kind="inbox" />;
}
