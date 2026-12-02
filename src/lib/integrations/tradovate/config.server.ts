import "server-only";
import { isEncryptionConfigured } from "@/lib/integrations/crypto.server";
import type { TradovateConfig } from "./core";

/**
 * The Tradovate connection is switched off until FundedHQ has OAuth credentials from
 * Tradovate (NinjaTrader Ecosystem / partner approval) and an encryption key. Set
 * TRADOVATE_CLIENT_ID, TRADOVATE_CLIENT_SECRET, TRADOVATE_REDIRECT_URI and
 * INTEGRATION_ENCRYPTION_KEY (and TRADOVATE_OAUTH_ENV=test for NinjaTrader's test site).
 */
export function tradovateConfig(): TradovateConfig | null {
  const clientId = process.env.TRADOVATE_CLIENT_ID?.trim();
  const clientSecret = process.env.TRADOVATE_CLIENT_SECRET?.trim();
  const redirectUri = process.env.TRADOVATE_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri || !redirectUri.startsWith("https://") && !redirectUri.startsWith("http://localhost")) return null;
  if (!isEncryptionConfigured()) return null;
  return { clientId, clientSecret, redirectUri, oauthEnvironment: process.env.TRADOVATE_OAUTH_ENV === "test" ? "test" : "live" };
}

export const isTradovateConfigured = () => tradovateConfig() !== null;
