import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { ACCOUNT_FEE_CATEGORIES } from "@/lib/demo/model";
import { parseFirmEmail, tokenFromRecipients } from "./parse";

type Admin = ReturnType<typeof createAdminClient>;

export interface ReceivedEvent {
  type: string;
  data?: { email_id?: string; to?: string[]; received_for?: string[]; created_at?: string };
}

async function fetchReceivedEmail(id: string, apiKey: string) {
  const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend returned ${res.status} for a received email`);
  const body = (await res.json()) as { from?: string; subject?: string; text?: string | null; html?: string | null; created_at?: string };
  return { from: body.from ?? "", subject: (body.subject ?? "").slice(0, 300), text: body.text ?? "", html: body.html ?? "", createdAt: body.created_at };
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

  let email: Awaited<ReturnType<typeof fetchReceivedEmail>>;
  try {
    email = await fetchReceivedEmail(emailId, cfg.apiKey);
  } catch (e) {
    // Let the webhook be retried: drop the claim.
    await admin.from("inbound_emails").delete().eq("id", claimId);
    throw e;
  }
  const receivedAt = email.createdAt ?? event.data.created_at ?? new Date().toISOString();

  const { data: accountRows } = await admin.from("trading_accounts").select("id, identifier, firm_name").eq("user_id", userId);
  const accounts = (accountRows ?? []) as { id: string; identifier: string | null; firm_name: string }[];
  const parsed = parseFirmEmail(email, accounts.map((a) => a.identifier).filter((i): i is string => !!i));
  // Past receipts forwarded by hand keep the date of the original email.
  const original = parsed.kind !== "gmail_confirmation" ? parsed.originalDate : null;
  const date = original && original <= receivedAt.slice(0, 10) ? original : receivedAt.slice(0, 10);

  const log = {
    received_at: receivedAt,
    subject: email.subject || null,
    sender_domain: null as string | null,
    firm_name: null as string | null,
    kind: parsed.kind,
    category: null as string | null,
    amount_cents: null as number | null,
    status: "needs_review" as "added" | "needs_review" | "duplicate" | "ignored",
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
  } else {
    log.sender_domain = parsed.senderDomain;
    log.firm_name = parsed.firm;
    log.category = parsed.category;
    log.amount_cents = parsed.amount;
    log.note = parsed.reason;
    if (parsed.confident && parsed.firm && parsed.amount !== null) {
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
    }
  }

  let { error } = await admin.from("inbound_emails").update(log).eq("id", claimId);
  // Databases without the longer-note migration reject a long Gmail link; keep a short note instead.
  if (error?.code === "23514" && log.note && log.note.length > 200) {
    ({ error } = await admin.from("inbound_emails").update({ ...log, note: "Gmail forwarding confirmation link (too long to show; run the latest database update)" }).eq("id", claimId));
  }
  if (error) throw new Error(`Could not record the email: ${error.message}`);
  return `${log.kind}: ${log.status}`;
}
