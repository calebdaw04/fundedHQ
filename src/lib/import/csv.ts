import { compareDates, parseMoneyToCents, type DayRecord, type IsoDate } from "@/lib/engine";
import { IMPORT_LIMITS, type ImportedDay, type ImportedTrade, type ImportPayload } from "./types";

/* ------------------------------------------------------------------------ */
/* Parsing                                                                  */
/* ------------------------------------------------------------------------ */

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: "," | ";" | "\t";
}

export class CsvError extends Error {}

function detectDelimiter(firstLine: string): ParsedCsv["delimiter"] {
  const counts = { ",": 0, ";": 0, "\t": 0 } as Record<ParsedCsv["delimiter"], number>;
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch as ParsedCsv["delimiter"]]++;
  }
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]![0] as ParsedCsv["delimiter"]) ?? ",";
}

/** RFC 4180-style CSV: quoted fields, doubled quotes, CRLF or LF, comma/semicolon/tab. */
export function parseCsv(text: string): ParsedCsv {
  const src = text.replace(/^﻿/, "");
  if (!src.trim()) throw new CsvError("The file is empty.");
  const delimiter = detectDelimiter(src.slice(0, src.search(/\r?\n/) === -1 ? undefined : src.search(/\r?\n/)));
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      out.push(row); row = [];
    } else field += ch;
  }
  if (quoted) throw new CsvError("The file has a quoted value that never closes. Check that it’s a valid CSV.");
  if (field !== "" || row.length) { row.push(field); out.push(row); }
  const nonEmpty = out.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length < 2) throw new CsvError("The file needs a header row and at least one data row.");
  const headers = nonEmpty[0]!.map((h) => h.trim());
  return { headers, rows: nonEmpty.slice(1).map((r) => r.map((c) => c.trim())), delimiter };
}

/* ------------------------------------------------------------------------ */
/* Column mapping                                                           */
/* ------------------------------------------------------------------------ */

export type ImportKind = "daily" | "trades";
export type DateFormat = "ymd" | "mdy" | "dmy";

/** Column indexes; null = not in the file. */
export interface ColumnMapping {
  kind: ImportKind;
  date: number | null;
  pnl: number | null;
  fees: number | null;
  /** Daily files */
  trades: number | null;
  winningTrades: number | null;
  /** Trade files */
  symbol: number | null;
  side: number | null;
  quantity: number | null;
  externalId: number | null;
  entryTime: number | null;
  exitTime: number | null;
}

const find = (headers: string[], ...patterns: RegExp[]) => {
  for (const p of patterns) {
    const i = headers.findIndex((h) => p.test(h.toLowerCase()));
    if (i !== -1) return i;
  }
  return null;
};

