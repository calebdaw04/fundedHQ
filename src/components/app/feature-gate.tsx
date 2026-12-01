"use client";

import * as React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { can, FEATURE_LABEL, planFor, PLAN_LIMITS, PLAN_NAME, type Feature } from "@/lib/billing/plans";
import { plans } from "@/lib/site";
import { Button } from "@/components/ui/button";

/** Shows the page when the plan includes the feature; otherwise an upgrade prompt. */
export function FeatureGate({ feature, children }: { feature: Feature; children: React.ReactNode }) {
  const { entitlements, basePath } = useWorkspace();
  if (can(entitlements, feature)) return <>{children}</>;
  const tier = planFor(feature);
  const plan = plans.find((p) => p.id === tier);
  return (
    <div className="mx-auto max-w-lg rounded-lg border border-line bg-card px-6 py-10 text-center">
      <Lock className="mx-auto size-6 text-accent" aria-hidden />
      <h1 className="mt-3 text-lg font-semibold">{FEATURE_LABEL[feature]} is part of {PLAN_NAME[tier]}</h1>
      <p className="mt-1 text-sm text-muted">
        You’re on the {PLAN_NAME[entitlements.plan]} plan. {PLAN_NAME[tier]} {plan ? `($${plan.priceMonthly}/month) ` : ""}adds {PLAN_LIMITS[tier].features.filter((f) => !entitlements.features.has(f)).map((f) => FEATURE_LABEL[f].toLowerCase()).join(", ")}.
      </p>
      <Button asChild className="mt-5"><Link href={`${basePath}/billing`}>See plans</Link></Button>
    </div>
  );
}
