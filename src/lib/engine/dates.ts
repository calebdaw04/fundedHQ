/**
 * Calendar helpers for ISO dates ("YYYY-MM-DD"). All maths is done in UTC so a
 * date never shifts with the viewer's time zone. Trading-day helpers treat
 * Monday–Friday as trading days and do not know about exchange holidays.
 */
export type IsoDate = string;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function assertIsoDate(value: string, label = "date"): IsoDate {
  if (!ISO.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new RangeError(`${label} must be an ISO date (YYYY-MM-DD), got "${value}"`);
  }
  return value;
}

const toMs = (date: IsoDate) => Date.parse(`${date}T00:00:00Z`);
const fromMs = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromMs(toMs(date) + days * DAY_MS);
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS);
}

export function isWeekday(date: IsoDate): boolean {
  const day = new Date(toMs(date)).getUTCDay();
  return day !== 0 && day !== 6;
}

/**
 * The date of the n-th trading day after `date` (n = 1 → next weekday).
 * Exchange holidays are not modelled, so results are estimates.
 */
export function addTradingDays(date: IsoDate, n: number): IsoDate {
  let current = date;
  let remaining = n;
  while (remaining > 0) {
    current = addDays(current, 1);
    if (isWeekday(current)) remaining -= 1;
  }
  return current;
}

export function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a >= b ? a : b;
}

export function compareDates(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
