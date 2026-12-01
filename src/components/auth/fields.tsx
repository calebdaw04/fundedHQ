"use client";

import { Input } from "@/components/ui/primitives";
import type { ActionResult } from "@/lib/validation/result";

export function AuthField({
  label,
  name,
  type = "text",
  autoComplete,
  state,
  hint,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  state: ActionResult | null;
  hint?: string;
  defaultValue?: string;
}) {
  const error = state && !state.ok ? state.fieldErrors?.[name] : undefined;
  const id = `f-${name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs text-muted">{label}</label>
      <Input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={error ? "border-loss/60" : undefined}
        required
      />
      {error ? <span id={`${id}-err`} className="text-xs text-loss">{error}</span> : hint ? <span id={`${id}-hint`} className="text-[11px] text-subtle">{hint}</span> : null}
    </div>
  );
}

export function FormMessage({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  if (state.ok) return state.message ? <p role="status" className="rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">{state.message}</p> : null;
  return <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>;
}

export function NotConfigured() {
  return (
    <p className="mb-4 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
      Supabase isn’t connected yet, so sign-in won’t work. Add the Supabase keys to <code>.env.local</code> (see the README).
    </p>
  );
}
