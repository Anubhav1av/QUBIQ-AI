import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "./ui/button";

const CHART_BARS = [
  { x: 72, height: 32, opacity: 0.48, delay: "0s" },
  { x: 93, height: 50, opacity: 0.72, delay: "0.14s" },
  { x: 114, height: 40, opacity: 0.58, delay: "0.28s" },
  { x: 135, height: 64, opacity: 0.95, delay: "0.42s" },
  { x: 156, height: 46, opacity: 0.78, delay: "0.56s" },
];

const SPARKLES = [
  { cx: 30, cy: 52, size: 7, delay: "0s" },
  { cx: 210, cy: 62, size: 6, delay: "0.5s" },
  { cx: 26, cy: 154, size: 5.5, delay: "1.0s" },
  { cx: 214, cy: 168, size: 7, delay: "1.5s" },
  { cx: 42, cy: 202, size: 5, delay: "0.8s" },
];

function SparkleStar({ cx, cy, size, delay }) {
  const s = size;
  const i = s * 0.28;
  const d = `M ${cx} ${cy - s} Q ${cx} ${cy} ${cx + s} ${cy} Q ${cx} ${cy} ${cx} ${cy + s} Q ${cx} ${cy} ${cx - s} ${cy} Q ${cx} ${cy} ${cx} ${cy - s} Z`;
  const inner = `M ${cx} ${cy - i} L ${cx + i} ${cy} L ${cx} ${cy + i} L ${cx - i} ${cy} Z`;
  return (
    <g
      className="report-sparkle"
      style={{ animationDelay: delay }}
      aria-hidden="true"
    >
      <path d={d} fill="var(--primary)" fillOpacity="0.65" />
      <path d={inner} fill="var(--foreground)" fillOpacity="0.35" />
    </g>
  );
}

/**
 * Full-screen, card-free animated illustration displayed while finalizing
 * interview scores and generating the AI performance report.
 */
export function ReportGeneratingScreen({
  status = "generating", // "generating" | "completed" | "failed"
  errorMessage = "",
  onRetry,
  onBack,
  backLabel = "Return to History",
}) {
  const isCompleted = status === "completed";
  const isFailed = status === "failed";

  return (
    <div
      data-testid="report-generating-screen"
      data-report-status={status}
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex flex-col items-center justify-center bg-background text-foreground px-6 py-12"
    >
      <div className="flex flex-col items-center text-center max-w-lg">
        {/* Centered 236px Animated Report Illustration */}
        <div className="mb-6 flex items-center justify-center">
          <svg
            viewBox="0 0 240 240"
            className="w-[236px] h-[236px] overflow-visible select-none"
            aria-hidden="true"
          >
            {/* Floating sparkle particles around document */}
            {!isFailed &&
              SPARKLES.map((sp, idx) => (
                <SparkleStar
                  key={idx}
                  cx={sp.cx}
                  cy={sp.cy}
                  size={sp.size}
                  delay={sp.delay}
                />
              ))}

            {/* Report Document Outline */}
            <g className="report-doc-enter">
              <rect
                x="50"
                y="26"
                width="140"
                height="182"
                rx="14"
                fill="var(--card)"
                stroke="var(--border)"
                strokeWidth="2"
              />
              {/* Subtle top header divider inside document */}
              <rect
                x="51"
                y="27"
                width="138"
                height="32"
                rx="13"
                fill="var(--muted)"
                fillOpacity="0.6"
              />
              <line
                x1="50"
                y1="59"
                x2="190"
                y2="59"
                stroke="var(--border)"
                strokeWidth="1"
              />

              {/* Document Header Accents */}
              <circle
                cx="70"
                cy="43"
                r="5"
                fill="var(--primary)"
                fillOpacity="0.85"
              />
              <rect
                x="82"
                y="39.5"
                width="62"
                height="7"
                rx="3.5"
                fill="var(--primary)"
                fillOpacity="0.85"
                className="report-line-seq"
                style={{ animationDelay: "0s" }}
              />

              {/* Sequential Heading & Text Lines */}
              <rect
                x="68"
                y="74"
                width="104"
                height="7"
                rx="3.5"
                fill="var(--foreground)"
                fillOpacity="0.72"
                className="report-line-seq"
                style={{ animationDelay: "0.2s" }}
              />
              <rect
                x="68"
                y="88"
                width="86"
                height="5.5"
                rx="2.75"
                fill="var(--muted-foreground)"
                fillOpacity="0.5"
                className="report-line-seq"
                style={{ animationDelay: "0.4s" }}
              />
              <rect
                x="68"
                y="100"
                width="68"
                height="5.5"
                rx="2.75"
                fill="var(--muted-foreground)"
                fillOpacity="0.38"
                className="report-line-seq"
                style={{ animationDelay: "0.6s" }}
              />

              {/* Chart Container Baseline */}
              <line
                x1="68"
                y1="186"
                x2="174"
                y2="186"
                stroke="var(--border)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />

              {/* Five Staggered Bottom-to-Top Chart Bars */}
              {CHART_BARS.map((bar, idx) => (
                <rect
                  key={idx}
                  x={bar.x}
                  y={185 - bar.height}
                  width="12"
                  height={bar.height}
                  rx="3"
                  fill="var(--primary)"
                  fillOpacity={bar.opacity}
                  className={isCompleted ? "" : "report-bar-grow"}
                  style={isCompleted ? undefined : { animationDelay: bar.delay }}
                />
              ))}
            </g>

            {/* Completion Checkmark — rendered strictly after backend confirms completion */}
            {isCompleted && (
              <g data-testid="report-complete-checkmark" className="report-check-pop">
                <circle
                  cx="184"
                  cy="44"
                  r="18"
                  fill="var(--card)"
                  stroke="var(--primary)"
                  strokeWidth="2.5"
                />
                <circle
                  cx="184"
                  cy="44"
                  r="14"
                  fill="var(--primary)"
                />
                <path
                  d="M 177.5 44.2 L 182 48.7 L 191 39.5"
                  fill="none"
                  stroke="var(--primary-foreground)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="report-check-draw"
                />
              </g>
            )}
          </svg>
        </div>

        {isFailed ? (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-rose-500 dark:text-rose-300 font-mono text-xs uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4" />
              Report Generation Interrupted
            </div>
            <h1 className="text-2xl sm:text-3xl font-display tracking-tight text-foreground">
              Unable to finalize your performance report
            </h1>
            <p className="text-sm text-muted-foreground max-w-md leading-relaxed">
              {errorMessage || "A temporary issue prevented generating your report. Your answers are saved."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {onBack && (
                <Button type="button" variant="outline" onClick={onBack} className="rounded-full">
                  <ArrowLeft className="w-4 h-4" /> {backLabel}
                </Button>
              )}
              {onRetry && (
                <Button type="button" onClick={onRetry} className="rounded-full">
                  <RotateCcw className="w-4 h-4" /> Retry Report Generation
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-4xl font-display tracking-tight text-foreground">
              Building Your Performance Report
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              Analyzing scores, feedback and improvement opportunities.
            </p>
            <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground pt-1">
              {isCompleted
                ? "Report ready — opening insights"
                : "Preparing your personalized insights"}
            </p>

            {/* Three Animated Loading Dots */}
            {!isCompleted && (
              <div
                data-testid="report-loading-dots"
                className="flex items-center justify-center gap-2 pt-3"
                aria-hidden="true"
              >
                {[0, 0.2, 0.4].map((delay, i) => (
                  <span
                    key={i}
                    className="w-2 h-2 rounded-full bg-primary report-dot"
                    style={{ animationDelay: `${delay}s` }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
