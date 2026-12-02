import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Uptime check for hosting and monitoring. Reveals nothing about configuration. */
export function GET() {
  return NextResponse.json({ status: "ok", time: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
