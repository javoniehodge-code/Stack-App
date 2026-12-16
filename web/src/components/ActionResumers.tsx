"use client";

import { useResumeActions } from "@/lib/useStackActions";

/** Finishes a Like, Save or Follow after a Google sign-in on every page (see useResumeActions). Renders nothing. */
export default function ActionResumers() {
  useResumeActions();
  return null;
}
