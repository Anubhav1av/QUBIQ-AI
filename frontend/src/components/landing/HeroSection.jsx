import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { AsciiScene } from "./AsciiScene";
import { Button } from "../ui/button";

const CYCLING_WORDS = ["precision.", "clarity.", "confidence.", "feedback."];

function BlurWord({ word, trigger }) {
  const letters = word.split("");
  const STAGGER = 45;
  const DURATION = 500;
  const GRADIENT_HOLD = STAGGER * letters.length + DURATION + 200;

  const [letterStates, setLetterStates] = useState(() =>
    letters.map(() => ({ opacity: 0, blur: 20 }))
  );
  const [showGradient, setShowGradient] = useState(true);
  const framesRef = useRef([]);
  const timersRef = useRef([]);

  useEffect(() => {
    framesRef.current.forEach(cancelAnimationFrame);
    timersRef.current.forEach(clearTimeout);
    framesRef.current = [];
    timersRef.current = [];

    const currentLetters = word.split("");
    setLetterStates(currentLetters.map(() => ({ opacity: 0, blur: 20 })));
    setShowGradient(true);

    const gradientColors = ["#eca8d6", "#a78bfa", "#67e8f9", "#fbbf24", "#eca8d6"];

    currentLetters.forEach((_, i) => {
      const t = setTimeout(() => {
        const start = performance.now();
        const tick = (now) => {
          const progress = Math.min((now - start) / DURATION, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setLetterStates((prev) => {
            const next = [...prev];
            next[i] = { opacity: eased, blur: 20 * (1 - eased) };
            return next;
          });
          if (progress < 1) {
            const id = requestAnimationFrame(tick);
            framesRef.current.push(id);
          }
        };
        const id = requestAnimationFrame(tick);
        framesRef.current.push(id);
      }, i * STAGGER);
      timersRef.current.push(t);
    });

    const gt = setTimeout(() => setShowGradient(false), GRADIENT_HOLD);
    timersRef.current.push(gt);

    return () => {
      framesRef.current.forEach(cancelAnimationFrame);
      timersRef.current.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, word]);

  const gradientColors = ["#eca8d6", "#a78bfa", "#67e8f9", "#fbbf24", "#eca8d6"];
  const hex2rgb = (hex) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];

  return (
    <>
      {letters.map((char, i) => {
        const colorIndex =
          (i / Math.max(letters.length - 1, 1)) * (gradientColors.length - 1);
        const lower = Math.floor(colorIndex);
        const upper = Math.min(lower + 1, gradientColors.length - 1);
        const t = colorIndex - lower;
        const [r1, g1, b1] = hex2rgb(gradientColors[lower]);
        const [r2, g2, b2] = hex2rgb(gradientColors[upper]);
        const r = Math.round(r1 + (r2 - r1) * t);
        const g = Math.round(g1 + (g2 - g1) * t);
        const b = Math.round(b1 + (b2 - b1) * t);

        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: "inline-block",
              opacity: letterStates[i]?.opacity ?? 0,
              filter: `blur(${letterStates[i]?.blur ?? 20}px)`,
              color: showGradient ? `rgb(${r},${g},${b})` : "white",
              transition: "color 0.4s ease",
            }}
          >
            {char}
          </span>
        );
      })}
    </>
  );
}

