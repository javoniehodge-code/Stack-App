import type { NextRequest } from "next/server";
import { readStep } from "@/lib/googleStep";
import { reply } from "@/lib/signInEmail";

/** The Google sign-in waiting for its password (lib/googleStep.ts): { mode, email }, or 410 if there's none. */
export async function GET(req: NextRequest) {
  const step = readStep(req);
  return step ? reply({ mode: step.mode, email: step.email }) : reply({ error: "expired" }, 410);
}
