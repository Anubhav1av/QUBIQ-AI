import { useEffect, useRef, useState } from "react";

const PROCESS_STEPS = [
  {
    number: "01",
    title: "Configure",
    subtitle: "your interview",
    description:
      "Select your technical field, category, difficulty level, session length (3, 5, or 10 questions), and optional PDF/DOCX resume.",
  },
  {
    number: "02",
    title: "Verify",
    subtitle: "media devices",
    description:
      "Confirm live camera and microphone input levels or toggle explicitly labeled Text-Only Accessibility Mode before launching.",
  },
  {
    number: "03",
    title: "Perform",
    subtitle: "voice & code",
    description:
      "Answer verbally with editable live transcription or solve multi-language challenges inside Monaco with isolated Judge0 execution.",
  },
  {
    number: "04",
    title: "Analyze",
    subtitle: "& improve",
    description:
      "Receive weighted rubric scores, missing concept analysis, PDF reports, and targeted study recommendations in your dashboard.",
  },
];

export function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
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
      setActiveStep((prev) => (prev + 1) % PROCESS_STEPS.length);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="relative py-24 lg:py-32 bg-[oklch(0.09_0.01_260)] text-white overflow-hidden"
    >
      <div className="absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full bg-white/[0.02] blur-[100px] pointer-events-none" />

      <div className="relative z-10 max-w-[1400px] mx-auto px-6 lg:px-12">
        <div className="relative mb-12 lg:mb-0 grid lg:grid-cols-2 gap-6 lg:gap-12 items-end">
          <div className="overflow-hidden pb-4 lg:pb-24">
            <div
              className={`transition-all duration-1000 ${
                isVisible ? "translate-x-0 opacity-100" : "-translate-x-12 opacity-0"
              }`}
            >
              <span className="inline-flex items-center gap-3 text-sm font-mono text-white/45 mb-8">
                <span className="w-12 h-px bg-white/20" />
                Process
              </span>
            </div>

            <h2
              className={`text-5xl md:text-7xl lg:text-[108px] font-display tracking-tight leading-[0.88] transition-all duration-1000 delay-100 ${
                isVisible ? "translate-y-0 opacity-100" : "translate-y-16 opacity-0"
              }`}
            >
              <span className="block">Configure.</span>
              <span className="block text-white/35">Perform.</span>
              <span className="block text-white/15">Improve.</span>
            </h2>
          </div>

          <div
            className={`relative h-[240px] lg:h-[460px] overflow-hidden transition-all duration-1000 delay-200 ${
              isVisible ? "opacity-100" : "opacity-0"
            }`}
          >
            <img
              src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/tree-uAia6REvB137CQyHFCf0za3O6h2zKO.png"
              alt=""
              aria-hidden="true"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              className="absolute bottom-0 left-0 w-full h-full object-contain object-bottom"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[oklch(0.09_0.01_260)] via-transparent to-transparent pointer-events-none" />
          </div>
        </div>

        {/* Horizontal 4-Step Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PROCESS_STEPS.map((step, index) => (
            <button
              key={step.number}
              type="button"
              onClick={() => setActiveStep(index)}
              className={`relative text-left p-7 lg:p-9 border transition-all duration-500 ${
                activeStep === index
                  ? "bg-black border-white/60"
                  : "bg-black/90 border-white/20 hover:border-white/45"
              }`}
            >
              <div className="flex items-center gap-4 mb-6">
                <span
                  className={`text-3xl lg:text-4xl font-display transition-colors duration-300 ${
                    activeStep === index ? "text-[#eca8d6]" : "text-white/25"
                  }`}
                >
                  {step.number}
                </span>
                <div className="flex-1 h-px bg-white/10 overflow-hidden">
                  {activeStep === index && (
                    <div key={`prog-${activeStep}`} className="h-full bg-[#eca8d6]/60 animate-progress-line" />
                  )}
                </div>
              </div>

              <h3 className="text-3xl font-display mb-1">{step.title}</h3>
              <span className="text-lg text-white/45 font-display block mb-4">{step.subtitle}</span>

              <p
                className={`text-sm text-white/65 leading-relaxed transition-opacity duration-300 ${
                  activeStep === index ? "opacity-100" : "opacity-65"
                }`}
              >
                {step.description}
              </p>

              <div
                className={`absolute bottom-0 left-0 right-0 h-1 bg-[#eca8d6] transition-transform duration-500 origin-left ${
                  activeStep === index ? "scale-x-100" : "scale-x-0"
                }`}
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
