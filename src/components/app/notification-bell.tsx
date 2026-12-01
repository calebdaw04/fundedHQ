"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { can } from "@/lib/billing/plans";

/** Bell with the unread count, linking to the Notifications page. */
export function NotificationBell() {
  const { notifications, basePath, entitlements } = useWorkspace();
  if (!can(entitlements, "notifications")) return null;
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <Link href={`${basePath}/notifications`} className="relative rounded-md p-1.5 hover:bg-card hover:text-fg" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
      <Bell className="size-4" aria-hidden />
      {unread ? <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-bg">{unread > 99 ? "99+" : unread}</span> : null}
    </Link>
  );
}
