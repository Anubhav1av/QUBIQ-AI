import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";

function AnimatedNumber({ end, suffix = "", decimals = 0 }) {
  const [val, setVal] = useState(0);
  const ref = useRef(null);
  const [hasAnimated, setHasAnimated] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasAnimated) {
          setHasAnimated(true);
          const duration = 1400;
          const startTime = performance.now();
          const animate = (now) => {
            const progress = Math.min((now - startTime) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 4);
            setVal(eased * end);
            if (progress < 1) requestAnimationFrame(animate);
          };
          requestAnimationFrame(animate);
        }
      },
      { threshold: 0.4 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [end, hasAnimated]);

  const formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();

  return (
    <span ref={ref} className="inline-flex items-baseline tabular-nums">
      <span>{formatted}</span>
      <span className="text-muted-foreground text-xl ml-1 font-mono">{suffix}</span>
    </span>
  );
}

function GridBackground() {
  const canvasRef = useRef(null);
  const timeRef = useRef(0);
  const frameRef = useRef(0);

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

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      ctx.clearRect(0, 0, width, height);
      const gridSize = 60;
      const time = timeRef.current;

      for (let x = 0; x < width; x += gridSize) {
        for (let y = 0; y < height; y += gridSize) {
          const wave = Math.sin(x * 0.01 + y * 0.01 + time) * 0.5 + 0.5;
          ctx.beginPath();
          ctx.arc(x, y, 1 + wave * 1.5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(236, 168, 214, 0.06)";
          ctx.fill();
        }
      }

      timeRef.current += 0.02;
      frameRef.current = requestAnimationFrame(render);
    };
    render();

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(frameRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none"
      style={{ width: "100%", height: "100%" }}
    />
  );
}

function DotGraph({ accent = "pink", height = 28, freq1 = 0.35, freq2 = 0.12, speed = 0.024 }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const timeRef = useRef(Math.random() * 50);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.offsetWidth || 300;
    const H = height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const render = () => {
      ctx.clearRect(0, 0, W, H);
      const t = timeRef.current;
      const cols = Math.floor(W / 8);

      for (let i = 0; i < cols; i += 1) {
        const raw = 0.35 + 0.45 * Math.sin(i * freq1 + t) * Math.cos(i * freq2 + t * 0.7);
        const v = Math.max(0, Math.min(1, raw));
        const dotY = H - 4 - v * (H - 8);
        const x = i * 8 + 4;
        const alpha = 0.2 + v * 0.6;
        const r = 1.4 + v * 1.1;

        ctx.beginPath();
        ctx.arc(x, dotY, r, 0, Math.PI * 2);
        ctx.fillStyle =
          accent === "pink"
            ? `rgba(236, 168, 214, ${alpha})`
            : accent === "cyan"
              ? `rgba(103, 232, 249, ${alpha})`
              : `rgba(167, 139, 250, ${alpha})`;
        ctx.fill();
      }

      timeRef.current += speed;
      frameRef.current = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(frameRef.current);
  }, [accent, height, freq1, freq2, speed]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: "100%", height: `${height}px`, display: "block" }}
    />
  );
}

export function DemoReportSection() {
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

  return (
    <section
      id="demo-report"
      ref={sectionRef}
      className="relative py-24 lg:py-32 overflow-hidden bg-background text-foreground border-y border-border"
    >
      <GridBackground />

      <div className="relative z-10 max-w-[1400px] mx-auto px-6 lg:px-12">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-6 mb-14">
          <div>
            <div className="flex items-center gap-3 mb-5">
              <span className="inline-flex items-center gap-2 px-3 py-1 bg-[#eca8d6]/15 text-[var(--accent-pink-text)] border border-[#eca8d6]/30 text-xs font-mono">
                <span className="w-2 h-2 rounded-full bg-[#eca8d6] animate-pulse" />
                SAMPLE DEMONSTRATION REPORT (ILLUSTRATIVE PREVIEW)
              </span>
            </div>

            <h2
              className={`text-5xl md:text-7xl lg:text-[96px] font-display tracking-tight leading-[0.94] transition-all duration-1000 ${
                isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
              }`}
            >
              Rubric-backed
              <br />
              <span className="text-muted-foreground">evaluation reports.</span>
            </h2>
          </div>

          <div className="text-left lg:text-right border border-border bg-card p-6 min-w-[260px]">
            <div className="text-xs font-mono text-muted-foreground uppercase tracking-wider">
              Java Developer • Mid Level • Mixed Interview
            </div>
            <div className="mt-2 text-4xl lg:text-5xl font-display text-[var(--accent-pink-text)]">
              <AnimatedNumber end={81.5} suffix="/ 100" decimals={1} />
            </div>
            <div className="text-xs font-mono text-emerald-500 dark:text-emerald-300 mt-1">
              GRADE: VERY GOOD (EXAMPLE PREVIEW)
            </div>
          </div>
        </div>

        {/* 3 Metric Cards with Template DotGraph */}
        <div className="grid lg:grid-cols-3 gap-6 mb-6">
          {[
            {
              label: "Technical Accuracy",
              value: 84,
              sub: "Strong OOP & Collections",
              accent: "pink",
              freq1: 0.35,
            },
            {
              label: "Coding Proficiency",
              value: 78,
              sub: "4/5 Hidden Test Cases Passed",
              accent: "cyan",
              freq1: 0.45,
            },
            {
              label: "Communication Clarity",
              value: 82,
              sub: "132 WPM • Low Filler Rate",
              accent: "violet",
              freq1: 0.25,
            },
          ].map((metric, idx) => (
            <div
              key={metric.label}
              className={`bg-card border border-border p-8 flex flex-col justify-between gap-5 transition-all duration-700 ${
                isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
              }`}
              style={{ transitionDelay: `${idx * 100}ms` }}
            >
              <div>
                <div className="text-xs font-mono text-muted-foreground uppercase mb-2">
                  {metric.sub}
                </div>
                <div className="text-lg font-medium mb-4">{metric.label}</div>
                <DotGraph accent={metric.accent} height={28} freq1={metric.freq1} />
              </div>
              <div className="text-4xl lg:text-5xl font-display">
                <AnimatedNumber end={metric.value} suffix="%" />
              </div>
            </div>
          ))}
        </div>

        {/* Sample Actionable Feedback Panel */}
        <div className="border border-border bg-card p-6 lg:p-8">
          <div className="text-xs font-mono uppercase tracking-widest text-[var(--accent-pink-text)] mb-3">
            Sample Actionable Feedback
          </div>
          <p className="text-base sm:text-lg text-foreground/85 leading-relaxed">
            &ldquo;Your explanation of Java ArrayList and HashMap usage was clear. However, your
            explanation of HashMap&apos;s internal collision resolution was incomplete. Revise bucket
            hashing, load factor resizing, and balanced tree bins introduced in Java 8.&rdquo;
          </p>
          <div className="mt-5 pt-4 border-t border-border flex flex-wrap gap-6 text-xs font-mono text-muted-foreground">
            <span className="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" /> Weak Topic Flagged: HashMap Internals
            </span>
            <span className="inline-flex items-center gap-2 text-foreground/80">
              <CheckCircle2 className="w-4 h-4" /> Suggested Next Difficulty: Mid Level
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
