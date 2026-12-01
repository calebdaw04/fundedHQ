import { FeatureGate } from "@/components/app/feature-gate";
import type { Metadata } from "next";
import { PayoutsView } from "@/components/workspace/payouts";

export const metadata: Metadata = { title: "Payout Center" };

export default function Page() {
  return <FeatureGate feature="payouts"><PayoutsView /></FeatureGate>;
}
