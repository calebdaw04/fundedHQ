"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Trash2 } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EXPENSE_LABEL, type ExpenseCategory } from "@/lib/demo/model";
import { addReviewedFeesAction, clearReviewEmailsAction, createForwardingAddressAction, deleteForwardedEmailAction, retryForwardedEmailAction } from "./forwarding-actions";

export interface ForwardedEmailView {
  id: string;
  receivedAt: string;
  subject: string | null;
  firm: string | null;
  kind: "fee" | "payout" | "unknown" | "gmail_confirmation";
  category: ExpenseCategory | null;
  amountCents: number | null;
  status: "added" | "needs_review" | "duplicate" | "ignored";
  note: string | null;
}

export interface ForwardingProps {
  /** False until Resend receiving is set up on the server. */
  available: boolean;
  address: string | null;
  emails: ForwardedEmailView[];
  /** Sender domains of every firm, for the Gmail filter. */
  firmDomains: string[];
  /** Gmail search for payout emails from payment services (Rise, Wise…) that name a firm. */
  payoutFilter?: string;
  /** Which server settings are missing or wrong (names only, never values). */
  setupProblems?: string[];
}

const STATUS: Record<ForwardedEmailView["status"], { label: string; tone: "accent" | "warn" | "neutral" }> = {
  added: { label: "Added", tone: "accent" },
  needs_review: { label: "Needs review", tone: "warn" },
  duplicate: { label: "Already recorded", tone: "neutral" },
  ignored: { label: "Skipped", tone: "neutral" },
};

const isProcessing = (e: ForwardedEmailView) => e.note === "Processing";
const isBundle = (e: ForwardedEmailView) => e.status === "ignored" && !!e.note?.startsWith("Bundle of ");
/** Newsletters and notices: kept out of the way unless asked for. */
const isSkipped = (e: ForwardedEmailView) => e.status === "ignored" && e.kind !== "gmail_confirmation" && !isBundle(e);

/** A fee email that shows no price: the trader types the price and it's added. */
const needsPrice = (e: ForwardedEmailView) => e.status === "needs_review" && e.kind === "fee" && !!e.category && !!e.firm && e.amountCents === null;

function PriceBox({ row, similar, run, pending }: { row: ForwardedEmailView; similar: ForwardedEmailView[]; run: (fn: () => Promise<{ ok: boolean; message: string }>) => void; pending: boolean }) {
  const [price, setPrice] = React.useState("");
  const dollars = Number(price.replace(/[$,\s]/g, ""));
  const valid = Number.isFinite(dollars) && dollars >= 0.01 && dollars <= 10_000;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-subtle">
      <span>This email doesn’t show a price. How much was it?</span>
      <label className="flex items-center gap-1">
        <span className="sr-only">Price in dollars</span>
        <span aria-hidden>$</span>
        <input
          inputMode="decimal"
          value={price}
          onChange={(ev) => setPrice(ev.target.value)}
          placeholder="0.00"
          className="h-7 w-20 rounded border border-line bg-bg-2 px-2 text-[12px] text-fg"
        />
      </label>
      <Button variant="secondary" size="sm" className="h-7" disabled={pending || !valid} onClick={() => run(() => addReviewedFeesAction([row.id], dollars))}>Add</Button>
      {similar.length > 1 ? (
        <Button variant="secondary" size="sm" className="h-7" disabled={pending || !valid} onClick={() => run(() => addReviewedFeesAction(similar.map((s) => s.id), dollars))}>
          Add all {similar.length} {row.firm} {row.category ? EXPENSE_LABEL[row.category].toLowerCase() : ""} at this price
        </Button>
      ) : null}
    </div>
  );
}

