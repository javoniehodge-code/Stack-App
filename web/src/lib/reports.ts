import type { SupabaseClient } from "@supabase/supabase-js";

/** What can be reported: a published Stack, a comment or a profile. */
export type ReportType = "stack" | "comment" | "profile";
export type ReportTarget = { type: ReportType; id: string; /** For the sheet's title: "@handle", or the Stack's title. */ name?: string };

export type ReportReason = "spam" | "harassment" | "inappropriate" | "impersonation" | "dangerous" | "other";
export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: "spam", label: "Spam or scam" },
  { key: "harassment", label: "Harassment" },
  { key: "inappropriate", label: "Inappropriate content" },
  { key: "impersonation", label: "Impersonation" },
  { key: "dangerous", label: "Dangerous content" },
  { key: "other", label: "Other" },
];
export const REPORT_DETAILS_MAX = 500;

/**
 * Sends a report (submit_report). "received" and "already" both read as thanks to the reporter; "limited" means too
 * many reports lately; "failed" covers everything else (offline, the target gone, the migration not applied yet).
 */
export async function submitReport(sb: SupabaseClient, t: ReportTarget, reason: ReportReason, details: string): Promise<"received" | "already" | "limited" | "failed"> {
  const { data, error } = await sb.rpc("submit_report", { p_type: t.type, p_id: t.id, p_reason: reason, p_details: details.trim() || null });
  if (error) return "failed";
  return data === "received" || data === "already" || data === "limited" ? data : "failed";
}

// --- The moderation inbox (reviewers only; the database refuses everyone else). -------------------------------------

export type CaseStatus = "new" | "in_review" | "resolved" | "dismissed";
export const CASE_STATUSES: { key: CaseStatus; label: string }[] = [
  { key: "new", label: "New" },
  { key: "in_review", label: "In review" },
  { key: "resolved", label: "Resolved" },
  { key: "dismissed", label: "Dismissed" },
];
/** live, hidden (by a reviewer), edited (since a report) or deleted (by its owner). */
export type TargetState = "live" | "hidden" | "edited" | "deleted";
export type Person = { id: string; handle: string | null; name: string } | null;
/** What a target holds (title/description/sections, body, or name/bio/links…), as it is now or as it was reported. */
export type TargetContent = Record<string, unknown>;

export type CaseSummary = {
  id: string;
  target_type: ReportType;
  target_id: string;
  status: CaseStatus;
  assignee: Person;
  owner: Person;
  created_at: string;
  last_report_at: string;
  report_count: number;
  reasons: ReportReason[] | null;
  state: TargetState;
  summary: TargetContent | null;
  /** The most common reason (ties: the newest). Team inbox migration; missing before it's applied. */
  top_reason?: ReportReason | null;
  /** The newest report that has a message. Team inbox migration; missing before it's applied. */
  latest_message?: { reason: ReportReason; details: string } | null;
};

export type CaseDetail = Omit<CaseSummary, "report_count" | "reasons" | "summary" | "top_reason" | "latest_message"> & {
  now: {
    content: TargetContent;
    meta: { path?: string; hidden_at?: string | null; handle?: string; stack_title?: string; theme_color?: string | null; owner_photo?: string | null };
  } | null;
  reports: { id: string; reason: ReportReason; details: string | null; created_at: string; reporter: Person; snapshot: { content?: TargetContent }; edited_since: boolean }[];
  notes: { id: string; body: string; created_at: string; author: Person }[];
  actions: { action: string; reason: string | null; detail: Record<string, unknown>; created_at: string; actor: Person }[];
  reviewers: NonNullable<Person>[];
};

export const reasonLabel = (r: string) => REPORT_REASONS.find((x) => x.key === r)?.label ?? r;
export const statusLabel = (s: string) => CASE_STATUSES.find((x) => x.key === s)?.label ?? s;

/** "This Stack was reported for …": each reason as it reads at the end of that sentence. */
const REASON_PHRASE: Record<ReportReason, string> = {
  spam: "spam or a scam",
  harassment: "harassment",
  inappropriate: "inappropriate content",
  impersonation: "impersonation",
  dangerous: "dangerous content",
  other: "another reason",
};
export const reasonPhrase = (r: string) => REASON_PHRASE[r as ReportReason] ?? r;

/** The most common reason among reports (ties: the newest). */
export function topReason(reports: { reason: ReportReason; created_at: string }[]): ReportReason | null {
  const tally = new Map<ReportReason, { n: number; last: string }>();
  for (const r of reports) {
    const t = tally.get(r.reason) ?? { n: 0, last: "" };
    tally.set(r.reason, { n: t.n + 1, last: r.created_at > t.last ? r.created_at : t.last });
  }
  let best: ReportReason | null = null;
  let bestT = { n: 0, last: "" };
  for (const [k, t] of tally) if (t.n > bestT.n || (t.n === bestT.n && t.last > bestT.last)) [best, bestT] = [k, t];
  return best;
}
