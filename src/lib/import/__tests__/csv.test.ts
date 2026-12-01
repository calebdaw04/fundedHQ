import { describe, expect, it } from "vitest";
import { buildImport, CsvError, detectDateFormat, guessMapping, normalizeTime, parseCsv, parseDateCell, planImport, type ColumnMapping } from "@/lib/import/csv";
import { importPayloadSchema } from "@/lib/validation/import";

const latest = "2026-12-02";

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, CRLF, BOM and blank lines", () => {
    const p = parseCsv('﻿Date,Note,P&L\r\n2026-11-02,"a, ""b""",100\r\n\r\n2026-11-03,x,-50\r\n');
    expect(p.headers).toEqual(["Date", "Note", "P&L"]);
    expect(p.rows).toEqual([["2026-11-02", 'a, "b"', "100"], ["2026-11-03", "x", "-50"]]);
  });
  it("detects semicolons and tabs", () => {
    expect(parseCsv("Date;P&L\n2026-11-02;1,50").delimiter).toBe(";");
    expect(parseCsv("Date\tP&L\n2026-11-02\t1").delimiter).toBe("\t");
  });
  it("rejects empty files, header-only files and unclosed quotes", () => {
    expect(() => parseCsv("")).toThrow(CsvError);
    expect(() => parseCsv("Date,P&L\n")).toThrow(/at least one data row/);
    expect(() => parseCsv('Date,P&L\n"2026-11-02,1')).toThrow(/never closes/);
  });
});

describe("dates", () => {
  it("parses common layouts and rejects impossible dates", () => {
    expect(parseDateCell("2026-11-02 14:31:00", "mdy")).toBe("2026-11-02");
    expect(parseDateCell("11/2/26 2:31 PM", "mdy")).toBe("2026-11-02");
    expect(parseDateCell("02/11/2026", "dmy")).toBe("2026-11-02");
    expect(parseDateCell("2026-02-30", "ymd")).toBeNull();
    expect(parseDateCell("hello", "mdy")).toBeNull();
  });
  it("detects the order when a part is above 12 and flags ambiguity", () => {
    expect(detectDateFormat(["13/11/2026"])).toEqual({ format: "dmy", ambiguous: false });
    expect(detectDateFormat(["11/13/2026"])).toEqual({ format: "mdy", ambiguous: false });
    expect(detectDateFormat(["2026-11-02"])).toEqual({ format: "ymd", ambiguous: false });
    expect(detectDateFormat(["01/02/2026"]).ambiguous).toBe(true);
  });
});

describe("normalizeTime", () => {
  it("keeps unambiguous times and drops the rest", () => {
    expect(normalizeTime("2026-11-02 14:31")).toBe("2026-11-02T14:31:00");
    expect(normalizeTime("2026-11-02T09:05:07.123Z")).toBe("2026-11-02T09:05:07Z");
    expect(normalizeTime("2026-11-02 14:31:00 -0500")).toBe("2026-11-02T14:31:00-05:00");
    expect(normalizeTime("11/2/26 2:31 PM")).toBeNull();
    expect(normalizeTime("2026-11-02 25:00")).toBeNull();
    expect(normalizeTime("")).toBeNull();
  });
});

describe("guessMapping", () => {
  it("guesses a daily file", () => {
    const m = guessMapping(["Date", "Net P&L", "Trades", "Winning Trades"]);
    expect(m.kind).toBe("daily");
    expect([m.date, m.pnl, m.trades, m.winningTrades]).toEqual([0, 1, 2, 3]);
  });
  it("guesses a trade file", () => {
    const m = guessMapping(["Trade ID", "Symbol", "Side", "Qty", "Exit Time", "P&L", "Commission"]);
    expect(m.kind).toBe("trades");
    expect(m.symbol).toBe(1);
    expect(m.externalId).toBe(0);
    expect(m.fees).toBe(6);
    expect(m.pnl).toBe(5);
  });
});

