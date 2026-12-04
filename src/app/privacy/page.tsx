import type { Metadata } from "next";
import { PageShell } from "@/components/marketing/page-shell";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <PageShell title="Privacy policy" updated="December 4, 2026">
      <p>This policy explains what information FundedHQ collects, why, and the choices you have.</p>
      <h2>Information we collect</h2>
      <ul>
        <li>Account details you give us, such as your name and email address.</li>
        <li>Trading account records you enter or import: account sizes, balances, daily P&amp;L, payouts, fees and expenses.</li>
        <li>Billing information, which is handled by our payment processor. We do not store full card numbers.</li>
        <li>Basic technical data such as device type and pages visited, used to keep the service secure and working.</li>
      </ul>
      <h2>What we do not collect</h2>
      <p>We never ask for or store your brokerage, prop firm or trading platform passwords.</p>
      <h2>How we use information</h2>
      <ul>
        <li>To provide the calculations, dashboards and alerts you use.</li>
        <li>To send account and transactional emails, and alerts you turn on.</li>
        <li>To process subscriptions and prevent fraud and abuse.</li>
      </ul>
      <p>We do not sell your personal information.</p>
      <h2>Service providers</h2>
      <p>We use providers for hosting, database and authentication, payments and email. They process data only on our instructions.</p>
      <h2>Your choices</h2>
      <p>You can export your data or delete your account and its records at any time from Settings.</p>
      <h2>Contact</h2>
      <p>
        Questions about privacy, or requests about your data, can be sent to{" "}
        <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>.
      </p>
    </PageShell>
  );
}
