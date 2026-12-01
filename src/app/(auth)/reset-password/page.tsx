import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth/forms";
import { getUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPasswordPage() {
  // Reached from the email link, which signs the user in through /auth/callback.
  if (!isSupabaseConfigured() || !(await getUser())) redirect("/forgot-password");
  return (
    <>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mb-5 mt-1 text-sm text-muted">You’ll stay signed in after saving it.</p>
      <ResetPasswordForm />
    </>
  );
}
