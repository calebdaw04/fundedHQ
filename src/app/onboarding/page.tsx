import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Get set up", robots: { index: false } };

export default async function OnboardingPage() {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/onboarding");
  const { data: profile } = await supabase.from("profiles").select("onboarding_completed_at").eq("id", data.user.id).maybeSingle();
  if (profile?.onboarding_completed_at) redirect("/app");

  return (
    <main id="main" className="relative min-h-dvh px-4 py-12">
      <div className="glow-top pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative mx-auto w-full max-w-2xl">
        <Logo className="mb-6" />
        <h1 className="text-2xl font-semibold tracking-tight">Let’s set up your workspace</h1>
        <p className="mt-1 text-sm text-muted">A few questions so FundedHQ fits how you trade. You can skip any of them.</p>
        <OnboardingForm />
      </div>
    </main>
  );
}
