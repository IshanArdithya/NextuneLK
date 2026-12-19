import SiteShell from "@/components/landing/site-shell";
import Hero from "@/components/landing/hero";
import Pricing from "@/components/landing/pricing";
import SetupSection from "@/components/landing/setup-section";

export default function Home() {
  return (
    <SiteShell>
      <Hero />
      <Pricing />
      <SetupSection />
    </SiteShell>
  );
}
