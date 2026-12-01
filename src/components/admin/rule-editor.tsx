"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { parseMoneyToCents, type AccountType, type SplitSchedule } from "@/lib/engine";
import { TYPE_LABEL } from "@/lib/demo/model";
import { fieldsFromRules, rulesFromFields, EMPTY_PAYOUT_FIELDS, type PayoutFields } from "@/lib/workspace/payout-form";
import { templatePayout, type RuleTemplate } from "@/lib/rules/template";
import type { RuleVersionInput } from "@/lib/validation/rules";
import type { ActionResult } from "@/lib/validation/result";
import { archiveRuleVersionAction, createFirmAction, newVersionFromAction, publishRuleVersionAction, saveRuleVersionAction } from "@/app/app/rules-actions";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { PageHeader } from "@/components/app/page-header";
import { RuleTemplateDetails } from "@/components/workspace/rule-template-card";
import { localToday } from "@/lib/utils";

type Firm = { id: string; name: string };
type Tri = "" | "yes" | "no";
type Amount = { mode: "unknown" | "none" | "amount"; value: string };

interface Form {
  firmId: string;
  planName: string;
  accountSize: string;
  accountType: AccountType;
  effectiveDate: string;
  purchasedFrom: string;
  purchasedTo: string;
  method: "" | "static" | "eod_trailing" | "intraday_trailing";
  maxDrawdown: string;
  trailing: Amount;
  daily: Amount;
  hardBreach: Tri;
  basis: "" | "balance" | "equity";
  withdrawalReset: Tri;
  profitTarget: string;
  minDays: string;
  splitPct: string;
  payout: PayoutFields;
  news: string;
  positionLimit: string;
  sourceUrl: string;
  lastVerifiedOn: string;
  verification: RuleVersionInput["verification"];
}

