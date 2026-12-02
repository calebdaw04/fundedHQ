"use client";

import * as React from "react";
import type { ConsistencyRuleSet } from "@/lib/engine";
import { consistencyChoices, consistencyForFirm, guessConsistencyPlan, type ConsistencyStage } from "@/lib/firm-consistency";
import { Field, Input, Select } from "@/components/ui/primitives";

export type ConsistencyValue = ConsistencyRuleSet | "none" | null;

const CUSTOM = "custom";
const UNKNOWN = "unknown";
const NONE = "none";

const STAGE_WORD: Record<ConsistencyStage, string> = { evaluation: "evaluations", funded: "funded accounts" };

/**
 * Consistency rule for an account, filled in from the firm's published rule as soon
 * as the firm and plan are known. Shows a plain sentence when the firm has none, a
 * dropdown when the firm sells options (e.g. Lucid Flex 40% or 50% with the add-on),
 * and lets the trader enter another % or leave it unknown.
 */
export function ConsistencyPicker({
  firm,
  planName,
  stage,
  initial,
  onChange,
}: {
  firm: string;
  planName: string;
  stage: ConsistencyStage;
  /** The account's saved value when editing; undefined for a new account. */
  initial: ConsistencyValue | undefined;
  onChange: (value: ConsistencyValue) => void;
}) {
  const firmRules = consistencyForFirm(firm);
  const [planChoice, setPlanChoice] = React.useState("");
  const firmPlan = firmRules ? (firmRules.plans.find((p) => p.plan === planChoice) ?? guessConsistencyPlan(firmRules, planName)) : null;
  const choices = firmPlan ? consistencyChoices(firmPlan, stage) : null;
  const defaultId = (choices?.find((c) => c.isDefault) ?? choices?.[0])?.id ?? UNKNOWN;

  const initialChoice = (): { id: string; pct: string } => {
    if (initial === "none") return { id: NONE, pct: "" };
    if (initial && typeof initial === "object") {
      const match = choices?.find((c) => c.value !== "none" && c.value.maxLargestDayBps === initial.maxLargestDayBps);
      return match ? { id: match.id, pct: "" } : { id: CUSTOM, pct: String(initial.maxLargestDayBps / 100) };
    }
    if (initial === null) return { id: UNKNOWN, pct: "" };
    return { id: defaultId, pct: "" };
  };
  const [state, setState] = React.useState(initialChoice);

  // When the firm, plan or stage changes, start again from the firm's published rule.
  const slot = `${firm}|${firmPlan?.plan ?? ""}|${stage}`;
  const [lastSlot, setLastSlot] = React.useState(slot);
  if (slot !== lastSlot) {
    setLastSlot(slot);
    setState({ id: defaultId, pct: "" });
  }

  const pctBps = Math.round(Number(state.pct) * 100);
  const pctValid = state.pct.trim() !== "" && Number.isFinite(Number(state.pct)) && pctBps >= 1 && pctBps <= 10_000;
  const value: ConsistencyValue = (() => {
    if (state.id === NONE) return "none";
    if (state.id === UNKNOWN) return null;
    if (state.id === CUSTOM) return pctValid ? { maxLargestDayBps: pctBps, period: stage === "evaluation" ? "all_time" : "since_last_payout", qualifyingDayMinimum: 0 } : null;
    const c = choices?.find((x) => x.id === state.id);
    return c ? c.value : null;
  })();
  const key = JSON.stringify(value);
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  });
  React.useEffect(() => {
    onChangeRef.current(JSON.parse(key) as ConsistencyValue);
  }, [key]);

  const published = choices?.length ? choices : null;
  const publishedNone = published?.length === 1 && published[0]!.value === "none";
  const summary = !firmRules
    ? null
    : !firmPlan
      ? `${firmRules.firm}’s consistency rule depends on the plan. Choose it below.`
      : !published
        ? `${firmRules.firm} doesn’t publish a consistency rule for ${firmPlan.plan} ${STAGE_WORD[stage]}.`
        : publishedNone
          ? `${firmRules.firm} ${firmPlan.plan} ${STAGE_WORD[stage]} have no consistency rule.`
          : `${firmRules.firm} ${firmPlan.plan} ${STAGE_WORD[stage]}: ${published.map((c) => c.label).join(", or ")}.`;

  return (
    <fieldset className="space-y-3 rounded-md border border-line p-3" aria-label="Consistency rule">
      <legend className="px-1 text-xs text-muted">Consistency rule</legend>
      {summary ? (
        <p className={publishedNone ? "rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-fg" : "text-sm text-muted"}>
          {summary}
          {firmPlan ? (
            <span className="block text-[11px] text-subtle">
              Source: <a href={firmPlan.source.url} target="_blank" rel="noopener noreferrer" className="underline">{firmPlan.source.label}</a>, checked {firmRules!.checkedOn}
            </span>
          ) : null}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {firmRules && firmRules.plans.length > 1 ? (
          <Field label={`${firmRules.firm} plan`}>
            <Select value={firmPlan?.plan ?? ""} onChange={(e) => setPlanChoice(e.target.value)}>
              {firmPlan ? null : <option value="">Choose your plan…</option>}
              {firmRules.plans.map((p) => <option key={p.plan} value={p.plan}>{p.plan}</option>)}
            </Select>
          </Field>
        ) : null}
        <Field label="Consistency limit" hint="Largest day ÷ total profit">
          <Select value={state.id} onChange={(e) => setState({ id: e.target.value, pct: state.pct })}>
            {published?.filter((c) => c.value !== "none").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            <option value={NONE}>No consistency rule</option>
            <option value={CUSTOM}>Another %…</option>
            <option value={UNKNOWN}>Not sure (leave unknown)</option>
          </Select>
        </Field>
        {state.id === CUSTOM ? (
          <Field label="Limit (%)">
            <Input inputMode="decimal" placeholder="e.g. 40" value={state.pct} onChange={(e) => setState({ id: CUSTOM, pct: e.target.value })} />
            {state.pct.trim() && !pctValid ? <span className="text-xs text-loss">Enter a % between 0.01 and 100.</span> : null}
          </Field>
        ) : null}
      </div>
    </fieldset>
  );
}
