import "server-only";
import { isEncryptionConfigured } from "@/lib/integrations/crypto.server";

/**
 * Plaid, read-only. FundedHQ asks for the Transactions product only, so it can read what
 * was charged and deposited and nothing else: no account or routing numbers, no balances
 * beyond what Transactions includes, no payments.
 *
 * Off until PLAID_CLIENT_ID, PLAID_SECRET and INTEGRATION_ENCRYPTION_KEY are set. Defaults to
 * Plaid's sandbox (fake banks). Real banks need PLAID_ENV=production AND PLAID_ALLOW_PRODUCTION=true,
 * which should only be set once Plaid has approved the production request and the business exists.
 */
export type PlaidConfig = { clientId: string; secret: string; baseUrl: string; environment: "sandbox" | "production"; webhookUrl: string | null };

export function plaidConfig(): PlaidConfig | null {
  const clientId = process.env.PLAID_CLIENT_ID?.trim();
  const secret = process.env.PLAID_SECRET?.trim();
  if (!clientId || !secret || !isEncryptionConfigured()) return null;
  const wantsProduction = process.env.PLAID_ENV?.trim() === "production";
  if (wantsProduction && process.env.PLAID_ALLOW_PRODUCTION !== "true") return null;
  return {
    clientId,
    secret,
    environment: wantsProduction ? "production" : "sandbox",
    baseUrl: wantsProduction ? "https://production.plaid.com" : "https://sandbox.plaid.com",
    webhookUrl: null,
  };
}

export const isPlaidConfigured = () => plaidConfig() !== null;

export class PlaidError extends Error {
  constructor(message: string, readonly code: string | null) {
    super(message);
  }
}

async function call<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const cfg = plaidConfig();
  if (!cfg) throw new PlaidError("Bank connection isn’t switched on.", null);
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, secret: cfg.secret, ...body }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const json = (await res.json().catch(() => null)) as (T & { error_code?: string; error_message?: string }) | null;
  if (!res.ok || !json) throw new PlaidError(json?.error_message ?? `Plaid returned ${res.status}`, json?.error_code ?? null);
  return json;
}

export async function createLinkToken(userId: string): Promise<string> {
  const r = await call<{ link_token: string }>("/link/token/create", {
    client_name: "FundedHQ",
    language: "en",
    country_codes: ["US"],
    user: { client_user_id: userId },
    // Transactions only: read what was charged and deposited. Nothing that can move money.
    products: ["transactions"],
    transactions: { days_requested: 730 },
  });
  return r.link_token;
}

export async function exchangePublicToken(publicToken: string): Promise<{ accessToken: string; itemId: string }> {
  const r = await call<{ access_token: string; item_id: string }>("/item/public_token/exchange", { public_token: publicToken });
  return { accessToken: r.access_token, itemId: r.item_id };
}

export type PlaidTransaction = {
  transaction_id: string;
  amount: number;
  date: string;
  name: string;
  merchant_name?: string | null;
  pending: boolean;
  iso_currency_code?: string | null;
};
export type SyncPage = { added: PlaidTransaction[]; modified: PlaidTransaction[]; removed: { transaction_id: string }[]; next_cursor: string; has_more: boolean };

export const syncTransactions = (accessToken: string, cursor: string | null) =>
  call<SyncPage>("/transactions/sync", { access_token: accessToken, ...(cursor ? { cursor } : {}), count: 500 });

export async function institutionName(accessToken: string): Promise<string | null> {
  try {
    const item = await call<{ item: { institution_id?: string | null } }>("/item/get", { access_token: accessToken });
    const id = item.item.institution_id;
    if (!id) return null;
    const inst = await call<{ institution: { name: string } }>("/institutions/get_by_id", { institution_id: id, country_codes: ["US"] });
    return inst.institution.name.slice(0, 120);
  } catch {
    return null;
  }
}

/** Tells Plaid to stop and delete the connection on its side. */
export const removeItem = (accessToken: string) => call<{ request_id: string }>("/item/remove", { access_token: accessToken });
