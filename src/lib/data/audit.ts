/** Audit log helpers (pure, so they can be tested). */

export const ENTITY_BY_PREFIX: Record<string, string> = {
  account: "trading_account",
  expense: "expense",
  import: "trade_import",
  rules: "rule_version",
  billing: "subscription",
  user: "user",
  integration: "integration",
  received_payout: "received_payout",
  receipts: "expense",
  forwarding: "inbound_address",
};

/** "expense.create" → "expense"; unknown prefixes are left unlabelled. */
export function entityTypeFor(action: string): string | null {
  return ENTITY_BY_PREFIX[action.split(".")[0] ?? ""] ?? null;
}

