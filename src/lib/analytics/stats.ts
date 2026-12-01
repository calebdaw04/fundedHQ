import type { Bps, Cents, IsoDate } from "@/lib/engine";
import type { CombinedDay } from "./days";

export interface PeriodTotal {
  key: string;
  label: string;
  pnl: Cents;
  days: number;
  winDays: number;
}

export interface DayStats {
  totalPnl: Cents;
  tradingDays: number;
  winDays: number;
  lossDays: number;
  breakevenDays: number;
  /** Winning days ÷ trading days. Null with no days. */
  dayWinRateBps: Bps | null;
  avgWinDay: Cents | null;
  avgLossDay: Cents | null;
  /** Gross profit on winning days ÷ gross loss on losing days. Null without losing days. */
  profitFactor: number | null;
  avgDay: Cents | null;
  bestDay: { date: IsoDate; pnl: Cents } | null;
  worstDay: { date: IsoDate; pnl: Cents } | null;
  /** Largest fall from a peak in cumulative P&L over the period (≥ 0). */
  maxDrawdown: Cents;
  longestWinStreak: number;
  longestLossStreak: number;
  /** Null when no day in the period has trade counts. */
  trades: number | null;
  /** Winning trades ÷ trades, from days that report both. */
  tradeWinRateBps: Bps | null;
  /** Days with trade counts, so the UI can say how complete trade stats are. */
  daysWithTradeCounts: number;
  byWeekday: PeriodTotal[];
  byMonth: PeriodTotal[];
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ratioBps = (n: number, d: number): Bps | null => (d > 0 ? Math.round((n * 10_000) / d) : null);
const avg = (sum: number, n: number): Cents | null => (n > 0 ? Math.round(sum / n) : null);

export function monthLabel(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** Day-level performance for a list of combined days (oldest first). */
export function dayStats(days: readonly CombinedDay[]): DayStats {
  let total = 0, wins = 0, losses = 0, even = 0, winSum = 0, lossSum = 0;
  let best: DayStats["bestDay"] = null, worst: DayStats["worstDay"] = null;
  let peak = 0, running = 0, maxDd = 0;
  let streakW = 0, streakL = 0, maxW = 0, maxL = 0;
  let trades = 0, tradeDays = 0, wtTrades = 0, wtWins = 0;
  const weekday = WEEKDAYS.map((label, i) => ({ key: String(i), label, pnl: 0, days: 0, winDays: 0 }));
  const months = new Map<string, PeriodTotal>();

  for (const d of days) {
    total += d.pnl;
    if (d.pnl > 0) { wins++; winSum += d.pnl; streakW++; streakL = 0; }
    else if (d.pnl < 0) { losses++; lossSum += -d.pnl; streakL++; streakW = 0; }
    else { even++; streakW = 0; streakL = 0; }
    maxW = Math.max(maxW, streakW);
    maxL = Math.max(maxL, streakL);
    if (!best || d.pnl > best.pnl) best = { date: d.date, pnl: d.pnl };
    if (!worst || d.pnl < worst.pnl) worst = { date: d.date, pnl: d.pnl };
    running += d.pnl;
    peak = Math.max(peak, running);
    maxDd = Math.max(maxDd, peak - running);
    if (d.trades != null) {
      trades += d.trades;
      tradeDays++;
      if (d.winningTrades != null) { wtTrades += d.trades; wtWins += d.winningTrades; }
    }
    const wd = weekday[(new Date(`${d.date}T00:00:00Z`).getUTCDay() + 6) % 7]!;
    wd.pnl += d.pnl; wd.days++; if (d.pnl > 0) wd.winDays++;
    const mk = d.date.slice(0, 7);
    const m = months.get(mk) ?? { key: mk, label: monthLabel(mk), pnl: 0, days: 0, winDays: 0 };
    m.pnl += d.pnl; m.days++; if (d.pnl > 0) m.winDays++;
    months.set(mk, m);
  }

  return {
    totalPnl: total,
    tradingDays: days.length,
    winDays: wins,
    lossDays: losses,
    breakevenDays: even,
    dayWinRateBps: ratioBps(wins, days.length),
    avgWinDay: avg(winSum, wins),
    avgLossDay: losses ? -Math.round(lossSum / losses) : null,
    profitFactor: lossSum > 0 ? winSum / lossSum : null,
    avgDay: avg(total, days.length),
    bestDay: best,
    worstDay: worst,
    maxDrawdown: maxDd,
    longestWinStreak: maxW,
    longestLossStreak: maxL,
    trades: tradeDays ? trades : null,
    tradeWinRateBps: ratioBps(wtWins, wtTrades),
    daysWithTradeCounts: tradeDays,
    // Weekends only appear when there was trading on them.
    byWeekday: weekday.filter((w, i) => i < 5 || w.days > 0),
    byMonth: [...months.values()].sort((a, b) => (a.key < b.key ? -1 : 1)),
  };
}
