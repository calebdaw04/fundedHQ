import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { ACCOUNT_FEE_CATEGORIES } from "@/lib/demo/model";
import { parseFirmEmail, tokenFromRecipients, vendorOfDescription, type InboundEmail } from "./parse";
import { attachedEmails, isResendDownloadUrl, type RawMessage } from "./mime";
import { PAYOUT_WINDOW_DAYS, shiftDay } from "./import-receipts";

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
type Log = {
  received_at: string;
  subject: string | null;
  sender_domain: string | null;
  firm_name: string | null;
  kind: "fee" | "payout" | "unknown" | "gmail_confirmation";
  category: string | null;
  amount_cents: number | null;
  status: Status;
  note: string | null;
  expense_id: string | null;
  received_payout_id: string | null;
};
type FeeRow = { user_id: string; account_id: string | null; firm_name: string | null; category: string; description: string; amount_cents: number; incurred_on: string; source: "email" };
type PayoutRow = { user_id: string; firm_name: string; received_on: string; amount_cents: number; source: "email"; note: string | null };

/** Same receipt = same type, firm, category, amount and date. */
const feeKey = (firm: string, category: string, amount: number, date: string) => `fee|${firm}|${category}|${amount}|${date}`;
const payoutKey = (firm: string, amount: number, date: string) => `payout|${firm}|${amount}|${date}`;
/** One payout comes with several emails over a day or two, so the same firm and amount within the window is one payout. */
const nearPayoutKeys = (firm: string, amount: number, date: string) => Array.from({ length: PAYOUT_WINDOW_DAYS * 2 + 1 }, (_, i) => payoutKey(firm, amount, shiftDay(date, i - PAYOUT_WINDOW_DAYS)));

/**
 * Reads one email without touching the database: the log row, and the fee or payout
 * to save when it's clear. `originalDate` (an attached email's own date) wins.
 */
function readEmail(userId: string, accounts: Account[], email: InboundEmail, receivedAt: string, originalDate: string | null = null) {
  const parsed = parseFirmEmail(email, accounts.map((a) => a.identifier).filter((i): i is string => !!i));
  // Past receipts keep the date of the original email.
  const original = originalDate ?? (parsed.kind !== "gmail_confirmation" ? parsed.originalDate : null);
  const date = original && original <= receivedAt.slice(0, 10) ? original : receivedAt.slice(0, 10);
  const log: Log = { received_at: receivedAt, subject: email.subject || null, sender_domain: null, firm_name: null, kind: parsed.kind, category: null, amount_cents: null, status: "needs_review", note: null, expense_id: null, received_payout_id: null };

  if (parsed.kind === "gmail_confirmation") {
    log.status = "ignored";
    log.sender_domain = "google.com";
    // The link (newer Gmail emails have no code) is only accepted on Google's own domain.
    const link = parsed.link && /^https:\/\/mail(-settings)?\.google\.com\//.test(parsed.link) && parsed.link.length <= 900 ? parsed.link : null;
    log.note = parsed.code ? `Gmail confirmation code ${parsed.code}` : link ? `Gmail confirmation link ${link}` : "Gmail forwarding confirmation (no code or link found)";
    return { log };
  }
  log.sender_domain = parsed.senderDomain;
  log.firm_name = parsed.firm ?? parsed.vendor;
  log.category = parsed.category;
  log.amount_cents = parsed.amount;
  log.note = parsed.reason;
  if (parsed.skipped) {
    log.status = "ignored";
    return { log };
  }
  if (!(parsed.confident && (parsed.firm || parsed.vendor) && parsed.amount !== null)) return { log };

  // A trading tool's receipt (TradingView…): a cost with no prop firm, named in the description.
  if (!parsed.firm && parsed.vendor && parsed.kind === "fee" && parsed.category) {
    const fee: FeeRow = { user_id: userId, account_id: null, firm_name: null, category: parsed.category, description: `${parsed.vendor}: ${email.subject}`.slice(0, 200), amount_cents: parsed.amount, incurred_on: date, source: "email" };
    return { log, fee, key: feeKey(parsed.vendor, parsed.category, parsed.amount, date) };
  }
  if (!parsed.firm) return { log };

  if (parsed.kind === "fee" && parsed.category) {
    const account = parsed.accountIdentifier ? accounts.find((a) => a.identifier === parsed.accountIdentifier && a.firm_name === parsed.firm) : undefined;
    const accountId = account && ACCOUNT_FEE_CATEGORIES.includes(parsed.category) ? account.id : null;
    const fee: FeeRow = { user_id: userId, account_id: accountId, firm_name: parsed.firm, category: parsed.category, description: `From email: ${email.subject}`.slice(0, 200), amount_cents: parsed.amount, incurred_on: date, source: "email" };
    return { log, fee, key: feeKey(parsed.firm, parsed.category, parsed.amount, date) };
  }
  if (parsed.kind === "payout") {
    const payout: PayoutRow = { user_id: userId, firm_name: parsed.firm, received_on: date, amount_cents: parsed.amount, source: "email", note: email.subject.slice(0, 200) || null };
    return { log, payout, key: payoutKey(parsed.firm, parsed.amount, date) };
  }
  return { log };
}

