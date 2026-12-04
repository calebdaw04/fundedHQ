import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { ACCOUNT_FEE_CATEGORIES } from "@/lib/demo/model";
import { parseFirmEmail, tokenFromRecipients, type InboundEmail } from "./parse";
import { attachedEmails, isResendDownloadUrl, type RawMessage } from "./mime";

type Admin = ReturnType<typeof createAdminClient>;

export interface ReceivedEvent {
  type: string;
  data?: { email_id?: string; to?: string[]; received_for?: string[]; created_at?: string };
}

interface ReceivedEmail extends InboundEmail {
  createdAt?: string;
  /** Signed link to the raw email (with attachments), when Resend gives one. */
  rawUrl: string | null;
  /** True when one or more attachments are emails (Gmail's "Forward as attachment"). */
  hasAttachedEmails: boolean;
}

async function fetchReceivedEmail(id: string, apiKey: string): Promise<ReceivedEmail> {
  const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend returned ${res.status} for a received email`);
  const body = (await res.json()) as {
    from?: string;
    subject?: string;
    text?: string | null;
    html?: string | null;
    created_at?: string;
    headers?: Record<string, unknown> | null;
    raw?: { download_url?: string } | null;
    attachments?: { filename?: string | null; content_type?: string | null }[] | null;
  };
  const headerKeys = Object.keys(body.headers ?? {}).map((k) => k.toLowerCase());
  return {
    from: body.from ?? "",
    subject: (body.subject ?? "").slice(0, 300),
    text: body.text ?? "",
    html: body.html ?? "",
    createdAt: body.created_at,
    listUnsubscribe: headerKeys.includes("list-unsubscribe"),
    rawUrl: body.raw?.download_url ?? null,
    hasAttachedEmails: (body.attachments ?? []).some((a) => /^message\/rfc822$/i.test(a.content_type ?? "") || /\.eml$/i.test(a.filename ?? "")),
  };
}

const MAX_RAW_BYTES = 30 * 1024 * 1024;

async function fetchRaw(url: string): Promise<ArrayBuffer> {
  if (!isResendDownloadUrl(url)) throw new Error("Unexpected download host for a received email");
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Resend returned ${res.status} for a raw email`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_RAW_BYTES) throw new Error("Forwarded email is too large");
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_RAW_BYTES) throw new Error("Forwarded email is too large");
  return buf;
}

type Status = "added" | "needs_review" | "duplicate" | "ignored";
type Account = { id: string; identifier: string | null; firm_name: string };

/**
 * Reads one email and records a fee or payout when it's clear. Returns the row for the
 * email log. `originalDate` (an attached email's own date) wins over anything else.
 */
