import { FeatureGate } from "@/components/app/feature-gate";
import type { Metadata } from "next";
import { ConsistencyView } from "@/components/workspace/consistency";

export const metadata: Metadata = { title: "Consistency Tracker" };

export default function Page() {
  return <FeatureGate feature="consistency"><ConsistencyView /></FeatureGate>;
}
