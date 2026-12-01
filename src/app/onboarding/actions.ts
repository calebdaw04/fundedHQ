"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseOnboarding } from "@/lib/validation/onboarding";
import type { ActionResult } from "@/lib/validation/result";

export async function completeOnboardingAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/onboarding");

  const parsed = parseOnboarding(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding: parsed.answers, onboarding_completed_at: new Date().toISOString() })
    .eq("id", data.user.id);
  if (error) return { ok: false, error: "We couldn’t save your answers. Try again." };

  redirect(parsed.next === "add_account" ? "/app/accounts?add=1" : "/app");
}
