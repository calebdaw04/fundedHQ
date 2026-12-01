import type { Metadata } from "next";
import { CalendarView } from "@/components/workspace/calendar";

export const metadata: Metadata = { title: "Trading Calendar" };

export default function Page() {
  return <CalendarView />;
}