/** Reads one email and records its fee or payout unless it's already recorded. */
async function recordEmail(admin: Admin, userId: string, accounts: Account[], email: InboundEmail, receivedAt: string): Promise<Log> {
  const { log, fee, payout } = readEmail(userId, accounts, email, receivedAt);
  if (fee) {
    const q = admin.from("expenses").select("id").eq("user_id", userId).eq("category", fee.category).eq("amount_cents", fee.amount_cents).eq("incurred_on", fee.incurred_on);
    const vendor = fee.firm_name ? null : vendorOfDescription(fee.description);
    const { data: dupe } = await (fee.firm_name ? q.eq("firm_name", fee.firm_name) : q.is("firm_name", null).like("description", `${vendor}:%`)).limit(1);
    if (dupe?.length) log.status = "duplicate";
    else {
      const { data: row, error } = await admin.from("expenses").insert(fee).select("id").single();
      if (error) throw new Error(`Could not save the fee: ${error.message}`);
      log.status = "added";
      log.expense_id = (row as { id: string }).id;
    }
  } else if (payout) {
    const { data: dupe } = await admin.from("received_payouts").select("id").eq("user_id", userId).eq("firm_name", payout.firm_name).eq("amount_cents", payout.amount_cents).gte("received_on", shiftDay(payout.received_on, -PAYOUT_WINDOW_DAYS)).lte("received_on", shiftDay(payout.received_on, PAYOUT_WINDOW_DAYS)).limit(1);
    if (dupe?.length) log.status = "duplicate";
    else {
      const { data: row, error } = await admin.from("received_payouts").insert(payout).select("id").single();
      if (error) throw new Error(`Could not save the payout: ${error.message}`);
      log.status = "added";
      log.received_payout_id = (row as { id: string }).id;
    }
  }
  return log;
}

async function saveLog(admin: Admin, claimId: string, log: Log) {
  let { error } = await admin.from("inbound_emails").update(log).eq("id", claimId);
  // Databases without the longer-note migration reject a long Gmail link; keep a short note instead.
  if (error?.code === "23514" && log.note && log.note.length > 200) {
    ({ error } = await admin.from("inbound_emails").update({ ...log, note: "Gmail forwarding confirmation link (too long to show; run the latest database update)" }).eq("id", claimId));
  }
  if (error) throw new Error(`Could not record the email: ${error.message}`);
}

const CHUNK = 200;

/**
 * Records every email attached to one forwarded email (Gmail's "Forward as attachment"
 * on many selected receipts) in a handful of queries, however many there are. Each gets
 * its own log row (`<email id>:<n>`); ones logged by an earlier, interrupted run are
 * skipped, and receipts already recorded are marked as such, so running it again never
 * adds anything twice. Returns counts by status.
 */
