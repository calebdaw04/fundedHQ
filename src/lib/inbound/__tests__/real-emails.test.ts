import { describe, expect, it } from "vitest";
import { parseFirmEmail, pickAmount } from "@/lib/inbound/parse";
import { nearPayoutKeys, previewReceipts, shiftDay } from "@/lib/inbound/import-receipts";

const email = (from: string, subject: string, text: string) => ({ from, subject, text, html: "" });
const TOPSTEP = "Topstep <account@info.topstep.com>";

describe("emails as the firms actually word them", () => {
  it("reads the charge on a Topstep order, not the monthly price quoted under it", () => {
    const text = "Hi Caleb,\nCongratulations on starting your new Trading Combine®!\nBilling information\nYou have successfully been charged $89.25.\nYour recurring payment of $85.00 + tax will be charged monthly starting on November 18, 2026 at 11:59 PM until you earn an Express Funded Account.";
    expect(parseFirmEmail(email(TOPSTEP, "Order confirmed. Your Trading Combine is ready", text))).toMatchObject({ kind: "fee", firm: "Topstep", category: "evaluation_fee", amount: 8_925, confident: true });
  });

  it("counts Topstep's monthly payment as a fee, not a payout", () => {
    const text = "Hi Caleb,\nYour monthly Topstep payment of $89.25 was successfully processed. Your next payment is scheduled for September 24, 2026.";
    expect(parseFirmEmail(email(TOPSTEP, "Your monthly payment has been processed", text))).toMatchObject({ kind: "fee", category: "monthly_account_fee", amount: 8_925, confident: true });
  });

  it("does not turn a 'you are funded' announcement into an activation fee", () => {
    const text = "Congratulations Caleb! You’re officially a Topstep Funded Trader®.\nAccount Size: $50K Buying Power DLL - No Fee\nStandard path\nPut up 5 non-consecutive winning days of $150+\nRequest up to 50% of your balance, up to $4,000";
    expect(parseFirmEmail(email(TOPSTEP, "[Activation Required] Funded Status: UNLOCKED", text))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email(TOPSTEP, "Your Express Funded Account is Activated", "Your account balance starts at $0."))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email("no-reply@lucidtrading.com", "Funded Account Activation Complete", "You passed your Lucid Evaluation. Your funded account has officially been activated."))).toMatchObject({ skipped: true });
  });

  it("counts a Topstep payout once: the approved email, not the 'being processed' one", () => {
    expect(parseFirmEmail(email(TOPSTEP, "Your payout is being processed 💰", "Your payout of $2,000.00 is being processed."))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email(TOPSTEP, "Your payout has been approved 🎉 Instant payout incoming!", "Your payout of $1,800.00 has been approved."))).toMatchObject({ kind: "payout", amount: 180_000, confident: true });
    expect(parseFirmEmail(email(TOPSTEP, "Your payout has been processed! 🎉", "Congratulations on your payout!\nWise: 1-3 business days.\nACH: 1-3 business days"))).toMatchObject({ skipped: true });
  });

  it("reads TradingView's total whether the receipt is laid out in a line or in cells", () => {
    const inline = "Thanks for your purchase\nReceipt: pay_z7sx56aby4bijoj5ghrudagpva\nUsername: calebdaw04\nAmount paid Date paid Payment method\n$10.59 2026-11-25 Apple Pay\nSummary\nStocks, Indices $9.95\nSubtotal $9.95\nTax $0.64\nTotal $10.59\nNext payment\nUS Stock Markets bundle: $9.95 + $0.64 tax on Dec 25, 2026";
    const cells = "Amount paid\n\nDate paid\n\nPayment method\n\n$7.45\n\n2026-11-25\n\nBank card\n\nSubtotal\n\n$7.00\n\nTax\n\n$0.45\n\nTotal\n\n$7.45\n\nNext payment\n\nCME Group (E-mini included): $7.00 + $0.45 tax on Dec 25, 2026";
    expect(pickAmount(inline, "fee")).toBe(1_059);
    expect(pickAmount(cells, "fee")).toBe(745);
    expect(parseFirmEmail(email("TradingView <noreply@tradingview.com>", "Your receipt", cells))).toMatchObject({ kind: "fee", vendor: "TradingView", amount: 745, confident: true });
  });

  it("asks for the price when a firm's order email has none", () => {
    const fundednext = "Challenge Purchase Successful\nDear Caleb Dawit,\nWe have successfully received your payment, and your Challenge Account has been created.\nChallenge Type: Futures Flex Challenge\nAccount Size: 50K";
    expect(parseFirmEmail(email("FundedNext Futures <no-reply@fundednext.com>", "Payment Successful! Welcome to Your New FundedNext Futures Challenge! - FNFTCHCALEBDAWIT36987", fundednext))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: null, confident: false, reason: "This email doesn’t show a price" });
    expect(parseFirmEmail(email("FundedNext Futures <no-reply@fundednext.com>", "Reset Payment Successful - Challenge Reset Request Approved for FNFTCHCALEBDAWIT77914", "We have successfully received your reset payment for FNFTCHCALEBDAWIT77914."))).toMatchObject({ category: "reset_fee", amount: null, reason: "This email doesn’t show a price" });
    expect(parseFirmEmail(email("Lucid Trading <support@lucidtrading.com>", "Lucid Trading - Order Processing", "We are processing your trading account!\nOrder number: 8338936\nOrder date: August 12, 2026"))).toMatchObject({ kind: "fee", firm: "Lucid Trading", amount: null, reason: "This email doesn’t show a price" });
  });

  it("skips account notices that only sound like purchases", () => {
    expect(parseFirmEmail(email("FundedNext Futures <no-reply@fundednext.com>", "Challenge Round 1 complete! Let’s do it again.", "Round 1 is done."))).toMatchObject({ skipped: true });
    expect(parseFirmEmail(email("no-reply@lucidtrading.com", "Trading Account Active", "Your account is active."))).toMatchObject({ skipped: true });
  });
});

