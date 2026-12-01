import { SiteHeader } from "@/components/marketing/site-header";
import { Hero } from "@/components/marketing/hero";
import {
  DemoCallout,
  FaqSection,
  FeatureSection,
  FinalCta,
  FirmsSection,
  HowItWorksSection,
  PricingSection,
  ProblemSection,
} from "@/components/marketing/sections";
import { SiteFooter } from "@/components/marketing/site-footer";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <ProblemSection />
        <FeatureSection />
        <FirmsSection />
        <HowItWorksSection />
        <DemoCallout />
        <PricingSection />
        <FaqSection />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