const money = (c: number | null) => (c === null ? "" : (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }));
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function Forwarding({ available, address, emails, firmDomains, payoutFilter, setupProblems = [] }: ForwardingProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [showSkipped, setShowSkipped] = React.useState(false);
  const skippedCount = emails.filter(isSkipped).length;
  // Anything still being read or needing a look comes first, so it's never below the fold.
  const rank = (e: ForwardedEmailView) => (isProcessing(e) ? 0 : e.status === "needs_review" ? 1 : 2);
  const visible = (showSkipped ? emails : emails.filter((e) => !isSkipped(e))).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map(({ e }) => e);
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await fn();
      setMessage({ ok: r.ok, text: r.message });
      router.refresh();
    });
  const copy = (label: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(label));
  };
  const filter = `from:(${firmDomains.join(" OR ")})`;
  const confirmation = emails.find((e) => e.kind === "gmail_confirmation" && e.note?.startsWith("Gmail confirmation code"));
  const confirmLink = emails
    .map((e) => (e.kind === "gmail_confirmation" && e.note?.startsWith("Gmail confirmation link ") ? e.note.slice("Gmail confirmation link ".length) : null))
    .find((l): l is string => !!l && /^https:\/\/mail(-settings)?\.google\.com\//.test(l));

  return (
    <Card id="forwarding">
      <CardHeader>
        <CardTitle>Forward firm emails</CardTitle>
        {available ? <Badge tone={address ? "accent" : "neutral"}>{address ? "On" : "Not set up"}</Badge> : <Badge>Coming soon</Badge>}
      </CardHeader>
      <CardBody className="space-y-4 text-sm">
        <p className="text-muted">
          Prop firms don’t let other apps read your purchases or payouts, but they email you a receipt for each one. Forward those emails to your private
          FundedHQ address and your evaluation fees, activation fees, resets and payouts are added to Expenses automatically, firm by firm. FundedHQ reads the
          amount, the firm and what it was for, and doesn’t keep the email itself.
        </p>

        {!available ? (
          <div className="rounded-md border border-line bg-bg-2 px-3 py-2 text-muted">
            <p>Email forwarding isn’t switched on yet. Until then, add fees on the Expenses page.</p>
            {setupProblems.length ? (
              <ul className="mt-2 list-disc pl-5 text-[12px] text-warn">
                {setupProblems.map((p) => <li key={p}>{p}</li>)}
              </ul>
            ) : null}
          </div>
        ) : !address ? (
          <Button onClick={() => run(() => createForwardingAddressAction(false))} disabled={pending}>{pending ? "Creating…" : "Create my forwarding address"}</Button>
        ) : (
          <>
            <div>
              <div className="text-xs text-subtle">Your private forwarding address</div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code className="rounded bg-bg-2 px-2 py-1 text-[13px]">{address}</code>
                <Button variant="secondary" size="sm" onClick={() => copy("address", address)}><Copy /> {copied === "address" ? "Copied" : "Copy"}</Button>
              </div>
              <p className="mt-1 text-[11px] text-subtle">Anyone with this address could send you fake receipts, so don’t share it.</p>
            </div>

            <ol className="list-decimal space-y-2 pl-5 text-muted">
              <li>
                In Gmail, open <strong className="text-fg">Settings → See all settings → Forwarding and POP/IMAP</strong>, click <strong className="text-fg">Add a forwarding address</strong> and paste the address above.
              </li>
              <li>
                Gmail sends a confirmation to that address, and it shows up here within a minute (refresh this page).
                {confirmLink ? (
                  <> Open this link while signed in to Gmail and click <strong className="text-fg">Confirm</strong>:{" "}
                    <a href={confirmLink} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline underline-offset-2">Confirm forwarding in Gmail</a>
                  </>
                ) : confirmation ? (
                  <> Your code is <strong className="text-fg">{confirmation.note!.replace("Gmail confirmation code ", "")}</strong>; enter it in Gmail and click <strong className="text-fg">Verify</strong>.</>
                ) : (
                  <> If it’s a code, enter it in Gmail and click <strong className="text-fg">Verify</strong>; if it’s a link, open it.</>
                )}
              </li>
              <li>
                Back in Gmail’s search bar, paste this filter, click <strong className="text-fg">Create filter</strong>, tick <strong className="text-fg">Forward it to</strong> your FundedHQ address:
                <div className="mt-1 flex flex-wrap items-start gap-2">
                  <code className="max-w-full break-all rounded bg-bg-2 px-2 py-1 text-[12px]">{filter}</code>
                  <Button variant="secondary" size="sm" onClick={() => copy("filter", filter)}><Copy /> {copied === "filter" ? "Copied" : "Copy"}</Button>
                </div>
              </li>
              {payoutFilter ? (
                <li>
                  Most firms pay through a payout service (Rise, Wise, Deel, Aeropay or Plane), so make a second filter the same way for your payout emails:
                  <div className="mt-1 flex flex-wrap items-start gap-2">
                    <code className="max-w-full break-all rounded bg-bg-2 px-2 py-1 text-[12px]">{payoutFilter}</code>
                    <Button variant="secondary" size="sm" onClick={() => copy("payouts", payoutFilter)}><Copy /> {copied === "payouts" ? "Copied" : "Copy"}</Button>
                  </div>
                  <span className="mt-1 block text-[12px] text-subtle">Only payments from a prop firm are counted; invites, withdrawals to your bank and other payments are skipped.</span>
                </li>
              ) : null}
            </ol>
            <p className="text-[12px] text-subtle">Newsletters, promotions and rule notices from firms are skipped automatically, so only receipts and payouts are added.</p>

            <div className="rounded-md border border-line bg-bg-2 p-3">
              <h3 className="font-medium text-fg">Add your past receipts and payouts</h3>
              <p className="mt-1 text-muted">Gmail only forwards new emails, so send your old ones once. It takes about a minute:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                <li>Paste the first filter above into Gmail’s search bar and press Enter.</li>
                <li>Tick the box above the email list to select the whole page.</li>
                <li>Click <strong className="text-fg">⋮ (More)</strong> → <strong className="text-fg">Forward as attachment</strong>, paste your FundedHQ address and click <strong className="text-fg">Send</strong>.</li>
                <li>Have more than one page? Go to the next page and repeat. Then do the same with the payout filter so your payouts come in too. Sending one twice is fine; nothing is counted twice.</li>
              </ol>
              <p className="mt-2 text-[12px] text-subtle">
                Each receipt is added with its original date, and a summary appears below. Hundreds of emails? You can also{" "}
                <Link href="/app/expenses#import-receipts" className="text-accent underline underline-offset-2">upload a Gmail export on the Expenses page</Link>.
              </p>
            </div>
          </>
        )}

        {message ? <p role="status" className={message.ok ? "text-accent" : "text-loss"}>{message.text}</p> : null}

        {address ? (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-medium text-subtle">Forwarded emails</h3>
              <div className="flex items-center gap-1">
                {emails.some((e) => e.status === "needs_review" && !isProcessing(e)) ? (
                  <Button variant="ghost" size="sm" onClick={() => run(() => clearReviewEmailsAction())} disabled={pending}>Clear “Needs review”</Button>
                ) : null}
                <Button variant="ghost" size="sm" onClick={() => router.refresh()}>Refresh</Button>
              </div>
            </div>
            {emails.length === 0 ? (
              <p className="text-muted">Nothing received yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-md border border-line">
                {visible.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isProcessing(e) ? <Badge tone="info">Reading…</Badge> : isBundle(e) ? <Badge tone="accent">Past emails</Badge> : <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>}
                        <span className="truncate">{e.subject || "(no subject)"}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-subtle">
                        {day(e.receivedAt)}
                        {e.firm ? ` · ${e.firm}` : ""}
                        {e.kind === "payout" ? " · payout" : e.category ? ` · ${EXPENSE_LABEL[e.category]}` : ""}
                        {e.amountCents !== null ? ` · ${money(e.amountCents)}` : ""}
                        {e.note && e.status !== "added" && !isProcessing(e) ? ` · ${e.note.startsWith("Gmail confirmation link ") ? "Gmail confirmation link (see step 2)" : e.note}` : ""}
                      </div>
                      {isProcessing(e) ? (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-subtle">
                          <span>Reading your emails. A big batch can take a minute; click Refresh.</span>
                          <Button variant="secondary" size="sm" className="h-7" onClick={() => run(() => retryForwardedEmailAction(e.id))} disabled={pending}>{pending ? "Reading…" : "Taking too long? Try again"}</Button>
                        </div>
                      ) : needsPrice(e) ? (
                        <PriceBox row={e} similar={visible.filter((o) => needsPrice(o) && o.firm === e.firm && o.category === e.category)} run={run} pending={pending} />
                      ) : e.status === "needs_review" ? <div className="text-[11px] text-subtle">Add it yourself on the Expenses page if it’s a fee or payout.</div> : null}
                    </div>
                    <Button variant="ghost" size="icon" aria-label={`Remove ${e.subject ?? "email"} from the list`} onClick={() => run(() => deleteForwardedEmailAction(e.id))} disabled={pending}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            )}
            {skippedCount ? (
              <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowSkipped((v) => !v)}>
                {showSkipped ? "Hide skipped newsletters" : `Show ${skippedCount} skipped newsletter${skippedCount === 1 ? "" : "s"}`}
              </Button>
            ) : null}
            <div className="mt-3">
              <Button variant="ghost" size="sm" onClick={() => run(() => createForwardingAddressAction(true))} disabled={pending}>Replace my address</Button>
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
