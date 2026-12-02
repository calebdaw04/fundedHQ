"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type OAuthProvider = "google" | "azure";

const LABELS: Record<OAuthProvider, string> = { google: "Google", azure: "Microsoft" };

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9h-4v3.1C3.3 21.4 7.3 24 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.6.4-2.4V6.5h-4C.5 8.2 0 10 0 12s.5 3.8 1.3 5.5l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.3 2.6 1.3 6.5l4 3.1c1-2.8 3.6-4.8 6.7-4.8z" />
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
      <Button
        type="button"
        variant="secondary"
        // Google's sign-in guidelines use a white button with dark text.
        className={provider === "google" ? "w-full border-[#dadce0] bg-white text-[#1f1f1f] hover:border-[#c6c9cc] hover:bg-[#f2f2f2]" : "w-full"}
        onClick={onClick}
        disabled={pending}
      >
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
