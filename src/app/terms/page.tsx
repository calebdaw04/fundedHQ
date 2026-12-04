import type { Metadata } from "next";
import { PageShell } from "@/components/marketing/page-shell";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of service", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <PageShell title="Terms of service" updated="December 4, 2026">
      <p>By using FundedHQ you agree to these terms.</p>
      <h2>The service</h2>
      <p>
        FundedHQ is a tool for recording prop firm trading accounts and calculating estimates such as drawdown thresholds, payout
        eligibility and consistency. It does not execute trades, hold funds or connect to your accounts without your authorization.
      </p>
      <h2>Estimates only</h2>
      <p>
        Calculations depend on the rules and data on record and may be incomplete or out of date. Your prop firm’s official rules and
        systems decide whether an account passes, fails or qualifies for a payout. Do not rely on FundedHQ as the sole basis for a
        trading decision.
      </p>
      <h2>Your responsibilities</h2>
      <ul>
        <li>Keep your login secure and the information you enter accurate.</li>
        <li>Follow your prop firm’s and trading platform’s terms.</li>
        <li>Do not misuse, scrape or attempt to disrupt the service.</li>
      </ul>
      <h2>Subscriptions</h2>
      <p>Paid plans renew monthly until cancelled. You can cancel from the billing portal; access continues to the end of the paid period.</p>
      <h2>Liability</h2>
      <p>To the extent permitted by law, FundedHQ is not liable for trading losses, failed evaluations or payout decisions made by third parties.</p>
      <h2>Changes</h2>
      <p>We may update these terms and will notify you of material changes.</p>
      <h2>Contact</h2>
      <p>
        Questions about these terms or your subscription can be sent to{" "}
        <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>.
      </p>
    </PageShell>
  );
}
