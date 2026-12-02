import { describe, expect, it } from "vitest";
import { buildImport, detectDateFormat, guessMapping, normalizeTradovatePerformance, parseCsv } from "@/lib/import/csv";

const FILE = [
  "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration",
  "MNQZ6,-2,0,0.25,111,112,2,21000.25,21010.25,$40.00,12/01/2026 09:31:05,12/01/2026 09:35:10,4min 5sec",
  "MNQZ6,-2,0,0.25,114,113,1,21020.00,21012.50,$(15.00),12/01/2026 10:02:00,12/01/2026 10:00:30,1min 30sec",
  "MESZ6,-2,0,0.25,115,116,1,6000.00,6004.00,$20.00,12/02/2026 08:45:00,12/02/2026 08:50:00,5min",
].join("\n");

describe("Tradovate Performance export", () => {
  it("is recognised and rewritten into plain columns", () => {
    const csv = normalizeTradovatePerformance(parseCsv(FILE))!;
    expect(csv.headers).toEqual(["Close date", "Symbol", "Side", "Qty", "P&L", "Trade ID", "Entry time", "Exit time"]);
    expect(csv.rows[0]).toEqual(["2026-12-01", "MNQZ6", "Long", "2", "$40.00", "111-112", "12/01/2026 09:31:05", "12/01/2026 09:35:10"]);
    // Sold before bought = a short; it closed when bought back.
    expect(csv.rows[1]).toEqual(["2026-12-01", "MNQZ6", "Short", "1", "$(15.00)", "114-113", "12/01/2026 10:00:30", "12/01/2026 10:02:00"]);
  });

  it("imports as trades summed into days, with $(x) as a loss", () => {
    const csv = normalizeTradovatePerformance(parseCsv(FILE))!;
    const mapping = guessMapping(csv.headers);
    expect(mapping.kind).toBe("trades");
    const fmt = detectDateFormat(csv.rows.map((r) => r[0]!));
    expect(fmt).toEqual({ format: "ymd", ambiguous: false });
    const built = buildImport(csv, mapping, fmt.format, "2026-12-31");
    expect(built.errors).toEqual([]);
    expect(built.days.map((d) => [d.date, d.netPnl, d.trades, d.winningTrades])).toEqual([
      ["2026-12-01", 2_500, 2, 1],
      ["2026-12-02", 2_000, 1, 1],
    ]);
    expect(built.trades[1]).toMatchObject({ side: "short", quantity: 1, pnl: -1_500, externalId: "114-113" });
  });

  it("leaves other files alone", () => {
    expect(normalizeTradovatePerformance(parseCsv("Date,P&L\n2026-12-01,10"))).toBeNull();
  });
});
