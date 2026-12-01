"use server";

import { audit, dbError } from "@/lib/data/accounts.server";
import { invalid, revalidateWorkspace, session, SIGNED_OUT, type Supabase } from "@/lib/data/session.server";
import { accountIdSchema, latestAllowedDate } from "@/lib/validation/account";
import { firmInputSchema, ruleVersionInputSchema, storedDrawdown, type RuleVersionInput } from "@/lib/validation/rules";
import type { ActionResult } from "@/lib/validation/result";

/*
 * Rule templates are reference data: only admins can write them. Each action
 * checks the role here, and row-level security enforces it again in Postgres.
 * Published versions are never edited in place, so accounts pinned to a version
 * keep exactly the rules they were set up with.
 */

const NOT_ADMIN: ActionResult = { ok: false, error: "Only FundedHQ admins can change firm rules." };
const NOT_FOUND: ActionResult = { ok: false, error: "That rule version no longer exists." };

type Session = NonNullable<Awaited<ReturnType<typeof session>>>;

async function adminSession(): Promise<{ ok: false; error: ActionResult } | { ok: true; s: Session }> {
  const s = await session();
  if (!s) return { ok: false, error: SIGNED_OUT };
  const { data } = await s.supabase.from("profiles").select("role").eq("id", s.user.id).maybeSingle();
  if ((data as { role?: string } | null)?.role !== "admin") return { ok: false, error: NOT_ADMIN };
  return { ok: true, s };
}

async function planId(supabase: Supabase, input: RuleVersionInput): Promise<string | { error: ActionResult }> {
  let q = supabase.from("firm_plans").select("id").eq("firm_id", input.firmId).eq("name", input.planName).eq("account_type", input.accountType);
  q = input.accountSize === null ? q.is("account_size_cents", null) : q.eq("account_size_cents", input.accountSize);
  const { data: found } = await q.maybeSingle();
  if (found) return (found as { id: string }).id;
  const { data, error } = await supabase
    .from("firm_plans")
    .insert({ firm_id: input.firmId, name: input.planName, account_type: input.accountType, account_size_cents: input.accountSize })
    .select("id")
    .single();
  if (error || !data) return { error: dbError(error, "We couldn’t save the plan.") };
  return (data as { id: string }).id;
}

function versionRow(input: RuleVersionInput) {
  return {
    account_type: input.accountType,
    effective_date: input.effectiveDate,
    purchased_from: input.purchasedFrom,
    purchased_to: input.purchasedTo,
    // Only known values are stored; anything left blank stays unknown.
    drawdown: storedDrawdown(input.drawdown),
    payout: input.payout ?? {},
    profit_target_cents: input.accountType === "evaluation" ? input.profitTarget : null,
    min_trading_days_to_pass: input.accountType === "evaluation" ? input.minTradingDaysToPass : null,
    news_trading_restriction: input.newsTradingRestriction || null,
    position_limit: input.positionLimit || null,
    source_url: input.sourceUrl,
    last_verified_on: input.lastVerifiedOn,
    verification: input.verification,
  };
}

async function nextVersion(supabase: Supabase, firmId: string, plan: string, type: string): Promise<number> {
  const { data } = await supabase
    .from("rule_versions")
    .select("version")
    .eq("firm_id", firmId)
    .eq("plan_id", plan)
    .eq("account_type", type)
    .order("version", { ascending: false })
    .limit(1);
  return (((data ?? [])[0] as { version: number } | undefined)?.version ?? 0) + 1;
}

/** Create a draft (id null) or update an existing draft. */
export async function saveRuleVersionAction(idInput: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  const a = await adminSession();
  if (!a.ok) return a.error as ActionResult<{ id: string }>;
  const { s } = a;
  const parsed = ruleVersionInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message) as ActionResult<{ id: string }>;
  if (parsed.data.lastVerifiedOn && parsed.data.lastVerifiedOn > latestAllowedDate()) return invalid("The verification date can’t be in the future.") as ActionResult<{ id: string }>;
  const plan = await planId(s.supabase, parsed.data);
  if (typeof plan !== "string") return plan.error as ActionResult<{ id: string }>;

  if (idInput !== null) {
    const id = accountIdSchema.safeParse(idInput);
    if (!id.success) return NOT_FOUND as ActionResult<{ id: string }>;
    const { data: existing } = await s.supabase.from("rule_versions").select("status, firm_id").eq("id", id.data).maybeSingle();
    if (!existing) return NOT_FOUND as ActionResult<{ id: string }>;
    if ((existing as { status: string }).status !== "draft") {
      return invalid("Published and archived versions can’t be edited. Create a new version instead.") as ActionResult<{ id: string }>;
    }
    const { error } = await s.supabase
      .from("rule_versions")
      .update({ ...versionRow(parsed.data), firm_id: parsed.data.firmId, plan_id: plan })
      .eq("id", id.data);
    if (error) return dbError(error, "We couldn’t save the rule version.") as ActionResult<{ id: string }>;
    await audit(s.supabase, s.user.id, "rules.update", id.data);
    revalidateWorkspace();
    return { ok: true, data: { id: id.data } };
  }

  const version = await nextVersion(s.supabase, parsed.data.firmId, plan, parsed.data.accountType);
  const { data, error } = await s.supabase
    .from("rule_versions")
    .insert({ ...versionRow(parsed.data), firm_id: parsed.data.firmId, plan_id: plan, version, status: "draft", created_by: s.user.id })
    .select("id")
    .single();
  if (error || !data) return dbError(error, "We couldn’t save the rule version.") as ActionResult<{ id: string }>;
  const id = (data as { id: string }).id;
  await audit(s.supabase, s.user.id, "rules.create", id);
  revalidateWorkspace();
  return { ok: true, data: { id } };
}

