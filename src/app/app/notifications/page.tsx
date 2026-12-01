import type { Metadata } from "next";
import { FeatureGate } from "@/components/app/feature-gate";
import { NotificationsView } from "@/components/workspace/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return <FeatureGate feature="notifications"><NotificationsView /></FeatureGate>;
}
