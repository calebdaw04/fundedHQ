/**
 * Money is stored and calculated as integer cents. Floating-point dollars are
 * only used at the edges for display. Every engine function expects Cents.
 */
export type Cents = number;

/** Basis points: 10_000 bps = 100%. Used for splits, thresholds and shares. */
export type Bps = number;

export function assertCents(value: number, label = "amount"): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a whole number of cents (got ${value})`);
  }
  return value;
}

/**
 * Parse user or CSV input into cents without floating-point maths.
 * Accepts "$1,234.56", "-12.5", "(25.00)", "$(25.00)", "-$10", "1234".
 * Rounds half away from zero at the third decimal. Returns null when the
 * input is not a money value.
 */
export function parseMoneyToCents(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  let text = String(input).trim().replace(/\s/g, "");
  if (!text) return null;

  let negative = false;
  const unwrap = () => {
    if (/^\(.*\)$/.test(text)) {
      negative = !negative;
      text = text.slice(1, -1);
    }
  };
  unwrap();
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  }
  if (text.startsWith("$")) text = text.slice(1);
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  }
  unwrap();
  text = text.replace(/,/g, "");

  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = match[2] ?? "";
  const firstTwo = Number((fraction + "00").slice(0, 2));
  const roundUp = fraction.length > 2 && Number(fraction[2]) >= 5 ? 1 : 0;
  const cents = whole * 100 + firstTwo + roundUp;
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

/** Multiply cents by basis points, rounding half away from zero. */
export function applyBps(cents: Cents, bps: Bps): Cents {
  assertCents(cents);
  if (!Number.isInteger(bps)) throw new RangeError("bps must be an integer");
  const product = cents * bps;
  if (!Number.isSafeInteger(product)) throw new RangeError("amount too large");
  const rounded = Math.floor((Math.abs(product) + 5_000) / 10_000);
  return product < 0 ? -rounded : rounded;
}

/** Integer division rounded up, for positive numerators and denominators. */
export function ceilDiv(numerator: number, denominator: number): number {
  if (denominator <= 0) throw new RangeError("denominator must be positive");
  if (numerator <= 0) return 0;
  return Math.floor((numerator + denominator - 1) / denominator);
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** Display helper. Formatting is the only place cents become dollars. */
export function formatCents(
  cents: Cents,
  options: { signed?: boolean; whole?: boolean } = {},
): string {
  const formatter = options.whole ? usdWhole : usd;
  const body = formatter.format(Math.abs(cents) / 100);
  if (cents < 0) return `−${body}`;
  if (options.signed && cents > 0) return `+${body}`;
  return body;
}

export function formatBps(bps: Bps, digits = 1): string {
  const s = `${(Math.abs(bps) / 100).toFixed(digits)}%`;
  return bps < 0 && s !== `${(0).toFixed(digits)}%` ? `−${s}` : s;
}
