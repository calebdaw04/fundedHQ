import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncNotifications } from "@/lib/notifications/sync.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Constant-time comparison, so the secret can't be guessed one character at a time. */
function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduled job (e.g. Vercel Cron, see vercel.json): checks every user who has
 * notifications on, so emails go out even when they aren't using the app.
 * Requires `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("notification_preferences")
    .select("user_id")
    .or("in_app_enabled.eq.true,email_enabled.eq.true")
    .limit(1000);
  if (error) return NextResponse.json({ error: "Couldn’t list users" }, { status: 500 });

  let created = 0;
  let emailed = 0;
  let failed = 0;
  for (const { user_id } of (data ?? []) as { user_id: string }[]) {
    try {
      const r = await syncNotifications(user_id, { admin, sendEmail: true });
      created += r.created;
      if (r.emailed) emailed++;
    } catch (e) {
      failed++;
      console.error("[cron notifications]", e instanceof Error ? e.message : "unknown");
    }
  }
  return NextResponse.json({ users: data?.length ?? 0, created, emailed, failed });
}
