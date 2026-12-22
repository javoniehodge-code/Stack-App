import LoadingScreen from "@/components/LoadingScreen";

// Shown the moment the Explore tab is tapped, while the server reads it.
export default function Loading() {
  return <LoadingScreen kind="explore" />;
}
