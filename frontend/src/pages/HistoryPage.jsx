import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsPDF } from "jspdf";
import { Download, Eye, PlayCircle, Search, Trash2 } from "lucide-react";
import { getApiErrorMessage, interviewAPI, reportAPI } from "../services/api";
import { DIFFICULTY_LEVELS, TECHNICAL_FIELDS } from "../utils/fields";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../context/ToastContext";

export function HistoryPage() {
  const { showToast } = useToast();
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [filters, setFilters] = useState({
    search: "",
    field: "all",
    difficulty: "all",
    fromDate: "",
    toDate: "",
    sortBy: "recent",
  });

  const loadHistory = useCallback(() => {
    setLoading(true);
    interviewAPI
      .history(filters)
      .then((res) => setInterviews(res.data.interviews || []))
      .catch((err) => showToast(getApiErrorMessage(err, "Failed to load history."), "error"))
      .finally(() => setLoading(false));
  }, [filters, showToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleDownloadReport = async (interviewId) => {
    try {
      const res = await reportAPI.download(interviewId);
      const { interview, report, questions, candidateName, disclaimer } = res.data;
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      let y = 44;
      const addLine = (text, size = 10, bold = false) => {
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(size);
        for (const line of doc.splitTextToSize(String(text || ""), 515)) {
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
      addLine(`Candidate: ${candidateName}`, 11);
      addLine(`${interview.field} | ${interview.category} | ${interview.difficulty}`, 11);
      addLine(`Overall Score: ${report.overallScore}/100 (${report.performanceGrade})`, 12, true);
      addLine(report.executiveFeedback || "", 10);
      (questions || []).forEach((q) => {
        addLine(`Q${q.order} (${q.topic}): ${q.questionText}`, 11, true);
        addLine(`Answer: ${q.submittedAnswer || "(Skipped)"}`, 10);
        addLine(`Score: ${q.evaluation?.overallScore ?? "Pending"}/100`, 10);
      });
      addLine(disclaimer, 9);
      doc.save(`qubiq-ai-report-${interviewId}.pdf`);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to download report."), "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await interviewAPI.remove(deleteTarget._id);
      setInterviews((prev) => prev.filter((i) => i._id !== deleteTarget._id));
      showToast("Interview record deleted.", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to delete interview."), "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-border">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
            <span className="w-6 h-px bg-foreground/30" /> Archive
          </span>
          <h1 className="text-3xl sm:text-4xl font-display tracking-tight">Interview History</h1>
          <p className="text-sm text-muted-foreground">
            Review past sessions, reopen saved performance reports, or manage records
          </p>
        </div>
        <Link
          to="/interview/new"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-foreground hover:bg-foreground/90 text-background text-xs font-semibold transition"
        >
          <PlayCircle className="w-4 h-4" /> Start New Interview
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-card border border-border p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search field, category, or difficulty..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
          />
        </div>

        <select
          value={filters.field}
          onChange={(e) => setFilters((f) => ({ ...f, field: e.target.value }))}
          className="px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="all">All Fields</option>
          {TECHNICAL_FIELDS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <select
          value={filters.difficulty}
          onChange={(e) => setFilters((f) => ({ ...f, difficulty: e.target.value }))}
          className="px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="all">All Difficulties</option>
          {DIFFICULTY_LEVELS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={filters.fromDate}
          onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value }))}
          className="px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
          aria-label="Filter from date"
        />
        <input
          type="date"
          value={filters.toDate}
          onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value }))}
          className="px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
          aria-label="Filter to date"
        />

        <select
          value={filters.sortBy}
          onChange={(e) => setFilters((f) => ({ ...f, sortBy: e.target.value }))}
          className="px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
        >
          <option value="recent">Most Recent</option>
          <option value="score_desc">Highest Score</option>
          <option value="score_asc">Lowest Score</option>
        </select>
      </div>

      {/* Records */}
      <div className="bg-card border border-border overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs font-mono text-muted-foreground">
            Loading interview history...
          </div>
        ) : interviews.length === 0 ? (
          <div className="p-10 text-center text-xs font-mono text-muted-foreground">
            No interview sessions match your filters.
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-border">
              {interviews.map((item) => (
                <div key={item._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-lg truncate">{item.field}</div>
                      <div className="text-xs font-mono text-muted-foreground">
                        {item.category} • {item.difficulty}
                      </div>
                    </div>
                    <span className="font-display text-xl text-[var(--accent-pink-text)] shrink-0">
                      {item.overallScore !== null ? `${item.overallScore}%` : "—"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-muted-foreground">
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                    <span>
                      {item.questionsAttempted}/{item.numberOfQuestions} Qs •{" "}
                      {item.performanceGrade || item.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    {item.status === "completed" ? (
                      <>
                        <Link
                          to={`/reports/${item._id}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-foreground text-background text-xs font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> Report
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDownloadReport(item._id)}
                          className="p-2 border border-border text-emerald-500 dark:text-emerald-300"
                          aria-label="Download PDF report"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <Link
                        to={`/interview/${item._id}/live`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full border border-border text-xs font-semibold"
                      >
                        Resume
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="p-2 border border-border text-rose-500 dark:text-rose-300"
                      aria-label="Delete interview"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-background border-b border-border text-muted-foreground font-mono text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Field &amp; Category</th>
                    <th className="px-4 py-3">Difficulty</th>
                    <th className="px-4 py-3">Questions</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {interviews.map((item) => (
                    <tr key={item._id} className="hover:bg-foreground/[0.025] transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{item.field}</div>
                        <div className="text-xs font-mono text-muted-foreground">{item.category}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{item.difficulty}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {item.questionsAttempted} / {item.numberOfQuestions}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {item.duration ? `${Math.max(1, Math.round(item.duration / 60))}m` : "—"}
                      </td>
                      <td className="px-4 py-3 font-display text-lg text-[var(--accent-pink-text)]">
                        {item.overallScore !== null ? `${item.overallScore}%` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 border border-border bg-background font-mono text-[11px] capitalize">
                          {item.performanceGrade || item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {item.status === "completed" ? (
                          <>
                            <Link
                              to={`/reports/${item._id}`}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-semibold transition"
                            >
                              <Eye className="w-3.5 h-3.5" /> Report
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleDownloadReport(item._id)}
                              className="p-1.5 text-emerald-500 dark:text-emerald-300 hover:bg-emerald-500/10 transition"
                              aria-label="Download PDF report"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <Link
                            to={`/interview/${item._id}/live`}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-border hover:bg-accent text-xs font-semibold transition"
                          >
                            Resume
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-rose-500 dark:text-rose-300 hover:bg-rose-500/10 transition"
                          aria-label="Delete interview"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Interview Record?"
        message="This will permanently delete the interview, answers, evaluations, and saved performance report."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
