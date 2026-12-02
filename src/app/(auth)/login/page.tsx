import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/forms";
import { NotConfigured } from "@/components/auth/fields";
import { enabledOAuthProviders, isSupabaseConfigured, safeNextPath } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Welcome back to FundedHQ.</p>
      {!isSupabaseConfigured() ? <NotConfigured /> : null}
      <LoginForm next={safeNextPath(next)} providers={enabledOAuthProviders()} linkError={error === "link"} />
    </>
  );
}
