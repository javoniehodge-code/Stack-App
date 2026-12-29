import { createClient } from "@/lib/supabase/client";

/** The form's three choices (feedback pack, Dec 29): the emoji, the label, and the question above the text box. */
export const FEEDBACK_KINDS = [
  { key: "stuck", emoji: "🧩", label: "I got stuck", question: "What were you trying to do, and what happened?" },
  { key: "idea", emoji: "💡", label: "I have an idea", question: "What would you like to do with Tundra that's hard to do today?" },
  { key: "worked", emoji: "🎉", label: "Something worked well", question: "What did Tundra help you do?" },
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]["key"];

/** The team's task tags (admin inbox only; never asked on the form). */
export const FEEDBACK_TAGS = [
  { key: "create", label: "Create" },
  { key: "publish", label: "Publish" },
  { key: "share", label: "Share" },
  { key: "read", label: "Read" },
  { key: "save", label: "Save" },
] as const;
export type FeedbackTag = (typeof FEEDBACK_TAGS)[number]["key"];

export const FEEDBACK_MAX = 2000;

export type FeedbackRow = {
  id: string;
  kind: FeedbackKind;
  message: string;
  contact: boolean;
  email: string | null;
  status: "new" | "reviewed";
  tag: FeedbackTag | null;
  created_at: string;
  author: { id: string; handle: string | null; name: string } | null;
};

/** Sends one piece of feedback (signed in only; checked again on the server). */
export async function sendFeedback(kind: FeedbackKind, message: string, contact: boolean): Promise<"received" | "limited" | "failed"> {
  const { data, error } = await createClient().rpc("submit_feedback", { p_kind: kind, p_message: message.trim(), p_contact: contact });
  if (error) return "failed";
  return data === "limited" ? "limited" : "received";
}