/** Publish a draft. Every published version must name its source page and the date it was checked. */
export async function publishRuleVersionAction(idInput: unknown): Promise<ActionResult> {
  const a = await adminSession();
  if (!a.ok) return a.error;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return NOT_FOUND;
  const { data } = await a.s.supabase.from("rule_versions").select("status, source_url, last_verified_on").eq("id", id.data).maybeSingle();
  const row = data as { status: string; source_url: string | null; last_verified_on: string | null } | null;
  if (!row) return NOT_FOUND;
  if (row.status !== "draft") return invalid("Only drafts can be published.");
  if (!row.source_url || !row.last_verified_on) return invalid("Add the firm’s official source page and the date you checked it before publishing.");
  const { error } = await a.s.supabase.from("rule_versions").update({ status: "published" }).eq("id", id.data);
  if (error) return dbError(error, "We couldn’t publish the rule version.");
  await audit(a.s.supabase, a.s.user.id, "rules.publish", id.data);
  revalidateWorkspace();
  return { ok: true };
}

/** Archive a version: hidden from new accounts; accounts already pinned to it keep it. */
export async function archiveRuleVersionAction(idInput: unknown): Promise<ActionResult> {
  const a = await adminSession();
  if (!a.ok) return a.error;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return NOT_FOUND;
  const { data, error } = await a.s.supabase.from("rule_versions").update({ status: "archived" }).eq("id", id.data).select("id");
  if (error) return dbError(error, "We couldn’t archive the rule version.");
  if (!data?.length) return NOT_FOUND;
  await audit(a.s.supabase, a.s.user.id, "rules.archive", id.data);
  revalidateWorkspace();
  return { ok: true };
}

/** Start a new draft version from an existing one (e.g. when the firm changes its rules). */
export async function newVersionFromAction(idInput: unknown): Promise<ActionResult<{ id: string }>> {
  const a = await adminSession();
  if (!a.ok) return a.error as ActionResult<{ id: string }>;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return NOT_FOUND as ActionResult<{ id: string }>;
  const { data } = await a.s.supabase.from("rule_versions").select("*").eq("id", id.data).maybeSingle();
  const src = data as Record<string, unknown> | null;
  if (!src) return NOT_FOUND as ActionResult<{ id: string }>;
  const version = await nextVersion(a.s.supabase, src.firm_id as string, src.plan_id as string, src.account_type as string);
  const { id: _id, created_at: _c, updated_at: _u, status: _s, version: _v, created_by: _b, ...rest } = src;
  void _id; void _c; void _u; void _s; void _v; void _b;
  const { data: created, error } = await a.s.supabase
    .from("rule_versions")
    .insert({ ...rest, version, status: "draft", verification: "unverified", last_verified_on: null, effective_date: new Date().toISOString().slice(0, 10), created_by: a.s.user.id })
    .select("id")
    .single();
  if (error || !created) return dbError(error, "We couldn’t create the new version.") as ActionResult<{ id: string }>;
  const newId = (created as { id: string }).id;
  await audit(a.s.supabase, a.s.user.id, "rules.new_version", newId, { from: id.data });
  revalidateWorkspace();
  return { ok: true, data: { id: newId } };
}

export async function createFirmAction(input: unknown): Promise<ActionResult> {
  const a = await adminSession();
  if (!a.ok) return a.error;
  const parsed = firmInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const slug = parsed.data.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "firm";
  const { error } = await a.s.supabase.from("prop_firms").insert({ name: parsed.data.name, slug, website_url: parsed.data.websiteUrl });
  if (error) return error.code === "23505" ? invalid("A firm with that name already exists.") : dbError(error, "We couldn’t add the firm.");
  await audit(a.s.supabase, a.s.user.id, "rules.firm_create");
  revalidateWorkspace();
  return { ok: true };
}
