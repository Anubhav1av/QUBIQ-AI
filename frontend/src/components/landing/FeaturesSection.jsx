import { useEffect, useRef, useState } from "react";
import { BarChart3, Code2, FileText, Mic, ShieldCheck, Sparkles } from "lucide-react";

const PLATFORM_FEATURES = [
  {
    number: "01",
    icon: Sparkles,
    title: "Dynamic Unique Questions",
    description:
      "Every interview queries stored question history and runs text fingerprinting plus semantic similarity filtering so questions never repeat.",
    stat: { value: "0", label: "duplicate prompts allowed" },
  },
  {
    number: "02",
    icon: Mic,
    title: "Editable Live Transcription",
    description:
      "Interim browser speech renders separately from your confirmed answer box, ensuring manual technical edits are never overwritten.",
    stat: { value: "Real-Time", label: "voice + text hybrid" },
  },
  {
    number: "03",
    icon: Code2,
    title: "Integrated Monaco IDE",
    description:
      "Write Python, Java, C, C++, or JavaScript inside a LeetCode-style starter harness executed against sample and hidden test cases in Judge0.",
    stat: { value: "5 Langs", label: "sandboxed execution" },
  },
  {
    number: "04",
    icon: FileText,
    title: "Resume Personalization",
    description:
      "Upload PDF or DOCX resumes to extract projects, skills, and experience (with PII redaction) for targeted project deep-dives.",
    stat: { value: "PDF/DOCX", label: "skill extraction" },
  },
  {
    number: "05",
    icon: BarChart3,
    title: "Weighted Rubric Evaluation",
    description:
      "Deterministic backend scoring blends AI parameter grades with actual Judge0 test-case pass rates and study roadmaps.",
    stat: { value: "0–100", label: "transparent scoring" },
  },
  {
    number: "06",
    icon: ShieldCheck,
    title: "Privacy-First Media Controls",
    description:
      "Mandatory camera and mic verification or Text-Only accessibility mode, zero emotion scoring, and automatic media shutdown.",
    stat: { value: "Auto-Stop", label: "media track cleanup" },
  },
];

function ParticleVisualization() {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const mouseRef = useRef({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current = {
        x: (e.clientX - rect.left) / Math.max(rect.width, 1),
        y: (e.clientY - rect.top) / Math.max(rect.height, 1),
      };
    };
    canvas.addEventListener("mousemove", handleMouseMove);

    const COUNT = 64;
    const particles = Array.from({ length: COUNT }, (_, i) => {
      const seed = i * 1.618;
      return {
        bx: (seed * 127.1) % 1,
        by: (seed * 311.7) % 1,
        phase: seed * Math.PI * 2,
        speed: 0.4 + (seed % 0.4),
        radius: 1.2 + (seed % 2.0),
      };
    });

    let time = 0;
    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      particles.forEach((p) => {
        const flowX = Math.sin(time * p.speed * 0.4 + p.phase) * 32;
        const flowY = Math.cos(time * p.speed * 0.3 + p.phase * 0.7) * 20;
        const bx = p.bx * w;
        const by = p.by * h;
        const dx = p.bx - mx;
        const dy = p.by - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const influence = Math.max(0, 1 - dist * 2.6);
        const x = bx + flowX + influence * Math.cos(time + p.phase) * 30;
        const y = by + flowY + influence * Math.sin(time + p.phase) * 30;
        const pulse = Math.sin(time * p.speed + p.phase) * 0.5 + 0.5;
        const alpha = 0.08 + pulse * 0.2 + influence * 0.35;

        ctx.beginPath();
        ctx.arc(x, y, p.radius + pulse * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(236, 168, 214, ${alpha})`;
        ctx.fill();
      });

      time += 0.016;
      frameRef.current = requestAnimationFrame(render);
    };
    render();

    return () => {
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(frameRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-auto"
      style={{ width: "100%", height: "100%" }}
    />
  );
}

export function FeaturesSection() {
  const [isVisible, setIsVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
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

  const featured = PLATFORM_FEATURES[activeIndex];

  return (
    <section
      id="features"
      ref={sectionRef}
      className="relative py-24 lg:py-32 overflow-hidden bg-background text-foreground"
    >
      <div className="max-w-[1400px] mx-auto px-6 lg:px-12">
        {/* Editorial Diagonal Header */}
        <div className="relative mb-16 lg:mb-24">
          <div className="grid lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-3 text-sm font-mono text-muted-foreground mb-6">
                <span className="w-12 h-px bg-foreground/30" />
                Capabilities
              </span>
              <h2
                className={`text-5xl md:text-7xl lg:text-[104px] font-display tracking-tight leading-[0.92] transition-all duration-1000 ${
                  isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                Built for realistic
                <br />
                <span className="text-muted-foreground">technical prep.</span>
              </h2>
            </div>
            <div className="lg:col-span-5 lg:pb-3">
              <p
                className={`text-lg sm:text-xl text-muted-foreground leading-relaxed transition-all duration-1000 delay-200 ${
                  isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
                }`}
              >
                Every tier mirrors a real engineering interview—from dynamic prompt generation and
                speech editing to sandboxed Judge0 execution and rubric-backed feedback.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Feature Showcase Card (Template Bento Style) */}
        <div
          className={`relative bg-black text-white border border-border min-h-[420px] overflow-hidden group transition-all duration-700 flex flex-col lg:flex-row mb-6 ${
            isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
          }`}
        >
          <div className="relative flex-1 p-8 lg:p-12 bg-black">
            <ParticleVisualization />
            <div className="relative z-10">
              <span className="font-mono text-sm text-white/55">{featured.number}</span>
              <h3 className="text-3xl lg:text-5xl font-display mt-4 mb-5 transition-transform duration-500 group-hover:translate-x-1">
                {featured.title}
              </h3>
              <p className="text-base sm:text-lg text-white/70 leading-relaxed max-w-xl mb-10">
                {featured.description}
              </p>
              <div>
                <span className="text-4xl lg:text-6xl font-display text-[#eca8d6]">
                  {featured.stat.value}
                </span>
                <span className="block text-xs text-white/55 font-mono uppercase tracking-wider mt-2">
                  {featured.stat.label}
                </span>
              </div>
            </div>
          </div>

          <div className="hidden lg:block relative w-[40%] shrink-0 overflow-hidden bg-black">
            <img
              src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Upscaled%20Image%20%2812%29-ng3RrNnsPMJ5CrtOjcPTmhHg01W11q.png"
              alt=""
              aria-hidden="true"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
              style={{ transform: "scaleX(-1)" }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black via-black/30 to-transparent" />
          </div>
        </div>

        {/* 6 Capability Selector Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {PLATFORM_FEATURES.map((feat, idx) => {
            const Icon = feat.icon;
            const active = activeIndex === idx;
            return (
              <button
                key={feat.number}
                type="button"
                onClick={() => setActiveIndex(idx)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`text-left p-6 border transition-all duration-300 relative group ${
                  active
                    ? "border-foreground/50 bg-foreground/[0.04]"
                    : "border-border bg-card hover:border-foreground/30"
                }`}
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-xs text-muted-foreground">{feat.number}</span>
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      active ? "text-[var(--accent-pink-text)]" : "text-muted-foreground"
                    }`}
                  />
                </div>
                <h4 className="font-display text-2xl mb-2">{feat.title}</h4>
                <p className="text-sm text-muted-foreground leading-relaxed">{feat.description}</p>
                <div
                  className={`absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-pink)] transition-transform duration-300 origin-left ${
                    active ? "scale-x-100" : "scale-x-0"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
