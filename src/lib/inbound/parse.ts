import type { Cents } from "@/lib/engine";
import type { ExpenseCategory } from "@/lib/demo/model";

/**
 * Reads a forwarded prop firm email (receipt, renewal, activation, payout) and works
 * out what it is. Pure and conservative: when the firm, the kind or the amount isn't
 * clear, it says "needs review" instead of guessing. Nothing here stores the email.
 */

/** Sender domains (and subdomains) of each firm, and names that identify it in the text. */
export const FIRM_EMAIL_IDENTITIES: { firm: string; domains: string[]; names: RegExp }[] = [
  { firm: "Apex Trader Funding", domains: ["apextraderfunding.com"], names: /\bapex trader funding\b|\bapex\b/i },
  { firm: "Topstep", domains: ["topstep.com", "topsteptrader.com"], names: /\btopstep(trader)?\b/i },
  { firm: "Tradeify", domains: ["tradeify.co"], names: /\btradeify\b/i },
  { firm: "My Funded Futures", domains: ["myfundedfutures.com"], names: /\bmy ?funded ?futures\b|\bmffu\b/i },
  { firm: "Take Profit Trader", domains: ["takeprofittrader.com"], names: /\btake ?profit ?trader\b/i },
  { firm: "Alpha Futures", domains: ["alpha-futures.com"], names: /\balpha[- ]futures\b/i },
  { firm: "FundedNext Futures", domains: ["fundednext.com"], names: /\bfunded ?next\b/i },
  { firm: "Lucid Trading", domains: ["lucidtrading.com"], names: /\blucid ?trading\b|\blucid (prop|futures|flex|pro)\b/i },
  { firm: "Alpha Funded", domains: ["alphafunded.com"], names: /\balpha ?funded\b/i },
  { firm: "Bulenox", domains: ["bulenox.com"], names: /\bbulenox\b/i },
  { firm: "DayTraders.com", domains: ["daytraders.com"], names: /\bdaytraders\.com\b/i },
  { firm: "Earn2Trade", domains: ["earn2trade.com"], names: /\bearn2trade\b/i },
  { firm: "Elite Trader Funding", domains: ["elitetraderfunding.com", "elitetraderfunding.app"], names: /\belite trader funding\b/i },
  { firm: "Funded Futures Family", domains: ["fundedfuturesfamily.com"], names: /\bfunded futures family\b/i },
  { firm: "Phidias Propfirm", domains: ["phidiaspropfirm.com"], names: /\bphidias\b/i },
  { firm: "Top One Futures", domains: ["toponefutures.com"], names: /\btop ?one ?futures\b/i },
  { firm: "TradeDay", domains: ["tradeday.com"], names: /\btradeday\b/i },
];

/**
 * Services prop firms pay traders through (Topstep: Wise, Aeropay, Deel; Tradeify: Rise,
 * Plane; FundedNext and others: Rise). Their emails name the firm in the text.
 */
export const PAYOUT_SERVICES: { name: string; domains: string[] }[] = [
  { name: "Rise", domains: ["riseworks.io", "rise.works"] },
  { name: "Wise", domains: ["wise.com"] },
  { name: "Aeropay", domains: ["aeropay.com"] },
  { name: "Deel", domains: ["deel.com", "letsdeel.com"] },
  { name: "Plane", domains: ["plane.com"] },
];

/**
 * Trading tools traders pay for. Their receipts are business costs that belong to no
 * prop firm; they're saved with the tool's name at the start of the description.
 */
export const TOOL_VENDORS: { name: string; domains: string[]; category: ExpenseCategory }[] = [
  { name: "TradingView", domains: ["tradingview.com"], category: "platform_subscription" },
  { name: "NinjaTrader", domains: ["ninjatrader.com"], category: "platform_subscription" },
  { name: "Tradovate", domains: ["tradovate.com"], category: "platform_subscription" },
  { name: "Rithmic", domains: ["rithmic.com"], category: "market_data" },
  { name: "TradeSyncer", domains: ["tradesyncer.com"], category: "trade_copier" },
];

/** The tool a saved expense came from ("TradingView: Your receipt" → "TradingView"). */
export function vendorOfDescription(description: string | null | undefined): string | null {
  return TOOL_VENDORS.find((v) => description?.startsWith(`${v.name}:`))?.name ?? null;
}

