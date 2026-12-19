import type { NextRequest } from "next/server";
import { clearStepCookie, endSession, readStep } from "@/lib/googleStep";
import { reply } from "@/lib/signInEmail";

/** Leaving the password step (the sheet closed, or another way in was chosen): forgets it and ends its session. */
export async function POST(req: NextRequest) {
  const step = readStep(req);
  if (step?.access) await endSession(step.access);
  const res = reply({ ok: true });
  clearStepCookie(res);
  return res;
}
