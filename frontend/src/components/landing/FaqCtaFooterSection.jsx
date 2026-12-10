import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Button } from "../ui/button";
import { BrandLogo } from "../BrandLogo";

const FAQS = [
  {
    q: "Are the interview questions repeated across sessions?",
    a: "No. Each new session queries your stored question history and uses text fingerprinting plus semantic similarity checking to reject repeated or paraphrased questions.",
  },
  {
    q: "How does the integrated coding environment execute my code?",
    a: "Code written in Python, Java, C, C++, or JavaScript is sent by the backend to an isolated Judge0 execution sandbox with strict CPU and memory limits and evaluated against actual sample and hidden test cases.",
  },
  {
    q: "Can I edit my spoken answer before submitting?",
    a: "Yes. Real-time Speech-to-Text renders live interim speech separately from your confirmed answer box so your manual edits and technical corrections are never overwritten.",
  },
  {
    q: "Is my camera video stored on the server?",
    a: "No. Camera previews run locally in your browser to simulate realistic interview conditions. No video recording or facial emotion scoring is performed, and all tracks stop automatically when you finish.",
  },
];

export function FaqCtaFooterSection({ user }) {
  const [openFaq, setOpenFaq] = useState(0);
  const [mousePosition, setMousePosition] = useState({ x: 50, y: 50 });

  return (
    <>
      {/* Inverted High-Contrast FAQ Section matching template TestimonialsSection contrast */}
      <section
        id="faq"
        className="relative py-24 lg:py-32 bg-foreground text-background overflow-hidden"
      >
        <div className="relative z-10 max-w-[1400px] mx-auto px-6 lg:px-12">
          <div className="grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <span className="inline-flex items-center gap-3 text-sm font-mono text-background/50 mb-5">
                <span className="w-12 h-px bg-background/25" />
                FAQ
              </span>
              <h2 className="text-4xl lg:text-6xl font-display leading-[0.95] tracking-tight">
                Frequently asked
                <br />
                <span className="text-background/50">questions.</span>
              </h2>
              <p className="mt-6 text-background/70 text-sm sm:text-base leading-relaxed max-w-md">
                Transparent answers on question uniqueness, isolated Judge0 execution, voice
                transcription editing, and privacy controls.
              </p>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="border border-background/20 bg-background/[0.04] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      className="w-full px-6 py-5 flex items-center justify-between text-left gap-4"
                    >
                      <span className="font-display text-xl sm:text-2xl tracking-tight">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 shrink-0 transition-transform duration-300 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-6 text-sm text-background/75 leading-relaxed border-t border-background/10 pt-4">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Editorial CTA Section matching template CtaSection */}
      <section className="relative py-24 lg:py-28 overflow-hidden bg-background text-foreground">
        <div className="max-w-[1400px] mx-auto px-6 lg:px-12">
          <div
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setMousePosition({
                x: ((e.clientX - rect.left) / rect.width) * 100,
                y: ((e.clientY - rect.top) / rect.height) * 100,
              });
            }}
            className="relative border border-foreground/40 bg-card transition-all duration-500 overflow-hidden"
          >
            <div
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                background: `radial-gradient(500px circle at ${mousePosition.x}% ${mousePosition.y}%, rgba(236,168,214,0.22), transparent 45%)`,
              }}
            />

            <div className="relative z-10 px-8 lg:px-16 py-14 lg:py-20">
              <div className="flex flex-col lg:flex-row items-center justify-between gap-12">
                <div className="flex-1">
                  <h2 className="text-4xl md:text-6xl lg:text-[68px] font-display tracking-tight mb-6 leading-[0.95]">
                    Ready to ace your
                    <br />
                    next technical interview?
                  </h2>

                  <p className="text-lg text-muted-foreground mb-10 leading-relaxed max-w-xl">
                    Configure a targeted practice session across Web Development, DSA, Java, or ML
                    with instant evaluation and actionable improvement plans.
                  </p>

                  <div className="flex flex-wrap items-center gap-4">
                    <Button
                      asChild
                      size="lg"
                      className="bg-foreground hover:bg-foreground/90 text-background px-8 h-12 text-sm font-semibold rounded-full group"
                    >
                      <Link to={user ? "/interview/new" : "/register"}>
                        <span>{user ? "Start New Interview" : "Create Free Account"}</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                      </Link>
                    </Button>
                    <Button
                      asChild
                      size="lg"
                      variant="outline"
                      className="h-12 px-8 text-sm rounded-full border-foreground/25 hover:bg-foreground/5"
                    >
                      <Link to={user ? "/dashboard" : "/login"}>
                        {user ? "View Dashboard" : "Candidate Login"}
                      </Link>
                    </Button>
                  </div>
                </div>

                <div className="hidden lg:flex items-end justify-center w-[420px] h-[360px] shrink-0">
                  <img
                    src="/images/bridge.png"
                    alt="Connected learning paths"
                    className="w-full h-full object-contain object-bottom"
                  />
                </div>
              </div>
            </div>

            <div className="absolute top-0 right-0 w-24 h-24 border-b border-l border-foreground/10 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-24 h-24 border-t border-r border-foreground/10 pointer-events-none" />
          </div>
        </div>
      </section>

      {/* Footer matching template FooterSection */}
      <footer className="relative bg-black text-white">
        <div className="relative w-full h-[220px] md:h-[280px] overflow-hidden">
          <img
            src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Upscaled%20Image%20%2810%29-UnDKstODkIENp5xqTYUEpt0Sm8tNOw.png"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="w-full h-full object-cover object-center opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/10 via-transparent to-black" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/50" />
        </div>

        <div className="relative z-10 max-w-[1400px] mx-auto px-6 lg:px-12 pb-12">
          <div className="py-12 grid grid-cols-1 md:grid-cols-12 gap-10 border-b border-white/10">
            <div className="md:col-span-6">
              <Link
                to="/"
                className="inline-flex items-center mb-4 cursor-pointer transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-sm"
              >
                <BrandLogo inverted />
              </Link>
              <p className="text-white/55 text-sm leading-relaxed max-w-md">
                Production-oriented Computer Science &amp; Engineering full-stack platform combining
                Gemini &amp; Groq AI reasoning, real-time Web Speech transcription, Monaco IDE, and
                isolated Judge0 code verification.
              </p>
            </div>

            <div className="md:col-span-3">
              <h3 className="text-xs font-mono uppercase tracking-widest text-white/50 mb-4">
                Navigation
              </h3>
              <ul className="space-y-2.5 text-sm text-white/70">
                <li><a href="#features" className="hover:text-white transition">Capabilities</a></li>
                <li><a href="#how-it-works" className="hover:text-white transition">Process</a></li>
                <li><a href="#fields" className="hover:text-white transition">Technical Tracks</a></li>
                <li><a href="#demo-report" className="hover:text-white transition">Demo Report</a></li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h3 className="text-xs font-mono uppercase tracking-widest text-white/50 mb-4">
                Workspace
              </h3>
              <ul className="space-y-2.5 text-sm text-white/70">
                <li><Link to="/login" className="hover:text-white transition">Candidate Login</Link></li>
                <li><Link to="/register" className="hover:text-white transition">Create Account</Link></li>
                <li><Link to="/dashboard" className="hover:text-white transition">Performance Dashboard</Link></li>
                <li><a href="#security" className="hover:text-white transition">Privacy &amp; Security</a></li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-white/40">
            <span>
              Evaluations provide AI-assisted practice feedback and are not definitive hiring
              decisions.
            </span>
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#eca8d6]" />
              All interview services operational
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
