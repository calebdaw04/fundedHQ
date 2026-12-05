import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlaidConfigured } from "@/lib/plaid/client.server";
import { syncPlaidForUser } from "@/lib/plaid/sync.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Daily read of every connected bank, so Expenses stays current. Requires `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlaidConfigured()) return NextResponse.json({ skipped: "Bank connection isn’t configured" });
  const admin = createAdminClient();
  const { data, error } = await admin.from("plaid_items").select("user_id").in("status", ["active", "error"]).limit(1000);
  if (error) return NextResponse.json({ error: "Couldn’t list connections" }, { status: 500 });
  const users = [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  let synced = 0;
  let failed = 0;
  for (const userId of users) {
    try {
      const r = await syncPlaidForUser(admin, userId);
      if (r.ok) synced++;
      else failed++;
    } catch (e) {
      failed++;
      console.error("[cron plaid]", e instanceof Error ? e.message : "unknown");
    }
  }
  return NextResponse.json({ users: users.length, synced, failed });
}
