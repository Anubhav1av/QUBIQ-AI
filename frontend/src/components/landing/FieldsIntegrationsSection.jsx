import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Code2, Cpu, Database, Layers, Mic, Shield, Terminal, Workflow } from "lucide-react";
import { TECHNICAL_FIELDS } from "../../utils/fields";

const PLATFORM_STACK = [
  { name: "Google Gemini", category: "Primary LLM", icon: Cpu },
  { name: "Groq Cloud", category: "Fallback LLM", icon: Workflow },
  { name: "Monaco Editor", category: "Coding IDE", icon: Code2 },
  { name: "Judge0 CE", category: "Code Sandbox", icon: Terminal },
  { name: "Web Speech API", category: "Transcription", icon: Mic },
  { name: "Python FastAPI", category: "Unified API", icon: Layers },
  { name: "MongoDB", category: "Persistence", icon: Database },
  { name: "JWT & bcrypt", category: "Auth Security", icon: Shield },
];

export function FieldsIntegrationsSection({ user }) {
  const [isVisible, setIsVisible] = useState(false);
  const [hoveredTrack, setHoveredTrack] = useState(null);
  const [mousePos, setMousePos] = useState(null);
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

  return (
    <section
      id="fields"
      ref={sectionRef}
      className="relative py-24 lg:py-32 overflow-hidden bg-background text-foreground"
    >
      <div className="max-w-[1400px] mx-auto px-6 lg:px-12">
        {/* Header inspired by InfrastructureSection */}
        <div className="mb-16">
          <span
            className={`inline-flex items-center gap-4 text-sm font-mono text-muted-foreground mb-6 transition-all duration-700 ${
              isVisible ? "opacity-100" : "opacity-0"
            }`}
          >
            <span className="w-12 h-px bg-foreground/20" />
            Supported Technical Fields
          </span>

          <div className="grid lg:grid-cols-[auto_1fr] gap-8 lg:gap-14 items-center">
            <div
              className={`w-36 lg:w-56 shrink-0 transition-all duration-1000 hidden sm:block ${
                isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
              }`}
            >
              <img
                src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/world-3i68QNWJwmO7W19ztZWbevAwJQHzYL.png"
                alt="Technical field taxonomy"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                className="w-full h-auto object-contain"
              />
            </div>

            <div>
              <h2
                className={`text-5xl md:text-7xl lg:text-[96px] font-display tracking-tight leading-[0.92] transition-all duration-1000 ${
                  isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                Core tracks.
                <br />
                <span className="text-muted-foreground">Extensible design.</span>
              </h2>
              <p
                className={`mt-6 text-lg text-muted-foreground leading-relaxed max-w-2xl transition-all duration-1000 delay-100 ${
                  isVisible ? "opacity-100" : "opacity-0"
                }`}
              >
                Practice across four complete software engineering tracks with Entry, Mid, and High
                difficulty calibration across Technical, Coding, Behavioral, Resume-Based, and
                Mixed formats.
              </p>
            </div>
          </div>
        </div>

        {/* 4 Technical Fields — Cursor-Halo Spotlight Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-16">
          {TECHNICAL_FIELDS.map((field, index) => (
            <div
              key={field.id}
              onMouseEnter={(e) => {
                setHoveredTrack(index);
                const rect = e.currentTarget.getBoundingClientRect();
                setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
              onMouseLeave={() => {
                setHoveredTrack(null);
                setMousePos(null);
              }}
              className={`group relative overflow-hidden p-7 lg:p-9 border transition-all duration-500 ${
                hoveredTrack === index
                  ? "border-foreground/50 bg-foreground/[0.04]"
                  : "border-border bg-card hover:border-foreground/30"
              } ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}
              style={{ transitionDelay: `${index * 60}ms` }}
            >
              {hoveredTrack === index && mousePos && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0"
                  style={{
                    background: `radial-gradient(240px circle at ${mousePos.x}px ${mousePos.y}px, rgba(236,168,214,0.12) 0%, transparent 70%)`,
                  }}
                />
              )}

              <div className="relative z-10 flex items-start justify-between gap-4 mb-4">
                <div>
                  <span className="font-mono text-xs text-[var(--accent-pink-text)]">
                    TRACK {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-display text-3xl mt-1">{field.name}</h3>
                </div>
                <Link
                  to={user ? `/interview/new?field=${encodeURIComponent(field.id)}` : "/register"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-mono text-muted-foreground hover:text-foreground hover:border-foreground/40 transition"
                >
                  Practice <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              <p className="relative z-10 text-sm text-muted-foreground mb-5">{field.shortDesc}</p>

              <div className="relative z-10 flex flex-wrap gap-1.5">
                {field.topics.map((topic) => (
                  <span
                    key={topic}
                    className="px-2.5 py-1 border border-border bg-background/60 text-xs font-mono text-foreground/80"
                  >
                    {topic}
                  </span>
                ))}
              </div>

              <div className="absolute bottom-0 left-0 right-0 h-px bg-border overflow-hidden">
                <div
                  className={`h-full bg-[var(--accent-pink)] transition-all duration-500 ${
                    hoveredTrack === index ? "w-full" : "w-0"
                  }`}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Full-Stack Platform Integrations Strip */}
        <div className="pt-10 border-t border-border">
          <div className="flex items-center justify-between flex-wrap gap-4 mb-6">
            <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
              Connected Three-Tier Stack &amp; Multi-Provider AI Architecture
            </span>
            <span className="text-xs font-mono text-[var(--accent-pink-text)]">
              React + Vite • FastAPI • MongoDB
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {PLATFORM_STACK.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.name}
                  className="p-4 border border-border bg-card hover:border-foreground/30 transition-colors"
                >
                  <Icon className="w-4 h-4 text-muted-foreground mb-3" />
                  <div className="text-xs font-medium truncate">{item.name}</div>
                  <div className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate">
                    {item.category}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
