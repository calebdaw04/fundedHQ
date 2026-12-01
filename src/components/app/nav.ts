/** Workspace navigation, shared by the sidebar (client) and server pages. */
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
  Wallet,
} from "lucide-react";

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
