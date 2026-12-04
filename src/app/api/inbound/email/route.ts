import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inboundConfig } from "@/lib/inbound/config.server";
import { processReceivedEmail, type ReceivedEvent } from "@/lib/inbound/process.server";
import { verifySvix } from "@/lib/inbound/svix";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A bundle of past receipts (many emails forwarded as attachments) takes longer than one email.
export const maxDuration = 60;

/**
 * Resend `email.received` webhook for forwarded firm emails. Only requests signed
 * with RESEND_INBOUND_WEBHOOK_SECRET are accepted. The email body is fetched from
 * Resend, read, and never stored or logged.
 */
export async function POST(req: Request) {
  const cfg = inboundConfig();
  if (!cfg) return NextResponse.json({ error: "Forwarded emails aren’t set up" }, { status: 503 });
  const body = await req.text();
  if (body.length > 200_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const ok = verifySvix(body, { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") }, cfg.webhookSecret);
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let event: ReceivedEvent;
  try {
    event = JSON.parse(body) as ReceivedEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const result = await processReceivedEmail(createAdminClient(), event, cfg);
    console.info("[inbound email]", result);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[inbound email] failed:", e instanceof Error ? e.message : "unknown");
    // 500 so Resend retries later.
    return NextResponse.json({ error: "Couldn’t process the email" }, { status: 500 });
  }
}
