import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forms";
import { NotConfigured } from "@/components/auth/fields";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Reset your password</h1>
      <p className="mb-5 mt-1 text-sm text-muted">We’ll email you a link to choose a new one.</p>
      {!isSupabaseConfigured() ? <NotConfigured /> : null}
      <ForgotPasswordForm />
    </>
  );
}