const dollars = (c: number | null | undefined) => (c === null || c === undefined ? "" : c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const tri = (b: boolean | undefined): Tri => (b === undefined ? "" : b ? "yes" : "no");
const amount = (present: boolean, v: number | null | undefined): Amount => (!present ? { mode: "unknown", value: "" } : v === null ? { mode: "none", value: "" } : { mode: "amount", value: dollars(v) });

function emptyForm(firmId: string): Form {
  return {
    firmId, planName: "", accountSize: "", accountType: "evaluation", effectiveDate: localToday(), purchasedFrom: "", purchasedTo: "",
    method: "", maxDrawdown: "", trailing: { mode: "unknown", value: "" }, daily: { mode: "unknown", value: "" }, hardBreach: "", basis: "", withdrawalReset: "",
    profitTarget: "", minDays: "", splitPct: "", payout: { ...EMPTY_PAYOUT_FIELDS }, news: "", positionLimit: "", sourceUrl: "", lastVerifiedOn: "", verification: "unverified",
  };
}

function formFrom(t: RuleTemplate): Form {
  const d = t.drawdown;
  const p = templatePayout(t);
  return {
    firmId: t.firmId ?? "", planName: t.planName, accountSize: dollars(t.accountSize), accountType: t.accountType,
    effectiveDate: t.effectiveDate, purchasedFrom: t.purchasedFrom ?? "", purchasedTo: t.purchasedTo ?? "",
    method: d.method ?? "", maxDrawdown: dollars(d.maxDrawdown),
    trailing: amount("trailingStopsAt" in d, d.trailingStopsAt), daily: amount("dailyLossLimit" in d, d.dailyLossLimit),
    hardBreach: tri(d.dailyLossHardBreach), basis: d.basis ?? "", withdrawalReset: tri(d.withdrawalResetsHighWater),
    profitTarget: dollars(t.profitTarget), minDays: t.minTradingDaysToPass === null ? "" : String(t.minTradingDaysToPass),
    splitPct: p?.splitSchedule?.kind === "flat" ? String(p.splitSchedule.bps / 100) : p?.profitSplitBps != null ? String(p.profitSplitBps / 100) : "",
    payout: fieldsFromRules(p), news: t.newsTradingRestriction ?? "", positionLimit: t.positionLimit ?? "",
    sourceUrl: t.sourceUrl ?? "", lastVerifiedOn: t.lastVerifiedDate ?? "", verification: t.verificationStatus,
  };
}

/** Turn the form into the server's input shape, or an error message. */
function toInput(f: Form): RuleVersionInput | string {
  const money = (label: string, v: string, positive = false): number | null | string => {
    if (v.trim() === "") return null;
    const c = parseMoneyToCents(v);
    if (c === null || c < 0 || (positive && c === 0)) return `${label} must be a dollar amount${positive ? " above zero" : ""}.`;
    return c;
  };
  const amt = (label: string, a: Amount) => (a.mode === "unknown" ? null : a.mode === "none" ? ("none" as const) : money(label, a.value, true));
  const size = money("Account size", f.accountSize, true);
  const maxDd = money("Maximum drawdown", f.maxDrawdown, true);
  const trailing = amt("Trailing stop level", f.trailing);
  const daily = amt("Daily loss limit", f.daily);
  const target = money("Profit target", f.profitTarget);
  for (const v of [size, maxDd, trailing, daily, target]) if (typeof v === "string" && v !== "none") return v;
  if (f.trailing.mode === "amount" && trailing === null) return "Enter the trailing stop level, or choose another option.";
  if (f.daily.mode === "amount" && daily === null) return "Enter the daily loss limit, or choose another option.";
  const minDays = f.minDays.trim() === "" ? null : Number(f.minDays);
  if (minDays !== null && (!Number.isInteger(minDays) || minDays < 0)) return "Minimum trading days must be a whole number.";

  let payout: RuleVersionInput["payout"] = null;
  if (f.accountType !== "evaluation") {
    let split: SplitSchedule | null = null;
    if (f.splitPct.trim() !== "") {
      const bps = Math.round(Number(f.splitPct) * 100);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) return "Profit split must be between 0% and 100%.";
      split = { kind: "flat" as const, bps };
    }
    const built = rulesFromFields(f.payout, split);
    if (!built.ok) return built.error;
    payout = built.rules;
  }
  return {
    firmId: f.firmId,
    planName: f.planName.trim(),
    accountSize: size as number | null,
    accountType: f.accountType,
    effectiveDate: f.effectiveDate,
    purchasedFrom: f.purchasedFrom || null,
    purchasedTo: f.purchasedTo || null,
    drawdown: {
      method: f.method || null,
      maxDrawdown: maxDd as number | null,
      trailingStopsAt: trailing as number | "none" | null,
      dailyLossLimit: daily as number | "none" | null,
      basis: f.basis || null,
      withdrawalResetsHighWater: f.withdrawalReset === "" ? null : f.withdrawalReset === "yes",
      dailyLossHardBreach: f.hardBreach === "" ? null : f.hardBreach === "yes",
    },
    payout,
    profitTarget: f.accountType === "evaluation" ? (target as number | null) : null,
    minTradingDaysToPass: f.accountType === "evaluation" ? minDays : null,
    newsTradingRestriction: f.news.trim() || null,
    positionLimit: f.positionLimit.trim() || null,
    sourceUrl: f.sourceUrl.trim() || null,
    lastVerifiedOn: f.lastVerifiedOn || null,
    verification: f.verification,
  };
}

const STATUS_TONE = { draft: "neutral", published: "accent", archived: "warn" } as const;