/** Short names traders and payout emails use for each firm, for the Gmail payout filter. */
export const FIRM_SEARCH_NAMES = ["Topstep", "TopstepTrader", "Tradeify", "FundedNext", "Lucid", "Apex", '"My Funded Futures"', '"Take Profit Trader"', '"Alpha Futures"', '"Alpha Funded"', "Bulenox", "DayTraders", "Earn2Trade", '"Elite Trader Funding"', '"Funded Futures Family"', "Phidias", '"Top One Futures"', "TradeDay"];

export interface InboundEmail {
  /** Bare sender address. For a manual forward this is the trader's own address. */
  from: string;
  subject: string;
  text: string;
  html: string;
  /** True when the email has a List-Unsubscribe header (mailing lists and newsletters do). */
  listUnsubscribe?: boolean;
}

export type ParsedEmail =
  | { kind: "gmail_confirmation"; code: string | null; link: string | null }
  | {
      kind: "fee" | "payout" | "unknown";
      firm: string | null;
      /** A trading tool (TradingView…) for a cost that belongs to no prop firm. */
      vendor: string | null;
      senderDomain: string | null;
      category: ExpenseCategory | null;
      amount: Cents | null;
      /** True when every part was clear enough to record without asking. */
      confident: boolean;
      /** A newsletter, promotion or notice: not a fee or payout, so it's skipped quietly. */
      skipped: boolean;
      /** Why it needs review, in plain words. */
      reason: string | null;
      /** An account identifier from the trader's list that appears in the email. */
      accountIdentifier: string | null;
      /** For a manually forwarded email, the date of the original (YYYY-MM-DD). */
      originalDate: string | null;
    };

/**
 * The original email's date from the header block Gmail and others add when
 * forwarding by hand ("Date: Mon, Mar 3, 2025 at 9:14 AM"). Null when absent or unreadable.
 */
export function forwardedDate(text: string): string | null {
  if (!/forwarded message|begin forwarded message|original message/i.test(text)) return null;
  const m = /^\s*>?\s*(?:date|sent):\s*(.+)$/im.exec(text);
  if (!m) return null;
  const raw = m[1]!.replace(/\s+at\s+/i, " ").replace(/\s*\(.*?\)\s*$/, "").trim();
  const t = Date.parse(raw);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  // Local calendar date as written, without shifting to UTC.
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return iso >= "2015-01-01" ? iso : null;
}

/** Plain text from an HTML body: drops styles/scripts and tags, decodes common entities. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#36;|&dollar;/gi, "$")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n");
}

const domainOf = (address: string) => address.trim().toLowerCase().split("@")[1]?.replace(/[>\s].*$/, "") ?? null;
const matchesDomain = (domain: string, firmDomain: string) => domain === firmDomain || domain.endsWith(`.${firmDomain}`);

function firmFromDomain(domain: string | null): string | null {
  if (!domain) return null;
  return FIRM_EMAIL_IDENTITIES.find((f) => f.domains.some((d) => matchesDomain(domain, d)))?.firm ?? null;
}

/** Sender addresses quoted in a manually forwarded email ("From: Topstep <billing@topstep.com>"). */
function quotedSenderDomains(text: string): string[] {
  return [...text.matchAll(/^\s*>?\s*from:\s.*?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gim)].map((m) => m[1]!.toLowerCase().split("@")[1]!);
}

function firmFromText(text: string): string | null {
  const hits = FIRM_EMAIL_IDENTITIES.filter((f) => f.names.test(text));
  // Prefer the most specific name (e.g. "Alpha Funded" over "Alpha Futures" when both match).
  return hits.length === 1 ? hits[0]!.firm : null;
}

const AMOUNT = /(?:US\$|USD\s?\$?|\$)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?(?!\d)/gi;

/** "1,250.00 USD", as Wise and Rise write amounts. */
const AMOUNT_SUFFIX = /(?<![$\d.,])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\s?(?:USD|USDC)\b/gi;

function amountsIn(line: string): Cents[] {
  const toCents = (m: RegExpMatchArray) => Number(m[1]!.replace(/,/g, "")) * 100 + Number(m[2] ?? 0);
  return [...[...line.matchAll(AMOUNT)].map(toCents), ...[...line.matchAll(AMOUNT_SUFFIX)].map(toCents)];
}

/**
 * The amount paid or received: the amount on a "total"/"amount" line when there is
 * one, otherwise the only amount in the email. Several different amounts and no
 * total line means we can't tell.
 */
