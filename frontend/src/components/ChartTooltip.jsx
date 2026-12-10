export const CHART_TOOLTIP_WRAPPER_STYLE = {
  zIndex: 50,
  outline: "none",
  pointerEvents: "none",
};

const DEFAULT_KEY_LABELS = {
  score: "Score",
  averageScore: "Average Score",
  value: "Responses",
};

function formatSeriesName(key) {
  if (!key) return "Value";
  if (DEFAULT_KEY_LABELS[key]) return DEFAULT_KEY_LABELS[key];
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

/**
 * Reusable theme-aware Recharts tooltip component with high-contrast text,
 * subtle borders, and rich pie-segment breakdowns (modality, count, %, color).
 */
export function ChartTooltip({
  active,
  payload,
  label,
  mode = "axis",
  totalCount = 0,
  valueSuffix = "",
  valueFormatter,
  labelMap = {},
}) {
  if (!active || !Array.isArray(payload) || payload.length === 0) {
    return null;
  }

  if (mode === "pie") {
    const entry = payload[0];
    const categoryName = entry?.name || entry?.payload?.name || "Category";
    const count = Number(entry?.value ?? entry?.payload?.value ?? 0);
    const total = Number(totalCount) > 0 ? Number(totalCount) : count;
    const pct = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
    const dotColor = entry?.payload?.fill || entry?.color || "#eca8d6";

    return (
      <div
        data-testid="chart-tooltip-pie"
        className="bg-popover text-popover-foreground border border-black/15 dark:border-white/25 rounded-lg shadow-lg px-3.5 py-2.5 text-xs min-w-[175px]"
      >
        <div className="flex items-center gap-2 mb-1.5">
          <span
            data-testid="chart-tooltip-color"
            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10 dark:border-white/20"
            style={{ backgroundColor: dotColor }}
          />
          <span className="font-semibold text-popover-foreground">{categoryName}</span>
        </div>
        <div className="space-y-0.5 font-mono">
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground font-sans">Evaluated:</span>
            <span className="font-semibold text-popover-foreground">
              {count} {count === 1 ? "response" : "responses"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground font-sans">Share:</span>
            <span className="font-semibold text-popover-foreground">
              {pct}% ({count}/{total})
            </span>
          </div>
        </div>
      </div>
    );
  }

  const firstPayload = payload[0]?.payload || {};
  const header =
    label ||
    firstPayload.topic ||
    firstPayload.skill ||
    firstPayload.field ||
    firstPayload.date ||
    firstPayload.name ||
    "";

  return (
    <div
      data-testid="chart-tooltip-axis"
      className="bg-popover text-popover-foreground border border-black/15 dark:border-white/25 rounded-lg shadow-lg px-3.5 py-2.5 text-xs min-w-[140px]"
    >
      {header && (
        <div className="font-semibold text-popover-foreground mb-1.5 pb-1 border-b border-border/60">
          {header}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const dotColor = entry?.color || entry?.stroke || entry?.fill || "#eca8d6";
          const seriesKey = entry?.dataKey || entry?.name;
          const seriesName = labelMap[seriesKey] || formatSeriesName(seriesKey);
          const displayVal = valueFormatter
            ? valueFormatter(entry?.value, entry)
            : `${entry?.value ?? "—"}${valueSuffix}`;
          return (
            <div key={`${seriesKey}-${idx}`} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                />
                <span className="text-muted-foreground truncate">{seriesName}</span>
              </div>
              <span className="font-mono font-semibold text-popover-foreground shrink-0">
                {displayVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
