import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ALLOWED_QUESTION_COUNTS,
  DIFFICULTY_LEVELS,
  INTERVIEW_CATEGORIES,
  QUESTION_COUNT_OPTIONS,
  TECHNICAL_FIELDS,
  estimateInterviewMinutes,
} from "../utils/fields";
import { getApiErrorMessage, interviewAPI, resumeAPI } from "../services/api";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";

const STEPS = [
  "Technical Field",
  "Category",
  "Difficulty",
  "Question Count",
  "Resume (Optional)",
  "Summary",
];

export function InterviewSetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const { user } = useAuth();

  let cachedSetup = null;
  try {
    const raw = sessionStorage.getItem("pendingInterviewConfig");
    if (raw) cachedSetup = JSON.parse(raw);
  } catch {
    cachedSetup = null;
  }

  const initialField =
    TECHNICAL_FIELDS.find((f) => f.id === searchParams.get("field"))?.id ||
    TECHNICAL_FIELDS.find((f) => f.id === cachedSetup?.field)?.id ||
    user?.preferredField ||
    TECHNICAL_FIELDS[0].id;
  const initialCategory =
    INTERVIEW_CATEGORIES.find((c) => c.id === cachedSetup?.category)?.id ||
    INTERVIEW_CATEGORIES[0].id;
  const initialDifficulty =
    DIFFICULTY_LEVELS.find((d) => d.id === cachedSetup?.difficulty)?.id ||
    DIFFICULTY_LEVELS[1].id;
  const initialCount = ALLOWED_QUESTION_COUNTS.includes(Number(cachedSetup?.numberOfQuestions))
    ? Number(cachedSetup.numberOfQuestions)
    : 5;

  const [step, setStep] = useState(0);
  const [field, setField] = useState(initialField);
  const [category, setCategory] = useState(initialCategory);
  const [difficulty, setDifficulty] = useState(initialDifficulty);
  const [numberOfQuestions, setNumberOfQuestions] = useState(initialCount);
  const [resumes, setResumes] = useState([]);
  const [selectedResumeId, setSelectedResumeId] = useState(cachedSetup?.resumeId || "");
  const [uploadingResume, setUploadingResume] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    resumeAPI
      .list()
      .then((res) => setResumes(res.data.resumes || []))
      .catch(() => {});
  }, []);

  const handleResumeUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingResume(true);
    setError("");
    try {
      const res = await resumeAPI.upload(file);
      const uploaded = res.data.resume;
      setResumes((prev) => [uploaded, ...prev]);
      setSelectedResumeId(uploaded._id);
      showToast("Resume analyzed and attached successfully.", "success");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Resume upload failed.");
      setError(msg);
      showToast(msg, "error");
    } finally {
      setUploadingResume(false);
      e.target.value = "";
    }
  };

  const handleDeleteResume = async (id) => {
    try {
      await resumeAPI.remove(id);
      setResumes((prev) => prev.filter((r) => r._id !== id));
      if (selectedResumeId === id) setSelectedResumeId("");
      showToast("Resume deleted.", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to delete resume."), "error");
    }
  };

  const safeQuestionCount = ALLOWED_QUESTION_COUNTS.includes(Number(numberOfQuestions))
    ? Number(numberOfQuestions)
    : 5;
  const selectedResume = resumes.find((r) => r._id === selectedResumeId) || null;
  const selectedFieldObj = TECHNICAL_FIELDS.find((f) => f.id === field);
  const selectedCountOption =
    QUESTION_COUNT_OPTIONS.find((opt) => opt.count === safeQuestionCount) ||
    QUESTION_COUNT_OPTIONS[1];
  const estimatedMinutes = estimateInterviewMinutes(safeQuestionCount, category);

  const canStart =
    category !== "Resume-Based Interview" ||
    Boolean(selectedResumeId) ||
    (user?.skills && user.skills.length > 0);

  const handleContinueToDeviceCheck = async () => {
    if (!canStart) {
      setError("Resume-Based Interview requires an uploaded resume or skills in your profile.");
      return;
    }
    setError("");
    setGenerating(true);
    try {
      const configKey = JSON.stringify({
        field,
        category,
        difficulty,
        numberOfQuestions: safeQuestionCount,
        resumeId: selectedResumeId || null,
      });
      const cachedRaw = sessionStorage.getItem("pendingInterviewConfig");
      let interviewId = null;
      if (cachedRaw) {
        try {
          const parsed = JSON.parse(cachedRaw);
          if (parsed?.interviewId && parsed?.configKey === configKey) {
            try {
              const statusRes = await interviewAPI.getGenerationStatus(parsed.interviewId);
              const existingStatus = statusRes.data?.generationStatus;
              const existingInterviewStatus = statusRes.data?.interview?.status;
              if (
                existingStatus !== "cancelled" &&
                (existingInterviewStatus === "configured" || existingInterviewStatus === "ready")
              ) {
                interviewId = parsed.interviewId;
              }
            } catch {
              interviewId = null;
            }
          } else if (parsed?.interviewId && parsed?.configKey !== configKey) {
            interviewAPI.cancelGeneration(parsed.interviewId).catch(() => {});
            sessionStorage.removeItem("pendingInterviewConfig");
          }
        } catch {
          sessionStorage.removeItem("pendingInterviewConfig");
        }
      }

      if (!interviewId) {
        const createRes = await interviewAPI.create({
          field,
          category,
          difficulty,
          numberOfQuestions: safeQuestionCount,
          resumeId: selectedResumeId || null,
        });
        interviewId = createRes.data.interview._id;
        sessionStorage.setItem(
          "pendingInterviewConfig",
          JSON.stringify({
            configKey,
            interviewId,
            field,
            category,
            difficulty,
            numberOfQuestions: safeQuestionCount,
            resumeId: selectedResumeId || "",
          })
        );
      }

      navigate(`/interview/${interviewId}/device-check`);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to save interview configuration.");
      setError(msg);
      showToast(msg, "error");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-4 border-b border-border">
        <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
          <span className="w-6 h-px bg-foreground/30" /> Session Setup
        </span>
        <h1 className="text-3xl sm:text-4xl font-display tracking-tight">
          Configure Mock Interview
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Customize your technical domain, category, difficulty, and personalization options.
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx <= step && setStep(idx)}
            className={`px-3 py-2.5 text-left border text-xs transition relative ${
              idx === step
                ? "border-foreground bg-foreground/[0.06] text-foreground font-medium"
                : idx < step
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : "border-border text-muted-foreground"
            }`}
          >
            <span className="block font-mono text-[10px] opacity-75">
              {String(idx + 1).padStart(2, "0")}
            </span>
            <span className="truncate block">{label}</span>
            {idx === step && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#eca8d6]" />
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-mono">
          {error}
        </div>
      )}

      {/* Step Card */}
      <div className="bg-card border border-border p-6 sm:p-8">
        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-display">1. Select Technical Field</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {TECHNICAL_FIELDS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setField(item.id)}
                  className={`text-left p-5 border transition relative ${
                    field === item.id
                      ? "border-foreground bg-foreground/[0.05]"
                      : "border-border bg-background hover:border-foreground/35"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl">{item.name}</h3>
                    {field === item.id && (
                      <CheckCircle2 className="w-5 h-5 text-[var(--accent-pink-text)]" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{item.shortDesc}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {item.topics.slice(0, 6).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 border border-border bg-card text-[11px] font-mono text-muted-foreground"
                      >
                        {t}
                      </span>
                    ))}
                    {item.topics.length > 6 && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        +{item.topics.length - 6} more
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-display">2. Select Interview Category</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {INTERVIEW_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`text-left p-5 border transition ${
                    category === cat.id
                      ? "border-foreground bg-foreground/[0.05]"
                      : "border-border bg-background hover:border-foreground/35"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl">{cat.name}</h3>
                    {category === cat.id && (
                      <CheckCircle2 className="w-5 h-5 text-[var(--accent-pink-text)]" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    {cat.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-display">3. Select Difficulty Level</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {DIFFICULTY_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setDifficulty(lvl.id)}
                  className={`text-left p-5 border transition ${
                    difficulty === lvl.id
                      ? "border-foreground bg-foreground/[0.05]"
                      : "border-border bg-background hover:border-foreground/35"
                  }`}
                >
                  <span
                    className={`inline-block text-[10px] font-mono uppercase px-2 py-0.5 border mb-3 ${
                      difficulty === lvl.id
                        ? "border-[#eca8d6]/40 bg-[#eca8d6]/15 text-[var(--accent-pink-text)]"
                        : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {lvl.badge}
                  </span>
                  <h3 className="font-display text-xl">{lvl.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    {lvl.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-display">4. Select Interview Length</h2>
              <p className="text-xs font-mono text-muted-foreground mt-1">
                Choose a preset session length. Estimated duration adapts to {category}.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {QUESTION_COUNT_OPTIONS.map((opt) => {
                const selected = Number(numberOfQuestions) === opt.count;
                const mins = estimateInterviewMinutes(opt.count, category);
                return (
                  <button
                    key={opt.count}
                    type="button"
                    onClick={() => setNumberOfQuestions(opt.count)}
                    className={`text-left p-5 border transition flex flex-col justify-between relative ${
                      selected
                        ? "border-foreground bg-foreground/[0.05]"
                        : "border-border bg-background hover:border-foreground/35"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span
                          className={`text-[10px] font-mono uppercase px-2.5 py-0.5 border ${
                            selected
                              ? "border-foreground bg-foreground text-background"
                              : "border-border bg-card text-muted-foreground"
                          }`}
                        >
                          {opt.badge}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-5 h-5 text-[var(--accent-pink-text)] shrink-0" />
                        )}
                      </div>
                      <div className="text-3xl font-display">{opt.count} Questions</div>
                      <div className="text-sm font-medium text-[var(--accent-pink-text)] mt-0.5">
                        {opt.label}
                      </div>
                      <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-border text-xs font-mono text-muted-foreground">
                      Est. duration: <strong className="text-foreground">~{mins} min</strong>
                    </div>
                    {selected && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#eca8d6]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-display">5. Resume Upload (Optional)</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Upload a PDF or DOCX resume to personalize questions around your projects and
                skills.
                {category === "Resume-Based Interview" && (
                  <span className="text-amber-500 dark:text-[#fbbf24] font-semibold">
                    {" "}
                    Required for Resume-Based Interview (unless profile skills exist).
                  </span>
                )}
              </p>
            </div>

            <label className="flex flex-col items-center justify-center p-8 border border-dashed border-border hover:border-foreground/50 cursor-pointer transition bg-background">
              {uploadingResume ? (
                <div className="flex items-center gap-2 text-[var(--accent-pink-text)] text-sm font-mono">
                  <Loader2 className="w-5 h-5 animate-spin" /> Extracting skills and projects...
                </div>
              ) : (
                <>
                  <Upload className="w-7 h-7 text-[var(--accent-pink-text)] mb-2" />
                  <span className="text-sm font-medium">
                    Click to upload PDF or DOCX (max 5MB)
                  </span>
                  <span className="text-xs font-mono text-muted-foreground mt-1">
                    Contact details are automatically redacted before AI analysis
                  </span>
                </>
              )}
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={handleResumeUpload}
                disabled={uploadingResume}
              />
            </label>

            {resumes.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  Saved Resumes
                </p>
                {resumes.map((r) => (
                  <div
                    key={r._id}
                    className={`flex items-center justify-between p-3.5 border transition ${
                      selectedResumeId === r._id
                        ? "border-foreground bg-foreground/[0.05]"
                        : "border-border bg-background"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedResumeId(selectedResumeId === r._id ? "" : r._id)
                      }
                      className="flex items-center gap-3 text-left flex-1 min-w-0"
                    >
                      <FileText className="w-5 h-5 text-[var(--accent-pink-text)] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{r.fileName}</p>
                        <p className="text-xs font-mono text-muted-foreground truncate">
                          Skills: {(r.extractedSkills || []).slice(0, 6).join(", ") || "Parsed"}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteResume(r._id)}
                      className="p-2 text-rose-500 dark:text-rose-300 hover:bg-rose-500/10"
                      aria-label="Delete resume"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <h2 className="text-2xl font-display">6. Interview Summary</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { label: "Technical Field", value: selectedFieldObj?.name || field },
                { label: "Interview Category", value: category },
                { label: "Difficulty Level", value: difficulty },
                { label: "Number of Questions", value: selectedCountOption.title },
                { label: "Estimated Duration", value: `~${estimatedMinutes} minutes` },
                {
                  label: "Resume Personalization",
                  value: selectedResume ? `Attached (${selectedResume.fileName})` : "Not attached",
                },
              ].map((row) => (
                <div key={row.label} className="p-4 bg-background border border-border">
                  <span className="text-[11px] font-mono uppercase text-muted-foreground block">
                    {row.label}
                  </span>
                  <span className="text-sm font-medium mt-1 block">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="mt-8 pt-6 border-t border-border flex items-center justify-between">
          <button
            type="button"
            disabled={step === 0 || generating}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-border hover:bg-accent disabled:opacity-40 text-xs sm:text-sm font-medium transition"
          >
            <ChevronLeft className="w-4 h-4" /> Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-foreground hover:bg-foreground/90 text-background text-xs sm:text-sm font-semibold transition"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={generating || !canStart}
              onClick={handleContinueToDeviceCheck}
              className="inline-flex items-center gap-2 px-7 py-2.5 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-50 text-background text-xs sm:text-sm font-semibold transition"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Configuration...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Continue to Device Check</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
