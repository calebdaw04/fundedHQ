import type { Metadata } from "next";
import { NotificationsView } from "@/components/workspace/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return <NotificationsView />;
}
