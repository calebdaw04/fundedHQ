import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

/**
 * Placeholder for authentication, which arrives in Milestone 2 (Supabase Auth).
 * It says so plainly rather than pretending to sign people in.
 */
export function ComingSoonAuth({ mode }: { mode: "login" | "signup" }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-card p-6">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold">{mode === "login" ? "Log in" : "Create your account"}</h1>
        <p className="mt-2 text-sm text-muted">
          Accounts are not open yet. Sign-up, login, email verification and password reset are being built next (Milestone 2).
        </p>
        <p className="mt-2 text-sm text-muted">In the meantime, you can try everything with fictional accounts in the demo.</p>
        <Button asChild className="mt-6 w-full">
          <Link href="/demo">Explore the interactive demo</Link>
        </Button>
        <Button asChild variant="ghost" className="mt-2 w-full">
          <Link href="/">Back to home</Link>
        </Button>
      </div>
    </main>
  );
}
