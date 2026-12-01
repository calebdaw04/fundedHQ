import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * FundedHQ mark: an "H" whose crossbar is a rising green trend line —
 * headquarters for every account, pointed upward.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-6", className)} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#11151D" stroke="#252B36" strokeWidth="1.25" />
      <rect x="8" y="7.5" width="3.6" height="17" rx="1.8" fill="#F8FAFC" />
      <rect x="20.4" y="7.5" width="3.6" height="17" rx="1.8" fill="#F8FAFC" />
      <path d="M11.6 18.6 20.4 13.4" stroke="#34D399" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)} aria-label="FundedHQ home">
      <LogoMark />
      <span>
        Funded<span className="text-accent">HQ</span>
      </span>
    </Link>
  );
}