/** A first guess from header names. The user confirms or changes every column. */
export function guessMapping(headers: string[]): ColumnMapping {
  const symbol = find(headers, /^(symbol|contract|instrument|ticker|product)/, /symbol|contract|instrument/);
  const kind: ImportKind = symbol !== null ? "trades" : "daily";
  const exitTime = find(headers, /exit.*(time|date)|close.*(time|date)|sold.*time|bought.*time/);
  return {
    kind,
    date: find(headers, /^(trade )?date$/, /^date/, /date/, /time/),
    pnl: find(headers, /^net.*p.?&?.?l|^net.*profit/, /^p.?&?.?l$|^pnl$|^profit/, /p.?&?.?l|pnl|profit|realized/),
    fees: find(headers, /fee|commission/),
    trades: kind === "daily" ? find(headers, /^(# ?of )?trades$|trade ?count|num.*trades/) : null,
    winningTrades: kind === "daily" ? find(headers, /win.*trade|winning/) : null,
    symbol,
    side: find(headers, /^side$|direction|buy.?sell|long.?short/),
    quantity: find(headers, /^qty|quantity|contracts|size/),
    externalId: find(headers, /^(trade ?)?id$|trade ?#|^id$|order ?id/),
    entryTime: find(headers, /entry.*(time|date)|open.*(time|date)|bought.*timestamp/),
    exitTime,
  };
}

/* ------------------------------------------------------------------------ */
/* Values                                                                   */
/* ------------------------------------------------------------------------ */

const DATE_RE = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/;

/** Guess the date order from the values: a part above 12 settles it. */
export function detectDateFormat(values: readonly string[]): { format: DateFormat; ambiguous: boolean } {
  let mdy = false, dmy = false, ymd = false;
  for (const v of values) {
    const m = DATE_RE.exec(v.trim());
    if (!m) continue;
    if (m[1]!.length === 4) { ymd = true; continue; }
    const a = Number(m[1]), b = Number(m[2]);
    if (a > 12) dmy = true;
    if (b > 12) mdy = true;
  }
  if (ymd) return { format: "ymd", ambiguous: false };
  if (dmy && !mdy) return { format: "dmy", ambiguous: false };
  if (mdy && !dmy) return { format: "mdy", ambiguous: false };
  return { format: "mdy", ambiguous: !dmy && !mdy };
}

/** The calendar date written in the cell (any time part is ignored, no time-zone conversion). */
export function parseDateCell(value: string, format: DateFormat): IsoDate | null {
  const m = DATE_RE.exec(value.trim());
  if (!m) return null;
  let y: number, mo: number, d: number;
  if (m[1]!.length === 4) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if (format === "dmy") [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (m[3]!.length === 2 && m[1]!.length !== 4) y += 2000;
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return check.getUTCDate() === d ? iso : null;
}

function parseCount(value: string): number | null | "invalid" {
  if (value.trim() === "") return null;
  const n = Number(value.replace(/,/g, ""));
  return Number.isInteger(n) && n >= 0 ? n : "invalid";
}

/**
 * Trade times are kept only when written unambiguously (YYYY-MM-DD HH:MM[:SS],
 * optionally with a time-zone offset); other layouts are left blank rather
 * than guessed. Dates and P&L don't depend on them.
 */
export function normalizeTime(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const [, d, hh, mm, ss = "00", tz = ""] = m;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
  return `${d}T${hh}:${mm}:${ss}${tz.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")}`;
}

function parseSide(value: string): "long" | "short" | null {
  const v = value.trim().toLowerCase();
  if (/^(long|buy|b|bot|bought)$/.test(v)) return "long";
  if (/^(short|sell|s|sld|sold)$/.test(v)) return "short";
  return null;
}

/* ------------------------------------------------------------------------ */
/* Building the import                                                      */
/* ------------------------------------------------------------------------ */

export interface RowError {
  /** Line number in the file (the header is line 1). */
  line: number;
  message: string;
}

export interface BuiltImport {
  kind: ImportKind;
  days: ImportedDay[];
  trades: ImportedTrade[];
  errors: RowError[];
  /** Trades skipped because their ID appeared earlier in the file. */
  duplicateTrades: number;
  rowCount: number;
}

const cell = (row: string[], i: number | null) => (i === null ? "" : row[i] ?? "");

export function missingColumns(m: ColumnMapping): string[] {
  const missing: string[] = [];
  if (m.date === null) missing.push("Date");
  if (m.pnl === null) missing.push("P&L");
  if (m.kind === "trades" && m.symbol === null) missing.push("Symbol");
  return missing;
}

/** Turn the file's rows into days (and trades), collecting a clear error for every bad row. */
export function buildImport(csv: ParsedCsv, mapping: ColumnMapping, dateFormat: DateFormat, latestDate: IsoDate): BuiltImport {
  const errors: RowError[] = [];
  const result: BuiltImport = { kind: mapping.kind, days: [], trades: [], errors, duplicateTrades: 0, rowCount: csv.rows.length };
  const missing = missingColumns(mapping);
  if (missing.length) {
    errors.push({ line: 1, message: `Choose the ${missing.join(", ")} column${missing.length > 1 ? "s" : ""}.` });
    return result;
  }
  if (csv.rows.length > IMPORT_LIMITS.maxRows) {
    errors.push({ line: 1, message: `The file has ${csv.rows.length.toLocaleString()} rows. Import up to ${IMPORT_LIMITS.maxRows.toLocaleString()} at a time.` });
    return result;
  }

  const days = new Map<IsoDate, ImportedDay>();
  const seenIds = new Set<string>();
  csv.rows.forEach((row, i) => {
    const line = i + 2;
    const rawDate = cell(row, mapping.date);
    const date = parseDateCell(rawDate, dateFormat);
    if (!date) return void errors.push({ line, message: `“${rawDate || "(blank)"}” isn’t a date.` });
    if (date > latestDate) return void errors.push({ line, message: `${date} is in the future.` });
    const pnl = parseMoneyToCents(cell(row, mapping.pnl));
    if (pnl === null) return void errors.push({ line, message: `“${cell(row, mapping.pnl) || "(blank)"}” isn’t an amount.` });
    const rawFees = cell(row, mapping.fees);
    const feesParsed = rawFees === "" ? 0 : parseMoneyToCents(rawFees);
    if (feesParsed === null) return void errors.push({ line, message: `Fees “${rawFees}” isn’t an amount.` });
    const fees = Math.abs(feesParsed);

    if (mapping.kind === "daily") {
      if (days.has(date)) return void errors.push({ line, message: `${date} appears more than once. Daily files need one row per date.` });
      const trades = parseCount(cell(row, mapping.trades));
      const winning = parseCount(cell(row, mapping.winningTrades));
      if (trades === "invalid") return void errors.push({ line, message: `Trades “${cell(row, mapping.trades)}” isn’t a whole number.` });
      if (winning === "invalid") return void errors.push({ line, message: `Winning trades “${cell(row, mapping.winningTrades)}” isn’t a whole number.` });
      if (trades !== null && winning !== null && winning > trades) return void errors.push({ line, message: "Winning trades is more than trades." });
      days.set(date, { date, netPnl: pnl - fees, trades, winningTrades: winning });
      return;
    }

    const symbol = cell(row, mapping.symbol).slice(0, 30);
    if (!symbol) return void errors.push({ line, message: "The symbol is blank." });
    const externalId = cell(row, mapping.externalId).slice(0, 120) || null;
    if (externalId) {
      if (seenIds.has(externalId)) { result.duplicateTrades++; return; }
      seenIds.add(externalId);
    }
    const qty = parseCount(cell(row, mapping.quantity));
    if (qty === "invalid" || qty === 0) return void errors.push({ line, message: `Quantity “${cell(row, mapping.quantity)}” isn’t a whole number above zero.` });
    const net = pnl - fees;
    result.trades.push({
      externalId,
      symbol,
      side: parseSide(cell(row, mapping.side)),
      quantity: qty,
      entryTime: normalizeTime(cell(row, mapping.entryTime)),
      exitTime: normalizeTime(cell(row, mapping.exitTime)),
      pnl,
      fees,
      date,
    });
    const d = days.get(date) ?? { date, netPnl: 0, trades: 0, winningTrades: 0 };
    d.netPnl += net;
    d.trades = (d.trades ?? 0) + 1;
    if (net > 0) d.winningTrades = (d.winningTrades ?? 0) + 1;
    days.set(date, d);
  });

  result.days = [...days.values()].sort((a, b) => compareDates(a.date, b.date));
  if (result.days.length > IMPORT_LIMITS.maxDays) errors.push({ line: 1, message: `The file covers ${result.days.length} days. Import up to ${IMPORT_LIMITS.maxDays} at a time.` });
  return result;
}

/* ------------------------------------------------------------------------ */
/* Preview against the account's existing days                              */
/* ------------------------------------------------------------------------ */

export type DayPlan = "new" | "replaces_manual" | "already_imported" | "replaces_import" | "integration_wins";

export const DAY_PLAN_LABEL: Record<DayPlan, string> = {
  new: "New day",
  replaces_manual: "Takes priority over your manual entry",
  already_imported: "Already imported — skipped",
  replaces_import: "Replaces the earlier import",
  integration_wins: "Connected-platform data wins — skipped",
};

export interface ImportPlan {
  rows: { day: ImportedDay; plan: DayPlan; existing: DayRecord | null }[];
  payload: ImportPayload | null;
  counts: Record<DayPlan, number>;
}

/**
 * Decide what happens to each day. Manual entries stay stored but the import
 * shows for that date; days already imported are skipped unless the user
 * chooses to replace them; integration data always wins.
 */
export function planImport(
  built: BuiltImport,
  existing: readonly DayRecord[],
  opts: { fileName: string; platform: string; replaceExisting: boolean; skipInvalidRows?: boolean },
): ImportPlan {
  const byDate = new Map(existing.map((d) => [d.date, d]));
  const counts: ImportPlan["counts"] = { new: 0, replaces_manual: 0, already_imported: 0, replaces_import: 0, integration_wins: 0 };
  const rows = built.days.map((day) => {
    const ex = byDate.get(day.date) ?? null;
    let plan: DayPlan = "new";
    if (ex?.source === "integration") plan = "integration_wins";
    else if (ex?.source === "csv_import") plan = opts.replaceExisting ? "replaces_import" : "already_imported";
    else if (ex) plan = "replaces_manual";
    counts[plan]++;
    return { day, plan, existing: ex };
  });
  const keep = new Set(rows.filter((r) => r.plan === "new" || r.plan === "replaces_manual" || r.plan === "replaces_import").map((r) => r.day.date));
  // Problems with the whole file (line 1) always block; bad rows block unless the user chose to skip them.
  const blocked = built.errors.some((e) => e.line === 1) || (built.errors.length > 0 && !opts.skipInvalidRows);
  const payload: ImportPayload | null =
    blocked || keep.size === 0
      ? null
      : {
          fileName: opts.fileName.slice(0, 255),
          platform: opts.platform.slice(0, 60),
          kind: built.kind,
          days: built.days.filter((d) => keep.has(d.date)),
          trades: built.trades.filter((t) => keep.has(t.date)),
          replaceExisting: opts.replaceExisting,
          rowCount: built.rowCount,
        };
  return { rows, payload, counts };
}

/* ------------------------------------------------------------------------ */
/* Tradovate Performance export                                             */
/* ------------------------------------------------------------------------ */

const TV_TS = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/;

function tvTime(v: string): number | null {
  const m = TV_TS.exec(v.trim());
  if (!m) return null;
  return Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
}

/**
 * Recognises Tradovate's Performance export (one row per closed trade, with buyFillId,
 * sellFillId, qty, pnl, boughtTimestamp and soldTimestamp, timestamps as MM/DD/YYYY
 * HH:mm:ss) and rewrites it into plain columns the importer already understands:
 * the close date and time, side (bought first = long), quantity, P&L and a trade ID
 * made from the two fill IDs, so re-importing the same file skips trades already in.
 * Returns null for any other file.
 */
export function normalizeTradovatePerformance(csv: ParsedCsv): ParsedCsv | null {
  const idx = (name: string) => csv.headers.findIndex((h) => h.trim().toLowerCase() === name);
  const col = { symbol: idx("symbol"), qty: idx("qty"), pnl: idx("pnl"), buyId: idx("buyfillid"), sellId: idx("sellfillid"), bought: idx("boughttimestamp"), sold: idx("soldtimestamp") };
  if (Object.values(col).some((i) => i === -1)) return null;
  const rows = csv.rows.map((r) => {
    const bought = r[col.bought] ?? "";
    const sold = r[col.sold] ?? "";
    const tb = tvTime(bought);
    const ts = tvTime(sold);
    const long = tb !== null && ts !== null ? tb <= ts : true;
    const entry = long ? bought : sold;
    const exit = long ? sold : bought;
    // Tradovate writes MM/DD/YYYY; the close date is passed on as YYYY-MM-DD so it can't be misread.
    const m = TV_TS.exec(exit.trim());
    const closeDate = m ? `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}` : exit.trim().split(/[ T]/)[0] ?? "";
    return [closeDate, r[col.symbol] ?? "", long ? "Long" : "Short", r[col.qty] ?? "", r[col.pnl] ?? "", `${r[col.buyId] ?? ""}-${r[col.sellId] ?? ""}`, entry, exit];
  });
  return { headers: ["Close date", "Symbol", "Side", "Qty", "P&L", "Trade ID", "Entry time", "Exit time"], rows, delimiter: csv.delimiter };
}
