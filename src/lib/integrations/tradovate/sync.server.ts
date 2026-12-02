import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret } from "@/lib/integrations/crypto.server";
import { balanceSnapshot, listAccounts, renewToken } from "./api.server";
import { isExpired, needsRenewal, tradingDateFor, type TradovateAccount, type TradovateEnvironment } from "./core";

type Hosts = Partial<Record<TradovateEnvironment, string>>;

export interface SyncResult {
  ok: boolean;
  accountsUpdated: number;
  message: string;
}

/** Saves (or replaces) the encrypted token for a connection. */
export async function storeToken(admin: SupabaseClient, connectionId: string, token: string, expiresAt: Date, hosts: Hosts) {
  const { error } = await admin.from("integration_secrets").upsert({
    connection_id: connectionId,
    access_token_ciphertext: encryptSecret(token),
    expires_at: expiresAt.toISOString(),
    api_hosts: hosts,
  });
  if (error) throw new Error("Couldn’t save the Tradovate connection.");
}

/** Records the Tradovate accounts the trader can see, keeping existing links to FundedHQ accounts. */
export async function saveAccounts(admin: SupabaseClient, connectionId: string, userId: string, accounts: TradovateAccount[]) {
  if (!accounts.length) return;
  const { error } = await admin.from("integration_account_links").upsert(
    accounts.map((a) => ({ connection_id: connectionId, user_id: userId, provider_account_id: a.id, provider_account_name: a.name, environment: a.environment })),
    { onConflict: "connection_id,provider_account_id,environment", ignoreDuplicates: false },
  );
  if (error) throw new Error("Couldn’t save your Tradovate accounts.");
}

async function setStatus(admin: SupabaseClient, connectionId: string, status: "active" | "error" | "revoked", lastError: string | null, synced: boolean) {
  await admin
    .from("integration_connections")
    .update({ status, last_error: lastError?.slice(0, 1000) ?? null, ...(synced ? { last_synced_at: new Date().toISOString() } : {}) })
    .eq("id", connectionId);
}

/**
 * Reads each linked Tradovate account's balance and writes today's result to FundedHQ
 * as connected-platform data (it wins over manual and CSV entries for that day).
 * Read-only: nothing is ever sent to Tradovate except reads and token renewal.
 */
export async function syncTradovateForUser(admin: SupabaseClient, userId: string, now = new Date()): Promise<SyncResult> {
  const { data: conn } = await admin
    .from("integration_connections")
    .select("id, status")
    .eq("user_id", userId)
    .eq("provider", "tradovate")
    .maybeSingle();
  if (!conn || conn.status === "revoked") return { ok: false, accountsUpdated: 0, message: "Tradovate isn’t connected." };
  const connectionId = conn.id as string;

  const { data: secret } = await admin.from("integration_secrets").select("access_token_ciphertext, expires_at, api_hosts").eq("connection_id", connectionId).maybeSingle();
  if (!secret) {
    await setStatus(admin, connectionId, "error", "Reconnect Tradovate.", false);
    return { ok: false, accountsUpdated: 0, message: "Reconnect Tradovate." };
  }

  let token: string;
  try {
    token = decryptSecret(secret.access_token_ciphertext as string);
  } catch {
    await setStatus(admin, connectionId, "error", "Reconnect Tradovate.", false);
    return { ok: false, accountsUpdated: 0, message: "Reconnect Tradovate." };
  }
  let hosts = (secret.api_hosts ?? {}) as Hosts;
  let expiresAt = new Date(secret.expires_at as string);

  if (isExpired(expiresAt, now)) {
    await setStatus(admin, connectionId, "error", "Tradovate access expired. Reconnect Tradovate.", false);
    return { ok: false, accountsUpdated: 0, message: "Tradovate access expired. Reconnect Tradovate." };
  }
  if (needsRenewal(expiresAt, now)) {
    const renewed = await renewToken(token, hosts);
    if ("error" in renewed) {
      await setStatus(admin, connectionId, "error", renewed.error, false);
      return { ok: false, accountsUpdated: 0, message: renewed.error };
    }
    token = renewed.accessToken;
    expiresAt = renewed.expiresAt;
    hosts = renewed.apiHosts;
    await storeToken(admin, connectionId, token, expiresAt, hosts);
  }

  // Pick up accounts added in Tradovate since the last sync.
  const accounts = await listAccounts(token, hosts);
  if ("error" in accounts) {
    await setStatus(admin, connectionId, "error", accounts.error, false);
    return { ok: false, accountsUpdated: 0, message: accounts.error };
  }
  await saveAccounts(admin, connectionId, userId, accounts);

  const { data: links } = await admin
    .from("integration_account_links")
    .select("id, provider_account_id, environment, trading_account_id")
    .eq("connection_id", connectionId)
    .not("trading_account_id", "is", null);

  const date = tradingDateFor(now);
  let updated = 0;
  const problems: string[] = [];
  for (const link of (links ?? []) as { id: string; provider_account_id: string; environment: TradovateEnvironment; trading_account_id: string }[]) {
    const snap = await balanceSnapshot(token, hosts, link.environment, link.provider_account_id);
    if ("error" in snap) {
      problems.push(snap.error);
      continue;
    }
    if (snap.dayPnl !== null) {
      const { data: existing } = await admin
        .from("daily_pnl")
        .select("intraday_high_equity_cents")
        .eq("account_id", link.trading_account_id)
        .eq("trade_date", date)
        .eq("source", "integration")
        .maybeSingle();
      const prevHigh = (existing?.intraday_high_equity_cents as number | null | undefined) ?? null;
      const high = snap.equity === null ? prevHigh : prevHigh === null ? snap.equity : Math.max(prevHigh, snap.equity);
      const { error } = await admin.from("daily_pnl").upsert(
        {
          account_id: link.trading_account_id,
          user_id: userId,
          trade_date: date,
          net_pnl_cents: snap.dayPnl,
          intraday_high_equity_cents: high,
          source: "integration",
        },
        { onConflict: "account_id,trade_date,source" },
      );
      if (error) {
        problems.push("Couldn’t save a day.");
        continue;
      }
    }
    await admin
      .from("trading_accounts")
      .update({ last_data_at: now.toISOString(), data_source: "integration", ...(snap.equity !== null ? { current_equity_cents: snap.equity } : {}) })
      .eq("id", link.trading_account_id)
      .eq("user_id", userId);
    await admin.from("integration_account_links").update({ last_balance_cents: snap.balance, last_synced_at: now.toISOString() }).eq("id", link.id);
    updated++;
  }

  const ok = problems.length === 0;
  await setStatus(admin, connectionId, ok ? "active" : "error", ok ? null : problems[0]!, true);
  return {
    ok,
    accountsUpdated: updated,
    message: ok ? (updated ? `Updated ${updated} account${updated === 1 ? "" : "s"} from Tradovate.` : "Connected. Link a Tradovate account to a FundedHQ account to start syncing.") : problems[0]!,
  };
}
