"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requestPasswordReset, signIn, signUp, updatePassword } from "@/app/(auth)/actions";
import { AuthField, FormMessage } from "./fields";
import { OAuthButtons, type OAuthProvider } from "./oauth-buttons";

function Divider() {
  return (
    <div className="my-4 flex items-center gap-3 text-[11px] text-subtle">
      <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function LoginForm({ next, providers, linkError }: { next: string; providers: OAuthProvider[]; linkError: boolean }) {
  const [state, action, pending] = React.useActionState(signIn, null);
  return (
    <>
      <OAuthButtons providers={providers} next={next} divider={<Divider />} />
      {linkError ? <p role="alert" className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">That link is invalid or has expired. Sign in, or request a new link.</p> : null}
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <AuthField label="Email" name="email" type="email" autoComplete="email" state={state} />
        <AuthField label="Password" name="password" type="password" autoComplete="current-password" state={state} />
        <FormMessage state={state} />
        <Button type="submit" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
      <div className="mt-4 flex justify-between text-xs">
        <Link href="/forgot-password" className="text-muted hover:text-fg">Forgot password?</Link>
        <Link href={`/signup${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-muted hover:text-fg">Create an account</Link>
      </div>
    </>
  );
}

export function SignupForm({ providers }: { providers: OAuthProvider[] }) {
  const [state, action, pending] = React.useActionState(signUp, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <>
      <OAuthButtons providers={providers} next="/onboarding" divider={<Divider />} />
      <form action={action} className="space-y-4" noValidate>
        <AuthField label="Email" name="email" type="email" autoComplete="email" state={state} />
        <AuthField label="Password" name="password" type="password" autoComplete="new-password" state={state} hint="At least 8 characters, with a letter and a number." />
        <AuthField label="Confirm password" name="confirm" type="password" autoComplete="new-password" state={state} />
        <FormMessage state={state} />
        <Button type="submit" className="w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
        <p className="text-[11px] leading-relaxed text-subtle">
          By creating an account you agree to the <Link href="/terms" className="underline">terms</Link> and acknowledge the{" "}
          <Link href="/privacy" className="underline">privacy policy</Link> and <Link href="/disclaimer" className="underline">risk disclaimer</Link>.
        </p>
      </form>
      <p className="mt-4 text-xs text-muted">Already have an account? <Link href="/login" className="text-fg hover:underline">Sign in</Link></p>
    </>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = React.useActionState(requestPasswordReset, null);
  return (
    <>
      <form action={action} className="space-y-4" noValidate>
        <AuthField label="Email" name="email" type="email" autoComplete="email" state={state} />
        <FormMessage state={state} />
        <Button type="submit" className="w-full" disabled={pending || state?.ok}>{pending ? "Sending…" : "Send reset link"}</Button>
      </form>
      <p className="mt-4 text-xs text-muted"><Link href="/login" className="hover:text-fg">Back to sign in</Link></p>
    </>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = React.useActionState(updatePassword, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <AuthField label="New password" name="password" type="password" autoComplete="new-password" state={state} hint="At least 8 characters, with a letter and a number." />
      <AuthField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" state={state} />
      <FormMessage state={state} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Saving…" : "Save new password"}</Button>
    </form>
  );
}
