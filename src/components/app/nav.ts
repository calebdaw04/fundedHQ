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
}

export const WORKSPACE_NAV: NavItem[] = [
  { segment: "", label: "Overview", icon: LayoutDashboard },
  { segment: "accounts", label: "My Accounts", icon: Layers },
  { segment: "import", label: "Import CSV", icon: Upload },
  { segment: "payouts", label: "Payout Center", icon: Wallet },
  { segment: "risk", label: "Risk Monitor", icon: Gauge },
  { segment: "consistency", label: "Consistency Tracker", icon: Scale },
  { segment: "calendar", label: "Trading Calendar", icon: CalendarDays },
  { segment: "expenses", label: "Expenses", icon: Receipt },
  { segment: "analytics", label: "Analytics", icon: LineChart },
  { segment: "rules", label: "Firm Rules", icon: BookOpen, milestone: 3 },
  { segment: "notifications", label: "Notifications", icon: Bell, milestone: 5 },
  { segment: "settings", label: "Settings", icon: Settings },
  { segment: "billing", label: "Billing", icon: CreditCard, milestone: 5 },
];

export function navHref(basePath: string, segment: string): string {
  return segment ? `${basePath}/${segment}` : basePath;
}
