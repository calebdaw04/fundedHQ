import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { AccountDraft } from "@/lib/validation/account";
import type { ActionResult } from "@/lib/validation/result";
import { bulkNames, draftToRow } from "./mappers";
import { entityTypeFor } from "./audit";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const ACCOUNT_LIMIT_MESSAGE = "You’ve reached your plan’s account limit. Archive an account you no longer use, or upgrade under Billing.";

/** Map a Postgres/PostgREST error to a message that's safe to show. */
export function dbError(error: { code?: string; message?: string } | null, fallback = "We couldn’t save that change. Try again."): ActionResult {
  if (error) console.error("[db]", error.code, error.message);
  switch (error?.code) {
    case "23505":
      return { ok: false, error: "An account with that identifier already exists at this firm. Use a different identifier." };
    case "23514":
    case "22P02":
      return { ok: false, error: "One of the values isn’t allowed. Check the amounts and dates." };
    case "42501":
      return { ok: false, error: "You don’t have access to that account." };
    case "P0001":
      if (error?.message === "account_limit") return { ok: false, error: ACCOUNT_LIMIT_MESSAGE };
      return { ok: false, error: fallback };
    default:
      return { ok: false, error: fallback };
  }
}

export async function audit(
  supabase: Supabase,
  userId: string,
  action: string,
  entityId: string | null = null,
  metadata: Record<string, unknown> = {},
) {
  const { error } = await supabase
    .from("audit_logs")
    .insert({ user_id: userId, action, entity_type: entityTypeFor(action), entity_id: entityId, metadata });
  if (error) console.error("[audit]", action, error.message);
}

/** Create one or more identical accounts, plus a fee expense for each when fees were entered. */
export async function createAccounts(supabase: Supabase, userId: string, draft: AccountDraft, count: number): Promise<ActionResult<{ ids: string[] }>> {
  const rows = bulkNames(draft.nickname, draft.identifier, count).map((n) => draftToRow(draft, userId, n));
  const { data, error } = await supabase.from("trading_accounts").insert(rows).select("id");
  if (error || !data) return dbError(error, "We couldn’t create the account. Try again.");
  const ids = (data as { id: string }[]).map((r) => r.id);

  if (draft.feesPaid > 0) {
    const incurredOn = draft.purchaseDate ?? new Date().toISOString().slice(0, 10);
    const { error: feeError } = await supabase.from("expenses").insert(
      ids.map((id) => ({
        user_id: userId,
        account_id: id,
        category: "evaluation_fee",
        description: "Fees entered when the account was added",
        amount_cents: draft.feesPaid,
        incurred_on: incurredOn,
      })),
    );
    if (feeError) return dbError(feeError, "The account was created, but its fees couldn’t be saved. Add them again later.");
  }
  await audit(supabase, userId, "account.create", ids[0] ?? null, { count, firm: draft.firm, type: draft.type });
  return { ok: true, data: { ids } };
}
