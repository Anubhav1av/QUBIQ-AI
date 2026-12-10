import { useEffect, useRef, useState } from "react";
import { Eye, FileCheck, Lock, Shield } from "lucide-react";

const SECURITY_FEATURES = [
  {
    icon: Shield,
    title: "Isolated Judge0 Sandboxing",
    description:
      "Untrusted candidate code executes inside Judge0 containers with strict CPU, memory, and network boundaries—never in FastAPI.",
    image: "/images/isolated.jpg",
  },
  {
    icon: Lock,
    title: "Server-Side Secrets & Auth",
    description:
      "Gemini, Groq, Judge0, and JWT secrets remain strictly inside the backend; candidate passwords are hashed with bcrypt.",
    image: "/images/encrypted.jpg",
  },
  {
    icon: Eye,
    title: "Auditable Answer & Code History",
    description:
      "Original voice transcripts, manual edits, Judge0 test-case counts, and rubric breakdowns are persisted per session in MongoDB.",
    image: "/images/audit.jpg",
  },
  {
    icon: FileCheck,
    title: "Privacy-First Media Boundaries",
    description:
      "Camera previews stay local in your browser with zero facial emotion scoring, PII resume redaction, and automatic track cleanup.",
    image: "/images/permissions.jpg",
  },
];

const SAFEGUARDS = ["JWT + BCrypt", "PII Resume Redaction", "Judge0 Isolated", "Zero Video Uploads"];

export function SecuritySection() {
  const [isVisible, setIsVisible] = useState(false);
  const [activeFeature, setActiveFeature] = useState(0);
  const sectionRef = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { threshold: 0.1 }
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setActiveFeature((prev) => (prev + 1) % SECURITY_FEATURES.length);
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  return (
    <section
      id="security"
      ref={sectionRef}
      className="relative py-24 lg:py-32 overflow-hidden bg-background text-foreground"
    >
      <div className="max-w-[1400px] mx-auto px-6 lg:px-12">
        <div className="mb-16">
          <span
            className={`inline-flex items-center gap-4 text-sm font-mono text-muted-foreground mb-6 transition-all duration-700 ${
              isVisible ? "opacity-100" : "opacity-0"
            }`}
          >
            <span className="w-12 h-px bg-foreground/20" />
            Security &amp; Privacy
          </span>

          <h2
            className={`text-5xl md:text-7xl lg:text-[104px] font-display tracking-tight leading-[0.92] mb-8 transition-all duration-1000 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
            }`}
          >
            Realistic practice,
            <br />
            <span className="text-muted-foreground">privacy respected.</span>
          </h2>

          <p className="text-lg sm:text-xl text-muted-foreground leading-relaxed max-w-2xl">
            Every interview runs with clear consent boundaries: hidden reference solutions stay
            protected on the server and media streams terminate automatically on completion.
          </p>
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Visual Showcase Card */}
          <div
            className={`lg:col-span-7 relative p-8 lg:p-12 border border-border bg-black text-white min-h-[380px] overflow-hidden transition-all duration-700 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
            }`}
          >
            <div className="absolute inset-0 pointer-events-none items-center justify-end hidden lg:flex">
              {SECURITY_FEATURES.map((feature, index) => (
                <img
                  key={feature.image}
                  src={feature.image}
                  alt={feature.title}
                  className="absolute h-4/5 w-3/4 object-contain object-right transition-opacity duration-500"
                  style={{ opacity: activeFeature === index ? 0.85 : 0 }}
                />
              ))}
              <div className="absolute inset-0 bg-gradient-to-r from-black via-black/45 to-transparent" />
            </div>

            <div className="relative z-10">
              <span className="font-mono text-xs text-white/55 uppercase tracking-wider">
                Protected Active Interviews
              </span>
              <div className="mt-8">
                <span className="text-6xl lg:text-8xl font-display text-[#eca8d6]">0</span>
                <span className="block text-white/70 mt-2 max-w-sm text-sm sm:text-base">
                  Hidden reference solutions, rubrics, or API keys exposed to the browser
                </span>
              </div>
            </div>

            <div className="relative lg:absolute lg:bottom-8 lg:left-8 lg:right-8 mt-10 lg:mt-0 flex flex-wrap gap-2 z-10">
              {SAFEGUARDS.map((item) => (
                <span
                  key={item}
                  className="px-3 py-1 border border-white/15 bg-black/70 text-xs font-mono text-white/75"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>

          {/* Right Feature Stack */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            {SECURITY_FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              const active = activeFeature === index;
              return (
                <button
                  key={feature.title}
                  type="button"
                  onClick={() => setActiveFeature(index)}
                  onMouseEnter={() => setActiveFeature(index)}
                  className={`text-left p-6 border transition-all duration-300 ${
                    active
                      ? "border-foreground/50 bg-foreground/[0.04]"
                      : "border-border bg-card hover:border-foreground/30"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`shrink-0 w-10 h-10 flex items-center justify-center border transition-colors ${
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-medium text-base mb-1">{feature.title}</h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
