"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Copy, MoreHorizontal, Plus, Settings2, Trash2, Upload, Wallet, PencilLine, XCircle } from "lucide-react";
import { AccountForm } from "./account-form";
import { effectiveConsistency } from "@/lib/firm-consistency";
import { useWorkspace } from "@/lib/workspace/context";
import type { ActionResult } from "@/lib/validation/result";
import { TYPE_LABEL, type DerivedAccount } from "@/lib/demo/model";
import { describeSplit, formatCents, parseMoneyToCents, priorPayouts, splitForPayout, splitScheduleOf } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Badge, Card, Field, Input } from "@/components/ui/primitives";
import { newerVersion, templateDifferences, type RuleTemplate } from "@/lib/rules/template";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { AccountStatusBadge, AccountTypeBadge, DrawdownCell, Pnl } from "@/components/app/status";
import { shortDate } from "@/lib/utils";

type Modal =
  | { kind: "add" }
  | { kind: "edit"; d: DerivedAccount }
  | { kind: "balance"; d: DerivedAccount }
  | { kind: "payout"; d: DerivedAccount }
  | { kind: "delete"; d: DerivedAccount }
  | null;

const SOURCE_LABEL = { demo: "Demo data", manual: "Manual", csv_import: "CSV import", integration: "Synced from Tradovate" } as const;

/** Run a workspace action and report a failure through `onError`. */
async function run(result: Promise<ActionResult>, onError: (msg: string) => void): Promise<boolean> {
  try {
    const r = await result;
    if (!r.ok) onError(r.error);
    return r.ok;
  } catch {
    onError("Something went wrong saving that change. Try again.");
    return false;
  }
}

