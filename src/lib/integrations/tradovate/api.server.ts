import "server-only";
import { DEFAULT_API_HOSTS, TRADOVATE_URLS, parseAccounts, parseTokenResponse, readSnapshot, safeHosts, type TokenResult, type TradovateAccount, type TradovateConfig, type TradovateEnvironment } from "./core";

const TIMEOUT_MS = 10_000;

async function call(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "error" });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: "application/json" });
const host = (hosts: Partial<Record<TradovateEnvironment, string>>, env: TradovateEnvironment) => `https://${hosts[env] ?? DEFAULT_API_HOSTS[env]}/v1`;

/** Swaps the one-time code from Tradovate's sign-in page for an access token. */
export async function exchangeCode(cfg: TradovateConfig, code: string): Promise<TokenResult | { error: string }> {
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.redirectUri, code });
  const { body } = await call(TRADOVATE_URLS[cfg.oauthEnvironment].token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form.toString(),
  });
  return parseTokenResponse(body);
}

/** Extends the token's life without a new sign-in (Tradovate limits this to 15 calls an hour). */
export async function renewToken(token: string, hosts: Partial<Record<TradovateEnvironment, string>>): Promise<TokenResult | { error: string }> {
  const { status, body } = await call(`${host(hosts, "demo")}/auth/renewaccesstoken`, { headers: bearer(token) });
  if (status === 401) return { error: "Tradovate access expired. Reconnect Tradovate." };
  const parsed = parseTokenResponse(body);
  if ("error" in parsed) return parsed;
  return { ...parsed, apiHosts: { ...hosts, ...safeHosts((body as Record<string, unknown> | null)?.apiHosts) } };
}

export async function listAccounts(token: string, hosts: Partial<Record<TradovateEnvironment, string>>): Promise<TradovateAccount[] | { error: string }> {
  const out: TradovateAccount[] = [];
  let anyOk = false;
  for (const env of ["demo", "live"] as const) {
    try {
      const { status, body } = await call(`${host(hosts, env)}/account/list`, { headers: bearer(token) });
      if (status === 401) return { error: "Tradovate access expired. Reconnect Tradovate." };
      if (status === 200) {
        anyOk = true;
        out.push(...parseAccounts(body, env));
      }
    } catch {
      /* one environment unreachable: keep the other */
    }
  }
  return anyOk ? out : { error: "Couldn’t reach Tradovate to list your accounts." };
}

export async function balanceSnapshot(token: string, hosts: Partial<Record<TradovateEnvironment, string>>, env: TradovateEnvironment, accountId: string) {
  const id = Number(accountId);
  if (!Number.isSafeInteger(id)) return { error: "Bad Tradovate account id." } as const;
  const { status, body } = await call(`${host(hosts, env)}/cashBalance/getcashbalancesnapshot`, {
    method: "POST",
    headers: { ...bearer(token), "Content-Type": "application/json" },
    body: JSON.stringify({ accountId: id }),
  });
  if (status === 401) return { error: "Tradovate access expired. Reconnect Tradovate." } as const;
  if (status === 404) return { error: "Tradovate says this account no longer exists or isn’t yours." } as const;
  if (status !== 200) return { error: `Tradovate answered ${status}.` } as const;
  return readSnapshot(body);
}
