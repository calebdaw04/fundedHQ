import PostalMime, { type Email } from "postal-mime";
import type { InboundEmail } from "./parse";

/**
 * Turning raw emails (.eml files, Gmail's mbox export, or emails forwarded as
 * attachments) into the plain fields the reader needs. Works in the browser and
 * on the server; nothing here stores or logs an email.
 */

export interface RawMessage extends InboundEmail {
  /** The date the original email was sent, as written in its Date header (YYYY-MM-DD). */
  date: string | null;
  /** The email's Message-ID, to tell two identical purchases apart from one email sent twice. */
  messageId: string | null;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/**
 * The calendar date in a Date header ("Mon, 3 Mar 2025 21:14:00 -0500" → 2025-03-03),
 * as the sender wrote it rather than shifted to UTC. Falls back to the parsed date.
 */
export function headerDate(raw: string | undefined | null, parsedIso?: string | null): string | null {
  const m = raw ? /(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/.exec(raw) : null;
  if (m && MONTHS[m[2]!.toLowerCase()]) {
    const iso = `${m[3]}-${MONTHS[m[2]!.toLowerCase()]}-${m[1]!.padStart(2, "0")}`;
    if (iso >= "2015-01-01") return iso;
  }
  if (parsedIso && /^\d{4}-\d{2}-\d{2}/.test(parsedIso) && parsedIso.slice(0, 10) >= "2015-01-01") return parsedIso.slice(0, 10);
  return null;
}

/** The fields the reader uses, from a parsed email. */
export function fromParsed(email: Email): RawMessage {
  const from = email.from && "address" in email.from && email.from.address ? email.from.address : "";
  const header = (key: string) => email.headers.find((h) => h.key === key)?.value;
  return {
    from,
    subject: (email.subject ?? "").slice(0, 300),
    text: (email.text ?? "").slice(0, 100_000),
    html: (email.html ?? "").slice(0, 300_000),
    listUnsubscribe: Boolean(header("list-unsubscribe")),
    date: headerDate(header("date"), email.date),
    messageId: email.messageId?.trim().slice(0, 300) || null,
  };
}

export async function parseRawEmail(raw: string | ArrayBuffer | Uint8Array): Promise<RawMessage> {
  return fromParsed(await PostalMime.parse(raw));
}

const isAttachedEmail = (a: { mimeType: string; filename: string | null }) => /^message\/rfc822$/i.test(a.mimeType) || /\.eml$/i.test(a.filename ?? "");

/**
 * The emails attached to one email, e.g. after Gmail's "Forward as attachment"
 * on many selected emails. Empty when there are none. At most `limit` are read.
 */
export async function attachedEmails(raw: string | ArrayBuffer | Uint8Array, limit = 500): Promise<RawMessage[]> {
  const outer = await PostalMime.parse(raw, { forceRfc822Attachments: true, attachmentEncoding: "arraybuffer" });
  const out: RawMessage[] = [];
  for (const a of outer.attachments.filter(isAttachedEmail).slice(0, limit)) {
    try {
      out.push(await parseRawEmail(a.content as ArrayBuffer | string));
    } catch {
      // One unreadable attachment shouldn't stop the rest.
    }
  }
  return out;
}

/**
 * Splits an mbox file (Google Takeout's Mail export) into its emails. A new email
 * starts at a "From " line at the top of the file or after a blank line.
 */
export function splitMbox(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const messages: string[] = [];
  let current: string[] | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith("From ") && (i === 0 || lines[i - 1] === "")) {
      if (current) messages.push(current.join("\n"));
      current = [];
      continue;
    }
    // mbox escapes body lines that start with "From " as ">From ".
    if (current) current.push(/^>+From /.test(line) ? line.slice(1) : line);
  }
  if (current) messages.push(current.join("\n"));
  return messages.filter((m) => m.trim().length > 0);
}

/** Only Resend's own download hosts are fetched. */
export function isResendDownloadUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "resend.com" || u.hostname.endsWith(".resend.com") || u.hostname.endsWith(".resend.app") || u.hostname.endsWith(".cloudfront.net"));
  } catch {
    return false;
  }
}
