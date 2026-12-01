import { addDays, type Cents, type IsoDate } from "@/lib/engine";
import type { DerivedAccount, Expense, ExpenseCategory } from "@/lib/demo/model";
import { outcomeOf, type CombinedDay, type DayOutcome } from "./days";

export type CalendarEventKind = "payout" | "payout_estimate" | "activation" | "purchase" | "renewal" | "fee";

export interface CalendarEvent {
  date: IsoDate;
  kind: CalendarEventKind;
  label: string;
  accountId: string | null;
  amount: Cents | null;
}

/** Recurring charges: shown as "renewal" on the date they were recorded. */
const RECURRING: readonly ExpenseCategory[] = ["monthly_account_fee", "platform_subscription", "market_data", "trade_copier"];
const ONE_OFF_FEES: readonly ExpenseCategory[] = ["evaluation_fee", "activation_fee", "reset_fee"];

/**
 * Dated events for the calendar: recorded payouts, activations and purchases,
 * recorded fees and subscription charges, and estimated earliest payout dates
 * (labelled as estimates). Nothing is projected that wasn't recorded.
 */
export function calendarEvents(accounts: readonly DerivedAccount[], expenses: readonly Expense[], includeUnlinkedExpenses: boolean): CalendarEvent[] {
  const ids = new Set(accounts.map((d) => d.account.id));
  const name = new Map(accounts.map((d) => [d.account.id, d.account.nickname]));
  const out: CalendarEvent[] = [];
  for (const d of accounts) {
    const a = d.account;
    if (a.purchaseDate) out.push({ date: a.purchaseDate, kind: "purchase", label: `${a.nickname} purchased`, accountId: a.id, amount: null });
    if (a.activationDate) out.push({ date: a.activationDate, kind: "activation", label: `${a.nickname} activated`, accountId: a.id, amount: null });
    for (const p of a.ledger.payouts) out.push({ date: p.date, kind: "payout", label: `${a.nickname} payout`, accountId: a.id, amount: p.grossAmount });
    if (!d.breached && !a.archived && d.payout?.status === "not_yet_eligible" && d.payout.earliestEstimatedDate) {
      out.push({ date: d.payout.earliestEstimatedDate, kind: "payout_estimate", label: `${a.nickname} may be payout-eligible (estimate)`, accountId: a.id, amount: null });
    }
  }
  for (const e of expenses) {
    const linked = e.accountId !== null && ids.has(e.accountId);
    if (!linked && !includeUnlinkedExpenses) continue;
    const who = linked ? `${name.get(e.accountId!)}: ` : "";
    if (RECURRING.includes(e.category)) out.push({ date: e.date, kind: "renewal", label: `${who}${e.description || "Subscription charge"}`, accountId: e.accountId, amount: e.amount });
    else if (ONE_OFF_FEES.includes(e.category)) out.push({ date: e.date, kind: "fee", label: `${who}${e.description || "Fee"}`, accountId: e.accountId, amount: e.amount });
  }
  return out;
}

export interface CalendarCell {
  date: IsoDate;
  inMonth: boolean;
  day: CombinedDay | null;
  outcome: DayOutcome | null;
  events: CalendarEvent[];
}

export interface CalendarMonth {
  month: string;
  weeks: { cells: CalendarCell[]; pnl: Cents; tradingDays: number }[];
  pnl: Cents;
  tradingDays: number;
  winDays: number;
  lossDays: number;
  breakevenDays: number;
  trades: number | null;
}

/** First day of the month after (or before) `month` ("YYYY-MM"). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** A Monday-first month grid with each day's combined P&L and events. */
export function calendarMonth(month: string, days: readonly CombinedDay[], events: readonly CalendarEvent[]): CalendarMonth {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -lead);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const eventsBy = new Map<IsoDate, CalendarEvent[]>();
  for (const e of events) eventsBy.set(e.date, [...(eventsBy.get(e.date) ?? []), e]);

  const weeks: CalendarMonth["weeks"] = [];
  let date = start;
  do {
    const cells: CalendarCell[] = [];
    for (let i = 0; i < 7; i++) {
      const inMonth = date.slice(0, 7) === month;
      const day = inMonth ? byDate.get(date) ?? null : null;
      cells.push({ date, inMonth, day, outcome: day ? outcomeOf(day.pnl) : null, events: inMonth ? eventsBy.get(date) ?? [] : [] });
      date = addDays(date, 1);
    }
    const traded = cells.filter((c) => c.day);
    weeks.push({ cells, pnl: traded.reduce((s, c) => s + c.day!.pnl, 0), tradingDays: traded.length });
  } while (date.slice(0, 7) === month);

  const inMonth = days.filter((d) => d.date.slice(0, 7) === month);
  const withTrades = inMonth.filter((d) => d.trades != null);
  return {
    month,
    weeks,
    pnl: inMonth.reduce((s, d) => s + d.pnl, 0),
    tradingDays: inMonth.length,
    winDays: inMonth.filter((d) => d.pnl > 0).length,
    lossDays: inMonth.filter((d) => d.pnl < 0).length,
    breakevenDays: inMonth.filter((d) => d.pnl === 0).length,
    trades: withTrades.length ? withTrades.reduce((s, d) => s + d.trades!, 0) : null,
  };
}
