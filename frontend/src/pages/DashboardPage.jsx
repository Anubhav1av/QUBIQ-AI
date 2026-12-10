import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Filter,
  PlayCircle,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dashboardAPI, getApiErrorMessage } from "../services/api";
import { DIFFICULTY_LEVELS, INTERVIEW_CATEGORIES, TECHNICAL_FIELDS } from "../utils/fields";
import { CHART_TOOLTIP_WRAPPER_STYLE, ChartTooltip } from "../components/ChartTooltip";

const PIE_COLORS = ["#eca8d6", "#a78bfa", "#67e8f9", "#fbbf24"];

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [topicTab, setTopicTab] = useState("weak");
  const [filters, setFilters] = useState({
    field: "all",
    difficulty: "all",
    category: "all",
    fromDate: "",
    toDate: "",
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = {};
    if (filters.field !== "all") params.field = filters.field;
    if (filters.difficulty !== "all") params.difficulty = filters.difficulty;
    if (filters.category !== "all") params.category = filters.category;
    if (filters.fromDate) params.fromDate = filters.fromDate;
    if (filters.toDate) params.toDate = filters.toDate;

    dashboardAPI
      .overview(params)
      .then((res) => {
        if (active) {
          setData(res.data);
          setError("");
        }
      })
      .catch((err) => {
        if (active) setError(getApiErrorMessage(err, "Failed to load dashboard overview."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 bg-card border border-border" />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-28 bg-card border border-border" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-card border border-border" />
          <div className="h-80 bg-card border border-border" />
        </div>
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

  const summary = data?.summary || {};
  const charts = data?.charts || {};
  const avgVal = summary.averageScore ?? 0;
  const ringData = [
    { name: "Score", value: avgVal },
    { name: "Remaining", value: Math.max(0, 100 - avgVal) },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-border">
        <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
          <span className="w-6 h-px bg-foreground/30" /> Overview
        </span>
        <h1 className="text-3xl sm:text-4xl font-display tracking-tight">
          Performance Dashboard
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Real-time metrics computed from your completed mock interviews
        </p>
      </div>

      {/* Filters */}
      <div className="bg-card border border-border p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-muted-foreground mr-1">
          <Filter className="w-3.5 h-3.5" /> Filters
        </div>
        <select
          value={filters.field}
          onChange={(e) => setFilters((f) => ({ ...f, field: e.target.value }))}
          className="px-3 py-1.5 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="all">All Technical Fields</option>
          {TECHNICAL_FIELDS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <select
          value={filters.difficulty}
          onChange={(e) => setFilters((f) => ({ ...f, difficulty: e.target.value }))}
          className="px-3 py-1.5 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="all">All Difficulties</option>
          {DIFFICULTY_LEVELS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          className="px-3 py-1.5 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="all">All Categories</option>
          {INTERVIEW_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={filters.fromDate}
          onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value }))}
          className="px-3 py-1.5 bg-background border border-border text-xs font-mono text-foreground rounded"
          aria-label="From date"
        />
        <input
          type="date"
          value={filters.toDate}
          onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value }))}
          className="px-3 py-1.5 bg-background border border-border text-xs font-mono text-foreground rounded"
          aria-label="To date"
        />
      </div>

      {/* Empty State */}
      {!data?.hasData ? (
        <div className="bg-card border border-border p-10 sm:p-16 text-center">
          <div className="w-14 h-14 border border-border bg-foreground/[0.04] text-[var(--accent-pink-text)] flex items-center justify-center mx-auto mb-5">
            <ClipboardCheck className="w-7 h-7" />
          </div>
          <h2 className="text-3xl font-display tracking-tight">No Completed Interviews Yet</h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-lg mx-auto leading-relaxed">
            Your dashboard displays real analytics derived solely from completed interview sessions.
            Configure and complete your first mock interview to unlock score trends, skill radars,
            and personalized improvement recommendations.
          </p>
          <Link
            to="/interview/new"
            className="mt-6 inline-flex items-center gap-2 px-7 py-3 rounded-full bg-foreground hover:bg-foreground/90 text-background font-semibold text-sm transition group"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Configure Your First Interview</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              {
                label: "Completed",
                value: summary.totalInterviewsCompleted,
                sub: `${summary.interviewCompletionRate ?? 0}% completion rate`,
                icon: CheckCircle2,
                accent: "text-[var(--accent-pink-text)]",
              },
              {
                label: "Average Score",
                value: summary.averageScore !== null ? `${summary.averageScore}%` : "—",
                sub: `Recent: ${summary.mostRecentScore ?? "—"}%`,
                icon: Target,
                accent: "text-foreground",
              },
              {
                label: "Highest Score",
                value: summary.highestScore !== null ? `${summary.highestScore}%` : "—",
                sub:
                  summary.improvementPercent !== null
                    ? `${summary.improvementPercent >= 0 ? "+" : ""}${summary.improvementPercent}% trend`
                    : "Need 2+ sessions",
                icon: Trophy,
                accent: "text-amber-500 dark:text-[#fbbf24]",
              },
              {
                label: "Questions",
                value: summary.totalQuestionsAnswered ?? 0,
                sub: `${summary.totalCodingQuestionsSolved ?? 0} coding solved`,
                icon: Code2,
                accent: "text-sky-500 dark:text-[#67e8f9]",
              },
              {
                label: "Strongest Track",
                value: summary.strongestField ? summary.strongestField.split(" ")[0] : "—",
                sub: `Focus: ${summary.weakestField || "—"}`,
                icon: Award,
                accent: "text-violet-500 dark:text-[#a78bfa]",
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div key={kpi.label} className="bg-card border border-border p-4">
                  <div className="flex items-center justify-between text-[11px] font-mono uppercase text-muted-foreground">
                    <span>{kpi.label}</span>
                    <Icon className={`w-4 h-4 ${kpi.accent}`} />
                  </div>
                  <div className="mt-2 text-3xl font-display tracking-tight">{kpi.value}</div>
                  <div className="mt-1 text-xs font-mono text-muted-foreground truncate">
                    {kpi.sub}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Row 1: Score Progression Area + Average Performance Ring */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-card border border-border p-5">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h2 className="font-display text-2xl">Interview Score Overview</h2>
                  <p className="text-xs font-mono text-muted-foreground">
                    Evaluation score progression across sessions
                  </p>
                </div>
                <div className="flex gap-5 text-right">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                      Completed
                    </span>
                    <span className="text-xl font-display">{summary.totalInterviewsCompleted}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                      Answered
                    </span>
                    <span className="text-xl font-display">{summary.totalQuestionsAnswered}</span>
                  </div>
                </div>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.scoreTimeline || []}>
                    <defs>
                      <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#eca8d6" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#eca8d6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" stroke="var(--chart-axis)" fontSize={11} />
                    <YAxis domain={[0, 100]} stroke="var(--chart-axis)" fontSize={11} />
                    <Tooltip
                      wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                      content={<ChartTooltip valueSuffix="/100" />}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="#eca8d6"
                      strokeWidth={2.5}
                      fill="url(#scoreGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-card border border-border p-5 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-2xl">Average Performance</h2>
                <p className="text-xs font-mono text-muted-foreground">
                  Overall interview score percentage
                </p>
              </div>
              <div className="h-52 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={ringData}
                      dataKey="value"
                      innerRadius={62}
                      outerRadius={80}
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
                    >
                      <Cell fill="#eca8d6" />
                      <Cell fill="var(--border)" />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute text-center">
                  <div className="text-4xl font-display text-[var(--accent-pink-text)]">
                    {avgVal}%
                  </div>
                  <div className="text-[10px] font-mono uppercase text-muted-foreground">Average</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-border text-xs font-mono">
                <div>
                  <span className="inline-block w-2 h-2 rounded-full bg-[#fbbf24] mr-1.5" />
                  Best: <strong>{summary.highestScore ?? "—"}%</strong>
                </div>
                <div className="text-right">
                  <span className="inline-block w-2 h-2 rounded-full bg-[#eca8d6] mr-1.5" />
                  Recent: <strong>{summary.mostRecentScore ?? "—"}%</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Radar + Bar + Topic Focus */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-card border border-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-2xl">Skill Categories</h2>
                <Link
                  to="/analytics"
                  className="text-xs font-mono text-[var(--accent-pink-text)] hover:underline"
                >
                  See Details
                </Link>
              </div>
              <div className="h-60">
                {(charts.skillRadar || []).length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={charts.skillRadar}>
                      <PolarGrid stroke="var(--chart-grid)" />
                      <PolarAngleAxis dataKey="skill" stroke="var(--chart-axis)" fontSize={11} />
                      <Radar dataKey="score" stroke="#eca8d6" fill="#eca8d6" fillOpacity={0.28} />
                      <Tooltip
                        wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                        content={<ChartTooltip valueSuffix="/100" />}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-xs font-mono text-muted-foreground text-center pt-20">
                    No skill breakdown available yet.
                  </p>
                )}
              </div>
            </div>

            <div className="bg-card border border-border p-5">
              <h2 className="font-display text-2xl mb-1">Field Performance</h2>
              <p className="text-xs font-mono text-muted-foreground mb-3">
                Average score across technical fields
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.fieldPerformance || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis
                      dataKey="field"
                      stroke="var(--chart-axis)"
                      fontSize={10}
                      tickFormatter={(v) => v.split(" ")[0]}
                    />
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

            <div className="bg-card border border-border p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-2xl">Topic Focus</h2>
                <div className="flex border border-border bg-background p-0.5 text-xs font-mono">
                  <button
                    onClick={() => setTopicTab("weak")}
                    className={`px-2.5 py-1 transition ${
                      topicTab === "weak" ? "bg-foreground text-background" : "text-muted-foreground"
                    }`}
                  >
                    Weak
                  </button>
                  <button
                    onClick={() => setTopicTab("strong")}
                    className={`px-2.5 py-1 transition ${
                      topicTab === "strong" ? "bg-foreground text-background" : "text-muted-foreground"
                    }`}
                  >
                    Strong
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 flex-1">
                {(topicTab === "weak" ? data.weakTopics : data.strongTopics)?.length > 0 ? (
                  (topicTab === "weak" ? data.weakTopics : data.strongTopics).map((item) => (
                    <div
                      key={item.topic}
                      className="flex items-center justify-between p-3 bg-background border border-border"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {topicTab === "weak" ? (
                          <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-[#fbbf24] shrink-0" />
                        ) : (
                          <TrendingUp className="w-4 h-4 text-emerald-500 dark:text-emerald-300 shrink-0" />
                        )}
                        <span className="text-sm font-medium truncate">{item.topic}</span>
                      </div>
                      <span
                        className={`text-xs font-mono font-semibold px-2 py-0.5 border ${
                          item.averageScore >= 75
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                        }`}
                      >
                        {item.averageScore}/100
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs font-mono text-muted-foreground py-8 text-center">
                    No {topicTab === "weak" ? "weak" : "strong"} topics categorized yet.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Row 3: Evaluation Coverage + Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-card border border-border p-5">
              <h2 className="font-display text-2xl mb-1">Evaluation Coverage</h2>
              <p className="text-xs font-mono text-muted-foreground mb-3">
                Assessed response modalities
              </p>
              <div className="h-52">
                {(charts.skillDistribution || []).length > 0 ? (() => {
                  const pieData = charts.skillDistribution.map((entry, idx) => ({
                    ...entry,
                    fill: PIE_COLORS[idx % PIE_COLORS.length],
                  }));
                  const totalEvaluated = pieData.reduce(
                    (sum, item) => sum + (Number(item.value) || 0),
                    0
                  );
                  return (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          outerRadius={76}
                          label
                        >
                          {pieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.fill} />
                          ))}
                        </Pie>
                        <Tooltip
                          wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                          allowEscapeViewBox={{ x: true, y: true }}
                          content={<ChartTooltip mode="pie" totalCount={totalEvaluated} />}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  );
                })() : (
                  <p className="text-xs font-mono text-muted-foreground text-center pt-16">
                    No distribution data.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-2 bg-card border border-border p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-2xl">Recent Interview Activity</h2>
                <Link
                  to="/history"
                  className="text-xs font-mono text-[var(--accent-pink-text)] hover:underline"
                >
                  View All History
                </Link>
              </div>
              <div className="space-y-2.5">
                {(data.recentActivity || []).map((item) => (
                  <Link
                    key={item._id}
                    to={`/reports/${item._id}`}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-background border border-border hover:border-foreground/40 transition"
                  >
                    <div>
                      <p className="text-sm font-medium">{item.field}</p>
                      <p className="text-xs font-mono text-muted-foreground">
                        {item.category} • {item.difficulty} •{" "}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-display text-[var(--accent-pink-text)]">
                        {item.overallScore ?? "—"} / 100
                      </span>
                      <span className="text-[11px] font-mono px-2.5 py-0.5 border border-border bg-card">
                        {item.performanceGrade || "View"}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
