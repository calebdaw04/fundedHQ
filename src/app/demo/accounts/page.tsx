"use client";

import * as React from "react";
import { Archive, ArchiveRestore, Copy, MoreHorizontal, Plus, Trash2, Wallet, PencilLine, XCircle } from "lucide-react";
import { useDemo } from "@/lib/demo/store";
import { TYPE_LABEL, type Account, type DerivedAccount } from "@/lib/demo/model";
import {
  describeSplit,
  formatCents,
  parseMoneyToCents,
  priorPayouts,
  splitForPayout,
  splitScheduleOf,
  type AccountType,
  type DrawdownMethod,
  type PayoutRuleSet,
  type SplitSchedule,
} from "@/lib/engine";
import { splitsForFirm } from "@/lib/firm-splits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Card, Field, Input, Select } from "@/components/ui/primitives";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { AccountStatusBadge, AccountTypeBadge, DrawdownCell, Pnl } from "@/components/app/status";
import { shortDate } from "@/lib/utils";
import { accountTypesForFirm, FIRM_NOTES, FIRM_OPTIONS } from "@/lib/site";

type Modal =
  | { kind: "add" }
  | { kind: "balance"; d: DerivedAccount }
  | { kind: "payout"; d: DerivedAccount }
  | { kind: "delete"; d: DerivedAccount }
  | null;

export default function AccountsPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { ready, derived, dispatch } = useDemo();
  // "Add account" links elsewhere open this page with ?add=1.
  const { add } = React.use(searchParams);
  const [modal, setModal] = React.useState<Modal>(add === "1" ? { kind: "add" } : null);
  const [showArchived, setShowArchived] = React.useState(false);
  const [showBreached, setShowBreached] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const rows = derived
    .filter((d) => showArchived || !d.account.archived)
    .filter((d) => showBreached || !d.breached)
    .filter((d) => !query || `${d.account.nickname} ${d.account.identifier} ${d.account.firm}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Accounts"
        description="Create, update, duplicate, archive and delete accounts. Breached accounts are hidden here and removed from the dashboard."
        actions={<Button size="sm" className="h-9" onClick={() => setModal({ kind: "add" })}><Plus /> Add accounts</Button>}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Input placeholder="Search accounts" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 max-w-xs" aria-label="Search accounts" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 accent-[#34D399]" />
          Show archived
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showBreached} onChange={(e) => setShowBreached(e.target.checked)} className="size-4 accent-[#34D399]" />
          Show breached ({derived.filter((d) => d.breached).length})
        </label>
      </div>

      {!ready ? (
        <div className="h-72 animate-pulse rounded-lg bg-card" />
      ) : rows.length === 0 ? (
        <EmptyState title="No accounts" body="Add your first simulated account to see drawdown and payout calculations." action={<Button onClick={() => setModal({ kind: "add" })}><Plus /> Add accounts</Button>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="border-b border-line text-left text-xs text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 text-right font-medium">Size</th>
                <th className="px-3 py-2.5 text-right font-medium">Balance</th>
                <th className="px-3 py-2.5 text-right font-medium">P&amp;L</th>
                <th className="px-3 py-2.5 font-medium">Drawdown</th>
                <th className="px-3 py-2.5 text-right font-medium">Days</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Updated</th>
                <th className="px-2 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((d) => (
                <tr key={d.account.id} className={d.account.archived || d.breached ? "opacity-60" : undefined}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium">{d.account.nickname}<AccountTypeBadge type={d.account.type} /></div>
                    <div className="text-[11px] text-subtle">{d.account.firm} · {d.account.identifier}</div>
                  </td>
                  <td className="px-3 py-3 text-muted">{TYPE_LABEL[d.account.type]}</td>
                  <td className="num px-3 py-3 text-right">{formatCents(d.account.accountSize, { whole: true })}</td>
                  <td className="num px-3 py-3 text-right">{formatCents(d.drawdown.balance)}</td>
                  <td className="px-3 py-3 text-right"><Pnl cents={d.accountPnl} whole={false} /></td>
                  <td className="px-3 py-3"><DrawdownCell dd={d.drawdown} /></td>
                  <td className="num px-3 py-3 text-right text-muted">{d.tradingDays}<span className="text-subtle"> / {d.winningDays}W</span></td>
                  <td className="px-3 py-3">
                    <AccountStatusBadge status={d.status} />
                    {d.breachReason ? (
                      <div className="mt-1 text-[11px] text-subtle">{d.breachReason === "threshold" ? "Hit max drawdown" : d.breachReason === "daily_loss" ? `Hit daily loss limit (hard breach) on ${shortDate(d.drawdown.dailyLossBreachDate)}` : "Marked by you"}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-xs text-subtle">
                    {shortDate(d.account.updatedAt.slice(0, 10))}
                    <div>{d.account.dataSource === "demo" ? "Demo data" : "Manual"}</div>
                  </td>
                  <td className="px-2 py-3"><RowMenu d={d} onOpen={setModal} dispatch={dispatch} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={modal !== null} onOpenChange={(o) => !o && setModal(null)}>
        {modal?.kind === "add" ? <AddAccountsForm onDone={() => setModal(null)} /> : null}
        {modal?.kind === "balance" ? <BalanceForm d={modal.d} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "payout" ? <PayoutForm d={modal.d} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "delete" ? (
          <DialogContent title={`Delete ${modal.d.account.nickname}?`} description="This removes the account and its history from the demo. Archive it instead to keep the history.">
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button variant="danger" onClick={() => { dispatch({ type: "remove", id: modal.d.account.id }); setModal(null); }}>Delete account</Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function RowMenu({ d, onOpen, dispatch }: { d: DerivedAccount; onOpen: (m: Modal) => void; dispatch: ReturnType<typeof useDemo>["dispatch"] }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const item = (icon: React.ReactNode, label: string, fn: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); fn(); }} className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-card-hover ${danger ? "text-loss" : ""}`}>
      {icon} {label}
    </button>
  );
  const id = d.account.id;
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" aria-label={`Actions for ${d.account.nickname}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal />
      </Button>
      {open ? (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-52 rounded-md border border-line bg-bg-2 p-1 shadow-xl [&_svg]:size-4">
          {item(<PencilLine />, "Update balance / P&L", () => onOpen({ kind: "balance", d }))}
          {d.account.type !== "evaluation" ? item(<Wallet />, "Record payout", () => onOpen({ kind: "payout", d })) : null}
          {item(<Copy />, "Duplicate", () => dispatch({ type: "duplicate", id }))}
          {d.breachReason === "threshold" || d.breachReason === "daily_loss" ? null : item(<XCircle />, d.account.failed ? "Mark not breached" : "Mark breached", () => dispatch({ type: "markFailed", id, failed: !d.account.failed }))}
          {d.account.archived
            ? item(<ArchiveRestore />, "Unarchive", () => dispatch({ type: "archive", id, archived: false }))
            : item(<Archive />, "Archive", () => dispatch({ type: "archive", id, archived: true }))}
          {item(<Trash2 />, "Delete", () => onOpen({ kind: "delete", d }), true)}
        </div>
      ) : null}
    </div>
  );
}

