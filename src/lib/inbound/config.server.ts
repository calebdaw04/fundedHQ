import "server-only";

/**
 * Forwarded firm emails are on only when Resend receiving is set up:
 * RESEND_API_KEY (to fetch each email), RESEND_INBOUND_WEBHOOK_SECRET (the
 * `email.received` webhook's signing secret) and INBOUND_EMAIL_DOMAIN (the
 * receiving domain, e.g. abc123.resend.app or in.fundedhq.com).
 */
export function inboundConfig(): { apiKey: string; webhookSecret: string; domain: string } | null {
  const apiKey = process.env.RESEND_API_KEY;
  const webhookSecret = process.env.RESEND_INBOUND_WEBHOOK_SECRET;
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!apiKey || !webhookSecret || !domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return { apiKey, webhookSecret, domain };
}

export function isInboundConfigured(): boolean {
  return inboundConfig() !== null;
}

export function inboundAddress(token: string, domain: string): string {
  return `${token}@${domain}`;
}