export function RuleEditor({ templates, firms }: { templates: RuleTemplate[]; firms: Firm[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<{ id: string | null; form: Form } | null>(null);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [firmFilter, setFirmFilter] = React.useState("");

  async function run(p: Promise<ActionResult<unknown>>, success: string, after?: (r: ActionResult<unknown>) => void) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    setMessage(r.ok ? { ok: true, text: success } : { ok: false, text: r.error });
    if (r.ok) {
      after?.(r);
      router.refresh();
    }
  }

  const shown = templates.filter((t) => !firmFilter || t.firmId === firmFilter);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Rule editor"
        description="Enter rules only from each firm’s official pages. Leave anything you can’t confirm as “Not on record”. Publishing requires the source page and the date you checked it; published versions can’t be edited, only archived or replaced by a new version."
        actions={
          <>
            <Button asChild variant="secondary" size="sm" className="h-9"><Link href="/app/rules">View Firm Rules</Link></Button>
            <Button size="sm" className="h-9" onClick={() => { setMessage(null); setEditing({ id: null, form: emptyForm(firmFilter || firms[0]?.id || "") }); }} disabled={!firms.length}><Plus /> New rule version</Button>
          </>
        }
      />
      {message ? <p role={message.ok ? "status" : "alert"} className={message.ok ? "rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm" : "rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss"}>{message.text}</p> : null}

      {editing ? (
        <VersionForm
          key={editing.id ?? "new"}
          serverError={message && !message.ok ? message.text : null}
          firms={firms}
          initial={editing.form}
          isNew={editing.id === null}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(input, form) =>
            run(saveRuleVersionAction(editing.id, input), "Draft saved. Publish it when it’s been checked.", (r) => {
              // Keep what was typed: the form stays open on the saved draft.
              const id = (r as { data?: { id: string } }).data?.id ?? editing.id;
              setEditing(id ? { id, form } : null);
            })
          }
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>All versions</CardTitle>
          <Select aria-label="Filter by firm" value={firmFilter} onChange={(e) => setFirmFilter(e.target.value)} className="h-8 w-auto text-xs">
            <option value="">All firms</option>
            {firms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </CardHeader>
        {shown.length === 0 ? (
          <CardBody className="text-sm text-muted">No rule versions yet. Create one from a firm’s official rules page.</CardBody>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((t) => (
              <li key={t.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.firmName} · {t.planName}</span>
                  <Badge tone="neutral">{TYPE_LABEL[t.accountType]}</Badge>
                  <span className="text-xs text-subtle">v{t.version} · effective {t.effectiveDate}</span>
                  <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
                  <Badge tone={t.verificationStatus === "verified" ? "accent" : "warn"}>{t.verificationStatus.replace("_", " ")}</Badge>
                  <span className="ml-auto flex flex-wrap gap-1">
                    {t.status === "draft" ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => { setMessage(null); setEditing({ id: t.id, form: formFrom(t) }); }}>Edit</Button>
                        <Button size="sm" disabled={busy} onClick={() => void run(publishRuleVersionAction(t.id), `Published ${t.firmName} ${t.planName} v${t.version}.`)}>Publish</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(newVersionFromAction(t.id), "New draft version created from this one. Update it from the firm’s current rules.")}>New version from this</Button>
                    )}
                    {t.status !== "archived" ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(archiveRuleVersionAction(t.id), "Archived. Accounts already set up from it keep it.")}>Archive</Button> : null}
                  </span>
                </div>
                <details>
                  <summary className="cursor-pointer text-xs text-muted">Show rules{t.sourceUrl ? ` · source ${new URL(t.sourceUrl).hostname}` : " · no source"}{t.lastVerifiedDate ? ` · checked ${t.lastVerifiedDate}` : ""}</summary>
                  <div className="mt-2"><RuleTemplateDetails t={t} /></div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <AddFirm busy={busy} onAdd={(input) => run(createFirmAction(input), `Added ${input.name}.`)} />
    </div>
  );
}

function AmountField({ label, value, onChange, noneLabel }: { label: string; value: Amount; onChange: (a: Amount) => void; noneLabel: string }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <Select value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as Amount["mode"] })} className="w-40">
          <option value="unknown">Not on record</option>
          <option value="none">{noneLabel}</option>
          <option value="amount">Amount ($)</option>
        </Select>
        {value.mode === "amount" ? <Input inputMode="decimal" aria-label={`${label} amount`} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} /> : null}
      </div>
    </Field>
  );
}

function TriField({ label, value, onChange }: { label: string; value: Tri; onChange: (v: Tri) => void }) {
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(e.target.value as Tri)}>
        <option value="">Not on record</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </Select>
    </Field>
  );
}

