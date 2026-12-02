"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Card, CardBody, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { disconnectTradovateAction, linkTradovateAccountAction, syncTradovateAction } from "./connections-actions";

export interface TradovateLinkView {
  id: string;
  name: string;
  environment: "demo" | "live";
  tradingAccountId: string | null;
  lastBalanceCents: number | null;
  lastSyncedAt: string | null;
}

export interface ConnectionsProps {
  /** False until FundedHQ has Tradovate's approval and credentials. */
  available: boolean;
  status: "none" | "active" | "error" | "revoked" | "pending";
  lastSyncedAt: string | null;
  lastError: string | null;
  links: TradovateLinkView[];
  accounts: { id: string; label: string }[];
  /** Result of the sign-in round trip (?tradovate=...). */
  notice: string | null;
}

const NOTICES: Record<string, { tone: "accent" | "warn" | "loss"; text: string }> = {
  connected: { tone: "accent", text: "Tradovate connected. Link each Tradovate account to a FundedHQ account below." },
  declined: { tone: "warn", text: "Tradovate access wasn’t approved, so nothing was connected." },
  expired: { tone: "warn", text: "That sign-in took too long or came from another tab. Try connecting again." },
  failed: { tone: "loss", text: "Tradovate didn’t complete the connection. Try again in a minute." },
  unavailable: { tone: "warn", text: "Tradovate syncing isn’t switched on yet." },
};

const money = (c: number | null) => (c === null ? "—" : (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }));
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

export function Connections({ available, status, lastSyncedAt, lastError, links, accounts, notice }: ConnectionsProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const connected = status === "active" || status === "error";
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await fn();
      setMessage({ ok: r.ok, text: r.message });
      router.refresh();
    });
  const n = notice ? NOTICES[notice] : null;

  return (
    <Card id="connections">
      <CardHeader>
        <CardTitle>Connected platforms</CardTitle>
        {connected ? <Badge tone={status === "active" ? "accent" : "warn"}>{status === "active" ? "Tradovate connected" : "Needs attention"}</Badge> : <Badge>Read-only</Badge>}
      </CardHeader>
      <CardBody className="space-y-4 text-sm">
        {n ? <p role="status" className={n.tone === "accent" ? "text-accent" : n.tone === "warn" ? "text-warn" : "text-loss"}>{n.text}</p> : null}
        <p className="text-muted">
          Connect Tradovate to update your accounts automatically after you trade. You sign in on Tradovate’s own page; FundedHQ never sees your password,
          only reads balances and results, and never places trades.
        </p>

        {!available ? (
          <div className="rounded-md border border-line px-3 py-2 text-muted">
            <p className="font-medium text-fg">Coming soon: waiting for Tradovate’s approval</p>
            <p className="mt-1">Tradovate only lets approved apps connect to prop firm accounts. Until FundedHQ is approved, use <Link className="underline" href="/app/import">CSV import</Link> after each session.</p>
          </div>
        ) : !connected ? (
          <Button asChild>
            <a href="/api/integrations/tradovate/connect">Connect Tradovate</a>
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" disabled={pending} onClick={() => run(syncTradovateAction)}>{pending ? "Syncing…" : "Sync now"}</Button>
              <Button size="sm" variant="secondary" asChild><a href="/api/integrations/tradovate/connect">Reconnect</a></Button>
              <Button type="button" size="sm" variant="danger" disabled={pending} onClick={() => { if (window.confirm("Disconnect Tradovate? Days already synced stay in FundedHQ.")) run(disconnectTradovateAction); }}>Disconnect</Button>
              <span className="text-xs text-subtle">Last synced {when(lastSyncedAt)}. Updates every few minutes while FundedHQ is open.</span>
            </div>
            {status === "error" && lastError ? <p role="alert" className="text-warn">{lastError}</p> : null}
            {links.length === 0 ? (
              <p className="text-muted">No Tradovate accounts found yet. Click Sync now after your firm has set up your account.</p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead className="border-b border-line text-left text-xs text-subtle">
                    <tr><th className="py-2 pr-3 font-medium">Tradovate account</th><th className="py-2 pr-3 font-medium">Feeds FundedHQ account</th><th className="py-2 pr-3 text-right font-medium">Balance</th><th className="py-2 font-medium">Synced</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {links.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 pr-3"><span className="font-medium">{l.name}</span> <span className="text-[11px] text-subtle">{l.environment === "demo" ? "prop / sim" : "live"}</span></td>
                        <td className="py-2 pr-3">
                          <Select aria-label={`FundedHQ account for ${l.name}`} value={l.tradingAccountId ?? ""} disabled={pending} onChange={(e) => run(() => linkTradovateAccountAction({ linkId: l.id, tradingAccountId: e.target.value }))}>
                            <option value="">Don’t sync</option>
                            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                          </Select>
                        </td>
                        <td className="num py-2 pr-3 text-right">{money(l.lastBalanceCents)}</td>
                        <td className="py-2 text-xs text-subtle">{when(l.lastSyncedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        {message ? <p role="status" className={message.ok ? "text-accent" : "text-warn"}>{message.text}</p> : null}
      </CardBody>
    </Card>
  );
}

/** Keeps synced accounts current while the app is open: syncs every 2 minutes when the tab is visible. */
export function TradovateAutoSync() {
  const router = useRouter();
  React.useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const r = await syncTradovateAction();
        if (r.ok) router.refresh();
      } catch {
        /* try again next time */
      }
    };
    void tick();
    const id = window.setInterval(tick, 120_000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [router]);
  return null;
}
