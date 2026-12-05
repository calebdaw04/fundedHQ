import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { htmlToText, parseFirmEmail, pickAmount, tokenFromRecipients } from "@/lib/inbound/parse";
import { verifySvix } from "@/lib/inbound/svix";

const email = (from: string, subject: string, text: string, html = "") => ({ from, subject, text, html });

describe("reading forwarded firm emails", () => {
  it("records an evaluation receipt from the firm's own domain", () => {
    const p = parseFirmEmail(email("billing@topstep.com", "Your Topstep receipt", "Trading Combine 50K\nSubtotal $49.00\nTotal $49.00"));
    expect(p).toMatchObject({ kind: "fee", firm: "Topstep", category: "evaluation_fee", amount: 4_900, confident: true });
  });

  it("knows activation and reset fees", () => {
    expect(parseFirmEmail(email("no-reply@mail.apextraderfunding.com", "Order confirmation", "PA Activation Fee - 50K\nTotal: $85.00"))).toMatchObject({ category: "activation_fee", amount: 8_500, firm: "Apex Trader Funding" });
    expect(parseFirmEmail(email("support@tradeify.co", "Payment receipt", "Account reset\nAmount paid $129.00"))).toMatchObject({ category: "reset_fee", amount: 12_900 });
  });

  it("reads payouts, including ones sent by a payment service that names the firm", () => {
    const p = parseFirmEmail(email("notifications@riseworks.io", "Your payout has been sent", "Take Profit Trader sent you a payment.\nPayout amount: $1,250.00"));
    expect(p).toMatchObject({ kind: "payout", firm: "Take Profit Trader", amount: 125_000, confident: true });
  });

  it("finds the original sender in a manually forwarded email", () => {
    const text = "---------- Forwarded message ---------\nFrom: Bulenox <billing@bulenox.com>\nSubject: Receipt\n\nQualification account 50K\nTotal $175.00";
    expect(parseFirmEmail(email("me@gmail.com", "Fwd: Receipt", text))).toMatchObject({ firm: "Bulenox", amount: 17_500, category: "evaluation_fee", confident: true });
    const old = "---------- Forwarded message ---------\nFrom: Topstep <billing@topstep.com>\nDate: Mon, Mar 3, 2025 at 9:14 AM\nSubject: Receipt\n\nTrading Combine 50K\nTotal $49.00";
    expect(parseFirmEmail(email("me@gmail.com", "Fwd: Receipt", old))).toMatchObject({ firm: "Topstep", originalDate: "2025-03-03" });
    expect(parseFirmEmail(email("billing@topstep.com", "Receipt", "Combine\nTotal $49.00"))).toMatchObject({ originalDate: null });
  });

  it("asks for review instead of guessing", () => {
    expect(parseFirmEmail(email("billing@topstep.com", "Your receipt", "Item A $10.00\nItem B $20.00"))).toMatchObject({ confident: false, reason: "Couldn’t find a single amount" });
    expect(parseFirmEmail(email("me@gmail.com", "Receipt", "Thanks for your order. Total $99.00"))).toMatchObject({ confident: false, reason: "Couldn’t tell which firm this is from" });
    expect(parseFirmEmail(email("billing@topstep.com", "Refund issued", "Total $49.00"))).toMatchObject({ kind: "unknown", reason: "Looks like a refund" });
    expect(parseFirmEmail(email("billing@topstep.com", "Payment failed", "Total $49.00"))).toMatchObject({ kind: "unknown" });
    expect(parseFirmEmail(email("hello@topstep.com", "Market update", "Futures were up today."))).toMatchObject({ kind: "unknown", confident: false });
  });

  it("skips newsletters, promotions and notices instead of asking for review", () => {
    const tpt = (subject: string, text: string) => parseFirmEmail(email("news@takeprofittrader.com", subject, text));
    expect(tpt("Position Sizing 101", "How to size your trades. Unsubscribe")).toMatchObject({ skipped: true, kind: "unknown" });
    expect(tpt("Important: Prohibited Trading During News Event | Non-Farm Employment Change", "Trading is restricted around the release.")).toMatchObject({ skipped: true });
    expect(tpt("Black Friday: 60% off every evaluation", "Purchase a 50K Test for $99. Use code BF60.")).toMatchObject({ skipped: true });
    // A marketing email whose subject says nothing about a purchase isn't recorded from its body.
    expect(parseFirmEmail({ ...email("hello@topstep.com", "Ready to trade?", "Purchase a Trading Combine today for $49."), listUnsubscribe: true })).toMatchObject({ skipped: true });
    // Real receipts still count, even from a mailing-list sender.
    expect(parseFirmEmail({ ...email("billing@topstep.com", "Your Topstep receipt", "Trading Combine 50K\nTotal $49.00\nUnsubscribe"), listUnsubscribe: true })).toMatchObject({ kind: "fee", confident: true, skipped: false });
    // A reminder of an upcoming renewal isn't a charge.
    expect(parseFirmEmail(email("billing@topstep.com", "Your Trading Combine Subscription Renews Soon", "Your subscription renews on Dec 16 for $89.25. Need a reset? Visit your dashboard."))).toMatchObject({ skipped: true });
    // The subject decides what the fee was for, not small print in the body.
    expect(parseFirmEmail(email("billing@topstep.com", "Your Trading Combine receipt", "Trading Combine 50K\nTotal $89.25\nResets are available any time."))).toMatchObject({ category: "evaluation_fee", amount: 8_925 });
    // Notices that mention money (balances, limits) aren't receipts.
    expect(parseFirmEmail(email("billing@topstep.com", "Account notice", "Your balance is $49.00"))).toMatchObject({ skipped: true });
    for (const subject of ["Your Tradeify account has been breached", "Your Tradovate account is ready", "Trading Combine: Rule Violation Notice", "Your subscription has been canceled", "You could request a payout tonight", "Trading PPI? New Position Limits to Know", "$66 For A 25K Account"]) {
      expect(parseFirmEmail(email("hello@tradeify.co", subject, "Balance $50,000. Max loss $2,000. Payout $500."))).toMatchObject({ skipped: true });
    }
  });

  it("reads Topstep's payout approval emails", () => {
    const text = "Hi Caleb,\nCongratulations! Your payout of $979 has been approved, and it’s already been sent to your bank.\nProof of Payout\nMinimum payout is $125. Unsubscribe";
    expect(parseFirmEmail({ ...email("account@info.topstep.com", "Your payout has been approved 🎉 Instant payout incoming!", text), listUnsubscribe: true })).toMatchObject({ kind: "payout", firm: "Topstep", amount: 97_900, confident: true });
    expect(parseFirmEmail(email("billing@tradingview.com", "Your subscription is deactivated", "Plan $14.95"))).toMatchObject({ skipped: true });
  });

  it("reads payouts from payout services and skips their other emails", () => {
    expect(parseFirmEmail(email("noreply@wise.com", "TOPSTEP LLC sent you money", "TOPSTEP LLC sent you 1,250.00 USD.\nIt should arrive today."))).toMatchObject({ kind: "payout", firm: "Topstep", amount: 125_000, confident: true });
    expect(parseFirmEmail(email("no-reply@riseworks.io", "You received a payment", "Tradeify Holdings, Corp paid you $2,000.00 into your Rise account."))).toMatchObject({ kind: "payout", firm: "Tradeify", amount: 200_000 });
    expect(parseFirmEmail(email("no-reply@riseworks.io", "You've been invited to join Tradeify Holdings, Corp", "Accept the invite to get paid."))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email("no-reply@riseworks.io", "Your withdrawal is complete", "Tradeify payout $2,000.00 sent to your bank."))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email("noreply@wise.com", "You received money", "Alex sent you 50.00 USD."))).toMatchObject({ skipped: true });
    // Senders we don't list, worded the way payout services word it.
    expect(parseFirmEmail(email("hello@payments.example.io", "Payment Received: $861.75 from Tradeify Holdings, Corp", "You received $861.75 from Tradeify Holdings, Corp."))).toMatchObject({ kind: "payout", firm: "Tradeify", amount: 86_175, confident: true });
    expect(parseFirmEmail(email("team@payments.example.io", "TopstepTrader LLC just paid you", "TopstepTrader LLC paid you $1,000.00"))).toMatchObject({ kind: "payout", firm: "Topstep", amount: 100_000 });
    expect(parseFirmEmail(email("team@payments.example.io", "Your withdraw is pending", "Withdrawing $861.75 from Tradeify Holdings"))).toMatchObject({ skipped: true });
  });

  it("reads the price, not the account size, from a purchase email", () => {
    const text = "Welcome to your FundedNext Futures Challenge!\nAccount Size: $50,000\nProfit Target: $3,000\nMax Loss: $2,500\nPrice: $99.99\nReset any time.";
    expect(parseFirmEmail(email("noreply@fundednext.com", "Payment Successful! Welcome to Your New FundedNext Futures Challenge! - FNFTCH123", text))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: 9_999, confident: true });
  });

  it("reads trading tool receipts as costs with no prop firm", () => {
    expect(parseFirmEmail(email("billing@tradingview.com", "Your TradingView receipt", "Essential plan, monthly\nTotal $14.95"))).toMatchObject({ kind: "fee", firm: null, vendor: "TradingView", category: "platform_subscription", amount: 1_495, confident: true });
    expect(parseFirmEmail(email("news@tradingview.com", "New charting features are here", "Try them now"))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email("billing@tradingview.com", "Your subscription renews soon", "$14.95 on Dec 16"))).toMatchObject({ skipped: true });
  });

  it("treats an order for an account of a given size as an evaluation fee", () => {
    expect(parseFirmEmail(email("orders@tradeify.co", "Your Tradeify order is confirmed", "Select Flex 50K\nTotal $104.40"))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: 10_440, confident: true });
    expect(parseFirmEmail(email("orders@tradeify.co", "Your Tradeify order is confirmed", "Item: Select Flex\nSubtotal $116.00\nDiscount -$11.60\nTotal $104.40"))).toMatchObject({ category: "evaluation_fee", amount: 10_440, confident: true });
  });

  it("links a fee to an account whose identifier appears in the email", () => {
    const p = parseFirmEmail(email("billing@apextraderfunding.com", "Receipt", "Activation for APX-50K-PA-0412\nTotal $85.00"), ["APX-50K-PA-0412", "OTHER"]);
    expect(p).toMatchObject({ accountIdentifier: "APX-50K-PA-0412" });
  });

  it("reads HTML-only emails", () => {
    const html = "<html><head><style>p{}</style></head><body><p>Evaluation 100K</p><table><tr><td>Total</td><td>&#36;99.00</td></tr></table></body></html>";
    expect(htmlToText(html)).toContain("$99.00");
    expect(parseFirmEmail(email("billing@myfundedfutures.com", "Receipt", "", html))).toMatchObject({ amount: 9_900, firm: "My Funded Futures" });
  });

  it("spots Gmail's forwarding confirmation and its code", () => {
    const p = parseFirmEmail(email("forwarding-noreply@google.com", "(#123456789) Gmail Forwarding Confirmation - Receive Mail from me@gmail.com", "Confirmation code: 123456789"));
    expect(p).toMatchObject({ kind: "gmail_confirmation", code: "123456789" });
    // Newer subjects leave the code out; it's only in the body (sometimes only the HTML).
    const html = "<p>Confirmation code: <b>987654321</b></p><p><a href='https://mail-settings.google.com/mail/vf-%5B123%5D'>link</a></p>";
    expect(parseFirmEmail(email("forwarding-noreply@google.com", "(Gmail Forwarding Confirmation - Receive Mail from me@gmail.com", "", html))).toMatchObject({ code: "987654321" });
    expect(parseFirmEmail(email("forwarding-noreply@google.com", "Gmail Forwarding Confirmation", "Your code is 555123456 to confirm."))).toMatchObject({ code: "555123456" });
    // Gmail now often sends only a link.
    const linkOnly = "To allow me@gmail.com to automatically forward mail to your address,\nplease click the link below to confirm the request:\n\nhttps://mail-settings.google.com/mail/vf-%5BANGjdJ_Ax-Fq%5D-iV3Fpz4u3tNjAEYI3F9BQ9AfGBY\n\nIf you click the link and it appears to be broken";
    expect(parseFirmEmail(email("forwarding-noreply@google.com", "(Gmail Forwarding Confirmation - Receive Mail from me@gmail.com", linkOnly))).toMatchObject({
      code: null,
      link: "https://mail-settings.google.com/mail/vf-%5BANGjdJ_Ax-Fq%5D-iV3Fpz4u3tNjAEYI3F9BQ9AfGBY",
    });
  });

  it("prefers the total line and handles thousands", () => {
    expect(pickAmount("Subtotal $1,000.00\nDiscount -$100.00\nTotal $900.00", "fee")).toBe(90_000);
    expect(pickAmount("Price USD 150", "fee")).toBe(15_000);
  });

  it("finds the forwarding token on our domain only", () => {
    const token = "a".repeat(24);
    expect(tokenFromRecipients([`FundedHQ <${token}@in.example.com>`], "in.example.com")).toBe(token);
    expect(tokenFromRecipients([`${token}@other.com`, "short@in.example.com"], "in.example.com")).toBeNull();
  });
});

describe("Svix webhook signatures", () => {
  const secret = `whsec_${Buffer.from("test-secret-key-123").toString("base64")}`;
  const sign = (id: string, ts: string, body: string) => createHmac("sha256", Buffer.from("test-secret-key-123")).update(`${id}.${ts}.${body}`).digest("base64");

  it("accepts a valid signature and rejects tampering, old requests and missing headers", () => {
    const body = '{"type":"email.received"}';
    const now = 1_800_000_000;
    const ts = String(now);
    const good = `v1,${sign("msg_1", ts, body)}`;
    expect(verifySvix(body, { id: "msg_1", timestamp: ts, signature: `v1,bad ${good}` }, secret, now)).toBe(true);
    expect(verifySvix(`${body} `, { id: "msg_1", timestamp: ts, signature: good }, secret, now)).toBe(false);
    expect(verifySvix(body, { id: "msg_1", timestamp: ts, signature: good }, secret, now + 301)).toBe(false);
    expect(verifySvix(body, { id: null, timestamp: ts, signature: good }, secret, now)).toBe(false);
    expect(verifySvix(body, { id: "msg_1", timestamp: ts, signature: good }, "not-a-secret", now)).toBe(false);
  });
});
