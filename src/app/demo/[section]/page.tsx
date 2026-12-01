import type { Metadata } from "next";
import { PlannedSection, plannedLabel, plannedSegments } from "@/components/workspace/planned-section";

export function generateStaticParams() {
  return plannedSegments().map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: plannedLabel(section) ?? "Not found" };
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <PlannedSection segment={section} basePath="/demo" />;
}
