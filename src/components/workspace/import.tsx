"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, FileUp } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import {
  buildImport,
  CsvError,
  DAY_PLAN_LABEL,
  detectDateFormat,
  guessMapping,
  missingColumns,
  normalizeTradovatePerformance,
  parseCsv,
  planImport,
  type ColumnMapping,
  type DateFormat,
  type ParsedCsv,
} from "@/lib/import/csv";
import { IMPORT_LIMITS } from "@/lib/import/types";
import { TRADINGVIEW_BROKERS, TRADINGVIEW_BROKERS_SOURCE } from "@/lib/brokers";
import { addDays, formatCents } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Pnl } from "@/components/app/status";
import { cn } from "@/lib/utils";

const OTHER = "__other__";

const DATE_FORMAT_LABEL: Record<DateFormat, string> = { ymd: "Year-month-day (2026-11-02)", mdy: "Month/day/year (11/02/2026)", dmy: "Day/month/year (02/11/2026)" };

type ColumnKey = Exclude<keyof ColumnMapping, "kind">;
const FIELDS: { key: ColumnKey; label: string; kinds: ColumnMapping["kind"][]; required?: boolean; hint?: string }[] = [
  { key: "date", label: "Date", kinds: ["daily", "trades"], required: true, hint: "For trades, use the exit or close date." },
  { key: "pnl", label: "P&L", kinds: ["daily", "trades"], required: true },
  { key: "fees", label: "Fees / commissions", kinds: ["daily", "trades"], hint: "Subtracted from P&L. Leave unset if P&L already includes them." },
  { key: "trades", label: "Number of trades", kinds: ["daily"] },
  { key: "winningTrades", label: "Winning trades", kinds: ["daily"] },
  { key: "symbol", label: "Symbol", kinds: ["trades"], required: true },
  { key: "externalId", label: "Trade ID", kinds: ["trades"], hint: "Used to skip trades that appear twice." },
  { key: "side", label: "Side", kinds: ["trades"] },
  { key: "quantity", label: "Quantity", kinds: ["trades"] },
  { key: "entryTime", label: "Entry time", kinds: ["trades"], hint: "Kept when written like 2026-11-02 14:31." },
  { key: "exitTime", label: "Exit time", kinds: ["trades"] },
];

