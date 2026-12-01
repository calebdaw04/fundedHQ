"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChevronsLeft,
  CreditCard,
  Gauge,
  LayoutDashboard,
  LineChart,
  Menu,
  Receipt,
  Scale,
  Settings,
  Wallet,
  Layers,
  X,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  icon: typeof Gauge;
  /** Milestone in which the section is built; undefined = available now. */
  milestone?: number;
}

export const DEMO_NAV: NavItem[] = [
  { href: "/demo", label: "Overview", icon: LayoutDashboard },
  { href: "/demo/accounts", label: "My Accounts", icon: Layers },
  { href: "/demo/payouts", label: "Payout Center", icon: Wallet },
  { href: "/demo/risk", label: "Risk Monitor", icon: Gauge },
  { href: "/demo/consistency", label: "Consistency Tracker", icon: Scale },
  { href: "/demo/calendar", label: "Trading Calendar", icon: CalendarDays, milestone: 4 },
  { href: "/demo/expenses", label: "Expenses", icon: Receipt, milestone: 4 },
  { href: "/demo/analytics", label: "Analytics", icon: LineChart, milestone: 4 },
  { href: "/demo/rules", label: "Firm Rules", icon: BookOpen, milestone: 3 },
  { href: "/demo/notifications", label: "Notifications", icon: Bell, milestone: 5 },
  { href: "/demo/settings", label: "Settings", icon: Settings, milestone: 2 },
  { href: "/demo/billing", label: "Billing", icon: CreditCard, milestone: 5 },
];

function NavLinks({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-0.5">
      {DEMO_NAV.map(({ href, label, icon: Icon, milestone }) => {
        const active = href === "/demo" ? pathname === "/demo" : pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              title={collapsed ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                active ? "bg-card text-fg ring-1 ring-line" : "text-muted hover:bg-card/60 hover:text-fg",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className={cn("size-4 shrink-0", active && "text-accent")} aria-hidden />
              {!collapsed ? (
                <>
                  <span className="flex-1 truncate">{label}</span>
                  {milestone ? <span className="text-[10px] text-subtle">Soon</span> : null}
                </>
              ) : (
                <span className="sr-only">{label}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-bg-2 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[60px]" : "w-60",
        )}
      >
        <div className={cn("flex h-14 items-center border-b border-line px-3", collapsed ? "justify-center" : "justify-between")}>
          {collapsed ? <LogoMark /> : <Logo href="/demo" />}
        </div>
        <nav className="flex-1 overflow-y-auto p-2" aria-label="Workspace">
          <NavLinks collapsed={collapsed} />
        </nav>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex h-11 items-center gap-2 border-t border-line px-4 text-xs text-subtle hover:text-fg"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronsLeft className={cn("size-4 transition-transform", collapsed && "rotate-180")} />
          {!collapsed ? "Collapse" : null}
        </button>
      </aside>

      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-bg-2/95 px-4 backdrop-blur lg:hidden">
        <Logo href="/demo" />
        <button type="button" onClick={() => setMobileOpen(true)} className="rounded-md p-2 text-muted hover:text-fg" aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
      </div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-line bg-bg-2">
            <div className="flex h-14 items-center justify-between border-b border-line px-3">
              <Logo href="/demo" />
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded-md p-2 text-muted" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2" aria-label="Workspace">
              <NavLinks collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
