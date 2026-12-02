"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type OAuthProvider = "google" | "azure";

const LABELS: Record<OAuthProvider, string> = { google: "Google", azure: "Microsoft" };

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.6 6.7 2.6 12s4.2 9.5 9.4 9.5c5.4 0 9-3.8 9-9.2 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#F25022" d="M3 3h8.5v8.5H3z" />
      <path fill="#7FBA00" d="M12.5 3H21v8.5h-8.5z" />
      <path fill="#00A4EF" d="M3 12.5h8.5V21H3z" />
      <path fill="#FFB900" d="M12.5 12.5H21V21h-8.5z" />
    </svg>
  );
}

/** "Continue with Google / Microsoft" through Supabase Auth. Lands on /auth/callback like email links. */
export function OAuthButton({ provider, next }: { provider: OAuthProvider; next: string }) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const label = LABELS[provider];
  async function onClick() {
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        // Microsoft only returns the email address when asked for it.
        ...(provider === "azure" ? { scopes: "email" } : {}),
      },
    });
    if (error) {
      setError(`${label} sign-in isn’t available right now.`);
      setPending(false);
    }
  }
  return (
    <div>
      <Button type="button" variant="secondary" className="w-full" onClick={onClick} disabled={pending}>
        {provider === "google" ? <GoogleIcon /> : <MicrosoftIcon />}
        {pending ? "Redirecting…" : `Continue with ${label}`}
      </Button>
      {error ? <p role="alert" className="mt-2 text-xs text-loss">{error}</p> : null}
    </div>
  );
}

/** The enabled sign-in buttons, followed by an "or" divider. Renders nothing when none are enabled. */
export function OAuthButtons({ providers, next, divider }: { providers: OAuthProvider[]; next: string; divider: React.ReactNode }) {
  if (providers.length === 0) return null;
  return (
    <>
      <div className="space-y-2">
        {providers.map((p) => <OAuthButton key={p} provider={p} next={next} />)}
      </div>
      {divider}
    </>
  );
}