export function ImportView({ initialAccountId }: { initialAccountId?: string }) {
  const { ready, derived, today, actions, basePath, mode } = useWorkspace();
  const accounts = derived.filter((d) => !d.account.archived);
  const [accountId, setAccountId] = React.useState(initialAccountId ?? "");
  // A TradingView broker from the list, "other" (typed in), or "" (not given).
  const [platformChoice, setPlatformChoice] = React.useState("");
  const [otherPlatform, setOtherPlatform] = React.useState("");
  const platform = platformChoice === OTHER ? otherPlatform.trim() : platformChoice;
  const [file, setFile] = React.useState<{ name: string; csv: ParsedCsv } | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [mapping, setMapping] = React.useState<ColumnMapping | null>(null);
  const [recognised, setRecognised] = React.useState<string | null>(null);
  const [dateFormat, setDateFormat] = React.useState<DateFormat>("mdy");
  const [ambiguous, setAmbiguous] = React.useState(false);
  const [replace, setReplace] = React.useState(false);
  const [skipInvalid, setSkipInvalid] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [result, setResult] = React.useState<{ ok: true; days: number; trades: number } | { ok: false; error: string } | null>(null);

  const account = derived.find((d) => d.account.id === accountId) ?? null;
  const latest = ready ? addDays(today, 1) : "";

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    // Clear the input so choosing the same file again (e.g. after fixing it) is read again.
    e.target.value = "";
    setResult(null);
    setSkipInvalid(false);
    setFile(null);
    setMapping(null);
    setFileError(null);
    if (!f) return;
    if (f.size > IMPORT_LIMITS.maxBytes) return setFileError(`That file is ${(f.size / 1_000_000).toFixed(1)} MB. Import files up to ${IMPORT_LIMITS.maxBytes / 1_000_000} MB.`);
    try {
      const raw = parseCsv(await f.text());
      // Tradovate's Performance export is recognised and its columns filled in automatically.
      const tradovate = normalizeTradovatePerformance(raw);
      const csv = tradovate ?? raw;
      setRecognised(tradovate ? "Tradovate" : null);
      if (tradovate && !platformChoice) setPlatformChoice("Tradovate");
      const m = guessMapping(csv.headers);
      const detected = detectDateFormat(csv.rows.slice(0, 200).map((r) => (m.date === null ? "" : r[m.date] ?? "")));
      setFile({ name: f.name, csv });
      setMapping(m);
      setDateFormat(detected.format);
      setAmbiguous(detected.ambiguous);
    } catch (err) {
      setFileError(err instanceof CsvError ? err.message : "We couldn’t read that file. Save it as CSV (comma-separated) and try again.");
    }
  }

  const built = React.useMemo(() => (file && mapping && latest ? buildImport(file.csv, mapping, dateFormat, latest) : null), [file, mapping, dateFormat, latest]);
  const plan = React.useMemo(
    () => (built && account ? planImport(built, account.account.ledger.days, { fileName: file?.name ?? "", platform, replaceExisting: replace, skipInvalidRows: skipInvalid }) : null),
    [built, account, file, platform, replace, skipInvalid],
  );

  async function save() {
    if (!plan?.payload || !account) return;
    setSaving(true);
    const r = await actions.importCsv(account.account.id, plan.payload);
    setSaving(false);
    setResult(r.ok ? { ok: true, days: r.data?.days ?? 0, trades: r.data?.trades ?? 0 } : { ok: false, error: r.error });
    if (r.ok) {
      setFile(null);
      setMapping(null);
    }
  }

  const setColumn = (key: ColumnKey, value: string) => mapping && setMapping({ ...mapping, [key]: value === "" ? null : Number(value) });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import CSV"
        description="Bring in daily P&L or trades exported from your trading platform. Nothing is saved until you review the preview and confirm."
      />

      {result?.ok ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
          <CheckCircle2 className="size-4 text-accent" aria-hidden />
          <span className="flex-1">Imported {result.days} day{result.days === 1 ? "" : "s"}{result.trades ? ` and ${result.trades} trades` : ""} into {account?.account.nickname}.</span>
          <Link href={`${basePath}/calendar`} className="underline">Open the calendar</Link>
          <Link href={`${basePath}/accounts`} className="underline">My Accounts</Link>
        </div>
      ) : null}
      {result && !result.ok ? <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{result.error}</p> : null}

      {ready && accounts.length === 0 ? (
        <EmptyState title="Add an account first" body="Imports go into one of your accounts." action={<Button asChild><Link href={`${basePath}/accounts?add=1`}>Add an account</Link></Button>} />
      ) : (
        <Card>
          <CardHeader><CardTitle>1. Choose the account and file</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label="Account">
              <Select value={accountId} onChange={(e) => { setAccountId(e.target.value); setResult(null); }} required>
                <option value="">Choose an account…</option>
                {accounts.map((d) => <option key={d.account.id} value={d.account.id}>{d.account.nickname} · {d.account.firm}</option>)}
              </Select>
            </Field>
            <div className="flex flex-col gap-2">
              <Field label="Platform the file came from" hint="Optional, for your records">
                <Select value={platformChoice} onChange={(e) => setPlatformChoice(e.target.value)}>
                  <option value="">Not specified</option>
                  <optgroup label="TradingView brokers">
                    {TRADINGVIEW_BROKERS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </optgroup>
                  <option value={OTHER}>Other…</option>
                </Select>
              </Field>
              {platformChoice === OTHER ? (
                <Input aria-label="Other platform" value={otherPlatform} onChange={(e) => setOtherPlatform(e.target.value)} maxLength={60} placeholder="Type the platform or broker" />
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5 text-xs text-muted">
              <span>CSV file</span>
              <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line px-3 text-sm text-muted hover:border-accent hover:text-fg focus-within:ring-2 focus-within:ring-accent">
                <FileUp className="size-4" aria-hidden />
                <span className="truncate">{file?.name ?? "Choose a .csv file"}</span>
                <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="sr-only" onChange={onFile} />
              </label>
              <span className="text-[11px] text-subtle">Up to {IMPORT_LIMITS.maxRows.toLocaleString()} rows</span>
            </div>
            {fileError ? <p role="alert" className="text-sm text-loss md:col-span-3">{fileError}</p> : null}
            <p className="text-[11px] text-subtle md:col-span-3">
              Broker list from <a href={TRADINGVIEW_BROKERS_SOURCE.url} target="_blank" rel="noopener noreferrer" className="underline">TradingView’s brokers page</a>, checked {TRADINGVIEW_BROKERS_SOURCE.checkedOn}. Availability varies by country; choose Other if yours isn’t listed.
            </p>
            {mode === "demo" ? <p className="text-xs text-subtle md:col-span-3">Demo: the file is read in your browser and the import only lasts until you reset or leave the demo.</p> : null}
          </CardBody>
        </Card>
      )}

      {file && mapping ? (
        <Card>
          <CardHeader>
            <CardTitle>2. Match the columns</CardTitle>
            <span className="text-xs text-subtle">{file.csv.rows.length.toLocaleString()} rows · {file.csv.headers.length} columns</span>
          </CardHeader>
          <CardBody className="space-y-4">
            {recognised ? (
              <p role="status" className="rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm">
                Recognised a {recognised} Performance export, so the columns below are filled in for you. Each row is one closed trade, dated by when it closed (in your Tradovate time zone).
                This file doesn’t include commissions; add them as expenses or use Tradovate’s Cash History if you want net figures.
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field label="Each row is">
                <Select value={mapping.kind} onChange={(e) => setMapping({ ...mapping, kind: e.target.value as ColumnMapping["kind"] })}>
                  <option value="daily">One day’s P&amp;L</option>
                  <option value="trades">One trade (summed into days)</option>
                </Select>
              </Field>
              <Field label="Date format" hint={ambiguous ? "Couldn’t tell from the file — check the preview dates" : "Detected from the file"}>
                <Select value={dateFormat} onChange={(e) => setDateFormat(e.target.value as DateFormat)}>
                  {(Object.keys(DATE_FORMAT_LABEL) as DateFormat[]).map((f) => <option key={f} value={f}>{DATE_FORMAT_LABEL[f]}</option>)}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FIELDS.filter((f) => f.kinds.includes(mapping.kind)).map((f) => (
                <Field key={f.key} label={`${f.label}${f.required ? "" : " (optional)"}`} hint={f.hint}>
                  <Select value={mapping[f.key] === null ? "" : String(mapping[f.key])} onChange={(e) => setColumn(f.key, e.target.value)} className={cn(f.required && mapping[f.key] === null && "border-loss/60")}>
                    <option value="">{f.required ? "Choose a column…" : "Not in this file"}</option>
                    {file.csv.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
            <p className="text-xs text-subtle">FundedHQ uses the calendar date written in the file, with no time-zone conversion. Check that your platform’s export uses the trading day you expect.</p>
          </CardBody>
        </Card>
      ) : null}

      {built && mapping && !missingColumns(mapping).length ? (
        <Card>
          <CardHeader>
            <CardTitle>3. Review and import</CardTitle>
            {!account ? <span className="text-xs text-warn">Choose an account to see how the days fit</span> : null}
          </CardHeader>
          <CardBody className="space-y-4">
            {built.errors.length ? (
              <div role="alert" className="rounded-md border border-loss/30 bg-loss/10 p-3 text-sm">
                <p className="font-medium text-loss">{built.errors.length} row{built.errors.length === 1 ? "" : "s"} need fixing before you can import:</p>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-muted">
                  {built.errors.slice(0, 50).map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
                  {built.errors.length > 50 ? <li>…and {built.errors.length - 50} more.</li> : null}
                </ul>
                <p className="mt-2 text-xs text-subtle">Fix them in the file, or check the column choices and date format above.</p>
                {built.errors.some((e) => e.line === 1) ? null : (
                  <label className="mt-2 flex items-center gap-2 text-sm text-fg">
                    <input type="checkbox" checked={skipInvalid} onChange={(e) => setSkipInvalid(e.target.checked)} className="accent-[var(--color-accent)]" />
                    Skip these rows and import the rest
                  </label>
                )}
              </div>
            ) : null}

            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <li><span className="num font-medium">{built.days.length}</span> <span className="text-muted">days</span></li>
              {built.kind === "trades" ? <li><span className="num font-medium">{built.trades.length}</span> <span className="text-muted">trades</span></li> : null}
              {built.duplicateTrades ? <li><span className="num font-medium">{built.duplicateTrades}</span> <span className="text-muted">repeated trade IDs skipped</span></li> : null}
              {plan ? (Object.entries(plan.counts) as [keyof typeof DAY_PLAN_LABEL, number][]).filter(([, n]) => n).map(([k, n]) => (
                <li key={k}><span className="num font-medium">{n}</span> <span className="text-muted">{DAY_PLAN_LABEL[k].toLowerCase()}</span></li>
              )) : null}
            </ul>

            {plan && (plan.counts.already_imported || plan.counts.replaces_import) ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="accent-[var(--color-accent)]" />
                Replace days already imported (use this to re-import a corrected file)
              </label>
            ) : null}
            {plan?.counts.replaces_manual ? (
              <p className="text-xs text-subtle">For days you also entered by hand, the import is shown instead. Your manual entries are kept, not added on top, so nothing is counted twice.</p>
            ) : null}

            <div className="max-h-80 overflow-auto rounded-md border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-bg-2 text-[11px] text-subtle">
                  <tr><th scope="col" className="px-3 py-2 text-left font-medium">Date</th><th scope="col" className="px-3 py-2 text-right font-medium">Net P&amp;L</th><th scope="col" className="px-3 py-2 text-right font-medium">Trades</th><th scope="col" className="px-3 py-2 text-left font-medium">What happens</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(plan?.rows ?? built.days.map((day) => ({ day, plan: null, existing: null }))).slice(0, 400).map((r) => (
                    <tr key={r.day.date} className={cn((r.plan === "already_imported" || r.plan === "integration_wins") && "text-subtle")}>
                      <td className="px-3 py-1.5">{r.day.date}</td>
                      <td className="px-3 py-1.5 text-right"><Pnl cents={r.day.netPnl} whole={false} /></td>
                      <td className="num px-3 py-1.5 text-right text-muted">{r.day.trades ?? "—"}{r.day.winningTrades !== null && r.day.trades !== null ? ` (${r.day.winningTrades} won)` : ""}</td>
                      <td className="px-3 py-1.5 text-xs text-muted">
                        {r.plan ? DAY_PLAN_LABEL[r.plan] : "—"}
                        {r.existing && r.plan === "replaces_manual" ? ` (manual: ${formatCents(r.existing.netPnl)})` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              {plan && !plan.payload && !built.errors.length ? <span className="text-sm text-muted">There are no new days to import.</span> : null}
              <Button onClick={() => void save()} disabled={!plan?.payload || saving}>
                {saving ? "Importing…" : plan?.payload ? `Import ${plan.payload.days.length} day${plan.payload.days.length === 1 ? "" : "s"}` : "Import"}
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