const MONEY = String.raw`\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?`;
/** Wordings that name the amount actually charged, tried before anything else (and across line breaks). */
const FEE_PHRASES: RegExp[] = [
  // TradingView: "Amount paid  Date paid  Payment method  $10.59  2026-11-25  Apple Pay"
  new RegExp(String.raw`\bamount paid\b.{0,60}?\bpayment method\b\W{0,5}${MONEY}`, "i"),
  // Topstep: "You have successfully been charged $89.25." (the next line quotes the monthly price)
  new RegExp(String.raw`\b(?:been|was|were) (?:successfully )?charged(?: you)?\W{0,3}${MONEY}`, "i"),
  new RegExp(String.raw`\b(?:we(?:'|’)ve|we have) (?:successfully )?charged(?: you)?\W{0,3}${MONEY}`, "i"),
  // Topstep's older emails leave the dollar sign off: "You have successfully been charged 93.45."
  new RegExp(String.raw`\b(?:been|was|were) (?:successfully )?charged\W{0,3}(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)`, "i"),
  // Topstep: "Your monthly payment of $89.25 was successfully processed"
  new RegExp(String.raw`\bpayment of ${MONEY} (?:was|has been) (?:successfully )?(?:processed|received|charged|paid)`, "i"),
  new RegExp(String.raw`\bpayment (?:was )?(?:successfully )?(?:processed|received) for ${MONEY}`, "i"),
];
/** A billing sentence ("You have successfully been charged …"): a receipt even when the subject doesn't say so. */
const BILLED = /\b(?:been|was|were) (?:successfully )?charged\b/i;
/** Topstep subjects that announce a new Trading Combine purchase. */
const COMBINE_PURCHASE = /\b(?:trading )?combine (?:started|account credentials)\b|\border confirmed\b/i;
const TOTAL_PHRASE = new RegExp(String.raw`\btotal(?: (?:paid|charged|due|amount))?\W{0,6}${MONEY}`, "gi");

function phraseAmount(text: string): Cents | null {
  const flat = text.replace(/\s+/g, " ");
  const toCents = (m: RegExpMatchArray) => Number(m[1]!.replace(/,/g, "")) * 100 + Number(m[2] ?? 0);
  for (const re of FEE_PHRASES) {
    const m = re.exec(flat);
    if (m && toCents(m) > 0) return toCents(m);
  }
  // "Subtotal $9.95 · Tax $0.64 · Total $10.59": the last total is what was paid.
  const totals = [...flat.matchAll(TOTAL_PHRASE)].map(toCents).filter((c) => c > 0);
  return totals.length ? totals[totals.length - 1]! : null;
}

export function pickAmount(text: string, kind: "fee" | "payout"): Cents | null {
  if (kind === "fee") {
    const phrased = phraseAmount(text);
    if (phrased !== null) return phrased;
  }
  const lines = text.split(/\n/);
  const keys =
    kind === "fee"
      ? [/\b(grand )?total\b|amount (paid|charged)|total (paid|charged)|you paid|charged/i, /\b(amount|price|cost|paid)\b/i]
      : [/(payout|withdrawal|transfer|payment) amount|amount (sent|paid|received|approved)|net (amount|payout)|you('ll| will)? receive|sent you|paid you|you('ve| have)? received|payout of/i, /\bamount\b|\bpayout\b/i];
  for (const key of keys) {
    const found = lines.filter((l) => key.test(l)).flatMap(amountsIn).filter((c) => c > 0);
    // A total line usually has one amount; if several, the last is the total.
    if (found.length) return found[found.length - 1]!;
  }
  // Leave out account sizes, balances and limits ("$50,000 account", "Max loss $2,000").
  const SIZE = /account size|\bsize\b|balance|drawdown|profit target|loss limit|max(imum)? loss|buying power|capital|funding|allocation|\b\d{2,3}\s?k\b/i;
  const all = [...new Set(lines.filter((l) => !SIZE.test(l)).flatMap(amountsIn).filter((c) => c > 0 && (kind === "payout" || c < 1_000_000)))];
  return all.length === 1 ? all[0]! : null;
}

/** Order emails from some firms (FundedNext, Lucid) carry no price at all; the trader types it in. */
const NO_PRICE = "This email doesn’t show a price";
function noAmountReason(text: string): string {
  return amountsIn(text).length === 0 ? NO_PRICE : "Couldn’t find a single amount";
}
export const NO_PRICE_REASON = NO_PRICE;

