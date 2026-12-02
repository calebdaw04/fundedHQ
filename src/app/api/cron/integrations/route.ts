import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isTradovateConfigured } from "@/lib/integrations/tradovate/config.server";
import { syncTradovateForUser } from "@/lib/integrations/tradovate/sync.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduled Tradovate sync for every connected trader, so accounts stay current even
 * when nobody has FundedHQ open. Requires `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isTradovateConfigured()) return NextResponse.json({ skipped: "Tradovate isn’t configured" });
  const admin = createAdminClient();
  const { data, error } = await admin.from("integration_connections").select("user_id").eq("provider", "tradovate").in("status", ["active", "error"]).limit(1000);
  if (error) return NextResponse.json({ error: "Couldn’t list connections" }, { status: 500 });
  let synced = 0;
  let failed = 0;
  for (const { user_id } of (data ?? []) as { user_id: string }[]) {
    try {
      const r = await syncTradovateForUser(admin, user_id);
      if (r.ok) synced++;
      else failed++;
    } catch (e) {
      failed++;
      console.error("[cron integrations]", e instanceof Error ? e.message : "unknown");
    }
  }
  return NextResponse.json({ connections: data?.length ?? 0, synced, failed });
}
