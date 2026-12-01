import type { Metadata } from "next";
import { AnalyticsView } from "@/components/workspace/analytics";

export const metadata: Metadata = { title: "Analytics" };

export default function Page() {
  return <AnalyticsView />;
}