describe("buildImport", () => {
  const daily: ColumnMapping = { kind: "daily", date: 0, pnl: 1, fees: null, trades: 2, winningTrades: 3, symbol: null, side: null, quantity: null, externalId: null, entryTime: null, exitTime: null };

  it("builds days and reports each bad row by line", () => {
    const csv = parseCsv('Date,P&L,Trades,Wins\n2026-11-02,"$1,250.50",4,3\n2026-11-03,(200),2,0\nnope,5,1,1\n2026-11-04,abc,1,0\n2026-11-02,5,1,1\n2026-11-05,5,1,2\n2027-01-01,5,1,1');
    const b = buildImport(csv, daily, "ymd", latest);
    expect(b.days.map((d) => [d.date, d.netPnl])).toEqual([["2026-11-02", 125_050], ["2026-11-03", -20_000]]);
    expect(b.errors.map((e) => e.line)).toEqual([4, 5, 6, 7, 8]);
    expect(b.errors[2]?.message).toMatch(/more than once/);
    expect(b.errors[4]?.message).toMatch(/future/);
  });

  it("sums trades into days, subtracts fees and skips repeated trade IDs", () => {
    const m: ColumnMapping = { ...daily, kind: "trades", trades: null, winningTrades: null, externalId: 0, symbol: 1, side: 2, quantity: 3, pnl: 4, fees: 5, date: 6 };
    const csv = parseCsv("ID,Symbol,Side,Qty,P&L,Fees,Date\n1,NQZ6,Buy,1,100,4.50,11/02/2026\n2,NQZ6,Sell,2,-40,4.50,11/02/2026\n2,NQZ6,Sell,2,-40,4.50,11/02/2026\n3,ESZ6,Long,1,3,4,11/03/2026");
    const b = buildImport(csv, m, "mdy", latest);
    expect(b.errors).toEqual([]);
    expect(b.duplicateTrades).toBe(1);
    expect(b.trades).toHaveLength(3);
    expect(b.trades[0]?.side).toBe("long");
    expect(b.days).toEqual([
      { date: "2026-11-02", netPnl: 10_000 - 450 - 4_000 - 450, trades: 2, winningTrades: 1 },
      { date: "2026-11-03", netPnl: 300 - 400, trades: 1, winningTrades: 0 },
    ]);
  });

  it("asks for missing required columns", () => {
    const b = buildImport(parseCsv("A,B\n1,2"), { ...daily, date: null }, "ymd", latest);
    expect(b.errors[0]?.message).toMatch(/Date/);
  });
});

describe("planImport", () => {
  const csv = parseCsv("Date,P&L\n2026-11-02,10\n2026-11-03,20\n2026-11-04,30\n2026-11-05,40");
  const built = buildImport(csv, guessMapping(csv.headers), "ymd", latest);
  const existing = [
    { date: "2026-11-03", netPnl: 1, source: "manual" as const },
    { date: "2026-11-04", netPnl: 1, source: "csv_import" as const },
    { date: "2026-11-05", netPnl: 1, source: "integration" as const },
  ];

  it("skips days already imported unless replacing, and never overrides integration data", () => {
    const skip = planImport(built, existing, { fileName: "f.csv", platform: "", replaceExisting: false });
    expect(skip.rows.map((r) => r.plan)).toEqual(["new", "replaces_manual", "already_imported", "integration_wins"]);
    expect(skip.payload?.days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-03"]);
    const replace = planImport(built, existing, { fileName: "f.csv", platform: "", replaceExisting: true });
    expect(replace.payload?.days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-03", "2026-11-04"]);
    expect(importPayloadSchema.safeParse(replace.payload).success).toBe(true);
  });

  it("produces no payload when there are errors or nothing to import", () => {
    const bad = buildImport(parseCsv("Date,P&L\nx,1"), guessMapping(["Date", "P&L"]), "ymd", latest);
    expect(planImport(bad, [], { fileName: "", platform: "", replaceExisting: false }).payload).toBeNull();
    const mixed = buildImport(parseCsv("Date,P&L\n2026-11-02,1\nx,1"), guessMapping(["Date", "P&L"]), "ymd", latest);
    expect(planImport(mixed, [], { fileName: "", platform: "", replaceExisting: false }).payload).toBeNull();
    expect(planImport(mixed, [], { fileName: "", platform: "", replaceExisting: false, skipInvalidRows: true }).payload?.days).toHaveLength(1);
    const noColumns = buildImport(parseCsv("A,B\n1,2"), { ...guessMapping(["A", "B"]), date: null }, "ymd", latest);
    expect(planImport(noColumns, [], { fileName: "", platform: "", replaceExisting: false, skipInvalidRows: true }).payload).toBeNull();
    const allDone = planImport(built, built.days.map((d) => ({ ...d, source: "csv_import" as const })), { fileName: "", platform: "", replaceExisting: false });
    expect(allDone.payload).toBeNull();
  });
});
