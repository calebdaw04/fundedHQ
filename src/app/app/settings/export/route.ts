import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Download all of the signed-in user's data as JSON. RLS limits every query to their rows. */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const tables = ["profiles", "trading_accounts", "daily_pnl", "payouts", "expenses", "trades", "trade_imports", "account_balance_snapshots", "notifications", "notification_preferences", "subscriptions"] as const;
  const results = await Promise.all(tables.map((t) => supabase.from(t).select("*")));
  const payload: Record<string, unknown> = { exportedAt: new Date().toISOString(), user: { id: data.user.id, email: data.user.email } };
  tables.forEach((t, i) => {
    payload[t] = results[i]?.data ?? [];
  });
  await supabase.from("audit_logs").insert({ user_id: data.user.id, action: "user.export" });

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="fundedhq-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