const OTHER_FIRM = "__other__";
const CUSTOM_SPLIT = "custom";

/** Payout rules with nothing confirmed yet: estimates show "Unable to verify". */
const UNKNOWN_PAYOUT: PayoutRuleSet = {
  profitSplitBps: null,
  splitSchedule: null,
  minPayout: null,
  maxPayout: null,
  requiredTradingDays: null,
  requiredWinningDays: null,
  minWinningDayProfit: null,
  payoutFrequencyDays: null,
  consistency: null,
  safetyBuffer: null,
  maxPayoutCount: null,
  countsResetAfterPayout: false,
};

const ILLUSTRATIVE_PAYOUT: PayoutRuleSet = {
  profitSplitBps: 9_000,
  minPayout: 50_000,
  maxPayout: 200_000,
  requiredTradingDays: 5,
  requiredWinningDays: 5,
  minWinningDayProfit: 5_000,
  payoutFrequencyDays: "none",
  consistency: { maxLargestDayBps: 3_000, period: "since_last_payout", qualifyingDayMinimum: 0 },
  safetyBuffer: 10_000,
  maxPayoutCount: "none",
  countsResetAfterPayout: true,
};

function AddAccountsForm({ onDone }: { onDone: () => void }) {
  const { dispatch, today } = useDemo();
  const [error, setError] = React.useState<string | null>(null);
  const [type, setType] = React.useState<AccountType>("evaluation");
  const [firmChoice, setFirmChoice] = React.useState<string>(FIRM_OPTIONS[0] ?? "");
  const [hardDaily, setHardDaily] = React.useState<boolean>(Boolean(FIRM_NOTES[FIRM_OPTIONS[0] ?? ""]?.dailyLossHardBreach));
  const firmNote = FIRM_NOTES[firmChoice];
  const firmSplits = splitsForFirm(firmChoice);
  const [splitChoice, setSplitChoice] = React.useState<string>(firmSplits ? String(firmSplits.defaultPlan) : CUSTOM_SPLIT);
  const [customSplit, setCustomSplit] = React.useState("90");
  const chooseFirm = (f: string) => {
    setFirmChoice(f);
    setHardDaily(Boolean(FIRM_NOTES[f]?.dailyLossHardBreach));
    const fs = splitsForFirm(f);
    setSplitChoice(fs ? String(fs.defaultPlan) : CUSTOM_SPLIT);
    // Keep the account type valid for the new firm (e.g. MFFU has no live accounts).
    if (!accountTypesForFirm(f).includes(type)) setType("evaluation");
  };
  const allowedTypes = accountTypesForFirm(firmChoice === OTHER_FIRM ? "" : firmChoice);
  const chosenSchedule: SplitSchedule | null =
    splitChoice === CUSTOM_SPLIT
      ? (() => {
          const bps = Math.round(Number(customSplit) * 100);
          return Number.isInteger(bps) && bps >= 0 && bps <= 10_000 && customSplit.trim() !== "" ? { kind: "flat", bps } : null;
        })()
      : firmSplits?.plans[Number(splitChoice)]?.schedule ?? null;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const money = (k: string) => (text(k) === "" ? null : parseMoneyToCents(text(k)));
    const size = money("size");
    const maxDd = money("maxDrawdown");
    const stopsAt = money("trailingStopsAt");
    const daily = money("dailyLoss");
    const target = money("profitTarget");
    const fees = money("fees") ?? 0;
    const count = Number(text("count") || "1");
    const method = text("method") as DrawdownMethod;

    const firm = firmChoice === OTHER_FIRM ? text("otherFirm") : firmChoice;
    if (!firm || !text("nickname")) return setError("Firm and nickname are required.");
    if (size === null || size <= 0) return setError("Enter an account size greater than zero.");
    if (maxDd === null || maxDd <= 0) return setError("Enter a maximum drawdown greater than zero.");
    if (text("dailyLoss") && (daily === null || daily <= 0)) return setError("Daily loss limit must be greater than zero, or left blank.");
    if (type !== "evaluation" && chosenSchedule === null) return setError("Enter a profit split between 0% and 100%.");
    if (hardDaily && daily === null) return setError("Enter the daily loss limit, since hitting it is a hard breach for this account.");
    if (text("trailingStopsAt") && stopsAt === null) return setError("The trailing stop level must be a dollar amount.");
    if (!Number.isInteger(count) || count < 1 || count > 50) return setError("Create between 1 and 50 accounts at a time.");

    const template: Omit<Account, "id" | "updatedAt"> = {
      nickname: text("nickname"),
      identifier: text("identifier") || text("nickname").toUpperCase().replace(/\s+/g, "-"),
      firm,
      type,
      platform: text("platform") || "Not set",
      purchaseDate: today,
      activationDate: type === "evaluation" ? null : today,
      accountSize: size,
      ledger: { startingBalance: size, days: [], payouts: [] },
      drawdownRules: { method, maxDrawdown: maxDd, trailingStopsAt: stopsAt, dailyLossLimit: daily, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: hardDaily && daily !== null },
      payoutRules:
        type === "evaluation"
          ? null
          : {
              ...(f.get("illustrativePayout") ? ILLUSTRATIVE_PAYOUT : UNKNOWN_PAYOUT),
              profitSplitBps: chosenSchedule?.kind === "flat" ? chosenSchedule.bps : null,
              splitSchedule: chosenSchedule,
            },
      plan: text("plan") || (splitChoice !== CUSTOM_SPLIT ? firmSplits?.plans[Number(splitChoice)]?.plan ?? "Custom" : "Custom"),
      profitTarget: type === "evaluation" ? target : null,
      minTradingDaysToPass: type === "evaluation" && text("minDays") ? Number(text("minDays")) : null,
      feesPaid: Math.max(0, fees),
      failed: false,
      archived: false,
      notes: "",
      dataSource: "manual",
    };
    dispatch({ type: "add", template, count });
    onDone();
  }

  return (
    <DialogContent title="Add accounts" description="Simulated demo accounts. Enter your own rule values; nothing is saved.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prop firm">
            <Select name="firm" value={firmChoice} onChange={(e) => chooseFirm(e.target.value)}>
              {FIRM_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
              <option value={OTHER_FIRM}>Other…</option>
            </Select>
          </Field>
          {firmChoice === OTHER_FIRM ? (
            <Field label="Firm name"><Input name="otherFirm" required placeholder="Type the firm’s name" autoFocus /></Field>
          ) : null}
          <Field label="Plan"><Input name="plan" placeholder="e.g. 50K" /></Field>
          <Field label="Nickname"><Input name="nickname" required placeholder="e.g. Eval A" /></Field>
          <Field label="Account identifier" hint="Numbered automatically when adding several"><Input name="identifier" placeholder="Optional" /></Field>
          <Field label="Account type">
            <Select name="type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {allowedTypes.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
          </Field>
          <Field label="Trading platform"><Input name="platform" placeholder="Optional" /></Field>
          <Field label="Account size ($)"><Input name="size" inputMode="decimal" defaultValue="50000" /></Field>
          <Field label="Fees paid per account ($)"><Input name="fees" inputMode="decimal" defaultValue="0" /></Field>
        </div>
        <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs text-muted">Drawdown rules</legend>
          <Field label="Method">
            <Select name="method" defaultValue="eod_trailing">
              <option value="eod_trailing">End-of-day trailing</option>
              <option value="intraday_trailing">Intraday trailing</option>
              <option value="static">Static</option>
            </Select>
          </Field>
          <Field label="Maximum drawdown ($)"><Input name="maxDrawdown" inputMode="decimal" defaultValue="2500" /></Field>
          <Field label="Trailing stops at ($)" hint="Leave blank if it never stops"><Input name="trailingStopsAt" inputMode="decimal" placeholder="e.g. 50100" /></Field>
          <Field label="Daily loss limit ($)" hint="Leave blank if none"><Input name="dailyLoss" inputMode="decimal" /></Field>
          <label className="flex items-start gap-2 text-sm text-muted sm:col-span-2">
            <input type="checkbox" checked={hardDaily} onChange={(e) => setHardDaily(e.target.checked)} className="mt-0.5 size-4 accent-[#34D399]" />
            Hitting the daily loss limit is a hard breach (the account fails, not just locks for the day)
          </label>
        </fieldset>
        {firmNote ? (
          <div className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
            <span className="font-medium">{firmChoice}:</span> {firmNote.text}
            <div className="mt-0.5 text-warn/80">
              Source:{" "}
              {firmNote.sourceUrl ? (
                <a href={firmNote.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">{firmNote.source}</a>
              ) : firmNote.source}
              {firmNote.verifiedOn ? ` · checked ${firmNote.verifiedOn}` : ""}
            </div>
          </div>
        ) : null}
        {type === "evaluation" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Profit target ($)"><Input name="profitTarget" inputMode="decimal" defaultValue="3000" /></Field>
            <Field label="Minimum trading days"><Input name="minDays" inputMode="numeric" defaultValue="5" /></Field>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Profit split (you keep)" hint={firmSplits ? `${firmSplits.source.kind === "official" ? "From" : "Reported by"} ${firmSplits.source.label}` : "No published split on file for this firm"}>
                <Select value={splitChoice} onChange={(e) => setSplitChoice(e.target.value)}>
                  {firmSplits?.plans.map((p, i) => (
                    <option key={p.plan} value={String(i)}>{p.plan} — {describeSplit(p.schedule)}</option>
                  ))}
                  <option value={CUSTOM_SPLIT}>Custom %</option>
                </Select>
              </Field>
              {splitChoice === CUSTOM_SPLIT ? (
                <Field label="Your split (%)"><Input inputMode="decimal" value={customSplit} onChange={(e) => setCustomSplit(e.target.value)} /></Field>
              ) : null}
            </div>
            {firmSplits?.caveat && splitChoice !== CUSTOM_SPLIT ? <p className="text-xs text-warn">{firmSplits.caveat}</p> : null}
            <label className="flex items-start gap-2 text-sm text-muted">
              <input type="checkbox" name="illustrativePayout" defaultChecked className="mt-0.5 size-4 accent-[#34D399]" />
              Fill the other payout rules (minimums, buffer, days) with illustrative values. Untick to see how missing rules show “Unable to verify eligibility”.
            </label>
          </div>
        )}
        <Field label="Number of identical accounts" hint="Up to 50"><Input name="count" inputMode="numeric" defaultValue="1" className="max-w-32" /></Field>
        {error ? <p role="alert" className="text-sm text-loss">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit">Add accounts</Button>
        </div>
      </form>
    </DialogContent>
  );
}

function BalanceForm({ d, onDone }: { d: DerivedAccount; onDone: () => void }) {
  const { dispatch, today } = useDemo();
  const [mode, setMode] = React.useState<"pnl" | "balance">("pnl");
  const [error, setError] = React.useState<string | null>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const date = String(f.get("date") ?? today);
    const value = parseMoneyToCents(String(f.get("value") ?? ""));
    if (value === null) return setError("Enter a dollar amount.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("Pick a date that isn’t in the future.");
    if (mode === "pnl") dispatch({ type: "logDay", id: d.account.id, date, netPnl: value });
    else dispatch({ type: "setBalance", id: d.account.id, date, balance: value, currentBalance: d.drawdown.balance });
    onDone();
  }

  return (
    <DialogContent title={`Update ${d.account.nickname}`} description={`Current simulated balance ${formatCents(d.drawdown.balance)}.`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-md border border-line p-1" role="radiogroup" aria-label="Update type">
          {(["pnl", "balance"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`h-8 rounded text-sm ${mode === m ? "bg-card text-fg" : "text-muted"}`}>
              {m === "pnl" ? "Log a day’s P&L" : "Set current balance"}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date"><Input name="date" type="date" defaultValue={today} max={today} /></Field>
          <Field label={mode === "pnl" ? "Net P&L for the day ($)" : "Balance ($)"} hint={mode === "pnl" ? "Losses as negative. Replaces any entry for that date." : "The difference is recorded as that day’s P&L."}>
            <Input name="value" inputMode="decimal" autoFocus />
          </Field>
        </div>
        {error ? <p role="alert" className="text-sm text-loss">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit">Save</Button>
        </div>
      </form>
    </DialogContent>
  );
}

function PayoutForm({ d, onDone }: { d: DerivedAccount; onDone: () => void }) {
  const { dispatch, today } = useDemo();
  const [error, setError] = React.useState<string | null>(null);
  const [gross, setGross] = React.useState(d.payout?.maxWithdrawableNow ? String(d.payout.maxWithdrawableNow / 100) : "");
  const schedule = splitScheduleOf(d.account.payoutRules);
  const grossCents = parseMoneyToCents(gross);
  const expected = schedule && grossCents !== null && grossCents > 0 ? splitForPayout(schedule, priorPayouts(d.account.ledger.payouts), grossCents) : null;
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const gross = parseMoneyToCents(String(f.get("gross") ?? ""));
    const netText = String(f.get("net") ?? "").trim();
    const net = netText ? parseMoneyToCents(netText) : null;
    if (gross === null || gross <= 0) return setError("Enter the amount withdrawn.");
    if (netText && (net === null || net < 0)) return setError("Cash received must be a positive amount, or left blank.");
    dispatch({ type: "recordPayout", id: d.account.id, date: String(f.get("date") ?? today), grossAmount: gross, netReceived: net });
    onDone();
  }
  return (
    <DialogContent title={`Record payout · ${d.account.nickname}`} description="Gross is the amount taken from the account; cash received is what reached you after the split and fees.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date"><Input name="date" type="date" defaultValue={today} max={today} /></Field>
          <Field label="Gross withdrawn ($)"><Input name="gross" inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} /></Field>
          <Field label="Cash received ($)" hint={expected ? `Blank = ${formatCents(expected.traderShare)}` : "Blank = gross × split"}><Input name="net" inputMode="decimal" placeholder={expected ? (expected.traderShare / 100).toFixed(2) : undefined} /></Field>
        </div>
        <p className="text-sm text-muted" aria-live="polite">
          {expected
            ? <>At a {expected.description} split you receive <span className="num font-medium text-accent">{formatCents(expected.traderShare)}</span>{schedule && schedule.kind !== "flat" ? ` (${describeSplit(schedule)})` : ""}.</>
            : schedule ? "Enter the gross amount to see what you receive." : "This account has no profit split on file, so enter the cash you received."}
        </p>
        {error ? <p role="alert" className="text-sm text-loss">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit">Record payout</Button>
        </div>
      </form>
    </DialogContent>
  );
}