describe("one payout, several notification emails", () => {
  const rise = (subject: string, date: string, id: string) => ({
    from: "Rise <notifications@riseworks.io>",
    subject,
    text: "TopstepTrader LLC\nAmount: 1,798.87 USD\nTopstep",
    html: "",
    date,
    messageId: id,
  });

  it("skips the emails that say a payment is coming or paused, not arrived", () => {
    const p = (subject: string) => parseFirmEmail(email("Rise <notifications@riseworks.io>", subject, "TopstepTrader LLC\nAmount: 1,798.87 USD"));
    expect(p("TopstepTrader LLC wants to send you money")).toMatchObject({ skipped: true });
    expect(p("Get ready to receive money")).toMatchObject({ skipped: true });
    expect(p("Incoming payment paused")).toMatchObject({ skipped: true });
    expect(p("TopstepTrader LLC just paid you")).toMatchObject({ kind: "payout", firm: "Topstep", amount: 179_887 });
  });

  it("counts 'just paid you' and 'You got paid by' once, even a day apart", () => {
    const msgs = [rise("TopstepTrader LLC just paid you", "2025-12-19", "<a>"), rise("You got paid by TopstepTrader LLC", "2025-12-19", "<b>"), rise("TopstepTrader LLC just paid you", "2025-12-20", "<c>")];
    const { rows } = previewReceipts(msgs, new Map(), "2026-12-04");
    expect(rows.filter((r) => r.status === "add")).toHaveLength(1);
    expect(rows.filter((r) => r.status === "duplicate")).toHaveLength(2);
  });

  it("still counts equal payouts that are far apart, and skips one already recorded nearby", () => {
    const apart = [rise("TopstepTrader LLC just paid you", "2025-12-10", "<a>"), rise("TopstepTrader LLC just paid you", "2025-12-24", "<b>")];
    expect(previewReceipts(apart, new Map(), "2026-12-04").rows.filter((r) => r.status === "add")).toHaveLength(2);
    const known = new Map(nearPayoutKeys("Topstep", 179_887, "2025-12-11").slice(2, 3).map((k) => [k, 1] as const));
    expect(previewReceipts([apart[0]!], known, "2026-12-04").rows[0]).toMatchObject({ status: "duplicate" });
    expect(shiftDay("2025-12-31", 2)).toBe("2026-01-02");
  });

  it("reads Topstep's other purchase layouts: credentials email, older no-dollar-sign charge, no price at all, Stripe receipt", () => {
    const unsub = "\nNot a Topstep trader? Unsubscribe";
    const cred = "Hi Caleb,\nAccount Name: 50KTC-V2-DLL-262166-68495480\nBilling information\nYou have successfully been charged $89.25. Your recurring payment of $85.00 + tax will be charged monthly starting on July 1, 2026." + unsub;
    expect(parseFirmEmail(email(TOPSTEP, "Trading Combine Account Credentials", cred))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: 8_925, confident: true });
    const old = "Hi Caleb,\nBILLING INFORMATION\nYou have successfully been charged 93.45. Your recurring payment of 89.00 + tax will be charged monthly starting on February 14, 2026." + unsub;
    expect(parseFirmEmail(email(TOPSTEP, "Trading Combine Started!", old))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: 9_345, confident: true });
    const bare = "Hi Caleb,\nYour Topstep Trading Combine account credentials are here.\nAccount Name: 50KTC-V2-262166-43710239" + unsub;
    expect(parseFirmEmail(email(TOPSTEP, "Trading Combine Started!", bare))).toMatchObject({ kind: "fee", category: "evaluation_fee", amount: null, confident: false, skipped: false });
    const receipt = "Receipt from Topstep, LLC\nReceipt #1923-6686\nAMOUNT PAID\n$156.45\nDATE PAID\nAug 26, 2025\nSUMMARY\nXFA Activation Fee × 1   $156.45\nAmount paid   $156.45";
    expect(parseFirmEmail(email("Topstep, LLC <invoice+statements@stripe.com>", "Your Topstep, LLC receipt [#1923-6686]", receipt))).toMatchObject({ kind: "fee", firm: "Topstep", category: "activation_fee", amount: 15_645 });
  });
});