async function recordEmail(admin: Admin, userId: string, accounts: Account[], email: InboundEmail, receivedAt: string, originalDate: string | null = null) {
  const parsed = parseFirmEmail(email, accounts.map((a) => a.identifier).filter((i): i is string => !!i));
  // Past receipts keep the date of the original email.
  const original = originalDate ?? (parsed.kind !== "gmail_confirmation" ? parsed.originalDate : null);
  const date = original && original <= receivedAt.slice(0, 10) ? original : receivedAt.slice(0, 10);

  const log = {
    received_at: receivedAt,
    subject: email.subject || null,
    sender_domain: null as string | null,
    firm_name: null as string | null,
    kind: parsed.kind,
    category: null as string | null,
    amount_cents: null as number | null,
    status: "needs_review" as Status,
    note: null as string | null,
    expense_id: null as string | null,
    received_payout_id: null as string | null,
  };

  if (parsed.kind === "gmail_confirmation") {
    log.status = "ignored";
    log.sender_domain = "google.com";
    // The link (newer Gmail emails have no code) is only accepted on Google's own domain.
    const link = parsed.link && /^https:\/\/mail(-settings)?\.google\.com\//.test(parsed.link) && parsed.link.length <= 900 ? parsed.link : null;
    log.note = parsed.code ? `Gmail confirmation code ${parsed.code}` : link ? `Gmail confirmation link ${link}` : "Gmail forwarding confirmation (no code or link found)";
    return log;
  }
  log.sender_domain = parsed.senderDomain;
  log.firm_name = parsed.firm;
  log.category = parsed.category;
  log.amount_cents = parsed.amount;
  log.note = parsed.reason;
  if (parsed.skipped) {
    log.status = "ignored";
    return log;
  }
  if (!(parsed.confident && parsed.firm && parsed.amount !== null)) return log;

  if (parsed.kind === "fee" && parsed.category) {
    const account = parsed.accountIdentifier ? accounts.find((a) => a.identifier === parsed.accountIdentifier && a.firm_name === parsed.firm) : undefined;
    const accountId = account && ACCOUNT_FEE_CATEGORIES.includes(parsed.category) ? account.id : null;
    const { data: dupe } = await admin
      .from("expenses")
      .select("id")
      .eq("user_id", userId)
      .eq("firm_name", parsed.firm)
      .eq("category", parsed.category)
      .eq("amount_cents", parsed.amount)
      .eq("incurred_on", date)
      .limit(1);
    if (dupe?.length) {
      log.status = "duplicate";
    } else {
      const { data: row, error } = await admin
        .from("expenses")
        .insert({ user_id: userId, account_id: accountId, firm_name: parsed.firm, category: parsed.category, description: `From email: ${email.subject}`.slice(0, 200), amount_cents: parsed.amount, incurred_on: date, source: "email" })
        .select("id")
        .single();
      if (error) throw new Error(`Could not save the fee: ${error.message}`);
      log.status = "added";
      log.expense_id = (row as { id: string }).id;
    }
  } else if (parsed.kind === "payout") {
    const { data: dupe } = await admin
      .from("received_payouts")
      .select("id")
      .eq("user_id", userId)
      .eq("firm_name", parsed.firm)
      .eq("amount_cents", parsed.amount)
      .eq("received_on", date)
      .limit(1);
    if (dupe?.length) {
      log.status = "duplicate";
    } else {
      const { data: row, error } = await admin
        .from("received_payouts")
        .insert({ user_id: userId, firm_name: parsed.firm, received_on: date, amount_cents: parsed.amount, source: "email", note: email.subject.slice(0, 200) || null })
        .select("id")
        .single();
      if (error) throw new Error(`Could not save the payout: ${error.message}`);
      log.status = "added";
      log.received_payout_id = (row as { id: string }).id;
    }
  }
  return log;
}

async function saveLog(admin: Admin, claimId: string, log: Awaited<ReturnType<typeof recordEmail>>) {
  let { error } = await admin.from("inbound_emails").update(log).eq("id", claimId);
  // Databases without the longer-note migration reject a long Gmail link; keep a short note instead.
  if (error?.code === "23514" && log.note && log.note.length > 200) {
    ({ error } = await admin.from("inbound_emails").update({ ...log, note: "Gmail forwarding confirmation link (too long to show; run the latest database update)" }).eq("id", claimId));
  }
  if (error) throw new Error(`Could not record the email: ${error.message}`);
}

/**
 * Records each email attached to one forwarded email (Gmail's "Forward as attachment"
 * on many selected receipts). Each gets its own log row, keyed so a retried webhook
 * skips the ones already done. Returns counts by status.
 */
async function recordAttachedEmails(admin: Admin, userId: string, accounts: Account[], emailId: string, attached: RawMessage[], receivedAt: string) {
  const counts: Record<Status, number> = { added: 0, needs_review: 0, duplicate: 0, ignored: 0 };
  // In order, so two copies of the same receipt in one bundle count once.
  for (const [i, msg] of attached.entries()) {
    const at = msg.date && msg.date <= receivedAt.slice(0, 10) ? `${msg.date}T12:00:00Z` : receivedAt;
    const { data: claim, error } = await admin
      .from("inbound_emails")
      .insert({ user_id: userId, provider_email_id: `${emailId}:${i}`.slice(0, 100), received_at: at, kind: "unknown", status: "needs_review", note: "Processing" })
      .select("id")
      .single();
    if (error?.code === "23505") continue;
    if (error || !claim) throw new Error(`Could not record an attached email: ${error?.message ?? "no row"}`);
    const log = await recordEmail(admin, userId, accounts, msg, at, msg.date);
    // A Gmail confirmation can't arrive as an attachment; treat it as not a receipt.
    if (log.kind === "gmail_confirmation") Object.assign(log, { kind: "unknown", status: "ignored", note: "Not a fee or payout" });
    await saveLog(admin, (claim as { id: string }).id, log);
    counts[log.status]++;
  }
  return counts;
}

