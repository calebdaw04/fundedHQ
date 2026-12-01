import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-6", className)} aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#11151D" stroke="#252B36" />
      <path d="M6 16.5 10 12l3 2.5 5-6" fill="none" stroke="#34D399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="8.5" r="1.6" fill="#34D399" />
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
