import type { Metadata } from "next";
import { ComingSoonAuth } from "@/components/marketing/coming-soon-auth";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default function LoginPage() {
  return <ComingSoonAuth mode="login" />;
}
