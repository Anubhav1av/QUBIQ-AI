import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Sparkles, TrendingUp } from "lucide-react";
import { dashboardAPI, getApiErrorMessage } from "../services/api";
import { CHART_TOOLTIP_WRAPPER_STYLE, ChartTooltip } from "../components/ChartTooltip";

export function AnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [progress, setProgress] = useState(null);
  const [recs, setRecs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      dashboardAPI.analytics(),
      dashboardAPI.progress(),
      dashboardAPI.recommendations(),
    ])
      .then(([a, p, r]) => {
        setAnalytics(a.data);
        setProgress(p.data);
        setRecs(r.data);
      })
      .catch((err) => setError(getApiErrorMessage(err, "Failed to load analytics.")))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-10 text-center text-xs font-mono uppercase text-muted-foreground">
        Analyzing interview history...
      </div>
    );
  }
  if (error) {
    return (
      <div className="p-6 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 font-mono text-sm">
        {error}
      </div>
    );
  }
  if (!analytics?.hasData) {
    return (
      <div className="bg-card border border-border p-12 text-center">
        <h2 className="text-3xl font-display">No Longitudinal Analytics Yet</h2>
        <p className="text-sm text-muted-foreground mt-2">
          Complete at least one mock interview to view field comparisons, weak topics, and
          personalized recommendations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-border">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
            <span className="w-6 h-px bg-foreground/30" /> Longitudinal Trends
          </span>
          <h1 className="text-3xl sm:text-4xl font-display tracking-tight">
            Performance Analytics &amp; Progress
          </h1>
          <p className="text-sm text-muted-foreground">
            Comparable cohort trends, weak topic identification, and personalized learning
            recommendations
          </p>
        </div>
        {analytics.consistencyScore !== null && (
          <div className="px-4 py-2 border border-[#eca8d6]/30 bg-[#eca8d6]/10 text-xs font-mono">
            Score Consistency Index:{" "}
            <strong className="text-[var(--accent-pink-text)]">{analytics.consistencyScore}%</strong>
          </div>
        )}
      </div>

      {/* Difficulty & Modality Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border p-5">
          <h2 className="font-display text-2xl mb-4">Average Score by Difficulty</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.averageByDifficulty || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="var(--chart-axis)" fontSize={11} />
                <Tooltip
                  wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                  content={<ChartTooltip valueSuffix="/100" />}
                />
                <Bar dataKey="averageScore" fill="#a78bfa" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-card border border-border p-5">
          <h2 className="font-display text-2xl mb-4">Coding &amp; Communication Progression</h2>
          <div className="h-60">
            {analytics.codingProgression?.length || analytics.communicationProgression?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={
                    analytics.codingProgression?.length >=
                    (analytics.communicationProgression?.length || 0)
                      ? analytics.codingProgression
                      : analytics.communicationProgression
                  }
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" stroke="var(--chart-axis)" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="var(--chart-axis)" fontSize={11} />
                  <Tooltip
                    wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                    content={<ChartTooltip valueSuffix="/100" />}
                  />
                  <Line type="monotone" dataKey="score" stroke="#eca8d6" strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs font-mono text-muted-foreground text-center pt-20">
                Complete coding or voice interviews to chart modality trends.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Comparable Cohorts */}
      {progress?.comparableCohorts?.length > 0 && (
        <div className="bg-card border border-border p-5">
          <h2 className="font-display text-2xl mb-3">Comparable Field + Difficulty Progress</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {progress.comparableCohorts.map((c) => (
              <div key={c.cohort} className="p-4 bg-background border border-border text-xs space-y-1">
                <div className="font-medium text-sm">{c.cohort}</div>
                <div className="font-mono text-muted-foreground">{c.sessions} session(s)</div>
                <div className="flex items-center justify-between pt-2 font-mono">
                  <span>
                    Latest: <strong>{c.latestScore}%</strong>
                  </span>
                  {c.delta !== null && (
                    <span
                      className={
                        c.delta >= 0
                          ? "text-emerald-500 dark:text-emerald-300 font-bold"
                          : "text-rose-500 dark:text-rose-300 font-bold"
                      }
                    >
                      {c.delta >= 0 ? `+${c.delta}%` : `${c.delta}%`}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weak Topics + Missed Concepts + Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#fbbf24]" />
            <h2 className="font-display text-2xl">Topics Requiring Improvement</h2>
          </div>
          <div className="space-y-2">
            {(analytics.weakestTopics || []).length > 0 ? (
              analytics.weakestTopics.map((t) => (
                <div
                  key={t.topic}
                  className="flex items-center justify-between p-3 bg-background border border-border text-xs font-mono"
                >
                  <span className="font-medium font-sans text-sm">{t.topic}</span>
                  <span className="font-bold text-amber-600 dark:text-[#fbbf24]">
                    {t.averageScore}%
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs font-mono text-emerald-500 dark:text-emerald-300 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" /> All evaluated topics are currently scoring ≥ 75%!
              </p>
            )}
          </div>

          {analytics.frequentlyMissedConcepts?.length > 0 && (
            <div className="pt-3 border-t border-border">
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-2">
                Frequently Missed Concepts
              </h3>
              <div className="flex flex-wrap gap-2">
                {analytics.frequentlyMissedConcepts.map((m) => (
                  <span
                    key={m.concept}
                    className="px-2.5 py-1 text-xs font-mono bg-rose-500/10 text-rose-500 dark:text-rose-300 border border-rose-500/25"
                  >
                    {m.concept} ({m.count}x)
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-card border border-border p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-pink-text)]" />
            <h2 className="font-display text-2xl">Personalized Study Recommendations</h2>
          </div>
          {(recs?.recommendations || []).length > 0 ? (
            recs.recommendations.map((rec, idx) => (
              <div
                key={idx}
                className="p-4 bg-background border border-border text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-medium">{rec.title}</strong>
                  <span className="px-2 py-0.5 border border-[#eca8d6]/30 bg-[#eca8d6]/12 text-[var(--accent-pink-text)] font-mono text-[10px] uppercase">
                    {rec.priority || "Medium"}
                  </span>
                </div>
                <p className="text-muted-foreground leading-relaxed">{rec.action}</p>
              </div>
            ))
          ) : (
            <p className="text-xs font-mono text-muted-foreground">
              Continue practicing across categories to unlock tailored study recommendations.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
