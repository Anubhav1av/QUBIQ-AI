import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, Sparkles, XCircle } from "lucide-react";

const SPARKLES = [
  { cx: 28, cy: 58, size: 7, delay: "0s" },
  { cx: 230, cy: 64, size: 6.5, delay: "0.45s" },
  { cx: 24, cy: 170, size: 5.5, delay: "0.95s" },
  { cx: 234, cy: 178, size: 7, delay: "1.45s" },
  { cx: 48, cy: 222, size: 5, delay: "0.75s" },
];

function QuestionSparkle({ cx, cy, size, delay }) {
  const s = size;
  const i = s * 0.28;
  const outer = `M ${cx} ${cy - s} Q ${cx} ${cy} ${cx + s} ${cy} Q ${cx} ${cy} ${cx} ${cy + s} Q ${cx} ${cy} ${cx - s} ${cy} Q ${cx} ${cy} ${cx} ${cy - s} Z`;
  const inner = `M ${cx} ${cy - i} L ${cx + i} ${cy} L ${cx} ${cy + i} L ${cx - i} ${cy} Z`;
  return (
    <g className="report-sparkle" style={{ animationDelay: delay }} aria-hidden="true">
      <path d={outer} fill="#E8A5CD" fillOpacity="0.82" />
      <path d={inner} fill="#F2C7DF" fillOpacity="0.85" />
    </g>
  );
}

function getRealStatusLabel(status, message) {
  if (status === "completed") return "Interview ready";
  if (status === "failed") return "Generation failed";
  if (status === "cancelled") return "Cancelled";
  const lower = (message || "").toLowerCase();
  if (lower.includes("validating coding")) return "Validating coding questions";
  if (lower.includes("validating")) return "Validating questions";
  if (lower.includes("uniqueness") || lower.includes("duplicate")) return "Checking question uniqueness";
  if (lower.includes("generating")) return "Generating questions";
  if (lower.includes("alternative") || lower.includes("busy")) return "Switching AI provider";
  return "Preparing interview";
}

/**
 * Centered, borderless question-generation loading experience featuring three
 * overlapping SVG question cards, sequential writing lines, sparkles, loading dots,
 * real backend stage status, configuration summary, and Cancel/Back/Retry actions.
 */
