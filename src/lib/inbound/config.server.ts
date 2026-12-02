import "server-only";

/**
 * Forwarded firm emails are on only when Resend receiving is set up:
 * RESEND_API_KEY (to fetch each email), RESEND_INBOUND_WEBHOOK_SECRET (the
 * `email.received` webhook's signing secret) and INBOUND_EMAIL_DOMAIN (the
 * receiving domain, e.g. abc123.resend.app or in.fundedhq.com).
 */
export function inboundConfig(): { apiKey: string; webhookSecret: string; domain: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const webhookSecret = process.env.RESEND_INBOUND_WEBHOOK_SECRET?.trim();
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!apiKey || !webhookSecret || !domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return { apiKey, webhookSecret, domain };
}

/**
 * Which of the three settings the server can read, for the Settings page of a
 * signed-in user. Never includes the values themselves.
 */
export function inboundSetupProblems(): string[] {
  const problems: string[] = [];
  if (!process.env.RESEND_API_KEY) problems.push("RESEND_API_KEY is missing");
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET;
  if (!secret) problems.push("RESEND_INBOUND_WEBHOOK_SECRET is missing");
  else if (!secret.trim().startsWith("whsec_")) problems.push("RESEND_INBOUND_WEBHOOK_SECRET should start with whsec_");
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!domain) problems.push("INBOUND_EMAIL_DOMAIN is missing");
  else if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) problems.push("INBOUND_EMAIL_DOMAIN should be only the domain, like abc123.resend.app (no @, https:// or /)");
  return problems;
}

export function isInboundConfigured(): boolean {
  return inboundConfig() !== null;
}

export function inboundAddress(token: string, domain: string): string {
  return `${token}@${domain}`;
}
