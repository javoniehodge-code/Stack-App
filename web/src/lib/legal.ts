import { SUPPORT_EMAIL } from "@/app/settings/support";

/**
 * The facts the Terms of Service and Privacy Policy name (/terms, /privacy). Javonie, Dec 28: Tundra is the name
 * that runs it (no company, so the pages don't say "run by"), the contact is the Help center's address, and the
 * effective date is the day the pages go live.
 *
 * A fact still null shows as a marked gap on previews and stops a production build (next.config.ts), so the pages
 * never go live with a gap in them. Keep each fact on one line, as `name: value as string | null,`: that's what the
 * build reads.
 */
export const LEGAL = {
  /** The monitored address for questions, problems and privacy requests. */
  email: SUPPORT_EMAIL as string | null,
  /** When these versions take effect, as it should read, such as "January 5, 2027". */
  effective: "January 1, 2027" as string | null,
};

/**
 * Which Terms a new account agrees to. The database accepts only this version (private.terms_current() in migration
 * 20270119000000_terms_acceptance): change both together when the Terms change.
 */
export const TERMS_VERSION = "2026-12-beta-1";
