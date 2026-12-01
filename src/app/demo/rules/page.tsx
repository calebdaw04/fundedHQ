import type { Metadata } from "next";
import { RulesView } from "@/components/workspace/rules";

export const metadata: Metadata = { title: "Firm Rules" };

export default function Page() {
  return <RulesView />;
}
