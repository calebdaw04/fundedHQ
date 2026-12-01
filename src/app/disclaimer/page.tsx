import type { Metadata } from "next";
import { PageShell } from "@/components/marketing/page-shell";

export const metadata: Metadata = { title: "Risk and informational disclaimer", alternates: { canonical: "/disclaimer" } };

export default function DisclaimerPage() {
  return (
    <PageShell title="Risk and informational disclaimer">
      <p>
        Trading futures carries a substantial risk of loss and is not suitable for everyone. Past results, including results shown in
        examples or the demo, do not indicate future performance.
      </p>
      <h2>Not advice</h2>
      <p>FundedHQ provides information and calculations only. Nothing on this site is investment, trading, tax or legal advice.</p>
      <h2>Estimates</h2>
      <p>
        Drawdown thresholds, payout eligibility, consistency figures and risk estimates are calculated from the rules and data on
        record. Intraday figures are estimates unless complete intraday equity data is available. Stop orders do not guarantee a
        maximum loss. Hypothetical profit figures illustrate a rule’s maths and are not trading targets or recommendations.
      </p>
      <h2>Simulated balances</h2>
      <p>
        Evaluation and simulated funded account balances are notional and are not money you own. FundedHQ reports them separately
        from the cash payouts you receive and the fees you pay.
      </p>
      <h2>Firm rules</h2>
      <p>
        Prop firm rules change. Rule templates show their source and last verification date, and unverified templates must be
        confirmed by you. FundedHQ is not affiliated with any prop firm or trading platform.
      </p>
      <h2>Expenses</h2>
      <p>Expense tracking is for your records. FundedHQ does not determine whether any expense is tax deductible.</p>
    </PageShell>
  );
}
