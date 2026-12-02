import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/forms";
import { NotConfigured } from "@/components/auth/fields";
import { enabledOAuthProviders, isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Create your account", robots: { index: false } };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Create your account</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Free for up to 2 accounts. No card needed.</p>
      {!isSupabaseConfigured() ? <NotConfigured /> : null}
      <SignupForm providers={enabledOAuthProviders()} />
    </>
  );
}
