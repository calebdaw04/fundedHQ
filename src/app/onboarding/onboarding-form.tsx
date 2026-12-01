"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { FormMessage } from "@/components/auth/fields";
import { FIRM_OPTIONS } from "@/lib/site";
import { ACCOUNT_COUNT_OPTIONS, GOAL_OPTIONS, PLATFORM_OPTIONS } from "@/lib/validation/onboarding";
import { completeOnboardingAction } from "./actions";

function Chip({ name, value, label, type = "checkbox", defaultChecked }: { name: string; value: string; label: string; type?: "checkbox" | "radio"; defaultChecked?: boolean }) {
  return (
    <label className="cursor-pointer">
      <input type={type} name={name} value={value} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="inline-flex rounded-md border border-line px-3 py-1.5 text-sm text-muted transition peer-checked:border-accent peer-checked:bg-accent/10 peer-checked:text-fg peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
        {label}
      </span>
    </label>
  );
}

function Question({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-lg border border-line bg-card p-5">
      <legend className="sr-only">{title}</legend>
      <div>
        <p className="font-medium">{title}</p>
        {hint ? <p className="text-xs text-subtle">{hint}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

export function OnboardingForm() {
  const [state, submit, pending] = React.useActionState(completeOnboardingAction, null);
  return (
    <form action={submit} className="mt-8 space-y-4">
      <Question title="Which prop firms do you trade with?" hint="Pick all that apply.">
        {FIRM_OPTIONS.map((f) => <Chip key={f} name="firms" value={f} label={f} />)}
        <Input name="otherFirm" placeholder="Another firm" maxLength={60} className="h-9 w-48" aria-label="Another firm" />
      </Question>
      <Question title="How many accounts do you run?">
        {ACCOUNT_COUNT_OPTIONS.map((c, i) => <Chip key={c} type="radio" name="accountCount" value={c} label={c} defaultChecked={i === 0} />)}
      </Question>
      <Question title="Which platforms do you use?" hint="Used to plan integrations. FundedHQ doesn’t connect to any platform yet.">
        {PLATFORM_OPTIONS.map((p) => <Chip key={p} name="platforms" value={p} label={p} />)}
      </Question>
      <Question title="What do you want FundedHQ to help with?">
        {GOAL_OPTIONS.map((g) => <Chip key={g.value} name="goals" value={g.value} label={g.label} />)}
      </Question>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-3 pt-2">
        <Button type="submit" name="next" value="add_account" disabled={pending}>{pending ? "Saving…" : "Continue and add my first account"}</Button>
        <Button type="submit" name="next" value="dashboard" variant="secondary" disabled={pending}>Go to the dashboard</Button>
      </div>
    </form>
  );
}
