import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { LandingNavigation } from "../components/landing/LandingNavigation";
import { HeroSection } from "../components/landing/HeroSection";
import { FeaturesSection } from "../components/landing/FeaturesSection";
import { HowItWorksSection } from "../components/landing/HowItWorksSection";
import { FieldsIntegrationsSection } from "../components/landing/FieldsIntegrationsSection";
import { DemoReportSection } from "../components/landing/DemoReportSection";
import { SecuritySection } from "../components/landing/SecuritySection";
import { FaqCtaFooterSection } from "../components/landing/FaqCtaFooterSection";

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-background text-foreground">
      <LandingNavigation theme={theme} toggleTheme={toggleTheme} user={user} />
      <HeroSection user={user} />
      <FeaturesSection />
      <HowItWorksSection />
      <FieldsIntegrationsSection user={user} />
      <DemoReportSection />
      <SecuritySection />
      <FaqCtaFooterSection user={user} />
    </main>
  );
}
