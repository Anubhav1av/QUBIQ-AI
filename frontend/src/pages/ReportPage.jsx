import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { jsPDF } from "jspdf";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  PlayCircle,
  RefreshCw,
  TrendingUp,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { evaluationAPI, getApiErrorMessage, reportAPI } from "../services/api";
import { useToast } from "../context/ToastContext";
import { CHART_TOOLTIP_WRAPPER_STYLE, ChartTooltip } from "../components/ChartTooltip";

function formatTopicTick(label) {
  if (!label) return "";
  const str = String(label);
  return str.length > 16 ? `${str.slice(0, 14)}…` : str;
}

export function ReportPage() {
  const { interviewId } = useParams();
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryingId, setRetryingId] = useState("");
  const [expandedQuestions, setExpandedQuestions] = useState({});

  const fetchReport = useCallback(() => {
    setLoading(true);
    reportAPI
      .get(interviewId)
      .then((res) => {
        setData(res.data);
        setError("");
        const firstId = res.data?.questionBreakdown?.[0]?.question?._id;
        if (firstId) {
          setExpandedQuestions((prev) =>
            Object.keys(prev).length === 0 ? { [firstId]: true } : prev
          );
        }
      })
      .catch((err) => setError(getApiErrorMessage(err, "Failed to load performance report.")))
      .finally(() => setLoading(false));
  }, [interviewId]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleRetryEvaluation = async (evalId) => {
    setRetryingId(evalId);
    try {
      await evaluationAPI.retry(evalId);
      showToast("Evaluation completed!", "success");
      fetchReport();
    } catch (err) {
      showToast(getApiErrorMessage(err, "Retry failed."), "error");
    } finally {
      setRetryingId("");
    }
  };

  const toggleQuestion = (qId) => {
    setExpandedQuestions((prev) => ({
      ...prev,
      [qId]: !prev[qId],
    }));
  };

  const toggleAllQuestions = (expand) => {
    const next = {};
    (data?.questionBreakdown || []).forEach((item) => {
      if (item?.question?._id) {
        next[item.question._id] = expand;
      }
    });
    setExpandedQuestions(next);
  };

  const handleExportPdf = () => {
    if (!data) return;
    const { interview, report, questionBreakdown } = data;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    let y = 44;
    const addLine = (text, size = 10, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      const lines = doc.splitTextToSize(String(text || ""), 515);
      for (const line of lines) {
        if (y > 780) {
          doc.addPage();
          y = 44;
        }
        doc.text(line, 40, y);
        y += size + 5;
      }
      y += 4;
    };

    addLine("Qubiq AI - Performance Report", 16, true);
    addLine(`${interview.field} | ${interview.category} | ${interview.difficulty}`, 11, false);
    addLine(
      `Overall Score: ${report.overallScore}/100 (${report.performanceGrade}) | Status: ${report.reportStatus.toUpperCase()}`,
      12,
      true
    );
    addLine(
      `Attempted: ${report.questionsAttempted}/${report.totalQuestions} | Skipped: ${report.questionsSkipped} | Duration: ${Math.round(
        (report.totalDuration || 0) / 60
      )} min`,
      10
    );
    addLine("Executive Feedback:", 12, true);
    addLine(report.executiveFeedback || "N/A", 10);

    questionBreakdown.forEach((item, idx) => {
      addLine(`Q${idx + 1} (${item.question.topic}): ${item.question.questionText}`, 11, true);
      addLine(`Your Answer: ${item.answer?.finalAnswer || "(Skipped)"}`, 10);
      addLine(
        `Score: ${item.evaluation?.overallScore ?? "Pending"}/100 | Feedback: ${
          item.evaluation?.feedback || "N/A"
        }`,
        10
      );
    });

    addLine(
      "Note: This report provides AI-assisted practice feedback and is not a definitive hiring decision.",
      9
    );
    doc.save(`qubiq-ai-report-${interviewId}.pdf`);
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-xs font-mono uppercase text-muted-foreground">
        Loading performance report...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 font-mono text-sm">
        {error || "Report unavailable."}
      </div>
    );
  }

  const { interview, report, questionBreakdown } = data;
  const topicChartData = Object.entries(report.topicWiseScores || {}).map(([topic, score]) => ({
    topic,
    score,
  }));

  const allSkillMetrics = [
    { skill: "Technical", score: report.technicalScore },
    { skill: "Coding", score: report.codingScore },
    { skill: "Communication", score: report.communicationScore },
    { skill: "Overall", score: report.overallScore },
  ];
  const validSkillMetrics = allSkillMetrics.filter(
    (item) => typeof item.score === "number" && !Number.isNaN(item.score)
  );
  const useRadarChart = validSkillMetrics.length >= 3;

  const plan = report.improvementPlan || {};
  const reviseTopics = plan.topicsToRevise || plan.weakTopics || [];
  const recommendedExercises = plan.recommendedCodingExercises || plan.practiceSequence || [];
  const allExpanded =
    questionBreakdown.length > 0 &&
    questionBreakdown.every((item) => Boolean(expandedQuestions[item.question._id]));

  return (
    <div className="w-full space-y-6 lg:space-y-8">
      {/* Row 1 — Report Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-2">
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--accent-pink-text)] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to History
          </Link>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display tracking-tight">
            Interview Performance Report
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted-foreground">
            <span className="px-2.5 py-0.5 border border-border bg-card text-foreground">
              {interview.field}
            </span>
            <span className="px-2.5 py-0.5 border border-[#eca8d6]/30 bg-[#eca8d6]/10 text-[var(--accent-pink-text)]">
              {interview.category}
            </span>
            <span className="px-2.5 py-0.5 border border-border bg-card">
              {interview.difficulty}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border hover:bg-accent text-xs sm:text-sm font-medium transition"
          >
            <Download className="w-4 h-4" /> Download Report as PDF
          </button>
          <a
            href="#detailed-analysis"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border hover:bg-accent text-xs sm:text-sm font-medium transition"
          >
            View Detailed Analysis
          </a>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border hover:bg-accent text-xs sm:text-sm font-medium transition"
          >
            Return to Dashboard
          </Link>
          <Link
            to="/interview/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#eca8d6]/40 bg-[#eca8d6]/12 text-[var(--accent-pink-text)] hover:bg-[#eca8d6]/20 text-xs sm:text-sm font-semibold transition"
          >
            Start Another Interview
          </Link>
          <Link
            to={`/interview/new?field=${encodeURIComponent(plan.suggestedField || interview.field)}`}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-foreground hover:bg-foreground/90 text-background text-xs sm:text-sm font-semibold transition"
          >
            <PlayCircle className="w-4 h-4" /> Practice Weak Topics
          </Link>
        </div>
      </header>

      {report.reportStatus === "provisional" && (
        <div className="p-4 border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-[#fbbf24] text-sm flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>
            This report is marked <strong>Provisional</strong> because one or more evaluations are
            pending or failed. Retry failed evaluations below to finalize your score.
          </span>
        </div>
      )}

      {/* Row 2 — Performance Summary (Four Evenly Sized Cards) */}
      <section aria-label="Performance Summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <div className="bg-black text-white border border-border p-6 flex flex-col justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-white/60">
            Overall Score
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-5xl font-display text-[#eca8d6]">{report.overallScore}</span>
            <span className="text-sm font-mono text-white/55">/ 100</span>
          </div>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300">
            <Award className="w-4 h-4" /> {report.performanceGrade}
          </div>
        </div>

        <div className="bg-card border border-border p-6 flex flex-col justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
            Questions Attempted
          </span>
          <div className="mt-3 text-4xl font-display">
            {report.questionsAttempted} <span className="text-xl text-muted-foreground">/ {report.totalQuestions}</span>
          </div>
          <p className="mt-4 text-xs font-mono text-muted-foreground">
            Skipped: <strong className="text-foreground">{report.questionsSkipped}</strong>
          </p>
        </div>

        <div className="bg-card border border-border p-6 flex flex-col justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Interview Duration
          </span>
          <div className="mt-3 text-4xl font-display">
            {Math.max(1, Math.round((report.totalDuration || 0) / 60))} min
          </div>
          <p className="mt-4 text-xs font-mono text-muted-foreground">
            Avg answer: <strong className="text-foreground">{report.averageAnswerDuration || 0}s</strong>
          </p>
        </div>

        <div className="bg-card border border-border p-6 flex flex-col justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
            Modality Breakdown
          </span>
          <div className="mt-3 space-y-2 text-sm font-mono">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Technical</span>
              <strong>{report.technicalScore !== null ? `${report.technicalScore}%` : "N/A"}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Coding</span>
              <strong>{report.codingScore !== null ? `${report.codingScore}%` : "N/A"}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Communication</span>
              <strong>
                {report.communicationScore !== null ? `${report.communicationScore}%` : "N/A"}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3 — Performance Charts (Two-Column Layout) */}
      <section aria-label="Performance Charts" className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Chart: Topic-Wise Performance */}
        <div className="bg-card border border-border p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl">Topic-Wise Performance</h2>
              <p className="text-xs font-mono text-muted-foreground mt-0.5">
                Evaluation average score breakdown across assessed topics
              </p>
            </div>
          </div>

          <div className="h-[300px] sm:h-[320px] w-full">
            {topicChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topicChartData}
                  margin={{ top: 10, right: 16, left: 0, bottom: topicChartData.length > 3 ? 28 : 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis
                    dataKey="topic"
                    stroke="var(--chart-axis)"
                    fontSize={12}
                    interval={0}
                    tickFormatter={formatTopicTick}
                    angle={topicChartData.length > 3 ? -18 : 0}
                    textAnchor={topicChartData.length > 3 ? "end" : "middle"}
                    height={topicChartData.length > 3 ? 58 : 34}
                  />
                  <YAxis domain={[0, 100]} stroke="var(--chart-axis)" fontSize={12} width={38} />
                  <Tooltip
                    wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                    content={<ChartTooltip valueSuffix="/100" />}
                  />
                  <Bar dataKey="score" fill="#a78bfa" radius={[3, 3, 0, 0]} maxBarSize={64} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm font-mono text-muted-foreground">
                No topic scores available.
              </div>
            )}
          </div>
        </div>

        {/* Right Chart: Adaptive Skill Breakdown */}
        <div className="bg-card border border-border p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl">Skill Breakdown</h2>
              <p className="text-xs font-mono text-muted-foreground mt-0.5">
                {useRadarChart
                  ? "Multi-dimensional performance across assessed interview skills"
                  : "Measured skill metrics (radar requires 3+ valid metrics)"}
              </p>
            </div>
            <span className="px-2.5 py-0.5 border border-border bg-background text-[11px] font-mono uppercase text-muted-foreground">
              {useRadarChart ? "Radar View" : "Progress Bars"}
            </span>
          </div>

          {useRadarChart ? (
            <div className="space-y-4">
              <div className="h-[260px] sm:h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={validSkillMetrics}>
                    <PolarGrid stroke="var(--chart-grid)" />
                    <PolarAngleAxis
                      dataKey="skill"
                      stroke="var(--chart-axis)"
                      tick={{ fontSize: 12 }}
                    />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar dataKey="score" stroke="#eca8d6" fill="#eca8d6" fillOpacity={0.3} />
                    <Tooltip
                      wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                      content={<ChartTooltip valueSuffix="/100" />}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              {allSkillMetrics.some((m) => m.score === null || m.score === undefined) && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                  {allSkillMetrics
                    .filter((m) => typeof m.score !== "number")
                    .map((m) => (
                      <span
                        key={m.skill}
                        className="px-2.5 py-1 border border-border bg-background text-xs font-mono text-muted-foreground"
                      >
                        {m.skill}: N/A
                      </span>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="min-h-[300px] sm:min-h-[320px] flex flex-col justify-center space-y-5 py-2">
              {allSkillMetrics.map((metric) => {
                const hasScore = typeof metric.score === "number" && !Number.isNaN(metric.score);
                const clamped = hasScore ? Math.max(0, Math.min(100, metric.score)) : 0;
                return (
                  <div key={metric.skill} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-foreground">{metric.skill}</span>
                      <span
                        className={`font-mono font-semibold ${
                          hasScore ? "text-[var(--accent-pink-text)]" : "text-muted-foreground"
                        }`}
                      >
                        {hasScore ? `${metric.score}%` : "N/A"}
                      </span>
                    </div>
                    <div className="h-3 bg-background border border-border overflow-hidden">
                      {hasScore && (
                        <div
                          className="h-full bg-[#eca8d6] transition-all duration-500"
                          style={{ width: `${clamped}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Row 4 — AI Personalized Assessment (Full-Width Panel) */}
      <section aria-label="AI Personalized Assessment" className="bg-card border border-border p-6 lg:p-8 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent-pink-text)] block mb-1">
              Executive Summary
            </span>
            <h2 className="font-display text-2xl sm:text-3xl">AI Personalized Assessment</h2>
          </div>
        </div>
        <p className="text-sm sm:text-base text-foreground/90 leading-relaxed max-w-5xl">
          {report.executiveFeedback || "No executive feedback available for this session yet."}
        </p>
      </section>

      {/* Row 5 — Key Strengths & Areas to Improve (Two Independent Spacious Cards) */}
      <section aria-label="Strengths and Improvement Areas" className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Key Strengths */}
        <div className="bg-card border border-emerald-500/35 p-6 lg:p-7 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl text-emerald-700 dark:text-emerald-300">
                Key Strengths
              </h2>
              <p className="text-xs font-mono text-muted-foreground">
                Verified competencies demonstrated during this interview
              </p>
            </div>
          </div>

          {(report.strengths || []).length > 0 ? (
            <ul className="space-y-2.5 text-sm sm:text-base text-foreground/90 leading-relaxed">
              {report.strengths.map((s, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 mt-2 shrink-0" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Complete evaluated questions to surface highlighted strengths.
            </p>
          )}
        </div>

        {/* Right: Areas to Improve */}
        <div className="bg-card border border-amber-500/35 p-6 lg:p-7 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-[#fbbf24] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl text-amber-700 dark:text-[#fbbf24]">
                Areas to Improve
              </h2>
              <p className="text-xs font-mono text-muted-foreground">
                Targeted gaps and concepts to reinforce before your next session
              </p>
            </div>
          </div>

          {(report.weaknesses || []).length > 0 ? (
            <ul className="space-y-2.5 text-sm sm:text-base text-foreground/90 leading-relaxed">
              {report.weaknesses.map((w, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500 mt-2 shrink-0" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No major improvement gaps flagged in this session.
            </p>
          )}
        </div>
      </section>

      {/* Row 6 — Personalized Improvement Roadmap */}
      {Object.keys(plan).length > 0 && (
        <section aria-label="Personalized Improvement Roadmap" className="bg-card border border-border p-6 lg:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-[var(--accent-pink-text)]" />
            <h2 className="font-display text-2xl sm:text-3xl">Personalized Improvement Roadmap</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            <div className="p-5 bg-background border border-border space-y-3">
              <strong className="text-xs font-mono uppercase tracking-wider text-[var(--accent-pink-text)] block">
                Topics to Revise
              </strong>
              {reviseTopics.length > 0 ? (
                <ul className="list-disc list-inside space-y-2 text-sm text-foreground/90 leading-relaxed">
                  {reviseTopics.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No specific weak topics flagged.</p>
              )}
            </div>

            <div className="p-5 bg-background border border-border space-y-3">
              <strong className="text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-300 block">
                Recommended Exercises
              </strong>
              {recommendedExercises.length > 0 ? (
                <ul className="list-disc list-inside space-y-2 text-sm text-foreground/90 leading-relaxed">
                  {recommendedExercises.map((ex, i) => (
                    <li key={i}>{ex}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Continue practicing mixed technical &amp; coding sets.
                </p>
              )}
            </div>

            <div className="p-5 bg-background border border-border space-y-3">
              <strong className="text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-[#fbbf24] block">
                Next Practice Target
              </strong>
              <div className="space-y-2.5 text-sm font-mono">
                <div className="flex justify-between gap-2 pb-2 border-b border-border">
                  <span className="text-muted-foreground">Next Difficulty</span>
                  <strong className="text-foreground">
                    {plan.suggestedNextDifficulty || interview.difficulty}
                  </strong>
                </div>
                <div className="flex justify-between gap-2 pb-2 border-b border-border">
                  <span className="text-muted-foreground">Suggested Field</span>
                  <strong className="text-foreground text-right">
                    {plan.suggestedField || interview.field}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Study Plan</span>
                  <strong className="text-foreground">
                    {plan.suggestedStudyDuration || "1–2 weeks"}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Row 7 — Question-Wise Detailed Analysis (Expandable Accordions) */}
      <section id="detailed-analysis" aria-label="Question-Wise Detailed Analysis" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl">Question-Wise Detailed Analysis</h2>
            <p className="text-xs font-mono text-muted-foreground mt-0.5">
              Expand any question to review your response, reference solution, test cases, and AI
              feedback
            </p>
          </div>
          {questionBreakdown.length > 1 && (
            <button
              type="button"
              onClick={() => toggleAllQuestions(!allExpanded)}
              className="px-4 py-1.5 rounded-full border border-border hover:bg-accent text-xs font-mono uppercase transition"
            >
              {allExpanded ? "Collapse All" : "Expand All"}
            </button>
          )}
        </div>

        <div className="space-y-3">
          {questionBreakdown.map((item, idx) => {
            const { question, answer, codingSubmission, evaluation } = item;
            const isOpen = Boolean(expandedQuestions[question._id]);
            const evFailed =
              evaluation?.evaluationStatus === "failed" ||
              evaluation?.evaluationStatus === "pending";

            return (
              <div key={question._id} className="bg-card border border-border overflow-hidden">
                {/* Accordion Header */}
                <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 hover:bg-foreground/[0.025] transition-colors">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleQuestion(question._id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <span className="text-xs font-mono uppercase text-[var(--accent-pink-text)]">
                      Question {idx + 1} • {question.topic} • {question.questionType}
                    </span>
                    <h3 className="text-lg sm:text-xl font-display mt-1 leading-snug">
                      {question.questionText}
                    </h3>
                  </button>

                  <div className="flex items-center gap-3 shrink-0">
                    {evFailed ? (
                      <button
                        type="button"
                        disabled={retryingId === evaluation._id}
                        onClick={() => handleRetryEvaluation(evaluation._id)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            retryingId === evaluation._id ? "animate-spin" : ""
                          }`}
                        />
                        Retry Evaluation
                      </button>
                    ) : (
                      <span className="px-3.5 py-1 border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 text-sm font-mono font-bold">
                        {evaluation?.overallScore ?? "Pending"} / 100
                      </span>
                    )}
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={isOpen ? `Collapse question ${idx + 1}` : `Expand question ${idx + 1}`}
                      onClick={() => toggleQuestion(question._id)}
                      className="p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <ChevronDown
                        className={`w-5 h-5 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Accordion Content */}
                {isOpen && (
                  <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-border space-y-5">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
                      <div className="p-4 bg-background border border-border space-y-2">
                        <strong className="font-mono text-xs uppercase text-muted-foreground block">
                          Your Submitted Answer
                        </strong>
                        <p className="whitespace-pre-wrap text-foreground leading-relaxed">
                          {answer?.finalAnswer || "(Skipped)"}
                        </p>
                        {answer?.originalTranscript &&
                          answer.originalTranscript !== answer.finalAnswer && (
                            <p className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground leading-relaxed">
                              <strong>Original Voice Transcript:</strong> {answer.originalTranscript}
                            </p>
                          )}
                      </div>

                      <div className="p-4 bg-background border border-border space-y-2.5">
                        <strong className="font-mono text-xs uppercase text-muted-foreground block">
                          Expected Reference Answer
                        </strong>
                        <p className="whitespace-pre-wrap text-foreground/90 leading-relaxed">
                          {question.expectedAnswer}
                        </p>
                        {(question.expectedTimeComplexity || question.expectedSpaceComplexity) && (
                          <div className="flex flex-wrap gap-4 pt-1 text-xs font-mono text-[var(--accent-pink-text)]">
                            {question.expectedTimeComplexity && (
                              <span>
                                Time: <strong>{question.expectedTimeComplexity}</strong>
                              </span>
                            )}
                            {question.expectedSpaceComplexity && (
                              <span>
                                Space: <strong>{question.expectedSpaceComplexity}</strong>
                              </span>
                            )}
                          </div>
                        )}
                        {question.referenceSolution && (
                          <details className="pt-1">
                            <summary className="cursor-pointer font-mono text-xs text-[var(--accent-pink-text)] font-semibold">
                              View Reference Solution
                            </summary>
                            <pre className="mt-2 p-3 bg-black text-emerald-300 overflow-x-auto max-w-full font-mono text-xs border border-border">
                              {question.referenceSolution}
                            </pre>
                          </details>
                        )}
                      </div>
                    </div>

                    {codingSubmission && (
                      <div className="p-4 bg-black text-white border border-border text-xs space-y-2.5 min-w-0 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-white/80">
                          <span>
                            Language: <strong>{codingSubmission.programmingLanguage}</strong> • Test
                            Cases Passed:{" "}
                            <strong>
                              {codingSubmission.testCasesPassed}/{codingSubmission.totalTestCases}
                            </strong>{" "}
                            ({codingSubmission.executionStatus})
                          </span>
                          {codingSubmission.executionTime != null && (
                            <span>Runtime: {codingSubmission.executionTime} ms</span>
                          )}
                        </div>
                        <pre className="p-3.5 bg-[oklch(0.09_0.008_260)] text-emerald-300 overflow-x-auto max-w-full font-mono border border-white/10">
                          {codingSubmission.sourceCode}
                        </pre>
                      </div>
                    )}

                    {evaluation && !evFailed && (
                      <div className="space-y-3 pt-3 border-t border-border">
                        <p className="text-sm sm:text-base text-foreground/90 leading-relaxed">
                          {evaluation.feedback}
                        </p>
                        {evaluation.suggestedImprovement && (
                          <p className="text-sm text-[var(--accent-pink-text)] font-mono">
                            <strong>Suggested Improvement:</strong>{" "}
                            {evaluation.suggestedImprovement}
                          </p>
                        )}
                        {(evaluation.recommendations || []).length > 0 && (
                          <div className="text-xs font-mono text-muted-foreground">
                            <strong>Recommended Topics:</strong>{" "}
                            {evaluation.recommendations.join(", ")}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1 text-xs">
                          {(evaluation.correctConcepts || []).map((c, i) => (
                            <span
                              key={`c-${i}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1 border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-mono"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> {c}
                            </span>
                          ))}
                          {(evaluation.missingConcepts || []).map((m, i) => (
                            <span
                              key={`m-${i}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1 border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-[#fbbf24] font-mono"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" /> Missing: {m}
                            </span>
                          ))}
                          {(evaluation.incorrectConcepts || []).map((inc, i) => (
                            <span
                              key={`i-${i}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1 border border-rose-500/30 bg-rose-500/10 text-rose-500 dark:text-rose-300 font-mono"
                            >
                              <XCircle className="w-3.5 h-3.5" /> {inc}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <p className="text-xs font-mono text-muted-foreground text-center pt-2">
        Disclaimer: Performance reports provide AI-assisted practice feedback and should not be used
        as definitive hiring decisions.
      </p>
    </div>
  );
}