function VersionForm({ firms, initial, isNew, busy, serverError, onCancel, onSave }: { firms: Firm[]; initial: Form; isNew: boolean; busy: boolean; serverError: string | null; onCancel: () => void; onSave: (input: RuleVersionInput, form: Form) => void }) {
  const [f, setF] = React.useState<Form>(initial);
  const [error, setError] = React.useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const setP = <K extends keyof PayoutFields>(k: K, v: PayoutFields[K]) => setF((x) => ({ ...x, payout: { ...x.payout, [k]: v } }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = toInput(f);
    if (typeof input === "string") return setError(input);
    if (!input.firmId) return setError("Choose a firm.");
    if (!input.planName) return setError("Enter the plan name.");
    if (input.verification === "verified" && (!input.sourceUrl || !input.lastVerifiedOn)) {
      return setError("To mark it verified, add the official source page and the date you checked it (Source section, just above).");
    }
    if (input.sourceUrl && !/^https:\/\/[^\s]+\.[^\s]+/.test(input.sourceUrl)) return setError("The source page must be an https:// link to the firm’s own site.");
    setError(null);
    onSave(input, f);
  }

  return (
    <Card>
      <CardHeader><CardTitle>{isNew ? "New rule version (draft)" : "Edit draft"}</CardTitle></CardHeader>
      <CardBody>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Firm">
              <Select value={f.firmId} onChange={(e) => set("firmId", e.target.value)}>
                {firms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
            <Field label="Plan name" hint="As the firm names it, e.g. 50K"><Input value={f.planName} maxLength={80} onChange={(e) => set("planName", e.target.value)} /></Field>
            <Field label="Account size ($)" hint="Blank if the plan covers several sizes"><Input inputMode="decimal" value={f.accountSize} onChange={(e) => set("accountSize", e.target.value)} /></Field>
            <Field label="Account type">
              <Select value={f.accountType} onChange={(e) => set("accountType", e.target.value as AccountType)}>
                {(Object.keys(TYPE_LABEL) as AccountType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field label="Effective date"><Input type="date" value={f.effectiveDate} onChange={(e) => set("effectiveDate", e.target.value)} /></Field>
            <Field label="For accounts bought from" hint="Optional"><Input type="date" value={f.purchasedFrom} onChange={(e) => set("purchasedFrom", e.target.value)} /></Field>
            <Field label="For accounts bought until" hint="Optional"><Input type="date" value={f.purchasedTo} onChange={(e) => set("purchasedTo", e.target.value)} /></Field>
          </div>

          <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="px-1 text-xs text-muted">Drawdown</legend>
            <Field label="Method">
              <Select value={f.method} onChange={(e) => set("method", e.target.value as Form["method"])}>
                <option value="">Not on record</option>
                <option value="eod_trailing">End-of-day trailing</option>
                <option value="intraday_trailing">Intraday trailing</option>
                <option value="static">Static</option>
              </Select>
            </Field>
            <Field label="Maximum drawdown ($)" hint="Blank = not on record"><Input inputMode="decimal" value={f.maxDrawdown} onChange={(e) => set("maxDrawdown", e.target.value)} /></Field>
            <AmountField label="Trailing stops at" value={f.trailing} onChange={(a) => set("trailing", a)} noneLabel="Never stops" />
            <AmountField label="Daily loss limit" value={f.daily} onChange={(a) => set("daily", a)} noneLabel="No daily limit" />
            <TriField label="Daily limit is a hard breach" value={f.hardBreach} onChange={(v) => set("hardBreach", v)} />
            <Field label="Measured on">
              <Select value={f.basis} onChange={(e) => set("basis", e.target.value as Form["basis"])}>
                <option value="">Not on record</option>
                <option value="balance">Balance</option>
                <option value="equity">Equity</option>
              </Select>
            </Field>
            <TriField label="Trails from the new balance after a payout" value={f.withdrawalReset} onChange={(v) => set("withdrawalReset", v)} />
          </fieldset>

          {f.accountType === "evaluation" ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Profit target ($)" hint="Blank = not on record"><Input inputMode="decimal" value={f.profitTarget} onChange={(e) => set("profitTarget", e.target.value)} /></Field>
              <Field label="Minimum trading days" hint="Blank = not on record"><Input inputMode="numeric" value={f.minDays} onChange={(e) => set("minDays", e.target.value)} /></Field>
            </div>
          ) : (
            <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
              <legend className="px-1 text-xs text-muted">Payouts · blank = not on record, 0 = no requirement</legend>
              <Field label="Profit split (trader keeps, %)"><Input inputMode="decimal" value={f.splitPct} onChange={(e) => set("splitPct", e.target.value)} /></Field>
              <Field label="Minimum payout ($)"><Input inputMode="decimal" value={f.payout.minPayout} onChange={(e) => setP("minPayout", e.target.value)} /></Field>
              <Field label="Maximum payout ($)">
                <Input inputMode="decimal" value={f.payout.maxPayout} disabled={f.payout.noMaxPayout} onChange={(e) => setP("maxPayout", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={f.payout.noMaxPayout} onChange={(e) => setP("noMaxPayout", e.target.checked)} /> No maximum</span>
              </Field>
              <Field label="Safety buffer ($)"><Input inputMode="decimal" value={f.payout.safetyBuffer} onChange={(e) => setP("safetyBuffer", e.target.value)} /></Field>
              <Field label="Trading days required"><Input inputMode="numeric" value={f.payout.requiredTradingDays} onChange={(e) => setP("requiredTradingDays", e.target.value)} /></Field>
              <Field label="Winning days required"><Input inputMode="numeric" value={f.payout.requiredWinningDays} onChange={(e) => setP("requiredWinningDays", e.target.value)} /></Field>
              <Field label="Winning day = at least ($)"><Input inputMode="decimal" value={f.payout.minWinningDayProfit} onChange={(e) => setP("minWinningDayProfit", e.target.value)} /></Field>
              <Field label="Consistency limit (%)">
                <Input inputMode="decimal" value={f.payout.consistencyPct} disabled={f.payout.noConsistency} onChange={(e) => setP("consistencyPct", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={f.payout.noConsistency} onChange={(e) => setP("noConsistency", e.target.checked)} /> No consistency rule</span>
              </Field>
              <Field label="Days between payouts"><Input inputMode="numeric" value={f.payout.payoutFrequencyDays} onChange={(e) => setP("payoutFrequencyDays", e.target.value)} /></Field>
              <Field label="Maximum number of payouts">
                <Input inputMode="numeric" value={f.payout.maxPayoutCount} disabled={f.payout.noMaxPayoutCount} onChange={(e) => setP("maxPayoutCount", e.target.value)} />
                <span className="flex items-center gap-1.5"><input type="checkbox" checked={f.payout.noMaxPayoutCount} onChange={(e) => setP("noMaxPayoutCount", e.target.checked)} /> No limit</span>
              </Field>
              <label className="flex items-center gap-2 text-sm text-muted sm:col-span-2">
                <input type="checkbox" checked={f.payout.countsResetAfterPayout} onChange={(e) => setP("countsResetAfterPayout", e.target.checked)} /> Day counts and consistency restart after each payout
              </label>
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="News trading restriction" hint="Optional, in the firm’s words"><Input value={f.news} maxLength={500} onChange={(e) => set("news", e.target.value)} /></Field>
            <Field label="Position limit" hint="Optional"><Input value={f.positionLimit} maxLength={200} onChange={(e) => set("positionLimit", e.target.value)} /></Field>
          </div>

          <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-3">
            <legend className="px-1 text-xs text-muted">Source (required to publish)</legend>
            <Field label="Official source page" hint="https:// link to the firm’s own rules"><Input type="url" value={f.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} placeholder="https://" /></Field>
            <Field label="Date you checked it"><Input type="date" value={f.lastVerifiedOn} max={localToday()} onChange={(e) => set("lastVerifiedOn", e.target.value)} /></Field>
            <Field label="Verification">
              <Select value={f.verification} onChange={(e) => set("verification", e.target.value as Form["verification"])}>
                <option value="unverified">Not yet verified</option>
                <option value="verified">Verified against the firm’s published rules</option>
                <option value="user_confirmed">Confirmed by a trader</option>
              </Select>
            </Field>
          </fieldset>

          {error ?? serverError ? <p role="alert" className="text-sm text-loss">{error ?? serverError}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onCancel}>Close</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save draft"}</Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function AddFirm({ busy, onAdd }: { busy: boolean; onAdd: (input: { name: string; websiteUrl: string | null }) => void }) {
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  return (
    <Card>
      <CardHeader><CardTitle>Add a firm</CardTitle></CardHeader>
      <CardBody>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onAdd({ name: name.trim(), websiteUrl: url.trim() || null });
            setName("");
            setUrl("");
          }}
        >
          <Field label="Firm name" className="min-w-56"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Website" hint="Optional, https://" className="min-w-64"><Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
          <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>Add firm</Button>
        </form>
      </CardBody>
    </Card>
  );
}
