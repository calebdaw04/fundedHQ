import type { Metadata } from "next";
import { RiskView } from "@/components/workspace/risk";

export const metadata: Metadata = { title: "Risk Monitor" };

export default function Page() {
  return <RiskView />;
}
