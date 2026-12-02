import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { tradovateConfig } from "@/lib/integrations/tradovate/config.server";
import { authorizeUrl } from "@/lib/integrations/tradovate/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "fhq_tv_state";

/** Starts the Tradovate sign-in: the trader signs in on Tradovate's own page, never here. */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const cfg = tradovateConfig();
  if (!cfg || !isSupabaseConfigured()) return NextResponse.redirect(`${origin}/app/settings?tradovate=unavailable#connections`);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(`${origin}/login?next=/app/settings`);

  const state = randomBytes(32).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(cfg, state));
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: origin.startsWith("https://"), sameSite: "lax", path: "/api/integrations/tradovate", maxAge: 600 });
  return res;
}
