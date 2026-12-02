import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { tradovateConfig } from "@/lib/integrations/tradovate/config.server";
import { exchangeCode, listAccounts } from "@/lib/integrations/tradovate/api.server";
import { saveAccounts, storeToken, syncTradovateForUser } from "@/lib/integrations/tradovate/sync.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STATE_COOKIE = "fhq_tv_state";

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Tradovate sends the trader back here with a one-time code after they approve access. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string) => {
    const res = NextResponse.redirect(`${url.origin}/app/settings?tradovate=${status}#connections`);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/integrations/tradovate", maxAge: 0 });
    return res;
  };
  const cfg = tradovateConfig();
  if (!cfg || !isSupabaseConfigured()) return back("unavailable");

  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!expected || !state || !same(expected, state)) return back("expired");
  if (url.searchParams.get("error")) return back("declined");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return back("failed");

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(`${url.origin}/login?next=/app/settings`);
  const userId = data.user.id;

  try {
    const token = await exchangeCode(cfg, code);
    if ("error" in token) return back("failed");
    const admin = createAdminClient();
    const { data: conn, error } = await admin
      .from("integration_connections")
      .upsert({ user_id: userId, provider: "tradovate", status: "active", last_error: null }, { onConflict: "user_id,provider" })
      .select("id")
      .single();
    if (error || !conn) return back("failed");
    await storeToken(admin, conn.id as string, token.accessToken, token.expiresAt, token.apiHosts);
    const accounts = await listAccounts(token.accessToken, token.apiHosts);
    if (!("error" in accounts)) await saveAccounts(admin, conn.id as string, userId, accounts);
    await syncTradovateForUser(admin, userId);
    await admin.from("audit_logs").insert({ user_id: userId, action: "integration.connected", entity_type: "integration", entity_id: conn.id, metadata: { provider: "tradovate" } });
    return back("connected");
  } catch (e) {
    console.error("[tradovate callback]", e instanceof Error ? e.message : "unknown");
    return back("failed");
  }
}
