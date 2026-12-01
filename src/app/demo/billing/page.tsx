import type { Metadata } from "next";
import { BillingView } from "@/components/billing/billing-view";

export const metadata: Metadata = { title: "Billing" };

export default function Page() {
  return (
    <BillingView
      mode="demo"
      stripeMode="not_configured"
      plan="free"
      status={null}
      currentPeriodEnd={null}
      cancelAtPeriodEnd={false}
      hasCustomer={false}
      isAdmin={false}
      activeAccounts={0}
      pricesReady={{ pro: false, elite: false }}
    />
  );
}
