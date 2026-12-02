/** Supabase settings. The anon key is safe in the browser; RLS protects the data. */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Supabase's newer "publishable" key and the legacy "anon" key both work here.
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export function isSupabaseConfigured(): boolean {
  return /^https?:\/\//.test(supabaseUrl) && supabaseAnonKey.length > 0;
}

export const googleAuthEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
export const microsoftAuthEnabled = process.env.NEXT_PUBLIC_MICROSOFT_AUTH_ENABLED === "true";

/** Sign-in providers switched on in the environment, in the order their buttons appear. */
export function enabledOAuthProviders(): ("google" | "azure")[] {
  return [...(googleAuthEnabled ? (["google"] as const) : []), ...(microsoftAuthEnabled ? (["azure"] as const) : [])];
}

/**
 * Only allow redirects to paths on this site ("/app", "/onboarding?x=1"),
 * never to other origins ("//evil.com", "https://evil.com").
 */
export function safeNextPath(next: string | null | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
