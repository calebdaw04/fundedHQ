"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { cashflow, centsToCsv, firmLifetime, toCsv, UNLINKED, type CashflowGroup, type FirmLifetime } from "@/lib/analytics";
import { addDays, formatBps, formatCents, parseMoneyToCents, type IsoDate } from "@/lib/engine";
import { EXPENSE_CATEGORIES, EXPENSE_LABEL, type Expense, type ExpenseCategory } from "@/lib/demo/model";
import { FIRM_OPTIONS } from "@/lib/site";
import type { ExpenseInput } from "@/lib/validation/expense";
import type { ActionResult } from "@/lib/validation/result";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { EmptyState, Kpi, PageHeader } from "@/components/app/page-header";
import { Pnl } from "@/components/app/status";
import { downloadText } from "./filters";
import { ImportReceipts } from "./import-receipts";
import { shortDate } from "@/lib/utils";

type Range = "month" | "3m" | "ytd" | "all";
const RANGE_LABEL: Record<Range, string> = { month: "This month", "3m": "Last 3 months", ytd: "This year", all: "All time" };

function rangeFrom(today: IsoDate, r: Range): IsoDate | null {
  if (r === "month") return `${today.slice(0, 7)}-01`;
  if (r === "3m") return addDays(today, -91);
  if (r === "ytd") return `${today.slice(0, 4)}-01-01`;
  return null;
}

type Modal = { kind: "add" } | { kind: "edit"; expense: Expense } | { kind: "delete"; expense: Expense } | null;

