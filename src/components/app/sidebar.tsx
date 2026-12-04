"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, LifeBuoy, Menu, X } from "lucide-react";
import { navHref, WORKSPACE_NAV } from "./nav";
import { useWorkspace } from "@/lib/workspace/context";
import { can, planFor, PLAN_NAME } from "@/lib/billing/plans";
import { Logo, LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { site } from "@/lib/site";

function NavLinks({ basePath, collapsed, onNavigate }: { basePath: string; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { entitlements, notifications, canEditRules } = useWorkspace();
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <ul className="space-y-0.5">
      {WORKSPACE_NAV.filter((n) => !n.adminOnly || canEditRules).map(({ segment, label, icon: Icon, milestone, feature }) => {
        const locked = feature ? !can(entitlements, feature) : false;
        const href = navHref(basePath, segment);
        const active = segment === "" ? pathname === basePath : pathname.startsWith(href);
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
                  {segment === "notifications" && unread && !locked ? <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-bg">{unread}</span> : null}
                  {locked && feature ? <span className="rounded border border-accent/30 px-1 text-[10px] text-accent">{PLAN_NAME[planFor(feature)]}</span> : null}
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

function SupportLink({ collapsed }: { collapsed: boolean }) {
  return (
    <a
      href={`mailto:${site.supportEmail}`}
      title={collapsed ? `Contact support: ${site.supportEmail}` : undefined}
      className={cn(
        "flex items-center gap-2.5 border-t border-line px-4 py-3 text-xs text-muted hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      <LifeBuoy className="size-4 shrink-0" aria-hidden />
      {collapsed ? (
        <span className="sr-only">Contact support: {site.supportEmail}</span>
      ) : (
        <span className="min-w-0">
          <span className="block text-fg">Contact support</span>
          <span className="block truncate text-subtle">{site.supportEmail}</span>
        </span>
      )}
    </a>
  );
}

export function Sidebar({ basePath }: { basePath: string }) {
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
          {collapsed ? <LogoMark /> : <Logo href={basePath} />}
        </div>
        <nav className="flex-1 overflow-y-auto p-2" aria-label="Workspace">
          <NavLinks basePath={basePath} collapsed={collapsed} />
        </nav>
        <SupportLink collapsed={collapsed} />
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
        <Logo href={basePath} />
        <button type="button" onClick={() => setMobileOpen(true)} className="rounded-md p-2 text-muted hover:text-fg" aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
      </div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-line bg-bg-2">
            <div className="flex h-14 items-center justify-between border-b border-line px-3">
              <Logo href={basePath} />
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded-md p-2 text-muted" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2" aria-label="Workspace">
              <NavLinks basePath={basePath} collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </nav>
            <SupportLink collapsed={false} />
          </div>
        </div>
      ) : null}
    </>
  );
}
