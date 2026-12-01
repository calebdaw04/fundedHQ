import type { Metadata } from "next";
import { ComingSoonAuth } from "@/components/marketing/coming-soon-auth";

export const metadata: Metadata = { title: "Get started", robots: { index: false } };

export default function SignupPage() {
  return <ComingSoonAuth mode="signup" />;
}