export function ExpensesView() {
  const { ready, derived, expenses, receivedPayouts, today, actions, basePath, mode } = useWorkspace();
  const [range, setRange] = React.useState<Range>("all");
  const [category, setCategory] = React.useState<ExpenseCategory | "">("");
  const [firm, setFirm] = React.useState("");
  const [modal, setModal] = React.useState<Modal>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const from = ready ? rangeFrom(today, range) : null;
  const names = React.useMemo(() => new Map(derived.map((d) => [d.account.id, d.account.nickname])), [derived]);

  const cf = React.useMemo(() => (ready ? cashflow(derived, expenses, { from, to: today, includeUnlinkedCosts: true, receivedPayouts }) : null), [ready, derived, expenses, receivedPayouts, from, today]);
  const firmOf = React.useMemo(() => new Map(derived.map((d) => [d.account.id, d.account.firm])), [derived]);
  const lifetime = React.useMemo(() => (ready ? firmLifetime(derived, expenses, receivedPayouts) : []), [ready, derived, expenses, receivedPayouts]);
  const list = React.useMemo(
    () =>
      expenses
        .filter((e) => (!from || e.date >= from) && (!category || e.category === category) && (!firm || (e.accountId !== null ? firmOf.get(e.accountId) : e.firm) === firm))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [expenses, from, category, firm, firmOf],
  );

  function exportExpenses() {
    const rows = [["Date", "Category", "Description", "Account", "Amount (USD)"], ...list.map((e) => [e.date, EXPENSE_LABEL[e.category], e.description, e.accountId ? names.get(e.accountId) ?? "Deleted account" : "", centsToCsv(e.amount)])];
    downloadText(`fundedhq-expenses-${today}.csv`, toCsv(rows));
  }
  function exportCashflow() {
    if (!cf) return;
    const section = (title: string, groups: CashflowGroup[]) => [[title], ["Name", "Gross payouts", "Cash received", "Costs", "Net cash"], ...groups.map((g) => [g.label, centsToCsv(g.grossPayouts), centsToCsv(g.cashReceived), centsToCsv(g.costs), centsToCsv(g.net)]), []];
    const rows = [
      ["FundedHQ cashflow", RANGE_LABEL[range], `Exported ${today}`],
      ["Cash received includes amounts worked out from each account's profit split when the net amount wasn't recorded."],
      [],
      ...section("By month", cf.byMonth),
      ...section("By firm", cf.byFirm),
      ...section("By account", cf.byAccount),
    ];
    downloadText(`fundedhq-cashflow-${today}.csv`, toCsv(rows));
  }

  async function remove(e: Expense) {
    const r = await actions.removeExpense(e.id);
    if (!r.ok) setNotice(r.error);
    setModal(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Fees and business costs against the cash you actually received. Simulated account balances aren’t part of this page."
        actions={
          <>
            <Select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value as Range)} className="h-9 w-auto">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => <option key={r} value={r}>{RANGE_LABEL[r]}</option>)}
            </Select>
            <Button size="sm" className="h-9" onClick={() => setModal({ kind: "add" })}><Plus /> Add expense</Button>
          </>
        }
      />
      {notice ? <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{notice}</p> : null}

      {!cf ? <div className="h-96 animate-pulse rounded-lg bg-card" aria-label="Loading" /> : (
        <>
          <section aria-label="Cashflow">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-5">
              <Kpi tone="cash" label="Gross payouts" value={<span className="num">{formatCents(cf.grossPayouts, { whole: true })}</span>} sub={`${cf.payoutCount} payout${cf.payoutCount === 1 ? "" : "s"}, before the split`} />
              <Kpi tone="cash" label="Cash received" value={<span className="num">{formatCents(cf.cashReceived, { whole: true })}</span>} sub={cf.estimatedPayouts ? `${cf.estimatedPayouts} worked out from the split (estimate)` : "As recorded"} />
              <Kpi tone="cash" label="Fees and expenses" value={<span className="num">{formatCents(cf.totalCosts, { whole: true })}</span>} sub={`${formatCents(cf.accountFees, { whole: true })} account fees`} />
              <Kpi tone="cash" label="Net cash profit" value={<Pnl cents={cf.netCash} />} sub="Cash received − fees − expenses" />
              <Kpi tone="cash" label="Return on costs" value={<span className="num">{cf.returnOnCostsBps === null ? "—" : formatBps(cf.returnOnCostsBps, 0)}</span>} sub="Net cash ÷ fees and expenses" />
            </div>
            {cf.unknownPayouts ? (
              <p className="mt-2 text-xs text-warn">{cf.unknownPayouts} payout{cf.unknownPayouts === 1 ? " has" : "s have"} no recorded cash amount and no profit split on file, so {cf.unknownPayouts === 1 ? "it isn’t" : "they aren’t"} counted in cash received.</p>
            ) : null}
          </section>

          <FirmLifetimeCard firms={lifetime} forwardingHref={mode === "live" ? `${basePath}/settings#bank` : null} onShowExpenses={(f) => { setFirm(f); setRange("all"); document.getElementById("expense-list")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />

          <ImportReceipts forwardingHref={mode === "live" ? `${basePath}/settings#forwarding` : null} />

          {receivedPayouts.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Payouts received outside your accounts</CardTitle>
                <span className="text-xs text-subtle">Read from forwarded payout emails · counted in cash received</span>
              </CardHeader>
              <ul className="divide-y divide-line text-sm">
                {[...receivedPayouts].sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div>
                      <div>{r.firm} · <span className="num">{formatCents(r.amount)}</span></div>
                      <div className="text-[11px] text-subtle">{shortDate(r.date)} {r.date.slice(0, 4)}{r.note ? ` · ${r.note}` : ""}</div>
                    </div>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${r.firm} payout on ${r.date}`} onClick={() => void actions.removeReceivedPayout(r.id).then((res) => { if (!res.ok) setNotice(res.error); })}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-3 text-[11px] text-subtle">If you also recorded one of these payouts on an account, delete one of the two so it isn’t counted twice.</p>
            </Card>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card id="expense-list">
              <CardHeader>
                <CardTitle>Expenses</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  {lifetime.length ? (
                    <Select aria-label="Filter by prop firm" value={firm} onChange={(e) => setFirm(e.target.value)} className="h-8 w-auto text-xs">
                      <option value="">All firms</option>
                      {lifetime.map((f) => <option key={f.firm} value={f.firm}>{f.firm}</option>)}
                    </Select>
                  ) : null}
                  <Select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory | "")} className="h-8 w-auto text-xs">
                    <option value="">All categories</option>
                    {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{EXPENSE_LABEL[c]}</option>)}
                  </Select>
                  <Button variant="secondary" size="sm" onClick={exportExpenses} disabled={!list.length}><Download /> CSV</Button>
                </div>
              </CardHeader>
              {list.length === 0 ? (
                <CardBody><EmptyState title="No expenses in this range" body="Add evaluation and activation fees, resets, monthly account fees, subscriptions and other costs to see your real net profit." /></CardBody>
              ) : (
                <div className="relative overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-[11px] text-subtle">
                      <tr className="border-b border-line">
                        <th scope="col" className="px-4 py-2 text-left font-medium">Date</th>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Category</th>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Account</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Amount</th>
                        <th scope="col" className="px-2 py-2"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {list.map((e) => (
                        <tr key={e.id}>
                          <td className="whitespace-nowrap px-4 py-2 text-muted">{shortDate(e.date)} {e.date.slice(0, 4)}</td>
                          <td className="px-2 py-2">
                            <div>{EXPENSE_LABEL[e.category]}</div>
                            {e.description ? <div className="text-[11px] text-subtle">{e.description}</div> : null}
                          </td>
                          <td className="px-2 py-2 text-muted">
                            {e.accountId ? names.get(e.accountId) ?? "Deleted account" : e.firm ?? "—"}
                            {e.source === "email" ? <div className="text-[11px] text-subtle">From a forwarded email</div> : e.source === "bank" ? <div className="text-[11px] text-subtle">From your bank</div> : null}
                          </td>
                          <td className="num px-2 py-2 text-right">{formatCents(e.amount)}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-right">
                            <Button variant="ghost" size="icon" aria-label={`Edit ${EXPENSE_LABEL[e.category]} on ${e.date}`} onClick={() => setModal({ kind: "edit", expense: e })}><Pencil /></Button>
                            <Button variant="ghost" size="icon" aria-label={`Delete ${EXPENSE_LABEL[e.category]} on ${e.date}`} onClick={() => setModal({ kind: "delete", expense: e })}><Trash2 /></Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader><CardTitle>By category</CardTitle></CardHeader>
              <CardBody>
                {cf.byCategory.length ? (
                  <ul className="space-y-2 text-sm">
                    {cf.byCategory.map((c) => (
                      <li key={c.category}>
                        <div className="flex justify-between"><span>{EXPENSE_LABEL[c.category]}</span><span className="num">{formatCents(c.amount, { whole: true })}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded bg-bg"><div className="h-full rounded bg-warn/70" style={{ width: `${Math.max(2, Math.round((c.amount / Math.max(1, cf.totalCosts)) * 100))}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted">No costs in this range.</p>}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Cashflow breakdown</CardTitle>
              <Button variant="secondary" size="sm" onClick={exportCashflow}><Download /> Export CSV</Button>
            </CardHeader>
            <div className="grid gap-px bg-line lg:grid-cols-3">
              <GroupTable title="By month" groups={cf.byMonth} />
              <GroupTable title="By firm" groups={cf.byFirm} />
              <GroupTable title="By account" groups={cf.byAccount} />
            </div>
          </Card>

          <p className="text-xs text-subtle">
            FundedHQ doesn’t give tax advice. Whether a cost is deductible depends on your situation; ask a tax professional. Costs not linked to an account appear as “{UNLINKED}”.
          </p>
        </>
      )}

      <Dialog open={modal !== null} onOpenChange={(o) => { if (!o) setModal(null); }}>
        {modal?.kind === "add" ? <ExpenseForm onDone={() => setModal(null)} /> : null}
        {modal?.kind === "edit" ? <ExpenseForm expense={modal.expense} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "delete" ? (
          <DialogContent title="Delete this expense?" description={`${EXPENSE_LABEL[modal.expense.category]} · ${formatCents(modal.expense.amount)} on ${modal.expense.date}. This can’t be undone.`}>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button variant="danger" onClick={() => void remove(modal.expense)}>Delete</Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

/** Lifetime spend and payouts at each prop firm the trader has accounts with. */
function FirmLifetimeCard({ firms, forwardingHref, onShowExpenses }: { firms: FirmLifetime[]; forwardingHref: string | null; onShowExpenses: (firm: string) => void }) {
  if (firms.length === 0) return null;
  const estimated = firms.reduce((s, f) => s + f.estimatedPayouts, 0);
  const unknown = firms.reduce((s, f) => s + f.unknownPayouts, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lifetime by prop firm</CardTitle>
        <span className="text-xs text-subtle">All time · every account, including failed and archived</span>
      </CardHeader>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-line text-left text-[11px] text-subtle">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Firm</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Accounts</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Evaluation fees</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Activation fees</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Resets &amp; monthly</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Other</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Total spent</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Payouts received</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {firms.map((f) => (
              <tr key={f.firm}>
                <td className="px-4 py-2.5">
                  <button type="button" onClick={() => onShowExpenses(f.firm)} className="font-medium hover:underline" aria-label={`Show ${f.firm} expenses`}>{f.firm}</button>
                </td>
                <td className="num px-2 py-2.5 text-right text-muted">{f.accounts}</td>
                <td className="num px-2 py-2.5 text-right">{formatCents(f.evaluationFees, { whole: true })}</td>
                <td className="num px-2 py-2.5 text-right">{formatCents(f.activationFees, { whole: true })}</td>
                <td className="num px-2 py-2.5 text-right">{formatCents(f.resetAndMonthlyFees, { whole: true })}</td>
                <td className="num px-2 py-2.5 text-right text-muted">{formatCents(f.otherCosts, { whole: true })}</td>
                <td className="num px-2 py-2.5 text-right font-medium">{formatCents(f.totalSpent, { whole: true })}</td>
                <td className="num px-2 py-2.5 text-right">
                  {formatCents(f.cashReceived, { whole: true })}
                  <div className="text-[11px] text-subtle">{f.payoutCount} payout{f.payoutCount === 1 ? "" : "s"}{f.emailPayouts ? ` · ${f.emailPayouts} from emails` : ""}{f.bankPayouts ? ` · ${f.bankPayouts} from your bank` : ""}{f.estimatedPayouts ? " · includes estimates" : ""}</div>
                </td>
                <td className="px-4 py-2.5 text-right"><Pnl cents={f.net} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-3 text-[11px] text-subtle">
        Fees count when they’re linked to one of the firm’s accounts or tagged with the firm; other costs aren’t tied to a firm. Payouts received are the cash you got after the split
        {estimated ? "; where the net amount wasn’t recorded it’s worked out from the account’s split (an estimate)" : ""}.
        {unknown ? ` ${unknown} payout${unknown === 1 ? " has" : "s have"} no cash amount or split on file and ${unknown === 1 ? "isn’t" : "aren’t"} counted.` : ""} Click a firm to see its expenses.
        {forwardingHref ? <> <Link href={forwardingHref} className="underline underline-offset-2 hover:text-fg">Connect your bank (read-only) or forward your firm emails</Link> to fill this in automatically.</> : null}
      </p>
    </Card>
  );
}

function GroupTable({ title, groups }: { title: string; groups: CashflowGroup[] }) {
  return (
    <div className="bg-card p-4">
      <h3 className="mb-2 text-xs font-medium text-subtle">{title}</h3>
      {groups.length === 0 ? <p className="text-sm text-muted">Nothing in this range.</p> : (
        <table className="w-full text-sm">
          <thead className="text-[11px] text-subtle">
            <tr><th scope="col" className="py-1 text-left font-medium">Name</th><th scope="col" className="py-1 text-right font-medium">Received</th><th scope="col" className="py-1 text-right font-medium">Costs</th><th scope="col" className="py-1 text-right font-medium">Net</th></tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key} className="border-t border-line">
                <td className="max-w-32 truncate py-1.5 pr-2" title={g.label}>{g.label}</td>
                <td className="num py-1.5 text-right text-muted">{formatCents(g.cashReceived, { whole: true })}</td>
                <td className="num py-1.5 text-right text-muted">{formatCents(g.costs, { whole: true })}</td>
                <td className="py-1.5 text-right"><Pnl cents={g.net} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ExpenseForm({ expense, onDone }: { expense?: Expense; onDone: () => void }) {
  const { derived, actions, today } = useWorkspace();
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const accounts = derived.filter((d) => !d.account.archived || d.account.id === expense?.accountId);
  const [accountId, setAccountId] = React.useState(expense?.accountId ?? "");
  const savedFirm = expense?.firm ?? null;
  const firms = React.useMemo(() => [...new Set([...FIRM_OPTIONS, ...derived.map((d) => d.account.firm), ...(savedFirm ? [savedFirm] : [])])].sort((a, b) => a.localeCompare(b)), [derived, savedFirm]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = parseMoneyToCents(String(f.get("amount") ?? ""));
    const date = String(f.get("date") ?? "");
    if (amount === null || amount <= 0) return setError("Enter an amount above zero.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("Pick a date that isn’t in the future.");
    const input: ExpenseInput = {
      date,
      category: String(f.get("category")) as ExpenseCategory,
      description: String(f.get("description") ?? "").trim(),
      amount,
      accountId: String(f.get("accountId") ?? "") || null,
      firm: String(f.get("accountId") ?? "") ? null : String(f.get("firm") ?? "") || null,
    };
    setPending(true);
    setError(null);
    const r: ActionResult = expense ? await actions.updateExpense(expense.id, input) : await actions.addExpense(input);
    setPending(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <DialogContent title={expense ? "Edit expense" : "Add expense"} description="Link fees to the account they were for, so its fees paid and the per-account breakdown stay accurate.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date"><Input name="date" type="date" defaultValue={expense?.date ?? today} max={today} required /></Field>
          <Field label="Amount ($)"><Input name="amount" inputMode="decimal" defaultValue={expense ? (expense.amount / 100).toFixed(2) : ""} placeholder="e.g. 149" required /></Field>
          <Field label="Category">
            <Select name="category" defaultValue={expense?.category ?? "evaluation_fee"}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{EXPENSE_LABEL[c]}</option>)}
            </Select>
          </Field>
          <Field label="Account" hint="Optional">
            <Select name="accountId" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Not linked to an account</option>
              {accounts.map((d) => <option key={d.account.id} value={d.account.id}>{d.account.nickname} · {d.account.firm}</option>)}
            </Select>
          </Field>
          {accountId === "" ? (
            <Field label="Prop firm" hint="Optional · counts it in that firm’s lifetime totals">
              <Select name="firm" defaultValue={expense?.firm ?? ""}>
                <option value="">No firm</option>
                {firms.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Field>
          ) : null}
        </div>
        <Field label="Description" hint="Optional"><Input name="description" maxLength={200} defaultValue={expense?.description ?? ""} placeholder="e.g. 50K reset" /></Field>
        {error ? <p role="alert" className="text-sm text-loss">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : expense ? "Save" : "Add expense"}</Button>
        </div>
      </form>
    </DialogContent>
  );
}