async function recordAttachedEmails(admin: Admin, userId: string, accounts: Account[], emailId: string, attached: RawMessage[], receivedAt: string) {
  const counts: Record<Status, number> = { added: 0, needs_review: 0, duplicate: 0, ignored: 0 };
  const idOf = (i: number) => `${emailId}:${i}`.slice(0, 100);

  const { data: done, error: doneError } = await admin.from("inbound_emails").select("provider_email_id").eq("user_id", userId).like("provider_email_id", `${emailId}:%`);
  if (doneError) throw new Error(`Could not check earlier progress: ${doneError.message}`);
  const already = new Set(((done ?? []) as { provider_email_id: string }[]).map((r) => r.provider_email_id));

  const items = attached
    .map((msg, i) => {
      const at = msg.date && msg.date <= receivedAt.slice(0, 10) ? `${msg.date}T12:00:00Z` : receivedAt;
      const read = readEmail(userId, accounts, msg, at, msg.date);
      // A Gmail confirmation can't arrive as an attachment; treat it as not a receipt.
      if (read.log.kind === "gmail_confirmation") Object.assign(read.log, { kind: "unknown", status: "ignored", note: "Not a fee or payout" });
      return { ...read, providerId: idOf(i), messageId: msg.messageId };
    })
    .filter((it) => !already.has(it.providerId));

  // What's already recorded in the date range these emails cover.
  const dates = items.flatMap((it) => (it.fee ? [it.fee.incurred_on] : it.payout ? [it.payout.received_on] : [])).sort();
  // How many of each receipt are already recorded: two real purchases on the same day
  // for the same amount are two receipts, but the same email sent again is one.
  const known = new Map<string, number>();
  const bump = (k: string) => known.set(k, (known.get(k) ?? 0) + 1);
  if (dates.length) {
    const [from, to] = [dates[0]!, dates[dates.length - 1]!];
    const firmOf = new Map(accounts.map((a) => [a.id, a.firm_name]));
    const [exp, pay] = await Promise.all([
      admin.from("expenses").select("account_id, firm_name, category, amount_cents, incurred_on, description").eq("user_id", userId).gte("incurred_on", from).lte("incurred_on", to),
      admin.from("received_payouts").select("firm_name, amount_cents, received_on").eq("user_id", userId).gte("received_on", shiftDay(from, -PAYOUT_WINDOW_DAYS)).lte("received_on", shiftDay(to, PAYOUT_WINDOW_DAYS)),
    ]);
    if (exp.error || pay.error) throw new Error(`Could not check existing records: ${(exp.error ?? pay.error)!.message}`);
    for (const e of (exp.data ?? []) as { account_id: string | null; firm_name: string | null; category: string; amount_cents: number; incurred_on: string; description: string | null }[]) {
      const firm = (e.account_id ? firmOf.get(e.account_id) : null) ?? e.firm_name ?? vendorOfDescription(e.description);
      if (firm) bump(feeKey(firm, e.category, Number(e.amount_cents), e.incurred_on));
    }
    for (const p of (pay.data ?? []) as { firm_name: string; amount_cents: number; received_on: string }[]) bump(payoutKey(p.firm_name, Number(p.amount_cents), p.received_on));
  }

  const fees: { row: FeeRow; log: Log }[] = [];
  const payouts: { row: PayoutRow; log: Log }[] = [];
  const seenMessages = new Set<string>();
  for (const it of items) {
    if (!it.key) continue;
    // The same email twice in one bundle counts once.
    if (it.messageId && seenMessages.has(it.messageId)) {
      it.log.status = "duplicate";
      continue;
    }
    if (it.messageId) seenMessages.add(it.messageId);
    if (it.payout) {
      // Not counted: any near match is the same payout, however many emails announced it.
      if (nearPayoutKeys(it.payout.firm_name, it.payout.amount_cents, it.payout.received_on).some((k) => (known.get(k) ?? 0) > 0)) {
        it.log.status = "duplicate";
        continue;
      }
      bump(it.key);
      payouts.push({ row: it.payout, log: it.log });
      continue;
    }
    const left = known.get(it.key) ?? 0;
    if (left > 0) {
      known.set(it.key, left - 1);
      it.log.status = "duplicate";
      continue;
    }
    if (it.fee) fees.push({ row: it.fee, log: it.log });
  }

  for (let i = 0; i < fees.length; i += CHUNK) {
    const batch = fees.slice(i, i + CHUNK);
    const { data, error } = await admin.from("expenses").insert(batch.map((b) => b.row)).select("id");
    if (error) throw new Error(`Could not save the fees: ${error.message}`);
    batch.forEach((b, k) => Object.assign(b.log, { status: "added", expense_id: (data as { id: string }[] | null)?.[k]?.id ?? null }));
  }
  for (let i = 0; i < payouts.length; i += CHUNK) {
    const batch = payouts.slice(i, i + CHUNK);
    const { data, error } = await admin.from("received_payouts").insert(batch.map((b) => b.row)).select("id");
    if (error) throw new Error(`Could not save the payouts: ${error.message}`);
    batch.forEach((b, k) => Object.assign(b.log, { status: "added", received_payout_id: (data as { id: string }[] | null)?.[k]?.id ?? null }));
  }

  const logs = items.map((it) => ({ ...it.log, user_id: userId, provider_email_id: it.providerId, note: it.log.note?.slice(0, 200) ?? null }));
  for (let i = 0; i < logs.length; i += CHUNK) {
    const { error } = await admin.from("inbound_emails").upsert(logs.slice(i, i + CHUNK), { onConflict: "user_id,provider_email_id", ignoreDuplicates: true });
    if (error) throw new Error(`Could not record the attached emails: ${error.message}`);
  }
  // Totals across this run and any earlier, interrupted one.
  const { data: all } = await admin.from("inbound_emails").select("status").eq("user_id", userId).like("provider_email_id", `${emailId}:%`);
  for (const r of (all ?? []) as { status: Status }[]) counts[r.status]++;
  return counts;
}

/** A claim still "Processing" after this long was interrupted (e.g. a timeout) and may be retried. */
const STALE_CLAIM_MS = 3 * 60_000;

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
  if (claimError?.code === "23505") {
    // Already handled, unless an earlier run was cut off while still "Processing".
    const { data: prev } = await admin.from("inbound_emails").select("id, note, created_at").eq("user_id", userId).eq("provider_email_id", emailId).maybeSingle();
    const p = prev as { id: string; note: string | null; created_at: string } | null;
    if (!p || p.note !== "Processing" || Date.now() - Date.parse(p.created_at) < STALE_CLAIM_MS) return "ignored: already processed";
    await admin.from("inbound_emails").delete().eq("id", p.id);
    return processReceivedEmail(admin, event, cfg);
  }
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
      let counts: Record<Status, number>;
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
