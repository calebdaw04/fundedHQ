import { FeatureGate } from "@/components/app/feature-gate";
import type { Metadata } from "next";
import { ImportView } from "@/components/workspace/import";

export const metadata: Metadata = { title: "Import CSV" };

export default async function Page({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  // "Import CSV" links from an account open this page with ?account=<id>.
  const { account } = await searchParams;
  return (
    <FeatureGate feature="csv">
      <ImportView initialAccountId={typeof account === "string" ? account.slice(0, 64) : undefined} />
    </FeatureGate>
  );
}