const PAYOUT = /\b(payout|withdrawal|you('ve| have) been paid|payment (has been )?(sent|processed|approved|issued)|funds (are )?on (the|their) way|transfer (sent|initiated|completed))\b/i;
const FEE = /\b(receipt|invoice|order|purchase|payment (received|confirmation|successful)|thank you for your (order|purchase|payment)|subscription|renew(al|ed)?|charged?|activation|reset)\b/i;
/** Subjects that say this is a receipt or payout, even when they also sound like marketing. */
const RECEIPT_SUBJECT =
  /\b(paid you|payment received|receipt|invoice|order (confirmation|confirmed|#|number|no\.?)|your order|payment (received|confirmation|confirmed|successful)|purchase (confirmation|confirmed)|thank you for your (order|purchase|payment)|payout|withdrawal|you('ve| have) been paid|renew(al|ed)|charged?)\b/i;
/** Subjects of newsletters, promotions and notices. */
const PROMO_SUBJECT =
  /(\d+\s?% off|\b(sale|discount|promo(tion)?|coupon|deals?|black friday|cyber monday|giveaway|webinar|newsletter|101|tips?|guide|blog|podcast|livestream|live stream|announcement|announcing|introducing|new feature|news event|reminder|important:|heads up|don'?t miss|last chance|ends (today|tonight|soon)|join us|save \d+|limited time|exclusive offer|trading (rules?|update)|rule (change|update)|prohibited|maintenance|market (hours|holiday)|holiday (hours|schedule))\b)/i;
/** Reminders about a charge that hasn't happened yet ("Your subscription renews soon"). */
/** Account and rule notices: not money. */
const NOTICE_SUBJECT =
  /\b(breach(ed)?|violation|account (is |has been )?(ready|created|approved|activated|closed|failed|passed)|credentials|log ?in (details|info)|position limits?|trading hours|security (notice|key|alert)|phishing|password|verify your|kyc|cancel(l)?ed|deactivated|could request|eligible (for|to request)|request (a|your) payout|congratulations|you passed|funded status|activation (complete|required)|funded account (activation|is active|has been)|express funded account (is activated|has been)|trading account (ready|active)|account (is )?active|challenge round)\b|\$\d+ for (a|an)\b/i;
/** Subjects that confirm money actually moved. */
const CONFIRMED_SUBJECT = /\b(receipt|invoice|order (confirmation|confirmed|#)|payment (received|confirmation|confirmed|successful)|paid you|payout (confirmation|confirmed|sent|processed|approved|completed?|paid)|you('ve| have) been paid)\b/i;
/** A payment arriving in the trader's account, as payout services word it. */
const PAID_YOU = /\b(payment received|just paid you|paid you|sent you (money|a payment|\$)|you('ve| have)? (been paid|received (a payment|money|\$)))/i;
/** "Your payout is being processed" / "wants to send you money": the email that says it arrived follows, so counting both doubles it. */
const PENDING_PAYOUT = /\bpayouts? (is |has been |was )?(being processed|pending|requested|submitted|in review|received)\b|\bpayout request (received|submitted)\b|\b(wants to send you|get ready to receive|incoming payment (is )?(paused|pending|failed)|payment (is )?paused)\b/i;
/** A recurring charge worded like a payment ("Your monthly payment has been processed") is a fee, not a payout. */
const SUBSCRIPTION_PAYMENT = /\b(monthly|subscription|recurring|billing|membership|rebill)\b[^.]{0,40}\bpayment\b/i;
const UPCOMING_SUBJECT =
  /\b(renews? (soon|tomorrow|in \d+ days?|on)|will (renew|be charged|be billed|expire)|upcoming (renewal|charge|payment|billing|invoice)|(expires?|expiring) (soon|tomorrow|in)|about to (renew|expire)|renewal (notice|reminder)|payment (reminder|due))\b/i;
const UNSUBSCRIBE = /\bunsubscribe\b|manage (your )?(email )?preferences|email preferences|opt out/i;

const REFUND = /\b(refund(ed)?|chargeback|credit note)\b/i;
const FAILED = /\b(payment (failed|declined)|declined|unsuccessful|past due|was not processed)\b/i;

function feeCategory(text: string): ExpenseCategory | null {
  if (/\bactivation\b/i.test(text)) return "activation_fee";
  if (/\breset\b/i.test(text)) return "reset_fee";
  if (/\b(evaluation|eval|combine|challenge|qualification|assessment|test account|gauntlet|career path)\b/i.test(text)) return "evaluation_fee";
  if (/\b(renew(al|ed)?|recurring|monthly|subscription)\b/i.test(text)) return "monthly_account_fee";
  if (/\b(market )?data (fee|feed)\b|\bcme\b.*\bfee\b/i.test(text)) return "market_data";
  return null;
}

function gmailConfirmation(email: InboundEmail, text: string): ParsedEmail | null {
  if (domainOf(email.from) !== "google.com" || !/forwarding confirmation/i.test(email.subject)) return null;
  // Gmail has put the code in the subject ("(#123456789) Gmail Forwarding Confirmation")
  // and in the body ("Confirmation code: 123456789"); fall back to any 6–12 digit number
  // in the body that isn't part of a link.
  const bodyText = `${text}\n${htmlToText(email.html)}`;
  const code =
    /#\s?(\d{6,12})/.exec(email.subject)?.[1] ??
    /confirmation code\D{0,20}(\d{6,12})/i.exec(bodyText)?.[1] ??
    /(?<![\w/=.-])(\d{8,12})(?![\w/=.-])/.exec(bodyText.replace(/https?:\/\/\S+/g, " "))?.[1] ??
    null;
  const link = /(https:\/\/mail(?:-settings)?\.google\.com\/mail\/[^\s"'<>]+)/i.exec(`${text}\n${email.html}`)?.[1] ?? null;
  return { kind: "gmail_confirmation", code, link };
}

export function parseFirmEmail(email: InboundEmail, accountIdentifiers: readonly string[] = []): ParsedEmail {
  const text = (email.text && email.text.trim() ? email.text : htmlToText(email.html)).slice(0, 50_000);
  const confirmation = gmailConfirmation(email, text);
  if (confirmation) return confirmation;

  const senderDomain = domainOf(email.from);
  const all = `${email.subject}\n${text}`;
  const firm =
    firmFromDomain(senderDomain) ??
    quotedSenderDomains(text).map(firmFromDomain).find((f): f is string => f !== null) ??
    firmFromText(all);

  const base = { firm, vendor: null as string | null, senderDomain, category: null as ExpenseCategory | null, amount: null as Cents | null, accountIdentifier: null as string | null, originalDate: forwardedDate(text) };
  const lower = all.toLowerCase();
  base.accountIdentifier = accountIdentifiers.find((id) => id.length >= 4 && lower.includes(id.toLowerCase())) ?? null;

  if (REFUND.test(email.subject) || FAILED.test(email.subject)) {
    return { ...base, kind: "unknown", confident: false, skipped: false, reason: REFUND.test(email.subject) ? "Looks like a refund" : "Looks like a failed or declined payment" };
  }

  const skip = { ...base, kind: "unknown" as const, confident: false, skipped: true, reason: "Newsletter or notice, skipped" };
  const subjectIsReceipt = RECEIPT_SUBJECT.test(email.subject) || PAYOUT.test(email.subject);
  // Promotions and notices ("Position Sizing 101", "Important: news event rules") never count.
  if (!subjectIsReceipt && PROMO_SUBJECT.test(email.subject)) return skip;
  // Notices ("You could request a payout tonight", "Account breached") even when they say "payout",
  // unless the subject clearly confirms money moving.
  // ("Trading Combine Account Credentials" is a notice unless it carries the charge for the purchase.)
  if (NOTICE_SUBJECT.test(email.subject) && !CONFIRMED_SUBJECT.test(email.subject) && !(COMBINE_PURCHASE.test(email.subject) && BILLED.test(text))) return skip;
  if (PENDING_PAYOUT.test(email.subject) && !CONFIRMED_SUBJECT.test(email.subject)) return { ...skip, reason: "Payout still being processed, counted when it’s approved" };
  // A reminder that a charge is coming isn't the charge itself; the receipt comes later.
  if (UPCOMING_SUBJECT.test(email.subject)) return { ...skip, reason: "Reminder about an upcoming charge, skipped" };
  // Trading tools (TradingView…): their receipts are costs that belong to no prop firm.
  const tool = !firmFromDomain(senderDomain) ? [senderDomain, ...quotedSenderDomains(text)].map((d) => (d ? TOOL_VENDORS.find((v) => v.domains.some((vd) => matchesDomain(d, vd))) : undefined)).find(Boolean) : undefined;
  if (tool) {
    if (!(FEE.test(email.subject) || RECEIPT_SUBJECT.test(email.subject))) return { ...skip, firm: null, vendor: tool.name, reason: "Not a receipt, skipped" };
    const amount = pickAmount(text, "fee");
    const category: ExpenseCategory = /\b(market )?data\b/i.test(all) && tool.category !== "trade_copier" ? "market_data" : tool.category;
    return { ...base, firm: null, vendor: tool.name, kind: "fee", category, amount, confident: amount !== null, skipped: false, reason: amount === null ? noAmountReason(text) : null };
  }

  // Payout services (Rise, Wise, Deel…): a payment into the trader's account from a firm
  // the email names. Their other emails — invites, withdrawals to the bank, anything
  // not about a prop firm — are skipped so nothing is counted twice.
  const viaService =
    [senderDomain, ...quotedSenderDomains(text)].some((d) => !!d && PAYOUT_SERVICES.some((p) => p.domains.some((pd) => matchesDomain(d, pd)))) ||
    // Any other sender (a payout service we don't list) saying the trader was paid.
    (!firmFromDomain(senderDomain) && PAID_YOU.test(email.subject));
  if (viaService && !firmFromDomain(senderDomain)) {
    const named = firmFromText(all);
    if (!named) return { ...skip, reason: "Payout service email that doesn’t name a prop firm, skipped" };
    if (/\bwithdraw(al|n|ing|s)?\b|to your bank|cash(ed)? out/i.test(email.subject)) return { ...skip, firm: named, reason: "Withdrawal from your payout wallet, skipped (the payout was counted when it arrived)" };
    if (amountsIn(text).length === 0) return { ...skip, firm: named, reason: "No payment amount (an invite or notice), skipped" };
    const amount = pickAmount(text, "payout");
    if (amount === null) return { ...base, firm: named, kind: "payout", amount: null, category: null, confident: false, skipped: false, reason: "Couldn’t find a single amount" };
    return { ...base, firm: named, kind: "payout", amount, category: null, confident: true, skipped: false, reason: null };
  }
  const mailingList = Boolean(email.listUnsubscribe) || UNSUBSCRIBE.test(text);
  const combinePurchase = COMBINE_PURCHASE.test(email.subject);
  const subjectSaysWhat = subjectIsReceipt || FEE.test(email.subject) || combinePurchase;

  // The subject decides first; the body only when the subject says nothing.
  const kind: "fee" | "payout" | "unknown" =
    SUBSCRIPTION_PAYMENT.test(email.subject) || combinePurchase ? "fee" : PAYOUT.test(email.subject) ? "payout" : FEE.test(email.subject) ? "fee" : PAYOUT.test(text) && !FEE.test(text) ? "payout" : FEE.test(text) && !PAYOUT.test(text) ? "fee" : "unknown";
  // A marketing email whose subject doesn't mention a purchase or payout ("Trade with us",
  // body: "purchase an evaluation for $99") must not be recorded from its body alone.
  if (!subjectSaysWhat && mailingList && !BILLED.test(text)) return skip;
  // Neither a purchase nor a payout anywhere in it: a notice (account ready, breached,
  // balances), not something the trader needs to check.
  if (kind === "unknown") return { ...skip, reason: "Not a receipt or payout, skipped" };

  const amount = pickAmount(text, kind);
  // A payout email that names no money at all ("Your payout has been processed!") adds nothing.
  if (kind === "payout" && amount === null && amountsIn(text).length === 0) return { ...skip, reason: "Payout email without an amount, skipped" };
  // The subject says what was bought more reliably than the body (which may mention resets in small print).
  // An order for an account of a given size ("Select Flex 50K") is a new account: an evaluation fee.
  // A firm's order or purchase confirmation is almost always a new account.
  const accountOrder = /\b(order|purchase)\b/i.test(email.subject) && (!!firmFromDomain(senderDomain) || /\b\d{2,3}\s?k\b|\$\d{2,3},000\b/i.test(all));
  const category = kind === "fee" ? feeCategory(email.subject) ?? feeCategory(text) ?? (accountOrder ? "evaluation_fee" : null) : null;
  const reason = !firm ? "Couldn’t tell which firm this is from" : amount === null ? noAmountReason(text) : kind === "fee" && !category ? "Couldn’t tell what the fee was for" : null;
  return { ...base, kind, amount, category, confident: reason === null, skipped: false, reason };
}

const TOKEN = /^[a-z0-9]{20,40}$/;

/** The forwarding token from the first recipient on our receiving domain. */
export function tokenFromRecipients(recipients: readonly string[], domain: string): string | null {
  for (const r of recipients) {
    const address = /<([^>]+)>/.exec(r)?.[1] ?? r;
    const [local, host] = address.trim().toLowerCase().split("@");
    if (host === domain && local && TOKEN.test(local)) return local;
  }
  return null;
}
