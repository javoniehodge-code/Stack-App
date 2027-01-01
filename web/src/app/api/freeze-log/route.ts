import { NextResponse, type NextRequest } from "next/server";

/** The editor's freeze recorder (lib/freezeLog.ts) sends a record here after a visit that never closed; it goes to
 *  the server log only (read in Vercel's runtime logs). No words typed are in it. Remove with the recorder. */
export async function POST(req: NextRequest) {
  const body = (await req.text()).slice(0, 20000);
  console.log(`FREEZE-LOG ${body}`);
  return NextResponse.json({ ok: true });
}
