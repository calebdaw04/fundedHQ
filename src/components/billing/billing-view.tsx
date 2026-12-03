"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { plans } from "@/lib/site";
import { PLAN_NAME, type PlanTier } from "@/lib/billing/plans";
import { openBillingPortalAction, startCheckoutAction } from "@/app/app/billing-actions";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { PageHeader } from "@/components/app/page-header";
import { cn, shortDate } from "@/lib/utils";

export interface BillingProps {
  mode: "demo" | "live";
  stripeMode: "not_configured" | "test" | "live" | "live_blocked";
  plan: PlanTier;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  isAdmin: boolean;
  activeAccounts: number;
  pricesReady: Record<"pro" | "elite", boolean>;
  checkout?: "success" | "cancelled" | null;
}

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  trialing: "Trial",
  past_due: "Payment overdue — Stripe is retrying",
  canceled: "Canceled",
  unpaid: "Unpaid",
  incomplete: "Waiting for payment",
  incomplete_expired: "Checkout expired",
  paused: "Paused",
};

export function BillingView(p: BillingProps) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const live = p.mode === "live";
  const ready = live && (p.stripeMode === "test" || p.stripeMode === "live");
  const subscribed = p.plan !== "free" && p.status !== null && ["active", "trialing", "past_due"].includes(p.status);

  async function go(kind: "pro" | "elite" | "portal") {
    setBusy(kind);
    setError(null);
    const r = kind === "portal" ? await openBillingPortalAction() : await startCheckoutAction(kind);
    if (r.ok && r.data?.url) {
      window.location.assign(r.data.url);
      return;
    }
    setBusy(null);
    setError(r.ok ? "Something went wrong. Try again." : r.error);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" description="Your plan, what it includes and how many accounts it allows." />

      {p.stripeMode === "test" && live ? (
        <p className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
          Test mode: no real payments are taken. Use Stripe’s test card 4242 4242 4242 4242 with any future date and any CVC.
        </p>
      ) : null}
      {p.mode === "demo" ? <p className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">The demo includes every feature. Billing works once you create an account.</p> : null}
      {live && p.stripeMode === "not_configured" ? <p className="rounded-md border border-line bg-card px-3 py-2 text-sm text-muted">Billing isn’t set up on this server yet (see the README’s Stripe section).</p> : null}
      {live && p.stripeMode === "live_blocked" ? <p className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">A live Stripe key is configured but live payments haven’t been authorised, so billing is off.</p> : null}
      {p.checkout === "success" ? <p role="status" className="rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm">Payment received. Your plan updates as soon as Stripe confirms it (usually a few seconds); refresh if it hasn’t yet.</p> : null}
      {p.checkout === "cancelled" ? <p role="status" className="rounded-md border border-line bg-card px-3 py-2 text-sm text-muted">Checkout was cancelled. Nothing was charged.</p> : null}
      {error ? <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{error}</p> : null}

      {live ? (
        <Card>
          <CardHeader>
            <CardTitle>Current plan: {PLAN_NAME[p.plan]}{p.isAdmin ? " (admin: all features)" : ""}</CardTitle>
            {p.status ? <Badge tone={p.status === "active" || p.status === "trialing" ? "accent" : "warn"}>{STATUS_LABEL[p.status] ?? p.status}</Badge> : null}
          </CardHeader>
          <CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <div className="space-y-1">
              <p>{p.activeAccounts} active account{p.activeAccounts === 1 ? "" : "s"}.</p>
              {p.isAdmin && p.stripeMode === "test" ? <p className="text-xs text-subtle">You’re an admin, so you already have every feature. The plan buttons are shown so you can test checkout; paying with the test card changes nothing you can use.</p> : null}
              {p.currentPeriodEnd && subscribed ? (
                <p>{p.cancelAtPeriodEnd ? "Ends" : "Renews"} on {shortDate(p.currentPeriodEnd.slice(0, 10))}, {p.currentPeriodEnd.slice(0, 4)}.{p.cancelAtPeriodEnd ? " You keep paid features until then." : ""}</p>
              ) : null}
            </div>
            {p.hasCustomer && ready ? <Button variant="secondary" disabled={busy !== null} onClick={() => void go("portal")}>{busy === "portal" ? "Opening…" : "Manage billing"}</Button> : null}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const current = live && p.plan === plan.id;
          const paid = plan.id !== "free";
          return (
            <Card key={plan.id} className={cn(plan.highlighted && "ring-1 ring-accent/40")}>
              <CardHeader className="flex-col items-start gap-1">
                <div className="flex w-full items-center justify-between"><CardTitle>{plan.name}</CardTitle>{current ? <Badge tone="accent">Your plan</Badge> : null}</div>
                <div className="text-2xl font-semibold">{plan.priceMonthly === 0 ? "$0" : `$${plan.priceMonthly}`}<span className="text-sm font-normal text-muted">/month</span></div>
                <p className="text-xs text-subtle">{plan.accountLimit}</p>
              </CardHeader>
              <CardBody className="space-y-4">
                <ul className="space-y-1.5 text-sm">
                  {plan.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />{f}</li>)}
                  {plan.upcoming?.map((f) => <li key={f} className="flex gap-2 text-subtle"><span className="w-4 shrink-0" aria-hidden />{f} (coming later)</li>)}
                </ul>
                {/* Admins already have every feature; in test mode they can still try checkout. */}
                {live && paid && !current && (!p.isAdmin || p.stripeMode === "test") ? (
                  subscribed ? (
                    <Button variant="secondary" className="w-full" disabled={!ready || busy !== null || !p.hasCustomer} onClick={() => void go("portal")}>Switch in billing portal</Button>
                  ) : (
                    <Button className="w-full" disabled={!ready || !p.pricesReady[plan.id as "pro" | "elite"] || busy !== null} onClick={() => void go(plan.id as "pro" | "elite")}>
                      {busy === plan.id ? "Opening checkout…" : `Choose ${plan.name}`}
                    </Button>
                  )
                ) : null}
                {live && paid && ready && !p.pricesReady[plan.id as "pro" | "elite"] ? (
                  <p className="text-[11px] text-warn">
                    Can’t check out yet: {plan.id === "pro" ? "STRIPE_PRICE_PRO_MONTHLY" : "STRIPE_PRICE_ELITE_MONTHLY"} isn’t set on the server.
                  </p>
                ) : null}
              </CardBody>
            </Card>
          );
        })}
      </div>

      <p className="text-xs text-subtle">
        Payments are handled by Stripe; FundedHQ never sees your card details. Downgrading keeps your existing accounts; you can’t add more than the new plan allows until you archive some. {p.mode === "demo" ? <Link href="/signup" className="underline">Create an account</Link> : null}
      </p>
    </div>
  );
}
