"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/validation/result";

const profileSchema = z.object({
  displayName: z.string().trim().max(80, "Use 80 characters or fewer."),
  cautionPct: z.coerce.number().min(1).max(100),
  highRiskPct: z.coerce.number().min(1).max(100),
});

export async function updateProfileAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Your session has ended. Sign in again." };
  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    cautionPct: formData.get("cautionPct"),
    highRiskPct: formData.get("highRiskPct"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const caution = Math.round(parsed.data.cautionPct * 100);
  const high = Math.round(parsed.data.highRiskPct * 100);
  if (high > caution) return { ok: false, error: "High risk must be at or below the caution level." };
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName || null, caution_at_or_below_bps: caution, high_risk_below_bps: high })
    .eq("id", data.user.id);
  if (error) return { ok: false, error: "We couldn’t save your settings. Try again." };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}

export async function deleteUserAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Your session has ended. Sign in again." };
  if (String(formData.get("confirm") ?? "").trim() !== "DELETE") return { ok: false, error: "Type DELETE to confirm." };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Account deletion isn’t set up on this server yet (SUPABASE_SERVICE_ROLE_KEY is missing)." };
  }
  await supabase.from("audit_logs").insert({ user_id: data.user.id, action: "user.delete" });
  // Deleting the auth user cascades to every row the user owns.
  const { error } = await admin.auth.admin.deleteUser(data.user.id);
  if (error) {
    console.error("[delete user]", error.message);
    return { ok: false, error: "We couldn’t delete your account. Try again, or contact support." };
  }
  await supabase.auth.signOut();
  redirect("/?account=deleted");
}