export function QuestionGeneratingScreen({
  generationState,
  interview,
  retryingGeneration = false,
  onRetry,
  onBackToDeviceCheck,
  onCancel,
}) {
  const status = generationState?.status || "generating";
  const isFailed = status === "failed";
  const isCancelled = status === "cancelled";
  const isErrored = isFailed || isCancelled;
  const isCompleted = status === "completed";
  const statusBadgeText = getRealStatusLabel(status, generationState?.message);

  return (
    <div
      data-testid="question-generating-screen"
      data-generation-status={status}
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex flex-col items-center justify-center bg-background text-foreground px-4 sm:px-6 py-10"
    >
      <div className="w-full max-w-2xl flex flex-col items-center text-center space-y-6">
        {/* Centered 256px Animated Question Card Stack Illustration */}
        <div className="flex flex-col items-center">
          <svg
            viewBox="0 0 260 260"
            className="w-[248px] h-[248px] sm:w-[260px] sm:h-[260px] overflow-visible select-none"
            aria-hidden="true"
          >
            {!isErrored &&
              SPARKLES.map((sp, idx) => (
                <QuestionSparkle
                  key={idx}
                  cx={sp.cx}
                  cy={sp.cy}
                  size={sp.size}
                  delay={sp.delay}
                />
              ))}

            <g className="qcard-stack-enter">
              {/* Background Left Rotated Card */}
              <g className="qcard-back-left">
                <rect
                  x="56"
                  y="44"
                  width="136"
                  height="168"
                  rx="14"
                  fill="var(--muted)"
                  stroke={isErrored ? "var(--border)" : "rgba(232,165,205,0.26)"}
                  strokeWidth="1.75"
                />
                <rect
                  x="74"
                  y="70"
                  width="64"
                  height="6"
                  rx="3"
                  fill="#D98BB8"
                  fillOpacity="0.32"
                />
                <rect
                  x="74"
                  y="84"
                  width="88"
                  height="5"
                  rx="2.5"
                  fill="#E8A5CD"
                  fillOpacity="0.2"
                />
              </g>

              {/* Background Right Rotated Card */}
              <g className="qcard-back-right">
                <rect
                  x="68"
                  y="44"
                  width="136"
                  height="168"
                  rx="14"
                  fill="var(--card)"
                  stroke={isErrored ? "var(--border)" : "rgba(232,165,205,0.34)"}
                  strokeWidth="1.75"
                />
                <rect
                  x="104"
                  y="70"
                  width="74"
                  height="6"
                  rx="3"
                  fill="#E8A5CD"
                  fillOpacity="0.32"
                />
                <rect
                  x="96"
                  y="84"
                  width="86"
                  height="5"
                  rx="2.5"
                  fill="#D98BB8"
                  fillOpacity="0.22"
                />
              </g>

              {/* Front Question Card */}
              <g className="qcard-front">
                <rect
                  x="60"
                  y="36"
                  width="140"
                  height="174"
                  rx="14"
                  fill="var(--card)"
                  stroke={isErrored ? "var(--destructive)" : "rgba(232,165,205,0.55)"}
                  strokeOpacity={isErrored ? "0.65" : "1"}
                  strokeWidth="2"
                />
                {!isErrored && (
                  <line
                    x1="76"
                    y1="36.75"
                    x2="184"
                    y2="36.75"
                    stroke="#F2C7DF"
                    strokeOpacity="0.55"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                  />
                )}

                {/* Top Card Header Bar */}
                <rect
                  x="61"
                  y="37"
                  width="138"
                  height="30"
                  rx="13"
                  fill={isErrored ? "var(--muted)" : "#E8A5CD"}
                  fillOpacity={isErrored ? "0.65" : "0.08"}
                />
                <line
                  x1="60"
                  y1="67"
                  x2="200"
                  y2="67"
                  stroke={isErrored ? "var(--border)" : "rgba(232,165,205,0.35)"}
                  strokeWidth="1"
                />
                <circle
                  cx="78"
                  cy="52"
                  r="4.5"
                  fill={isErrored ? "var(--destructive)" : "#E8A5CD"}
                  fillOpacity="0.92"
                />
                <rect
                  x="89"
                  y="49"
                  width="54"
                  height="6"
                  rx="3"
                  fill={isErrored ? "var(--destructive)" : "#E8A5CD"}
                  fillOpacity={isErrored ? "0.55" : "0.78"}
                  className={isErrored ? "" : "report-line-seq"}
                  style={{ animationDelay: "0s" }}
                />

                {/* Prominent Question Mark Emblem on Front Card */}
                <circle
                  cx="130"
                  cy="104"
                  r="22"
                  fill={isErrored ? "var(--destructive)" : "#E8A5CD"}
                  fillOpacity={isErrored ? "0.12" : "0.15"}
                  stroke={isErrored ? "var(--destructive)" : "rgba(232,165,205,0.55)"}
                  strokeOpacity={isErrored ? "0.35" : "1"}
                  strokeWidth="1.5"
                />
                {isErrored ? (
                  <g stroke="var(--destructive)" strokeWidth="2.6" strokeLinecap="round">
                    <line x1="130" y1="94" x2="130" y2="107" />
                    <circle cx="130" cy="114" r="1.4" fill="var(--destructive)" />
                  </g>
                ) : (
                  <text
                    x="130"
                    y="114"
                    textAnchor="middle"
                    fill="#E8A5CD"
                    stroke="#F2C7DF"
                    strokeOpacity="0.35"
                    strokeWidth="0.4"
                    fontSize="28"
                    fontWeight="600"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    ?
                  </text>
                )}

                {/* Sequential Placeholder Text Lines Representing Question Authoring */}
                <rect
                  x="78"
                  y="142"
                  width="104"
                  height="6.5"
                  rx="3.25"
                  fill={isErrored ? "var(--foreground)" : "#F2C7DF"}
                  fillOpacity={isErrored ? "0.55" : "0.88"}
                  className={isErrored ? "" : "report-line-seq"}
                  style={{ animationDelay: "0.18s" }}
                />
                <rect
                  x="78"
                  y="156"
                  width="88"
                  height="5.5"
                  rx="2.75"
                  fill={isErrored ? "var(--muted-foreground)" : "#E8A5CD"}
                  fillOpacity={isErrored ? "0.45" : "0.68"}
                  className={isErrored ? "" : "report-line-seq"}
                  style={{ animationDelay: "0.36s" }}
                />
                <rect
                  x="78"
                  y="169"
                  width="96"
                  height="5.5"
                  rx="2.75"
                  fill={isErrored ? "var(--muted-foreground)" : "#D98BB8"}
                  fillOpacity={isErrored ? "0.35" : "0.54"}
                  className={isErrored ? "" : "report-line-seq"}
                  style={{ animationDelay: "0.54s" }}
                />
                <rect
                  x="78"
                  y="182"
                  width="64"
                  height="5.5"
                  rx="2.75"
                  fill={isErrored ? "var(--muted-foreground)" : "#E8A5CD"}
                  fillOpacity={isErrored ? "0.3" : "0.85"}
                  className={isErrored ? "" : "report-line-seq"}
                  style={{ animationDelay: "0.72s" }}
                />
              </g>
            </g>

            {/* Completion Checkmark — shown ONLY after backend confirms completion */}
            {isCompleted && (
              <g data-testid="question-complete-checkmark" className="report-check-pop">
                <circle
                  cx="196"
                  cy="48"
                  r="18"
                  fill="var(--card)"
                  stroke="#E8A5CD"
                  strokeWidth="2.5"
                />
                <circle cx="196" cy="48" r="14" fill="#E8A5CD" />
                <path
                  d="M 189.5 48.2 L 194 52.7 L 203 43.5"
                  fill="none"
                  stroke="#1A0F16"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="report-check-draw"
                />
              </g>
            )}
          </svg>

          {/* Subtle Animated Loading Dots */}
          {!isErrored && !isCompleted && (
            <div
              data-testid="question-loading-dots"
              className="flex items-center justify-center gap-2 -mt-2"
              aria-hidden="true"
            >
              {[
                { delay: "0s", color: "#F2C7DF" },
                { delay: "0.2s", color: "#E8A5CD" },
                { delay: "0.4s", color: "#D98BB8" },
              ].map((dot, i) => (
                <span
                  key={i}
                  className="w-2 h-2 rounded-full report-dot"
                  style={{ animationDelay: dot.delay, backgroundColor: dot.color }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Heading & Subtitle */}
        <div className="space-y-2 max-w-lg">
          <h1 className="text-3xl sm:text-4xl font-display tracking-tight text-foreground">
            {isCancelled
              ? "Interview Preparation Cancelled"
              : isFailed
                ? "Unable to Prepare Your Interview"
                : "Preparing Your Personalized Interview"}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            {isErrored
              ? "Your interview configuration is saved. You can retry generating questions without losing your settings."
              : "Creating unique questions tailored to your skills and experience."}
          </p>
        </div>

        {/* Actual Backend Generation Status + Configuration Summary Cards */}
        <div className="w-full max-w-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-lg bg-card border border-border text-xs font-mono">
            <span className="text-muted-foreground text-left">
              {generationState?.message || "Preparing interview..."}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border self-start sm:self-auto shrink-0 ${
                isErrored
                  ? "border-rose-500/35 bg-rose-500/10 text-rose-500 dark:text-rose-300"
                  : isCompleted
                    ? "border-[rgba(232,165,205,0.55)] bg-[#E8A5CD]/15 text-[#9B3B75] dark:text-[#F2C7DF]"
                    : "border-[rgba(232,165,205,0.55)] bg-[#E8A5CD]/12 text-[#9B3B75] dark:text-[#F2C7DF]"
              }`}
            >
              {isErrored ? (
                isCancelled ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )
              ) : isCompleted ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#D98BB8] dark:text-[#E8A5CD]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 animate-pulse text-[#D98BB8] dark:text-[#E8A5CD]" />
              )}
              {statusBadgeText}
            </span>
          </div>

          {/* Configuration Summary Cards (No truncation on long technical field names) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
            <div className="p-3.5 rounded-lg bg-card border border-border">
              <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
                Technical Field
              </span>
              <span className="text-sm font-medium mt-1 block break-words leading-snug text-foreground">
                {interview?.field || "Loading..."}
              </span>
            </div>
            <div className="p-3.5 rounded-lg bg-card border border-border">
              <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
                Difficulty
              </span>
              <span className="text-sm font-medium mt-1 block text-foreground">
                {interview?.difficulty || "Loading..."}
              </span>
            </div>
            <div className="p-3.5 rounded-lg bg-card border border-border">
              <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
                Number of Questions
              </span>
              <span className="text-sm font-medium mt-1 block text-foreground">
                {interview?.numberOfQuestions
                  ? `${interview.numberOfQuestions} Questions`
                  : "..."}
              </span>
            </div>
          </div>

          {isErrored && generationState?.error && (
            <div className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-mono text-rose-500 dark:text-rose-300 text-left">
              {generationState.error}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-border hover:bg-accent text-xs font-medium transition"
            >
              Cancel
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToDeviceCheck}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-border hover:bg-accent text-xs font-medium transition"
              >
                Back to Device Check
              </button>
              {isFailed && (
                <button
                  type="button"
                  disabled={retryingGeneration}
                  onClick={onRetry}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-xs font-semibold transition"
                >
                  {retryingGeneration ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  <span>{retryingGeneration ? "Retrying..." : "Retry"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
