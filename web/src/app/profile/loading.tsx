import LoadingScreen from "@/components/LoadingScreen";

// Shown the moment the Profile tab is tapped, while the server reads it.
export default function Loading() {
  return <LoadingScreen kind="profile" />;
}
