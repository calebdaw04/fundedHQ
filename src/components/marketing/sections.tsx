import Link from "next/link";
import {
  Bell,
  BarChart3,
  Check,
  Gauge,
  Layers,
  PieChart,
  Scale,
  Wallet,
  Minus,
  Clock,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { faqs, firms, plans } from "@/lib/site";
import { FaqList } from "./faq-list";

function SectionHead({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-accent">{eyebrow}</p>
      <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-[34px] sm:leading-[1.1]">{title}</h2>
      {body ? <p className="mt-4 text-pretty text-muted">{body}</p> : null}
    </div>
  );
}

export function ProblemSection() {
  const problems = [
    { title: "Five dashboards, five logins", body: "Balances, drawdowns and payout status live in a different place for every firm and platform." },
    { title: "Every firm has different rules", body: "Trailing versus static drawdown, consistency limits, winning-day minimums and buffers all vary by firm and plan." },
    { title: "Drawdown maths under pressure", body: "Working out how far a trailing threshold has moved, mid-session, is exactly when mistakes happen." },
    { title: "Fees quietly eat the profit", body: "Evaluations, activations, resets and subscriptions add up. Few traders know their real net result." },
  ];
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead eyebrow="The problem" title="Trading is complicated enough. Managing your accounts shouldn’t be." />
        <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
          {problems.map((p) => (
            <div key={p.title} className="bg-bg p-6">
              <h3 className="font-medium">{p.title}</h3>
              <p className="mt-2 text-sm text-muted">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeatureSection() {
  const features = [
    { icon: Layers, title: "Universal account management", body: "Every evaluation, simulated funded and live account across every firm in one list, with bulk creation for identical accounts." },
    { icon: Gauge, title: "Drawdown monitoring", body: "Static, end-of-day and intraday trailing thresholds, stop levels and daily loss limits, with configurable warning levels." },
    { icon: Wallet, title: "Payout eligibility", body: "Trading days, winning days, buffers and limits checked against your rules, with a withdrawal scenario calculator." },
    { icon: Scale, title: "Consistency tracking", body: "Largest day versus net profit, the extra profit needed to get back within the limit, and a what-if calculator." },
    { icon: PieChart, title: "Trading business analytics", body: "Cash received versus fees and expenses, by month, firm and account — the number that actually matters." },
    { icon: Bell, title: "Smart notifications", body: "Alerts when an account nears its threshold or daily limit, or when estimated payout eligibility is reached." },
  ];
  return (
    <section id="features" className="scroll-mt-16 border-b border-line">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead eyebrow="Features" title="Built for the way prop traders actually work" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-lg border border-line bg-card p-5">
              <Icon className="size-5 text-accent" aria-hidden />
              <h3 className="mt-4 font-medium">{title}</h3>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-xs text-subtle">
          Notifications, analytics and billing are part of the build plan and are not live yet. See the demo for what works today.
        </p>
      </div>
    </section>
  );
}

export function FirmsSection() {
  return (
    <section id="firms" className="scroll-mt-16 border-b border-line">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead
          eyebrow="Supported firms"
          title="Track accounts from any firm today"
          body="Manual tracking works for any prop firm. Rule templates for the firms below are planned; each will show its official source and verification date, and stays marked unverified until checked."
        />
        <div className="mt-10 relative overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-bg-2 text-left text-xs text-subtle">
              <tr>
                <th className="px-4 py-3 font-medium">Firm</th>
                <th className="px-4 py-3 font-medium">Manual tracking</th>
                <th className="px-4 py-3 font-medium">Rule template</th>
                <th className="px-4 py-3 font-medium">Automatic integration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {firms.map((f) => (
                <tr key={f.name}>
                  <td className="px-4 py-3 font-medium">{f.name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 text-accent"><Check className="size-4" /> Available</span>
                  </td>
                  <td className="px-4 py-3"><Badge tone="warn">Planned · unverified</Badge></td>
                  <td className="px-4 py-3 text-muted"><span className="inline-flex items-center gap-1.5"><Minus className="size-4" /> Not available</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-subtle">
          FundedHQ is independent and is not affiliated with, endorsed by or partnered with any firm listed. Names identify the accounts you track.
        </p>
      </div>
    </section>
  );
}

export function HowItWorksSection() {
  const steps = [
    { title: "Add your accounts", body: "Pick the firm and plan, enter the account size and rules, or create twenty identical accounts at once." },
    { title: "Keep them current", body: "Log daily P&L by hand or import your platform’s trade export. Imports never double-count manual entries." },
    { title: "Know where you stand", body: "See every threshold, payout requirement and your real net cash result in one place." },
  ];
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead eyebrow="How it works" title="Set up in minutes, not spreadsheets" />
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="rounded-lg border border-line bg-card p-5">
              <span className="num text-xs text-accent">0{i + 1}</span>
              <h3 className="mt-3 font-medium">{s.title}</h3>
              <p className="mt-2 text-sm text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function DemoCallout() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-20 sm:px-6 md:grid-cols-2">
        <SectionHead
          eyebrow="Interactive demo"
          title="Try it with fictional accounts — no sign-up"
          body="Add simulated accounts, change balances, test payout scenarios and explore consistency maths. Nothing you do in the demo is saved."
        />
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-6">
          {[
            [Gauge, "Drawdown and daily-loss status for every account"],
            [Wallet, "Payout checklist and withdrawal scenarios"],
            [BarChart3, "Consistency calculator with what-if days"],
            [Clock, "Position risk against your remaining cushion"],
          ].map(([Icon, text]) => {
            const I = Icon as typeof Gauge;
            return (
              <div key={text as string} className="flex items-center gap-3 text-sm">
                <I className="size-4 text-accent" aria-hidden /> {text as string}
              </div>
            );
          })}
          <Button asChild className="mt-3 self-start">
            <Link href="/demo">Open the demo <ArrowRight /></Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export function PricingSection() {
  return (
    <section id="pricing" className="scroll-mt-16 border-b border-line">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead eyebrow="Pricing" title="Simple monthly plans" body="Start free. Upgrade when your account stack grows." />
        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className={`flex flex-col rounded-lg border p-6 ${p.highlighted ? "border-accent/50 bg-card" : "border-line bg-bg-2"}`}>
              <div className="flex items-center justify-between">
                <h3 className="font-medium">{p.name}</h3>
                {p.highlighted ? <Badge tone="accent">Most popular</Badge> : null}
              </div>
              <p className="mt-1 text-sm text-muted">{p.blurb}</p>
              <div className="mt-6 flex items-baseline gap-1">
                <span className="num text-3xl font-semibold tracking-tight">${p.priceMonthly % 1 ? p.priceMonthly.toFixed(2) : p.priceMonthly}</span>
                <span className="text-sm text-muted">/month</span>
              </div>
              <p className="mt-1 text-xs text-subtle">{p.accountLimit}</p>
              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />{f}</li>
                ))}
                {p.upcoming?.map((f) => (
                  <li key={f} className="flex gap-2 text-subtle"><Clock className="mt-0.5 size-4 shrink-0" aria-hidden />{f} <span className="sr-only">(not yet available)</span></li>
                ))}
              </ul>
              <Button asChild variant={p.highlighted ? "primary" : "secondary"} className="mt-6">
                <Link href="/signup">{p.priceMonthly === 0 ? "Start for free" : `Choose ${p.name}`}</Link>
              </Button>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-subtle">Prices in USD. Paid plans are not open yet; billing launches with accounts.</p>
      </div>
    </section>
  );
}

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-16 border-b border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
        <SectionHead eyebrow="FAQ" title="Questions, answered plainly" />
        <FaqList items={faqs} />
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="relative overflow-hidden border-b border-line">
      <div className="glow-top pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-3xl px-4 py-24 text-center sm:px-6">
        <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Manage every account. Master every rule.</h2>
        <p className="mx-auto mt-4 max-w-xl text-muted">Bring every prop firm account into one place and see exactly where each one stands.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild size="lg"><Link href="/signup">Start Tracking for Free</Link></Button>
          <Button asChild size="lg" variant="secondary"><Link href="/demo">Explore Interactive Demo</Link></Button>
        </div>
      </div>
    </section>
  );
}