/**
 * Handles one verified `email.received` event: finds the user from the address,
 * fetches the email, reads it, and records a fee or payout when it's clear.
 * Returns a short status for logs; never logs the email itself.
 */
export async function processReceivedEmail(admin: Admin, event: ReceivedEvent, cfg: { apiKey: string; domain: string }): Promise<string> {
  if (event.type !== "email.received" || !event.data?.email_id) return "ignored: not a received email";
  const emailId = event.data.email_id.slice(0, 100);
  const token = tokenFromRecipients([...(event.data.to ?? []), ...(event.data.received_for ?? [])], cfg.domain);
  if (!token) return "ignored: no forwarding address";

  const { data: address } = await admin.from("inbound_addresses").select("user_id").eq("token", token).maybeSingle();
  const userId = (address as { user_id: string } | null)?.user_id;
  if (!userId) return "ignored: unknown address";

  // Claim the email first, so a retried webhook can't record it twice.
  const { data: claim, error: claimError } = await admin
    .from("inbound_emails")
    .insert({ user_id: userId, provider_email_id: emailId, received_at: event.data.created_at ?? new Date().toISOString(), kind: "unknown", status: "needs_review", note: "Processing" })
    .select("id")
    .single();
  if (claimError?.code === "23505") return "ignored: already processed";
  if (claimError || !claim) throw new Error(`Could not record the email: ${claimError?.message ?? "no row"}`);
  const claimId = (claim as { id: string }).id;

  let email: ReceivedEmail;
  try {
    email = await fetchReceivedEmail(emailId, cfg.apiKey);
  } catch (e) {
    // Let the webhook be retried: drop the claim.
    await admin.from("inbound_emails").delete().eq("id", claimId);
    throw e;
  }
  const receivedAt = email.createdAt ?? event.data.created_at ?? new Date().toISOString();

  const { data: accountRows } = await admin.from("trading_accounts").select("id, identifier, firm_name").eq("user_id", userId);
  const accounts = (accountRows ?? []) as Account[];

  // Many past receipts sent at once as attachments: record each one.
  if (email.hasAttachedEmails && email.rawUrl) {
    let attached: RawMessage[];
    try {
      attached = await attachedEmails(await fetchRaw(email.rawUrl));
    } catch (e) {
      await admin.from("inbound_emails").delete().eq("id", claimId);
      throw e;
    }
    if (attached.length) {
      let counts: Awaited<ReturnType<typeof recordAttachedEmails>>;
      try {
        counts = await recordAttachedEmails(admin, userId, accounts, emailId, attached, receivedAt);
      } catch (e) {
        // Drop the bundle's claim so the retry carries on; attached emails already done are skipped.
        await admin.from("inbound_emails").delete().eq("id", claimId);
        throw e;
      }
      const parts = [`${counts.added} added`, counts.duplicate ? `${counts.duplicate} already recorded` : "", counts.needs_review ? `${counts.needs_review} to review` : "", counts.ignored ? `${counts.ignored} skipped` : ""].filter(Boolean);
      await saveLog(admin, claimId, {
        received_at: receivedAt,
        subject: email.subject || null,
        sender_domain: null,
        firm_name: null,
        kind: "unknown",
        category: null,
        amount_cents: null,
        status: "ignored",
        note: `Bundle of ${attached.length} emails: ${parts.join(", ")}`.slice(0, 200),
        expense_id: null,
        received_payout_id: null,
      });
      return `bundle: ${attached.length} emails, ${parts.join(", ")}`;
    }
  }

  const log = await recordEmail(admin, userId, accounts, email, receivedAt);
  await saveLog(admin, claimId, log);
  return `${log.kind}: ${log.status}`;
}
