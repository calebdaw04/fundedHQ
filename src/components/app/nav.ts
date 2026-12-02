/** Workspace navigation, shared by the sidebar (client) and server pages. */
import type { Feature } from "@/lib/billing/plans";
import {
  Bell,
  BookOpen,
  CalendarDays,
  CreditCard,
  Gauge,
  Layers,
  LayoutDashboard,
  LineChart,
  Receipt,
  Scale,
  Settings,
  Shield,
  Upload,
  Wallet,
} from "lucide-react";

export interface NavItem {
  /** Path under the workspace root: "" for the overview, "accounts", … */
  segment: string;
  label: string;
  icon: typeof Gauge;
  /** Milestone in which the section is built; undefined = available now. */
  milestone?: number;
  /** Plan feature the section needs, if any. */
  feature?: Feature;
  /** Only shown to admins. */
  adminOnly?: boolean;
}

export const WORKSPACE_NAV: NavItem[] = [
  { segment: "", label: "Overview", icon: LayoutDashboard },
  { segment: "accounts", label: "My Accounts", icon: Layers },
  { segment: "import", label: "Import CSV", icon: Upload, feature: "csv" },
  { segment: "payouts", label: "Payout Center", icon: Wallet, feature: "payouts" },
  { segment: "risk", label: "Risk Monitor", icon: Gauge },
  { segment: "consistency", label: "Consistency Tracker", icon: Scale, feature: "consistency" },
  { segment: "calendar", label: "Trading Calendar", icon: CalendarDays, feature: "calendar" },
  { segment: "expenses", label: "Expenses", icon: Receipt, feature: "expenses" },
  { segment: "analytics", label: "Analytics", icon: LineChart, feature: "analytics" },
  { segment: "rules", label: "Firm Rules", icon: BookOpen },
  { segment: "notifications", label: "Notifications", icon: Bell, feature: "notifications" },
  { segment: "settings", label: "Settings", icon: Settings },
  { segment: "billing", label: "Billing", icon: CreditCard },
  { segment: "admin", label: "Admin", icon: Shield, adminOnly: true },
];

export function navHref(basePath: string, segment: string): string {
  return segment ? `${basePath}/${segment}` : basePath;
}
