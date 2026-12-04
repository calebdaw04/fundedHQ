import { describe, expect, it } from "vitest";
import { attachedEmails, headerDate, isResendDownloadUrl, parseRawEmail, splitMbox } from "@/lib/inbound/mime";
import { existingKeys, previewReceipts, receiptKey } from "@/lib/inbound/import-receipts";
import { receiptImportSchema } from "@/lib/validation/receipts";

const eml = (from: string, subject: string, date: string, body: string, extra = "") =>
  [`From: ${from}`, `To: me@gmail.com`, `Subject: ${subject}`, `Date: ${date}`, `Message-ID: <${subject.replace(/\W/g, "")}@mail.test>`, extra, `MIME-Version: 1.0`, `Content-Type: text/plain; charset=utf-8`, ``, body].filter((l, i) => l !== "" || i > 5).join("\r\n");

const receipt = eml("Topstep <billing@topstep.com>", "Your Topstep receipt", "Mon, 3 Mar 2025 21:14:00 -0500", "Trading Combine 50K\nTotal $49.00");
const payout = eml("Rise <notifications@riseworks.io>", "Your payout has been sent", "Tue, 15 Apr 2025 10:00:00 +0000", "Take Profit Trader sent you a payment.\nPayout amount: $1,250.00");
const newsletter = eml("Take Profit Trader <news@takeprofittrader.com>", "Position Sizing 101", "Wed, 2 Apr 2025 10:00:00 +0000", "Size your trades well. Unsubscribe", "List-Unsubscribe: <mailto:u@takeprofittrader.com>");
const personal = eml("Mum <mum@example.com>", "Dinner Sunday?", "Thu, 3 Apr 2025 10:00:00 +0000", "Are you coming?");

describe("reading raw emails", () => {
  it("keeps the sender's calendar date instead of shifting to UTC", () => {
    expect(headerDate("Mon, 3 Mar 2025 21:14:00 -0500")).toBe("2025-03-03");
    expect(headerDate("3 March 2025 09:00 +0100")).toBe("2025-03-03");
    expect(headerDate(null, "2025-03-04T02:14:00.000Z")).toBe("2025-03-04");
    expect(headerDate("garbage")).toBeNull();
  });

  it("parses an .eml into the reader's fields", async () => {
    const m = await parseRawEmail(newsletter);
    expect(m).toMatchObject({ from: "news@takeprofittrader.com", subject: "Position Sizing 101", date: "2025-04-02", listUnsubscribe: true });
  });

  it("splits Google Takeout's mbox into emails and unescapes >From lines", () => {
    const mbox = `From 1@xxx Mon Mar 03 21:14:00 +0000 2025\n${receipt}\n>From the desk: thanks\n\nFrom 2@xxx Tue Apr 15 10:00:00 +0000 2025\n${payout}\n`;
    const parts = splitMbox(mbox);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("From the desk: thanks");
    expect(parts[1]).toContain("Your payout has been sent");
  });

  it("finds emails forwarded as attachments", async () => {
    const boundary = "b1";
    const outer = [
      "From: me@gmail.com",
      "To: abc@x.resend.app",
      "Subject: Past receipts",
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain",
      "",
      "Here you go",
      `--${boundary}`,
      'Content-Type: message/rfc822; name="receipt.eml"',
      'Content-Disposition: attachment; filename="receipt.eml"',
      "",
      receipt,
      `--${boundary}`,
      'Content-Type: message/rfc822; name="payout.eml"',
      'Content-Disposition: attachment; filename="payout.eml"',
      "",
      payout,
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const found = await attachedEmails(outer);
    expect(found.map((m) => m.subject)).toEqual(["Your Topstep receipt", "Your payout has been sent"]);
    expect(found[0]).toMatchObject({ from: "billing@topstep.com", date: "2025-03-03" });
  });

  it("only fetches raw emails from Resend's hosts", () => {
    expect(isResendDownloadUrl("https://inbound.resend.com/receiving/raw/abc?Signature=x")).toBe(true);
    expect(isResendDownloadUrl("https://d1234.cloudfront.net/raw/abc")).toBe(true);
    expect(isResendDownloadUrl("http://inbound.resend.com/raw")).toBe(false);
    expect(isResendDownloadUrl("https://evil.example.com/resend.com")).toBe(false);
  });
});

describe("previewing past receipts", () => {
  it("sorts emails into add, already recorded, skipped and other", async () => {
    const msgs = await Promise.all([receipt, payout, newsletter, personal, receipt].map(parseRawEmail));
    const known = existingKeys([], [{ id: "p1", date: "2025-04-15", firm: "Take Profit Trader", amount: 125_000, source: "email", note: "" }], () => undefined);
    const { rows, otherEmails } = previewReceipts(msgs, known, "2026-12-04");
    expect(otherEmails).toBe(1);
    const by = (s: string) => rows.filter((r) => r.status === s);
    expect(by("add")).toHaveLength(1);
    expect(by("add")[0]!.item).toEqual({ kind: "fee", firm: "Topstep", category: "evaluation_fee", amount: 4_900, date: "2025-03-03", subject: "Your Topstep receipt" });
    // The payout was already recorded; the second copy of the receipt counts once.
    expect(by("duplicate")).toHaveLength(2);
    expect(by("skipped")).toHaveLength(1);
  });

  it("adds two real purchases on the same day, but not the same email twice", async () => {
    const second = receipt.replace("Message-ID: <YourTopstepreceipt@mail.test>", "Message-ID: <another@mail.test>");
    const msgs = await Promise.all([receipt, second, receipt].map(parseRawEmail));
    const { rows } = previewReceipts(msgs, new Map(), "2026-12-04");
    expect(rows.filter((r) => r.status === "add")).toHaveLength(2);
    expect(rows.filter((r) => r.status === "duplicate")).toHaveLength(1);
    // One of the two is already recorded: only the other is added.
    const known = new Map([["fee|Topstep|evaluation_fee|4900|2025-03-03", 1]]);
    expect(previewReceipts(msgs, known, "2026-12-04").rows.filter((r) => r.status === "add")).toHaveLength(1);
  });

  it("doesn't add emails dated in the future", async () => {
    const m = await parseRawEmail(receipt);
    expect(previewReceipts([m], new Map(), "2025-01-01").rows[0]).toMatchObject({ status: "review" });
  });

  it("matches what the server checks", () => {
    const item = { kind: "fee" as const, firm: "Topstep", category: "evaluation_fee" as const, amount: 4_900, date: "2025-03-03", subject: "Receipt" };
    expect(receiptKey(item)).toBe("fee|Topstep|evaluation_fee|4900|2025-03-03");
    expect(receiptImportSchema.safeParse([item]).success).toBe(true);
    expect(receiptImportSchema.safeParse([{ ...item, firm: "Made Up Firm" }]).success).toBe(false);
    expect(receiptImportSchema.safeParse([{ ...item, kind: "payout" }]).success).toBe(false);
    expect(receiptImportSchema.safeParse([{ ...item, amount: -5 }]).success).toBe(false);
    expect(receiptImportSchema.safeParse([]).success).toBe(false);
    // A trading tool's receipt must say it's a tool, and can't be a payout.
    const tool = { kind: "fee" as const, firm: "TradingView", vendor: true, category: "platform_subscription" as const, amount: 1_495, date: "2025-03-03", subject: "Receipt" };
    expect(receiptImportSchema.safeParse([tool]).success).toBe(true);
    expect(receiptImportSchema.safeParse([{ ...tool, vendor: undefined }]).success).toBe(false);
    expect(receiptImportSchema.safeParse([{ ...item, vendor: true }]).success).toBe(false);
  });
});
