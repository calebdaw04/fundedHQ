import type { Cents, IsoDate } from "@/lib/engine";

/** One day of P&L for one account, built from a CSV file (daily rows or trades summed by day). */
export interface ImportedDay {
  date: IsoDate;
  /** Net P&L for the day: P&L minus any fees column that was mapped. */
  netPnl: Cents;
  trades: number | null;
  winningTrades: number | null;
}

/** One trade from a trade-level CSV. */
export interface ImportedTrade {
  externalId: string | null;
  symbol: string;
  side: "long" | "short" | null;
  quantity: number | null;
  entryTime: string | null;
  exitTime: string | null;
  pnl: Cents;
  fees: Cents;
  date: IsoDate;
}

/** What the import screen sends to be saved for one account. */
export interface ImportPayload {
  fileName: string;
  /** The platform the user said the file came from (free text; only recorded). */
  platform: string;
  kind: "daily" | "trades";
  /** Days to write. Days already imported are left out unless the user chose to replace them. */
  days: ImportedDay[];
  trades: ImportedTrade[];
  /** Replace days that an earlier CSV import already filled. */
  replaceExisting: boolean;
  /** Data rows in the file, for the import record. */
  rowCount: number;
}

export const IMPORT_LIMITS = { maxRows: 3_000, maxDays: 1_000, maxBytes: 2_000_000 } as const;
