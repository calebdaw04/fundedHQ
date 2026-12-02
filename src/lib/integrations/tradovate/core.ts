/**
 * Tradovate (NinjaTrader) connection: the parts with no network or secrets, so they
 * can be tested. Endpoints follow Tradovate's API docs (docs.ninjatrader.com/api):
 * OAuth authorize at trader.tradovate.com/oauth, token exchange at /auth/oauthtoken,
 * renewal at /v1/auth/renewaccesstoken, accounts at /v1/account/list and balances at
 * /v1/cashBalance/getcashbalancesnapshot. FundedHQ only reads; it never places orders.
 */

export type TradovateEnvironment = "demo" | "live";

export interface TradovateConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** "live" for real Tradovate (prop accounts trade in its demo environment but sign in here). */
  oauthEnvironment: "live" | "test";
}

export const TRADOVATE_URLS = {
  live: { authorize: "https://trader.tradovate.com/oauth", token: "https://live.tradovateapi.com/auth/oauthtoken" },
  test: { authorize: "https://trader.devel.ninjatrader.dev/oauth", token: "https://live-api-d.tradovate.com/auth/oauthtoken" },
} as const;

/** Hosts used when Tradovate doesn't return per-user hosts. Prop accounts live on "demo". */
export const DEFAULT_API_HOSTS: Record<TradovateEnvironment, string> = {
  demo: "demo.tradovateapi.com",
  live: "live.tradovateapi.com",
};

export function authorizeUrl(cfg: TradovateConfig, state: string): string {
  const u = new URL(TRADOVATE_URLS[cfg.oauthEnvironment].authorize);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", cfg.redirectUri);
  u.searchParams.set("state", state);
  return u.toString();
}

export interface TokenResult {
  accessToken: string;
  expiresAt: Date;
  apiHosts: Partial<Record<TradovateEnvironment, string>>;
}

const HOST_RE = /^[a-z0-9.-]+\.(tradovateapi\.com|tradovate\.com|ninjatrader\.dev|ninjatrader\.com)$/i;

/** Only accept Tradovate/NinjaTrader hostnames, so a bad response can't send tokens elsewhere. */
export function safeHosts(raw: unknown): Partial<Record<TradovateEnvironment, string>> {
  const out: Partial<Record<TradovateEnvironment, string>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const env of ["demo", "live"] as const) {
    const v = (raw as Record<string, unknown>)[env];
    if (typeof v === "string" && HOST_RE.test(v)) out[env] = v.toLowerCase();
  }
  return out;
}

/**
 * Reads the token endpoint's reply. Tradovate answers HTTP 200 for errors too, with
 * `error` / `errorText` set, so the body decides. `expires_in` is in seconds.
 */
export function parseTokenResponse(body: unknown, now = new Date()): TokenResult | { error: string } {
  if (!body || typeof body !== "object") return { error: "Tradovate sent an empty reply." };
  const b = body as Record<string, unknown>;
  if (typeof b.error === "string" || typeof b.errorText === "string") {
    return { error: String(b.error_description ?? b.errorText ?? b.error) };
  }
  const token = typeof b.access_token === "string" ? b.access_token : typeof b.accessToken === "string" ? b.accessToken : null;
  if (!token) return { error: "Tradovate didn’t return an access token." };
  let expiresAt: Date | null = null;
  if (typeof b.expires_in === "number" && b.expires_in > 0) expiresAt = new Date(now.getTime() + b.expires_in * 1000);
  else if (typeof b.expirationTime === "string" && !Number.isNaN(Date.parse(b.expirationTime))) expiresAt = new Date(b.expirationTime);
  if (!expiresAt) return { error: "Tradovate didn’t say when the access expires." };
  return { accessToken: token, expiresAt, apiHosts: safeHosts(b.apiHosts) };
}

/** Tradovate asks apps to renew about 15 minutes before a token expires. */
export function needsRenewal(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() - now.getTime() <= 15 * 60 * 1000;
}

export function isExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime() + 30 * 1000;
}

/**
 * The CME futures trading day: it starts at 5 pm Chicago time, so an evening session
 * counts toward the next weekday. Saturday and Sunday roll to Monday.
 */
export function tradingDateFor(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const base = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day"))));
  let add = Number(get("hour")) >= 17 ? 1 : 0;
  const dow = (base.getUTCDay() + add) % 7;
  if (dow === 6) add += 2;
  else if (dow === 0) add += 1;
  base.setUTCDate(base.getUTCDate() + add);
  return base.toISOString().slice(0, 10);
}

export interface TradovateAccount {
  id: string;
  name: string;
  active: boolean;
  environment: TradovateEnvironment;
}

export function parseAccounts(body: unknown, environment: TradovateEnvironment): TradovateAccount[] {
  if (!Array.isArray(body)) return [];
  const out: TradovateAccount[] = [];
  for (const a of body) {
    if (!a || typeof a !== "object") continue;
    const r = a as Record<string, unknown>;
    if ((typeof r.id !== "number" && typeof r.id !== "string") || typeof r.name !== "string") continue;
    if (r.closed === true) continue;
    out.push({ id: String(r.id).slice(0, 64), name: r.name.slice(0, 128), active: r.active !== false, environment });
  }
  return out;
}

const toCents = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : null);

export interface SnapshotReading {
  /** Today's result: cash now minus cash at the start of the trading day (includes fees). */
  dayPnl: number | null;
  /** Cash balance now. */
  balance: number | null;
  /** Balance including open positions. */
  equity: number | null;
}

/** Converts a cash balance snapshot (dollars as decimals) to whole cents. */
export function readSnapshot(body: unknown): SnapshotReading | { error: string } {
  if (!body || typeof body !== "object") return { error: "Empty balance reply." };
  const b = body as Record<string, unknown>;
  if (typeof b.errorText === "string" && b.errorText) return { error: b.errorText.slice(0, 300) };
  const cash = toCents(b.totalCashValue);
  const cashSod = toCents(b.totalCashValueSOD);
  const realized = toCents(b.realizedPnL);
  const dayPnl = cash !== null && cashSod !== null ? cash - cashSod : realized;
  return { dayPnl, balance: cash, equity: toCents(b.netLiq) };
}