/** `initialAdd` opens the add form, for "Add account" links (…/accounts?add=1). */
export function AccountsView({ initialAdd = false }: { initialAdd?: boolean }) {
  const { ready, derived, actions, mode, basePath, entitlements, ruleTemplates } = useWorkspace();
  const activeCount = derived.filter((d) => !d.account.archived).length;
  const limitReached = entitlements.accountLimit !== null && activeCount >= entitlements.accountLimit;
  const [modal, setModal] = React.useState<Modal>(initialAdd ? { kind: "add" } : null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);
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
        actions={
          <>
            <Button asChild variant="secondary" size="sm" className="h-9"><Link href={`${basePath}/import`}><Upload /> Import CSV</Link></Button>
            <Button size="sm" className="h-9" onClick={() => setModal({ kind: "add" })} disabled={limitReached}><Plus /> Add accounts</Button>
          </>
        }
      />
      {ready && entitlements.accountLimit !== null ? (
        <p className={`text-xs ${limitReached ? "text-warn" : "text-subtle"}`}>
          {activeCount} of {entitlements.accountLimit} active accounts on your plan.
          {limitReached ? <> Archive an account you no longer use, or <Link href={`${basePath}/billing`} className="underline">upgrade</Link> to add more.</> : null}
        </p>
      ) : null}
      {notice ? (
        <p role="alert" className="flex items-start justify-between gap-3 rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">
          {notice}
          <button type="button" className="text-xs underline" onClick={() => setNotice(null)}>Dismiss</button>
        </p>
      ) : null}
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
        <EmptyState title="No accounts" body={mode === "demo" ? "Add a simulated account to see drawdown and payout calculations." : "Add your first account to start tracking drawdown, payouts and consistency."} action={<Button onClick={() => setModal({ kind: "add" })}><Plus /> Add accounts</Button>} />
      ) : (
        <Card className="relative overflow-x-auto">
          <table className="w-full min-w-[1040px] text-sm">
            <thead className="border-b border-line text-left text-xs text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 text-right font-medium">Size</th>
                <th className="px-3 py-2.5 text-right font-medium">Balance</th>
                <th className="px-3 py-2.5 text-right font-medium">P&amp;L</th>
                <th className="px-3 py-2.5 font-medium">Drawdown</th>
                <th className="px-3 py-2.5 text-right font-medium">Days</th>
                <th className="px-3 py-2.5 font-medium">Consistency</th>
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
                    <div className="text-[11px] text-subtle">{[d.account.firm, d.account.plan, d.account.identifier].filter(Boolean).join(" · ")}</div>
                    <TemplateStatus account={d.account} templates={ruleTemplates} />
                  </td>
                  <td className="px-3 py-3 text-muted">{TYPE_LABEL[d.account.type]}</td>
                  <td className="num px-3 py-3 text-right">{formatCents(d.account.accountSize, { whole: true })}</td>
                  <td className="num px-3 py-3 text-right">{formatCents(d.drawdown.balance)}</td>
                  <td className="px-3 py-3 text-right"><Pnl cents={d.accountPnl} whole={false} /></td>
                  <td className="px-3 py-3"><DrawdownCell dd={d.drawdown} /></td>
                  <td className="num px-3 py-3 text-right text-muted">{d.tradingDays}<span className="text-subtle"> / {d.winningDays}W</span></td>
                  <td className="px-3 py-3"><ConsistencyCell account={d.account} /></td>
                  <td className="px-3 py-3">
                    <AccountStatusBadge status={d.status} />
                    {d.breachReason ? (
                      <div className="mt-1 text-[11px] text-subtle">{d.breachReason === "threshold" ? "Hit max drawdown" : d.breachReason === "daily_loss" ? `Hit daily loss limit (hard breach) on ${shortDate(d.drawdown.dailyLossBreachDate)}` : "Marked by you"}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-xs text-subtle">
                    {shortDate(d.account.updatedAt.slice(0, 10))}
                    <div>{SOURCE_LABEL[d.account.dataSource]}</div>
                  </td>
                  <td className="px-2 py-3"><RowMenu d={d} onOpen={setModal} onError={setNotice} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={modal !== null} onOpenChange={(o) => !o && setModal(null)}>
        {modal?.kind === "add" ? <AccountForm onDone={() => setModal(null)} /> : null}
        {modal?.kind === "edit" ? <AccountForm account={modal.d.account} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "balance" ? <BalanceForm d={modal.d} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "payout" ? <PayoutForm d={modal.d} onDone={() => setModal(null)} /> : null}
        {modal?.kind === "delete" ? (
          <DialogContent
            title={`Delete ${modal.d.account.nickname}?`}
            description={`This permanently removes the account, its daily P&L and its payouts${mode === "demo" ? " from the demo" : ""}. Fees you recorded stay in your expenses. Archive it instead to keep the history.`}
          >
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button
                variant="danger"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  await run(actions.remove(modal.d.account.id), setNotice);
                  setDeleting(false);
                  setModal(null);
                }}
              >
                {deleting ? "Deleting…" : "Delete account"}
              </Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

/** The account's consistency limit: saved on the account, or the firm's published one. */
function ConsistencyCell({ account }: { account: DerivedAccount["account"] }) {
  const c = effectiveConsistency(account);
  if (c.kind === "unknown") return <span className="text-xs text-subtle">Not set</span>;
  return (
    <div>
      <span className={c.kind === "none" ? "text-muted" : "num"}>{c.kind === "none" ? "No rule" : `${c.bps / 100}%`}</span>
      {c.from === "firm" ? <div className="text-[11px] text-subtle">Firm’s published rule</div> : null}
    </div>
  );
}

const MENU_WIDTH = 208;

function RowMenu({ d, onOpen, onError }: { d: DerivedAccount; onOpen: (m: Modal) => void; onError: (msg: string) => void }) {
  const { actions, basePath } = useWorkspace();
  const router = useRouter();
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const open = pos !== null;

  // The menu renders in a portal with fixed positioning so the table's scroll
  // box can't clip it. After it renders, it is measured and moved so it stays
  // fully on screen: below the button if it fits, otherwise above, otherwise
  // pinned inside the window.
  function toggle() {
    if (open) return setPos(null);
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(r.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    setPos({ top: r.bottom + 4, left });
  }

  React.useLayoutEffect(() => {
    if (!pos || !menuRef.current || !buttonRef.current) return;
    const h = menuRef.current.offsetHeight;
    const r = buttonRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    let top = r.bottom + 4;
    if (top + h > vh - 8) top = r.top - 4 - h >= 8 ? r.top - 4 - h : Math.max(8, vh - h - 8);
    // Adjust the DOM directly: setting state here would re-render for nothing.
    menuRef.current.style.top = `${top}px`;
  }, [pos]);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setPos(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPos(null); };
    const dismiss = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  const item = (icon: React.ReactNode, label: string, fn: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setPos(null); fn(); }} className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-card-hover ${danger ? "text-loss" : ""}`}>
      {icon} {label}
    </button>
  );
  const id = d.account.id;
  return (
    <>
      <Button ref={buttonRef} variant="ghost" size="icon" aria-label={`Actions for ${d.account.nickname}`} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <MoreHorizontal />
      </Button>
      {pos
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ position: "fixed", top: pos.top, left: pos.left, width: MENU_WIDTH, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}
              className="z-50 rounded-md border border-line bg-bg-2 p-1 shadow-xl [&_svg]:size-4"
            >
              {item(<PencilLine />, "Update balance / P&L", () => onOpen({ kind: "balance", d }))}
              {item(<Settings2 />, "Edit account and rules", () => onOpen({ kind: "edit", d }))}
              {item(<Upload />, "Import CSV", () => router.push(`${basePath}/import?account=${encodeURIComponent(id)}`))}
              {d.account.type !== "evaluation" ? item(<Wallet />, "Record payout", () => onOpen({ kind: "payout", d })) : null}
              {item(<Copy />, "Duplicate", () => void run(actions.duplicate(id), onError))}
              {d.breachReason === "threshold" || d.breachReason === "daily_loss" ? null : item(<XCircle />, d.account.failed ? "Mark not breached" : "Mark breached", () => void run(actions.setBreached(id, !d.account.failed), onError))}
              {d.account.archived
                ? item(<ArchiveRestore />, "Unarchive", () => void run(actions.setArchived(id, false), onError))
                : item(<Archive />, "Archive", () => void run(actions.setArchived(id, true), onError))}
              {item(<Trash2 />, "Delete", () => onOpen({ kind: "delete", d }), true)}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function BalanceForm({ d, onDone }: { d: DerivedAccount; onDone: () => void }) {
  const { actions, today } = useWorkspace();
  const [mode, setMode] = React.useState<"pnl" | "balance">("pnl");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const date = String(f.get("date") ?? today);
    const value = parseMoneyToCents(String(f.get("value") ?? ""));
    if (value === null) return setError("Enter a dollar amount.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("Pick a date that isn’t in the future.");
    setPending(true);
    setError(null);
    const ok = await run(mode === "pnl" ? actions.logDay(d.account.id, date, value) : actions.setBalance(d.account.id, date, value), setError);
    setPending(false);
    if (ok) onDone();
  }

  return (
    <DialogContent title={`Update ${d.account.nickname}`} description={`Current balance ${formatCents(d.drawdown.balance)}.`}>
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
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </DialogContent>
  );
}

function PayoutForm({ d, onDone }: { d: DerivedAccount; onDone: () => void }) {
  const { actions, today } = useWorkspace();
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [gross, setGross] = React.useState(d.payout?.maxWithdrawableNow ? String(d.payout.maxWithdrawableNow / 100) : "");
  const schedule = splitScheduleOf(d.account.payoutRules);
  const grossCents = parseMoneyToCents(gross);
  const expected = schedule && grossCents !== null && grossCents > 0 ? splitForPayout(schedule, priorPayouts(d.account.ledger.payouts), grossCents) : null;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const gross = parseMoneyToCents(String(f.get("gross") ?? ""));
    const netText = String(f.get("net") ?? "").trim();
    const net = netText ? parseMoneyToCents(netText) : null;
    if (gross === null || gross <= 0) return setError("Enter the amount withdrawn.");
    if (netText && (net === null || net < 0)) return setError("Cash received must be a positive amount, or left blank.");
    if (net !== null && net > gross) return setError("Cash received can’t be more than the amount withdrawn.");
    const date = String(f.get("date") ?? today);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("Pick a date that isn’t in the future.");
    setPending(true);
    setError(null);
    const ok = await run(actions.recordPayout(d.account.id, { date, grossAmount: gross, netReceived: net }), setError);
    setPending(false);
    if (ok) onDone();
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
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Record payout"}</Button>
        </div>
      </form>
    </DialogContent>
  );
}

/** Which rule template an account was set up from, and a warning when the firm has published a newer version. */
function TemplateStatus({ account, templates }: { account: DerivedAccount["account"]; templates: readonly RuleTemplate[] }) {
  if (!account.ruleVersionId) return null;
  const pinned = templates.find((t) => t.id === account.ruleVersionId) ?? null;
  if (!pinned) return <div className="text-[11px] text-subtle">Set up from a rules version that’s no longer published</div>;
  const newer = newerVersion(templates, pinned);
  const diffs = templateDifferences(pinned, account);
  return (
    <div className="mt-0.5 space-y-1">
      <div className="text-[11px] text-subtle">
        {pinned.planName} rules, version {pinned.version}
        {diffs.length ? ` · ${diffs.length} value${diffs.length === 1 ? "" : "s"} changed from the template` : ""}
      </div>
      {newer ? <Badge tone="warn">Version {newer.version} published — update from Edit</Badge> : null}
    </div>
  );
}
