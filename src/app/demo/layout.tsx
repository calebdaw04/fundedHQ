import type { Metadata } from "next";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Sidebar } from "@/components/app/sidebar";
import { DemoProvider } from "@/lib/demo/store";
import { DemoResetButton } from "./reset-button";
import { DEMO_RULES_NOTICE } from "@/lib/demo/data";

export const metadata: Metadata = {
  title: "Interactive demo",
  description: "Explore FundedHQ with fictional prop firm accounts. Nothing you do in the demo is saved.",
  alternates: { canonical: "/demo" },
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <Sidebar basePath="/demo" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warn/20 bg-warn/[0.06] px-4 py-2 text-xs text-warn sm:px-6">
            <span>
              Demo workspace · fictional accounts · nothing is saved. {DEMO_RULES_NOTICE}
            </span>
            <span className="flex items-center gap-3">
              <DemoResetButton icon={<RotateCcw className="size-3.5" />} />
              <Link href="/signup" className="font-medium underline-offset-2 hover:underline">
                Create an account
              </Link>
            </span>
          </div>
          <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    </DemoProvider>
  );
}
