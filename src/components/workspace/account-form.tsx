"use client";

import * as React from "react";
import { describeSplit, formatCents, parseMoneyToCents, splitScheduleOf, type AccountType, type DrawdownMethod, type SplitSchedule } from "@/lib/engine";
import { splitsForFirm } from "@/lib/firm-splits";
import { accountTypesForFirm, FIRM_NOTES, FIRM_OPTIONS } from "@/lib/site";
import { TYPE_LABEL, type Account } from "@/lib/demo/model";
import { useWorkspace } from "@/lib/workspace/context";
import { EMPTY_PAYOUT_FIELDS, ILLUSTRATIVE_PAYOUT_FIELDS, fieldsFromRules, rulesFromFields, type PayoutFields } from "@/lib/workspace/payout-form";
import type { AccountDraft } from "@/lib/validation/account";
import type { ActionResult } from "@/lib/validation/result";
import { Button } from "@/components/ui/button";
import { DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/primitives";

const OTHER_FIRM = "__other__";
const CUSTOM_SPLIT = "custom";
const CURRENT_SPLIT = "current";

const dollars = (c: number | null | undefined) => (c === null || c === undefined ? "" : c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const sameSchedule = (a: SplitSchedule | null, b: SplitSchedule | null) => JSON.stringify(a) === JSON.stringify(b);

export function AccountForm({ account, onDone }: { account?: Account; onDone: () => void }) {
  const { actions, today, mode } = useWorkspace();
  const editing = Boolean(account);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const initialFirm = account ? (FIRM_OPTIONS.includes(account.firm) ? account.firm : OTHER_FIRM) : FIRM_OPTIONS[0] ?? "";
  const [firmChoice, setFirmChoice] = React.useState<string>(initialFirm);
  const [type, setType] = React.useState<AccountType>(account?.type ?? "evaluation");
  const [hardDaily, setHardDaily] = React.useState<boolean>(account ? account.drawdownRules.dailyLossHardBreach : Boolean(FIRM_NOTES[initialFirm]?.dailyLossHardBreach));

  const firmSplits = splitsForFirm(firmChoice);
  const existingSchedule = account ? splitScheduleOf(account.payoutRules) : null;
  const initialSplitChoice = (() => {
    if (existingSchedule) {
      const i = firmSplits?.plans.findIndex((p) => sameSchedule(p.schedule, existingSchedule)) ?? -1;
      if (i >= 0) return String(i);
      return existingSchedule.kind === "flat" ? CUSTOM_SPLIT : CURRENT_SPLIT;
    }
    return firmSplits ? String(firmSplits.defaultPlan) : CUSTOM_SPLIT;
  })();
  const [splitChoice, setSplitChoice] = React.useState<string>(initialSplitChoice);
  const [customSplit, setCustomSplit] = React.useState(existingSchedule?.kind === "flat" ? String(existingSchedule.bps / 100) : "90");
  const [payout, setPayout] = React.useState<PayoutFields>(account ? fieldsFromRules(account.payoutRules) : { ...EMPTY_PAYOUT_FIELDS });
  const setP = <K extends keyof PayoutFields>(k: K, v: PayoutFields[K]) => setPayout((p) => ({ ...p, [k]: v }));

  const firmNote = FIRM_NOTES[firmChoice];
  const allowedTypes = accountTypesForFirm(firmChoice === OTHER_FIRM ? "" : firmChoice);

  function chooseFirm(f: string) {
    setFirmChoice(f);
    setHardDaily(Boolean(FIRM_NOTES[f]?.dailyLossHardBreach));
    const fs = splitsForFirm(f);
    setSplitChoice(fs ? String(fs.defaultPlan) : CUSTOM_SPLIT);
    // Keep the account type valid for the new firm (e.g. MFFU has no live accounts).
    if (!accountTypesForFirm(f).includes(type)) setType("evaluation");
  }

  const chosenSchedule: SplitSchedule | null =
    splitChoice === CURRENT_SPLIT
      ? existingSchedule
      : splitChoice === CUSTOM_SPLIT
        ? (() => {
            const bps = Math.round(Number(customSplit) * 100);
            return customSplit.trim() !== "" && Number.isInteger(bps) && bps >= 0 && bps <= 10_000 ? { kind: "flat" as const, bps } : null;
          })()
        : firmSplits?.plans[Number(splitChoice)]?.schedule ?? null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const money = (k: string) => (text(k) === "" ? null : parseMoneyToCents(text(k)));

    const firm = firmChoice === OTHER_FIRM ? text("otherFirm") : firmChoice;
    const size = money("size");
    const start = text("startingBalance") === "" ? size : money("startingBalance");
    const maxDd = money("maxDrawdown");
    const stopsAt = money("trailingStopsAt");
    const daily = money("dailyLoss");
    const target = money("profitTarget");
    const fees = editing ? 0 : money("fees") ?? 0;
    const count = editing ? 1 : Number(text("count") || "1");

    if (!firm) return setError("Choose or type the prop firm.");
    if (!text("nickname")) return setError("Enter a nickname.");
    if (size === null || size <= 0) return setError("Enter an account size greater than zero.");
    if (start === null) return setError("Starting balance must be a dollar amount.");
    if (maxDd === null || maxDd <= 0) return setError("Enter a maximum drawdown greater than zero.");
    if (text("trailingStopsAt") && stopsAt === null) return setError("The trailing stop level must be a dollar amount.");
    if (text("dailyLoss") && (daily === null || daily <= 0)) return setError("Daily loss limit must be greater than zero, or left blank.");
    if (hardDaily && daily === null) return setError("Enter the daily loss limit, since hitting it is a hard breach for this account.");
    if (fees < 0) return setError("Fees can’t be negative.");
    if (!Number.isInteger(count) || count < 1 || count > 50) return setError("Add between 1 and 50 accounts at a time.");

    let payoutRules: AccountDraft["payoutRules"] = null;
    if (type !== "evaluation") {
      if (chosenSchedule === null) return setError("Enter a profit split between 0% and 100%.");
      const built = rulesFromFields(payout, chosenSchedule);
      if (!built.ok) return setError(built.error);
      payoutRules = built.rules;
    }

    const plan = text("plan") || (splitChoice !== CUSTOM_SPLIT && splitChoice !== CURRENT_SPLIT ? firmSplits?.plans[Number(splitChoice)]?.plan ?? "" : "");
    const draft: AccountDraft = {
      nickname: text("nickname"),
      identifier: text("identifier"),
      firm,
      plan,
      type,
      platform: text("platform"),
      purchaseDate: text("purchaseDate") || today || null,
      activationDate: type === "evaluation" ? null : text("activationDate") || account?.activationDate || today || null,
      accountSize: size,
      startingBalance: start,
      drawdownRules: {
        method: text("method") as DrawdownMethod,
        maxDrawdown: maxDd,
        trailingStopsAt: stopsAt,
        dailyLossLimit: daily,
        basis: text("basis") === "equity" ? "equity" : "balance",
        withdrawalResetsHighWater: f.get("withdrawalReset") === "on",
        dailyLossHardBreach: hardDaily && daily !== null,
      },
      payoutRules,
      profitTarget: type === "evaluation" ? target : null,
      minTradingDaysToPass: type === "evaluation" && text("minDays") ? Number(text("minDays")) : null,
      feesPaid: fees,
      notes: text("notes"),
    };

    setPending(true);
    setError(null);
    let result: ActionResult;
    try {
      result = account ? await actions.updateAccount(account.id, draft) : await actions.addAccounts(draft, count);
    } catch {
      result = { ok: false, error: "Something went wrong saving the account. Try again." };
    }
    setPending(false);
    if (!result.ok) return setError(result.error);
    onDone();
  }

  const rules = account?.drawdownRules;
  return (
    <DialogContent
      title={editing ? `Edit ${account!.nickname}` : "Add accounts"}
      description={
        mode === "demo"
          ? "Simulated demo accounts. Nothing is saved."
          : editing
            ? "Changes apply to all of this account’s calculations."
            : "Enter the rules from your firm’s dashboard. Leave a payout rule blank if you don’t know it."
      }
      className="w-[min(680px,96vw)]"
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prop firm">
            <Select name="firm" value={firmChoice} onChange={(e) => chooseFirm(e.target.value)}>
              {FIRM_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
              <option value={OTHER_FIRM}>Other…</option>
            </Select>
          </Field>
          {firmChoice === OTHER_FIRM ? (
            <Field label="Firm name"><Input name="otherFirm" required placeholder="Type the firm’s name" defaultValue={account && !FIRM_OPTIONS.includes(account.firm) ? account.firm : ""} /></Field>
          ) : null}
          <Field label="Nickname"><Input name="nickname" required placeholder="e.g. Eval A" defaultValue={account?.nickname} /></Field>
          <Field label="Account identifier" hint={editing ? undefined : "Numbered automatically when adding several"}><Input name="identifier" placeholder="Optional" defaultValue={account?.identifier} /></Field>
          <Field label="Account type">
            <Select name="type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {allowedTypes.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
          </Field>
          <Field label="Plan"><Input name="plan" placeholder="e.g. 50K" defaultValue={account?.plan} /></Field>
          <Field label="Trading platform"><Input name="platform" placeholder="Optional" defaultValue={account?.platform} /></Field>
          <Field label="Purchase date"><Input name="purchaseDate" type="date" defaultValue={account?.purchaseDate || today} /></Field>
          <Field label="Account size ($)"><Input name="size" inputMode="decimal" defaultValue={account ? dollars(account.accountSize) : "50000"} /></Field>
          <Field label="Starting balance ($)" hint="Blank = account size"><Input name="startingBalance" inputMode="decimal" defaultValue={account && account.ledger.startingBalance !== account.accountSize ? dollars(account.ledger.startingBalance) : ""} /></Field>
          {!editing ? <Field label="Fees paid per account ($)" hint="Evaluation and activation fees"><Input name="fees" inputMode="decimal" defaultValue="0" /></Field> : null}
        </div>

        <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs text-muted">Drawdown rules</legend>
          <Field label="Method">
            <Select name="method" defaultValue={rules?.method ?? "eod_trailing"}>
              <option value="eod_trailing">End-of-day trailing</option>
              <option value="intraday_trailing">Intraday trailing</option>
              <option value="static">Static</option>
            </Select>
          </Field>
          <Field label="Maximum drawdown ($)"><Input name="maxDrawdown" inputMode="decimal" defaultValue={rules ? dollars(rules.maxDrawdown) : "2500"} /></Field>
          <Field label="Trailing stops at ($)" hint="Balance where it stops moving; blank if never"><Input name="trailingStopsAt" inputMode="decimal" placeholder="e.g. 50100" defaultValue={dollars(rules?.trailingStopsAt)} /></Field>
          <Field label="Daily loss limit ($)" hint="Leave blank if none"><Input name="dailyLoss" inputMode="decimal" defaultValue={dollars(rules?.dailyLossLimit)} /></Field>
          <label className="flex items-start gap-2 text-sm text-muted sm:col-span-2">
            <input type="checkbox" checked={hardDaily} onChange={(e) => setHardDaily(e.target.checked)} className="mt-0.5 size-4 accent-[#34D399]" />
            Hitting the daily loss limit is a hard breach (the account fails, not just locks for the day)
          </label>
          <details className="sm:col-span-2">
            <summary className="cursor-pointer text-xs text-muted">Advanced</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Threshold measured on">
                <Select name="basis" defaultValue={rules?.basis ?? "balance"}>
                  <option value="balance">Balance</option>
                  <option value="equity">Equity (includes open P&amp;L)</option>
                </Select>
              </Field>
              <label className="flex items-start gap-2 self-end text-sm text-muted">
                <input type="checkbox" name="withdrawalReset" defaultChecked={rules?.withdrawalResetsHighWater ?? false} className="mt-0.5 size-4 accent-[#34D399]" />
                Drawdown trails from the new balance after a payout
              </label>
            </div>
          </details>
        </fieldset>
        {firmNote ? (
          <div className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
            <span className="font-medium">{firmChoice}:</span> {firmNote.text}
            <div className="mt-0.5 text-warn/80">
              Source:{" "}
              {firmNote.sourceUrl ? <a href={firmNote.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">{firmNote.source}</a> : firmNote.source}
              {firmNote.verifiedOn ? ` · checked ${firmNote.verifiedOn}` : ""}
            </div>
          </div>
        ) : null}

        {type === "evaluation" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Profit target ($)"><Input name="profitTarget" inputMode="decimal" defaultValue={account ? dollars(account.profitTarget) : "3000"} /></Field>
            <Field label="Minimum trading days"><Input name="minDays" inputMode="numeric" defaultValue={account?.minTradingDaysToPass ?? (account ? "" : "5")} /></Field>
          </div>
        ) : (
          <fieldset className="space-y-3 rounded-md border border-line p-3">
            <legend className="px-1 text-xs text-muted">Payout rules</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Profit split (you keep)" hint={firmSplits ? `${firmSplits.source.kind === "official" ? "From" : "Reported by"} ${firmSplits.source.label}` : "No published split on file for this firm"}>
                <Select value={splitChoice} onChange={(e) => setSplitChoice(e.target.value)}>
                  {existingSchedule && splitChoice === CURRENT_SPLIT ? <option value={CURRENT_SPLIT}>Current — {describeSplit(existingSchedule)}</option> : null}
                  {firmSplits?.plans.map((p, i) => <option key={p.plan} value={String(i)}>{p.plan} — {describeSplit(p.schedule)}</option>)}
                  <option value={CUSTOM_SPLIT}>Custom %</option>
                </Select>
              </Field>
              {splitChoice === CUSTOM_SPLIT ? <Field label="Your split (%)"><Input inputMode="decimal" value={customSplit} onChange={(e) => setCustomSplit(e.target.value)} /></Field> : null}
            </div>
            {firmSplits?.caveat && splitChoice !== CUSTOM_SPLIT ? <p className="text-xs text-warn">{firmSplits.caveat}</p> : null}
            <p className="text-[11px] text-subtle">Blank = unknown (payout estimates will say “Unable to verify”). 0 = no requirement.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Minimum payout ($)"><Input inputMode="decimal" value={payout.minPayout} onChange={(e) => setP("minPayout", e.target.value)} /></Field>
              <Field label="Maximum payout ($)">
                <Input inputMode="decimal" value={payout.maxPayout} disabled={payout.noMaxPayout} onChange={(e) => setP("maxPayout", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={payout.noMaxPayout} onChange={(e) => setP("noMaxPayout", e.target.checked)} className="size-3.5 accent-[#34D399]" /> No maximum</span>
              </Field>
              <Field label="Safety buffer ($)" hint="Profit that must stay in the account"><Input inputMode="decimal" value={payout.safetyBuffer} onChange={(e) => setP("safetyBuffer", e.target.value)} /></Field>
              <Field label="Trading days required"><Input inputMode="numeric" value={payout.requiredTradingDays} onChange={(e) => setP("requiredTradingDays", e.target.value)} /></Field>
              <Field label="Winning days required"><Input inputMode="numeric" value={payout.requiredWinningDays} onChange={(e) => setP("requiredWinningDays", e.target.value)} /></Field>
              <Field label="Winning day = at least ($)"><Input inputMode="decimal" value={payout.minWinningDayProfit} onChange={(e) => setP("minWinningDayProfit", e.target.value)} /></Field>
              <Field label="Consistency limit (%)" hint="Largest day ÷ net profit">
                <Input inputMode="decimal" value={payout.consistencyPct} disabled={payout.noConsistency} onChange={(e) => setP("consistencyPct", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={payout.noConsistency} onChange={(e) => setP("noConsistency", e.target.checked)} className="size-3.5 accent-[#34D399]" /> No consistency rule</span>
              </Field>
              <Field label="Days between payouts"><Input inputMode="numeric" value={payout.payoutFrequencyDays} onChange={(e) => setP("payoutFrequencyDays", e.target.value)} /></Field>
              <Field label="Maximum number of payouts">
                <Input inputMode="numeric" value={payout.maxPayoutCount} disabled={payout.noMaxPayoutCount} onChange={(e) => setP("maxPayoutCount", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={payout.noMaxPayoutCount} onChange={(e) => setP("noMaxPayoutCount", e.target.checked)} className="size-3.5 accent-[#34D399]" /> No limit</span>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={payout.countsResetAfterPayout} onChange={(e) => setP("countsResetAfterPayout", e.target.checked)} className="size-4 accent-[#34D399]" />
              Day counts and consistency restart after each payout
            </label>
            {mode === "demo" ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setPayout({ ...ILLUSTRATIVE_PAYOUT_FIELDS })}>Fill with illustrative demo values</Button>
            ) : null}
          </fieldset>
        )}

        <Field label="Notes"><Input name="notes" placeholder="Optional" defaultValue={account?.notes} /></Field>
        {!editing ? <Field label="Number of identical accounts" hint="Up to 50"><Input name="count" inputMode="numeric" defaultValue="1" className="max-w-32" /></Field> : null}
        {editing && account!.feesPaid > 0 ? <p className="text-xs text-subtle">Fees recorded for this account: {formatCents(account!.feesPaid)}. Add or change fees on the Expenses page, linked to this account.</p> : null}
        {error ? <p role="alert" className="text-sm text-loss">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Add accounts"}</Button>
        </div>
      </form>
    </DialogContent>
  );
}
