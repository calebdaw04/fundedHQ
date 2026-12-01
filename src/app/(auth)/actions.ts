"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured, safeNextPath } from "@/lib/supabase/env";
import { newPasswordSchema, resetRequestSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";
import { fieldErrors, formObject, type ActionResult } from "@/lib/validation/result";
import { site } from "@/lib/site";

const NOT_CONFIGURED: ActionResult = { ok: false, error: "Sign-in isn’t set up yet: Supabase environment variables are missing." };

export async function signIn(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = signInSchema.safeParse(formObject(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Same message for unknown email and wrong password, so accounts can't be probed.
    if (error.code === "email_not_confirmed") return { ok: false, error: "Confirm your email first — check your inbox for the link." };
    if (error.status === 429) return { ok: false, error: "Too many attempts. Wait a minute and try again." };
    return { ok: false, error: "That email and password don’t match an account." };
  }
  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

export async function signUp(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = signUpSchema.safeParse(formObject(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: `${site.url}/auth/callback?next=/onboarding` },
  });
  if (error) {
    if (error.status === 429) return { ok: false, error: "Too many attempts. Wait a minute and try again." };
    if (error.code === "weak_password") return { ok: false, error: "Choose a stronger password.", fieldErrors: { password: error.message } };
    return { ok: false, error: "We couldn’t create your account. Try again in a moment." };
  }
  // Supabase returns success for existing emails too, so the response never reveals who has an account.
  return { ok: true, message: `We sent a confirmation link to ${parsed.data.email}. Open it to finish creating your account.` };
}

export async function requestPasswordReset(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = resetRequestSchema.safeParse(formObject(formData));
  if (!parsed.success) return { ok: false, error: "Enter a valid email address.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${site.url}/auth/callback?next=/reset-password`,
  });
  if (error?.status === 429) return { ok: false, error: "Too many requests. Wait a minute and try again." };
  return { ok: true, message: "If an account uses that email, a reset link is on its way." };
}

export async function updatePassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = newPasswordSchema.safeParse(formObject(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: error.code === "same_password" ? "Choose a password you haven’t used here before." : "We couldn’t update your password. Try again." };
  await supabase.from("audit_logs").insert({ user_id: data.user.id, action: "auth.password_changed" });
  redirect("/app");
}
