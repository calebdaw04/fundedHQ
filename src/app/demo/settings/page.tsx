import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Settings · Demo" };

export default function Page() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <Settings className="mx-auto size-6 text-accent" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold">Settings</h1>
      <p className="mt-2 text-sm text-muted">Profile, data export and account deletion are available once you create an account.</p>
      <Button asChild className="mt-6"><Link href="/signup">Create an account</Link></Button>
    </div>
  );
}