export function HeroSection({ user }) {
  const [isVisible, setIsVisible] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    setIsVisible(true);
    const interval = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % CYCLING_WORDS.length);
    }, 2600);
    return () => clearInterval(interval);
  }, []);

  return (
    <section className="relative min-h-screen flex flex-col justify-center items-start overflow-hidden bg-black text-white">
      {/* Background Video + Kinetic 3D ASCII Scene */}
      <div className="absolute inset-0 z-0">
        <video
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
          className="w-full h-full object-cover object-center opacity-70"
        >
          <source
            src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/bg-hero-0BnFGdr81Ifnj3WbBZoNt1KE4D5DMT.mp4"
            type="video/mp4"
          />
        </video>
        <AsciiScene className="opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/75" />
      </div>

      {/* Subtle architectural grid lines */}
      <div className="absolute inset-0 z-[2] overflow-hidden pointer-events-none opacity-20">
        {[...Array(8)].map((_, i) => (
          <div
            key={`h-${i}`}
            className="absolute h-px bg-white/10"
            style={{ top: `${12.5 * (i + 1)}%`, left: 0, right: 0 }}
          />
        ))}
        {[...Array(12)].map((_, i) => (
          <div
            key={`v-${i}`}
            className="absolute w-px bg-white/10"
            style={{ left: `${8.33 * (i + 1)}%`, top: 0, bottom: 0 }}
          />
        ))}
      </div>

      <div className="relative z-10 w-full max-w-[1400px] mx-auto px-6 lg:px-12 pt-32 pb-36 lg:py-40">
        <div className="lg:max-w-[66%]">
          {/* Eyebrow */}
          <div
            className={`mb-7 transition-all duration-700 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
          >
            <span className="inline-flex items-center gap-3 text-xs sm:text-sm font-mono text-white/65">
              <span className="w-8 h-px bg-white/30" />
              AI-Powered Technical, Coding &amp; Behavioral Practice
            </span>
          </div>

          {/* Headline */}
          <div className="mb-7">
            <h1
              className={`text-left text-[clamp(2.5rem,6.2vw,6.25rem)] font-display leading-[0.94] tracking-tight text-white transition-all duration-1000 ${
                isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
              }`}
            >
              <span className="block">Master Your Next</span>
              <span className="block">
                Interview with <span className="word-gradient">AI</span>
              </span>
            </h1>
            <p
              className={`mt-5 text-2xl sm:text-3xl font-display text-white/80 tracking-tight transition-all duration-1000 delay-150 ${
                isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
              }`}
            >
              Simulate real engineering panels with{" "}
              <span className="inline-block min-w-[130px]">
                <BlurWord word={CYCLING_WORDS[wordIndex]} trigger={wordIndex} />
              </span>
            </p>
          </div>

          {/* Description */}
          <p
            className={`text-base sm:text-lg text-white/65 leading-relaxed max-w-2xl mb-10 transition-all duration-1000 delay-200 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
          >
            Generate non-repeating technical, behavioral, and resume-tailored questions, speak with
            live editable speech-to-text transcription, execute code across five languages in an
            isolated Judge0 sandbox, and track growth across sessions.
          </p>

          {/* CTAs */}
          <div
            className={`flex flex-wrap items-center gap-4 transition-all duration-1000 delay-300 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
          >
            <Button
              asChild
              size="lg"
              className="rounded-full bg-white text-black hover:bg-white/90 px-8 h-12 text-sm font-semibold group"
            >
              <Link to={user ? "/interview/new" : "/register"}>
                <span>Start Practicing</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </Button>

            {user ? (
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white px-7 h-12 text-sm"
              >
                <Link to="/dashboard">Go to Dashboard</Link>
              </Button>
            ) : (
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white px-7 h-12 text-sm"
              >
                <Link to="/login">Candidate Login</Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom capability strip matching template Hero bottom metrics */}
      <div
        className={`relative z-10 lg:absolute lg:bottom-10 left-0 right-0 px-6 lg:px-12 pb-10 lg:pb-0 transition-all duration-700 delay-500 ${
          isVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-start gap-8 sm:gap-12 lg:gap-20 border-t border-white/10 pt-6 lg:border-t-0 lg:pt-0">
          {[
            { value: "4 Tracks", label: "Web, DSA, Java & ML" },
            { value: "5 Languages", label: "Judge0 isolated sandbox" },
            { value: "3 / 5 / 10", label: "adaptive session lengths" },
          ].map((stat) => (
            <div key={stat.label} className="flex flex-col gap-1.5">
              <span className="text-2xl sm:text-3xl lg:text-4xl font-display text-white">
                {stat.value}
              </span>
              <span className="text-xs font-mono text-white/55 leading-tight">{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
