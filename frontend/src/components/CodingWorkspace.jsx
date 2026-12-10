import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Eye,
  EyeOff,
  FileText,
  GripHorizontal,
  GripVertical,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Sun,
  Terminal,
  User,
  Video,
  Wand2,
  XCircle,
} from "lucide-react";
import { DEFAULT_STARTER_TEMPLATES, PROGRAMMING_LANGUAGES } from "../utils/fields";
import { codeAPI, getApiErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import { Button } from "./ui/button";

function buildStarterMap(question) {
  return {
    python: question.starterCode?.python || DEFAULT_STARTER_TEMPLATES.python,
    javascript: question.starterCode?.javascript || DEFAULT_STARTER_TEMPLATES.javascript,
    java: question.starterCode?.java || DEFAULT_STARTER_TEMPLATES.java,
    c: question.starterCode?.c || DEFAULT_STARTER_TEMPLATES.c,
    cpp: question.starterCode?.cpp || DEFAULT_STARTER_TEMPLATES.cpp,
  };
}

function loadQuestionDraft(interviewId, questionId, fallbackLang, starterMap) {
  try {
    const raw = sessionStorage.getItem(`coding_drafts_${interviewId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      const qDraft = parsed?.[questionId];
      if (qDraft && typeof qDraft === "object") {
        return {
          language: qDraft.language || fallbackLang,
          codeByLang: { ...starterMap, ...(qDraft.codeByLang || {}) },
          explanation: typeof qDraft.explanation === "string" ? qDraft.explanation : "",
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { language: fallbackLang, codeByLang: starterMap, explanation: "" };
}

function saveQuestionDraft(interviewId, questionId, language, codeByLang, explanation) {
  try {
    const key = `coding_drafts_${interviewId}`;
    const raw = sessionStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[questionId] = { language, codeByLang, explanation };
    sessionStorage.setItem(key, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

function normalizeCodeForComparison(code, language = "python") {
  if (!code) return "";
  let noComments = code;
  if (language === "python") {
    noComments = code.replace(
      /("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|#[^\n]*/g,
      (m, strLit) => strLit || ""
    );
  } else {
    noComments = code.replace(
      /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      (m, strLit) => strLit || ""
    );
  }
  return noComments.replace(/\s+/g, "");
}

function isMeaningfulImplementation(candidateCode, starterCode, language, defaultStarter) {
  const normCand = normalizeCodeForComparison(candidateCode, language);
  if (!normCand) return false;

  const canonicalCand = normCand.replace(/publicclassSolution/g, "classSolution");
  for (const ref of [starterCode, defaultStarter]) {
    if (ref) {
      const canonicalRef = normalizeCodeForComparison(ref, language).replace(
        /publicclassSolution/g,
        "classSolution"
      );
      if (canonicalCand === canonicalRef) return false;
    }
  }

  if (language === "python") {
    if (canonicalCand.endsWith(":pass") || canonicalCand.endsWith(":...")) {
      return false;
    }
  } else {
    if (
      /\)\{(return;|return0;|return0L;|return0\.0;|returnfalse;|return"";|return\{\};|returnNULL;|returnnewint\[0\];|returnnewint\[0\]\[0\];|returnnewString\[0\];)?\}(\};?)?$/.test(
        canonicalCand
      )
    ) {
      return false;
    }
  }
  return true;
}

function formatSourceCode(source, language) {
  if (!source) return "";
  const lines = source.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, ""));
  if (language === "python") {
    return lines.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
  }
  let indent = 0;
  const formatted = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      formatted.push("");
      continue;
    }
    if (trimmed.startsWith("}") || trimmed.startsWith("};")) {
      indent = Math.max(0, indent - 1);
    }
    formatted.push("    ".repeat(indent) + trimmed);
    if (trimmed.endsWith("{") && !trimmed.startsWith("//")) {
      indent += 1;
    }
  }
  return formatted.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

function formatCaseBlock(rawValue) {
  if (!rawValue && rawValue !== 0) return "(empty)";
  const text = String(rawValue).trim();
  if (!text) return "(empty)";
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length <= 1) return text;
  return lines.join("\n");
}

function getExecutionStatusTone(statusText = "") {
  const s = String(statusText).toLowerCase();
  if (s.includes("accepted") || s === "passed") {
    return "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300";
  }
  if (s.includes("time limit")) {
    return "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300";
  }
  if (s.includes("error") || s.includes("fail")) {
    return "border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-300";
  }
  return "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300";
}

export function CodingWorkspace({
  interviewId,
  question,
  isFinalQuestion = false,
  onBeforeFinalSubmit,
  onFinalSubmitError,
  onSubmitted,
  onSkip,
  submittingOuter,
  elapsedSeconds,
  speechHook,
  accessibilityMode,
  videoRef,
  camOn,
  micOn,
  audioActive,
  isAiSpeaking = false,
  appTheme = "dark",
  toggleCameraTrack,
  toggleMicTrack,
}) {
  const { showToast } = useToast();

  const initialLang =
    PROGRAMMING_LANGUAGES.find((l) => l.id === question.suggestedLanguage)?.id || "python";

  const starterMap = buildStarterMap(question);
  const initialDraft = loadQuestionDraft(interviewId, question._id, initialLang, starterMap);

  const [language, setLanguage] = useState(initialDraft.language);
  const [codeByLang, setCodeByLang] = useState(initialDraft.codeByLang);
  const [editorThemeOverride, setEditorThemeOverride] = useState(null);
  const [focusMode, setFocusMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Split width (40% left default) & compact console sizing to maximize Code Editor height
  const [leftWidthPct, setLeftWidthPct] = useState(40);
  const [problemCollapsed, setProblemCollapsed] = useState(false);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [consoleHeight, setConsoleHeight] = useState(() =>
    typeof window !== "undefined" && window.innerHeight >= 860
      ? 88
      : typeof window !== "undefined" && window.innerHeight >= 760
        ? 66
        : 56
  );

  const [customInput, setCustomInput] = useState("");
  const [consoleTab, setConsoleTab] = useState("cases"); // cases | custom | output
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [explanation, setExplanation] = useState(initialDraft.explanation);
  const [hasRecordedExplanation, setHasRecordedExplanation] = useState(false);
  const [submitWarning, setSubmitWarning] = useState("");

  const editorRef = useRef(null);
  const editorContainerRef = useRef(null);
  const workspaceContainerRef = useRef(null);
  const rightColumnRef = useRef(null);

  const effectiveEditorTheme =
    editorThemeOverride || (appTheme === "dark" ? "vs-dark" : "light");

  useEffect(() => {
    const lang =
      PROGRAMMING_LANGUAGES.find((l) => l.id === question.suggestedLanguage)?.id || "python";
    const starters = buildStarterMap(question);
    const restored = loadQuestionDraft(interviewId, question._id, lang, starters);
    setLanguage(restored.language);
    setCodeByLang(restored.codeByLang);
    setRunResult(null);
    setCustomInput("");
    setSubmitWarning("");
    setHasRecordedExplanation(false);
    setExplanation(restored.explanation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewId, question._id]);

  useEffect(() => {
    if (question?._id) {
      saveQuestionDraft(interviewId, question._id, language, codeByLang, explanation);
    }
  }, [interviewId, question?._id, language, codeByLang, explanation]);

  // Keep Monaco automatically laid out when surrounding containers resize or collapse
  useEffect(() => {
    const el = editorContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      editorRef.current?.layout?.();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreen, focusMode, consoleCollapsed, problemCollapsed]);

  const startHorizontalDrag = (e) => {
    e.preventDefault();
    const container = workspaceContainerRef.current;
    if (!container) return;

    const onMove = (ev) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.max(25, Math.min(58, Math.round(pct * 10) / 10)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startConsoleVerticalDrag = (e) => {
    e.preventDefault();
    const col = rightColumnRef.current;
    if (!col) return;
    if (consoleCollapsed) setConsoleCollapsed(false);

    const startY = e.clientY;
    const startHeight = consoleHeight;

    const onMove = (ev) => {
      const delta = startY - ev.clientY;
      const maxAllow = Math.max(150, Math.round(col.getBoundingClientRect().height * 0.52));
      setConsoleHeight(Math.max(52, Math.min(maxAllow, startHeight + delta)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const currentCode = codeByLang[language] ?? "";

  const handleCodeChange = (val) => {
    setSubmitWarning("");
    setCodeByLang((prev) => ({ ...prev, [language]: val ?? "" }));
  };

  const handleReset = () => {
    const starter = question.starterCode?.[language] || DEFAULT_STARTER_TEMPLATES[language];
    setCodeByLang((prev) => ({ ...prev, [language]: starter }));
    showToast(`Reset ${language} template to starter code.`, "info");
  };

  const handleFormatCode = async () => {
    const action = editorRef.current?.getAction?.("editor.action.formatDocument");
    if (action && language === "javascript") {
      await action.run();
      return;
    }
    const formatted = formatSourceCode(currentCode, language);
    handleCodeChange(formatted);
    showToast("Code formatted.", "success");
  };

  const handleRunCode = async () => {
    const usingCustom = consoleTab === "custom";
    setRunning(true);
    setConsoleCollapsed(false);
    setConsoleTab("output");
    try {
      const res = await codeAPI.run({
        interviewId,
        questionId: question._id,
        programmingLanguage: language,
        sourceCode: currentCode,
        customInput: usingCustom ? customInput : "",
      });
      setRunResult(res.data);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Code execution failed.");
      setRunResult({ error: msg });
      showToast(msg, "error");
    } finally {
      setRunning(false);
    }
  };

  const handleSubmitCode = async () => {
    const starterForLang = question.starterCode?.[language] || "";
    const defaultForLang = DEFAULT_STARTER_TEMPLATES[language] || "";
    if (!isMeaningfulImplementation(currentCode, starterForLang, language, defaultForLang)) {
      const warnMsg = "Please implement your solution before submitting.";
      setSubmitWarning(warnMsg);
      showToast(warnMsg, "error");
      return;
    }
    setSubmitWarning("");
    speechHook.stop({ permanent: isFinalQuestion });
    if (isFinalQuestion) {
      onBeforeFinalSubmit?.();
    }
    setSubmitting(true);
    try {
      const res = await codeAPI.submit({
        interviewId,
        questionId: question._id,
        programmingLanguage: language,
        sourceCode: currentCode,
        explanation,
        answerDuration: elapsedSeconds,
      });
      showToast(
        `Code submitted! Passed ${res.data.submission.testCasesPassed}/${res.data.submission.totalTestCases} test cases.`,
        "success"
      );
      onSubmitted(res.data);
    } catch (err) {
      const errMsg = getApiErrorMessage(err, "Code submission failed.");
      setSubmitWarning(errMsg);
      showToast(errMsg, "error");
      if (isFinalQuestion) {
        onFinalSubmitError?.(errMsg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleExplanationRecording = () => {
    if (speechHook.isListening) {
      speechHook.stop();
      return;
    }
    setHasRecordedExplanation(true);
    speechHook.start((finalSegment) => {
      // Append only finalized speech segments so manual edits inside textarea are never overwritten
      setExplanation((prev) => (prev ? `${prev} ${finalSegment}` : finalSegment));
    });
  };

  const handleClearExplanation = () => {
    setExplanation("");
    if (!speechHook.isListening) {
      setHasRecordedExplanation(false);
    }
  };

  const isWaveActive = Boolean(isAiSpeaking || (audioActive && micOn && !accessibilityMode));
  const micListeningWave = Boolean(audioActive && micOn && !accessibilityMode);

  const consoleStatusChip = runResult?.error
    ? { label: "Error", tone: getExecutionStatusTone("error") }
    : runResult?.execution
      ? {
          label: runResult.execution.statusDescription || "Executed",
          tone: getExecutionStatusTone(runResult.execution.statusDescription),
        }
      : runResult
        ? {
            label: `${runResult.executionStatus || "Completed"} · ${runResult.testCasesPassed}/${runResult.totalTestCases}`,
            tone: getExecutionStatusTone(
              runResult.testCasesPassed === runResult.totalTestCases
                ? "accepted"
                : runResult.executionStatus
            ),
          }
        : null;

  const panelClass =
    "bg-card border border-[rgba(0,0,0,0.2)] dark:border-[rgba(255,255,255,0.4)] rounded-[12px] shadow-sm overflow-hidden flex flex-col";
  const panelHeaderClass =
    "shrink-0 bg-muted/70 border-b border-border/80 px-4 py-2.5 flex items-center justify-between gap-2";

  return (
    <div
      ref={workspaceContainerRef}
      className={
        fullscreen
          ? "fixed inset-0 z-50 bg-background text-foreground p-4 flex flex-col font-sans"
          : "flex-1 min-h-0 flex flex-col lg:flex-row gap-4 lg:gap-0 p-4 bg-background text-foreground font-sans overflow-y-auto lg:overflow-hidden"
      }
    >
      {/* LEFT COLUMN (40% default): Problem Description + Live Interview */}
      <div
        style={!fullscreen && !focusMode ? { flexBasis: `${leftWidthPct}%` } : undefined}
        className={
          fullscreen || focusMode
            ? "hidden"
            : "lg:shrink-0 lg:min-w-[300px] flex flex-col gap-4 min-h-0 lg:h-full"
        }
      >
        {/* Panel 1: Problem Description */}
        <section
          aria-label="Problem Description"
          className={`${
            problemCollapsed ? "shrink-0" : "flex-1 min-h-[220px] lg:min-h-0"
          } ${panelClass}`}
        >
          <div className={panelHeaderClass}>
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-[15px] sm:text-base font-semibold text-foreground">
                Problem Description
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setProblemCollapsed((c) => !c)}
              aria-expanded={!problemCollapsed}
              aria-label={problemCollapsed ? "Expand problem" : "Collapse problem"}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition"
            >
              {problemCollapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>

          {!problemCollapsed && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {question.topic} · {question.difficulty}
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight leading-snug text-foreground">
                    {question.problemTitle || "Coding Problem"}
                  </h3>
                  <p className="text-sm text-foreground/90 mt-1.5 whitespace-pre-line leading-relaxed">
                    {question.questionText}
                  </p>
                </div>

                {(question.inputFormat || question.outputFormat) && (
                  <div className="space-y-2.5 text-sm">
                    {question.inputFormat && (
                      <div className="p-3 rounded-[10px] bg-muted/45 border border-border">
                        <div className="font-semibold text-xs text-foreground mb-1">
                          Input Format
                        </div>
                        <p className="text-muted-foreground leading-relaxed text-xs sm:text-sm">
                          {question.inputFormat}
                        </p>
                      </div>
                    )}
                    {question.outputFormat && (
                      <div className="p-3 rounded-[10px] bg-muted/45 border border-border">
                        <div className="font-semibold text-xs text-foreground mb-1">
                          Output Format
                        </div>
                        <p className="text-muted-foreground leading-relaxed text-xs sm:text-sm">
                          {question.outputFormat}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {question.sampleTestCases?.length > 0 && (
                  <div className="space-y-2.5">
                    {question.sampleTestCases.map((tc, i) => (
                      <div
                        key={i}
                        className="p-3.5 rounded-[10px] bg-muted/45 border border-border space-y-2"
                      >
                        <div className="text-sm font-semibold text-foreground">Example {i + 1}</div>
                        <div className="space-y-1.5 text-xs sm:text-sm font-mono">
                          <div className="text-foreground/90 whitespace-pre-wrap break-words">
                            <span className="font-sans font-medium text-muted-foreground mr-1.5">
                              Input:
                            </span>
                            {formatCaseBlock(tc.input)}
                          </div>
                          <div className="text-foreground whitespace-pre-wrap break-words">
                            <span className="font-sans font-medium text-muted-foreground mr-1.5">
                              Output:
                            </span>
                            {tc.expectedOutput || "(empty)"}
                          </div>
                        </div>
                        {tc.explanation && (
                          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                            <strong className="text-foreground font-medium">Explanation:</strong>{" "}
                            {tc.explanation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {question.constraints?.length > 0 && (
                  <div className="p-3.5 rounded-[10px] bg-muted/45 border border-border">
                    <h4 className="text-sm font-semibold text-foreground mb-1.5">Constraints</h4>
                    <ul className="list-disc list-inside text-xs sm:text-[13px] text-muted-foreground space-y-1 font-mono">
                      {question.constraints.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div className="shrink-0 px-4 py-1.5 border-t border-border/60 bg-muted/30 text-xs text-muted-foreground">
                &#8597; Independent scrolling
              </div>
            </>
          )}
        </section>

        {/* Panel 2: Live Interview — Bottom Left (Compact 132–140px) */}
        <section
          aria-label="Interview Room"
          className={`shrink-0 lg:h-[132px] [@media(min-height:800px)]:lg:h-[140px] ${panelClass} justify-between`}
        >
          <div className={`${panelHeaderClass} py-1.5 px-3.5`}>
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-primary shrink-0" />
              <h3 className="text-[14px] sm:text-[15px] font-semibold text-foreground">
                Live Interview
              </h3>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {accessibilityMode ? "Text Only" : "Live"}
            </span>
          </div>

          <div className="p-2 flex-1 flex items-center gap-2.5 min-h-0">
            <div className="grid grid-cols-2 gap-2.5 flex-1 h-full min-h-0">
              {/* Left Tile: AI Interviewer */}
              <div className="rounded-[10px] bg-muted/45 border border-border px-2.5 py-1.5 flex flex-col items-center justify-center gap-1 h-full min-h-[64px] max-h-[84px]">
                <div
                  className="flex items-center gap-1 h-4"
                  aria-label={isWaveActive ? "Audio active" : "Audio idle"}
                >
                  {[0.4, 0.75, 1, 0.7, 0.45].map((scale, idx) => (
                    <span
                      key={idx}
                      className={`w-1 rounded-full transition-all ${
                        isWaveActive
                          ? "bg-primary h-full animate-wave-bar"
                          : "bg-muted-foreground/50"
                      }`}
                      style={
                        isWaveActive
                          ? { animationDelay: `${idx * 0.12}s` }
                          : { height: `${Math.round(scale * 12)}px` }
                      }
                    />
                  ))}
                </div>
                <div className="text-xs font-medium text-foreground text-center leading-tight">
                  {isAiSpeaking ? "AI Speaking..." : "AI Interviewer"}
                </div>
              </div>

              {/* Right Tile: Candidate Video Preview */}
              <div className="rounded-[10px] bg-muted/45 border border-border overflow-hidden relative flex items-center justify-center h-full min-h-[64px] max-h-[84px]">
                {!accessibilityMode && camOn ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-0.5 text-muted-foreground">
                    <User className="w-4 h-4" />
                    <span className="text-[11px] font-medium">
                      {accessibilityMode ? "Text Mode" : "Camera Off"}
                    </span>
                  </div>
                )}

                <div className="absolute bottom-1 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-background/85 backdrop-blur-sm border border-border text-[10px] font-medium text-foreground">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      micListeningWave ? "bg-emerald-500" : "bg-muted-foreground/50"
                    }`}
                  />
                  Candidate
                </div>
              </div>
            </div>

            {/* Compact Icon Controls with Tooltips */}
            {!accessibilityMode && (
              <div className="shrink-0 flex flex-col items-center justify-center gap-1.5">
                <Button
                  type="button"
                  size="icon"
                  variant={camOn ? "secondary" : "outline"}
                  onClick={toggleCameraTrack}
                  title={camOn ? "Turn camera off" : "Turn camera on"}
                  aria-label={camOn ? "Turn camera off" : "Turn camera on"}
                  className="h-8 w-8 rounded-lg"
                >
                  {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={micOn ? "secondary" : "destructive"}
                  onClick={toggleMicTrack}
                  title={micOn ? "Mute microphone" : "Unmute microphone"}
                  aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
                  className="h-8 w-8 rounded-lg"
                >
                  {micOn ? (
                    <Mic
                      className={`w-4 h-4 ${micListeningWave ? "text-emerald-500" : ""}`}
                    />
                  ) : (
                    <MicOff className="w-4 h-4" />
                  )}
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* DRAGGABLE VERTICAL DIVIDER (16px gutter) */}
      {!fullscreen && !focusMode && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem and workspace columns"
          aria-valuemin={25}
          aria-valuemax={58}
          aria-valuenow={Math.round(leftWidthPct)}
          tabIndex={0}
          onMouseDown={startHorizontalDrag}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setLeftWidthPct((v) => Math.max(25, v - 2));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              setLeftWidthPct((v) => Math.min(58, v + 2));
            }
          }}
          className="hidden lg:flex w-4 shrink-0 cursor-col-resize items-center justify-center group select-none"
          title="Drag to resize columns"
        >
          <div className="w-1 h-12 rounded-full bg-border group-hover:bg-primary/70 transition-colors flex items-center justify-center">
            <GripVertical className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </div>
        </div>
      )}

      {/* RIGHT COLUMN (60% default): Code Editor + Test Cases & Output + Approach Explanation */}
      <div
        ref={rightColumnRef}
        className="flex-1 min-w-0 flex flex-col lg:h-full"
      >
        {/* Panel 3: Monaco Code Editor */}
        <section
          aria-label="Code Editor"
          className={`flex-1 min-h-[155px] ${panelClass}`}
        >
          <div className={`${panelHeaderClass} flex-wrap`}>
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-[15px] sm:text-base font-semibold text-foreground">
                Code Editor
              </h2>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setSubmitWarning("");
                }}
                className="px-2.5 py-1 rounded-lg bg-background border border-border text-xs sm:text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                aria-label="Programming language"
              >
                {PROGRAMMING_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-7 px-2.5 text-xs rounded-lg"
                title="Reset to starter code"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleFormatCode}
                className="h-7 px-2.5 text-xs rounded-lg"
                title="Format code"
              >
                <Wand2 className="w-3.5 h-3.5" /> Format
              </Button>

              {!fullscreen && (
                <Button
                  type="button"
                  variant={focusMode ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setFocusMode((f) => !f)}
                  className="h-7 px-2.5 text-xs rounded-lg"
                  aria-label="Toggle editor focus mode"
                >
                  {focusMode ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" /> Exit Focus
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" /> Focus
                    </>
                  )}
                </Button>
              )}

              <button
                type="button"
                onClick={() =>
                  setEditorThemeOverride(effectiveEditorTheme === "vs-dark" ? "light" : "vs-dark")
                }
                className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition"
                aria-label="Toggle editor theme"
                title="Toggle editor light/dark theme"
              >
                {effectiveEditorTheme === "vs-dark" ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setFullscreen((f) => !f)}
                className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition"
                aria-label="Toggle fullscreen editor"
                title={fullscreen ? "Exit fullscreen" : "Fullscreen editor"}
              >
                {fullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div ref={editorContainerRef} className="flex-1 min-h-[140px]">
            <Editor
              height="100%"
              language={
                PROGRAMMING_LANGUAGES.find((l) => l.id === language)?.monacoId || "python"
              }
              theme={effectiveEditorTheme}
              value={currentCode}
              onChange={handleCodeChange}
              onMount={(editor) => {
                editorRef.current = editor;
              }}
              options={{
                fontSize: 14,
                fontFamily: "var(--font-mono)",
                minimap: { enabled: false },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                wordWrap: "on",
                tabSize: 4,
                formatOnPaste: true,
              }}
            />
          </div>
        </section>

        {/* 16px Resizable Gutter between Code Editor & Test Cases & Output */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize console height"
          onMouseDown={startConsoleVerticalDrag}
          className="h-4 shrink-0 cursor-row-resize flex items-center justify-center group select-none"
          title="Drag to resize Test Cases & Output"
        >
          <div className="w-12 h-1 rounded-full bg-border/80 group-hover:bg-primary/70 transition-colors flex items-center justify-center">
            <GripHorizontal className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </div>
        </div>

        {/* Panel 4: Test Cases & Output */}
        <section
          aria-label="Console"
          className={`shrink-0 ${panelClass}`}
        >
          {/* Header: Title + Skip, Run Code, Submit Code, Collapse at top-right */}
          <div className={`${panelHeaderClass} flex-wrap py-1.5 px-3.5`}>
            <div className="flex items-center gap-2.5">
              <Terminal className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-[14px] sm:text-[15px] font-semibold text-foreground">
                Test Cases &amp; Output
              </h2>
              {running ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running...
                </span>
              ) : consoleStatusChip ? (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${consoleStatusChip.tone}`}
                >
                  {consoleStatusChip.label}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {/* 1. Skip button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={running || submitting || submittingOuter}
                onClick={onSkip}
                className="h-7 px-2.5 text-xs rounded-lg"
              >
                <SkipForward className="w-3.5 h-3.5" /> Skip
              </Button>

              {/* 2. Run Code button */}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={running || submitting}
                onClick={handleRunCode}
                className="h-7 px-3 text-xs font-medium rounded-lg"
              >
                {running ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>Run Code</span>
              </Button>

              {/* 3. Submit Code button */}
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={running || submitting || submittingOuter}
                onClick={handleSubmitCode}
                className="h-7 px-3.5 text-xs font-semibold rounded-lg"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Submit Code</span>
              </Button>

              {/* Collapse/expand toggle */}
              <button
                type="button"
                onClick={() => setConsoleCollapsed((c) => !c)}
                aria-expanded={!consoleCollapsed}
                aria-label={consoleCollapsed ? "Expand console" : "Collapse console"}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition"
              >
                {consoleCollapsed ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {submitWarning && (
            <div
              role="alert"
              className="px-3.5 py-1.5 border-b border-amber-500/35 bg-amber-500/10 text-xs font-medium text-amber-600 dark:text-amber-300 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitWarning}</span>
            </div>
          )}

          {/* Console Tabs */}
          {!consoleCollapsed && (
            <>
              <div className="shrink-0 px-3.5 py-1.5 border-b border-border/70 bg-card flex items-center gap-2">
                {[
                  { id: "cases", label: "Sample Cases" },
                  { id: "custom", label: "Custom Input" },
                  { id: "output", label: "Output" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setConsoleTab(tab.id)}
                    className={`px-2.5 py-0.5 rounded-md text-xs font-medium transition ${
                      consoleTab === tab.id
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Console Body */}
              <div
                style={{ height: `${consoleHeight}px` }}
                className="overflow-y-auto p-2.5 bg-background/40 text-xs sm:text-[13px]"
              >
                {consoleTab === "cases" && (
                  <div className="space-y-2">
                    {question.sampleTestCases?.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {question.sampleTestCases.map((tc, idx) => {
                          const caseResult = Array.isArray(runResult?.results)
                            ? runResult.results.find((r) => r.index === idx + 1)
                            : null;
                          return (
                            <div
                              key={idx}
                              className="p-2 rounded-[10px] bg-muted/40 border border-border space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-foreground">
                                  Case {idx + 1}
                                </span>
                                {caseResult && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${getExecutionStatusTone(
                                      caseResult.passed ? "accepted" : caseResult.status
                                    )}`}
                                  >
                                    {caseResult.passed ? (
                                      <CheckCircle2 className="w-3 h-3" />
                                    ) : (
                                      <XCircle className="w-3 h-3" />
                                    )}
                                    {caseResult.status}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
                                <div className="p-1.5 rounded bg-background/60 border border-border">
                                  <span className="font-sans text-[10px] text-muted-foreground block">
                                    Input
                                  </span>
                                  <pre className="whitespace-pre-wrap break-words text-foreground">
                                    {formatCaseBlock(tc.input)}
                                  </pre>
                                </div>
                                <div className="p-1.5 rounded bg-background/60 border border-border">
                                  <span className="font-sans text-[10px] text-muted-foreground block">
                                    Expected
                                  </span>
                                  <pre className="whitespace-pre-wrap break-words text-foreground">
                                    {tc.expectedOutput || "(empty)"}
                                  </pre>
                                </div>
                              </div>

                              {caseResult && caseResult.actualOutput !== undefined && (
                                <div className="p-2 rounded bg-background/60 border border-border font-mono text-xs">
                                  <span className="font-sans text-[11px] text-muted-foreground block">
                                    Actual Output
                                  </span>
                                  <pre className="whitespace-pre-wrap break-words text-foreground">
                                    {caseResult.actualOutput || "(empty)"}
                                  </pre>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-muted-foreground">
                        No sample cases attached. Use Custom Input or click Run Code directly.
                      </p>
                    )}
                  </div>
                )}

                {consoleTab === "custom" && (
                  <div className="space-y-1.5 h-full flex flex-col">
                    <p className="text-xs text-muted-foreground shrink-0">
                      Enter custom input arguments (one JSON value per line, or{" "}
                      <span className="font-mono">key=value</span>).
                    </p>
                    <textarea
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      placeholder="e.g. [3, 5, 2, 7] or multi-line JSON arguments..."
                      className="flex-1 w-full min-h-[56px] p-2.5 rounded-lg bg-background border border-border text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-none"
                    />
                  </div>
                )}

                {consoleTab === "output" && (
                  <div className="space-y-2 font-mono text-xs">
                    {running ? (
                      <div className="flex items-center gap-2 text-muted-foreground font-sans">
                        <Loader2 className="w-4 h-4 animate-spin" /> Executing in isolated Judge0
                        sandbox...
                      </div>
                    ) : !runResult ? (
                      <div className="flex items-center gap-2 text-muted-foreground font-sans">
                        <Terminal className="w-4 h-4" /> Click Run Code to execute against sample or
                        custom input.
                      </div>
                    ) : runResult.error ? (
                      <div className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300">
                        {runResult.error}
                      </div>
                    ) : runResult.execution ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5 font-sans">
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-medium ${getExecutionStatusTone(
                              runResult.execution.statusDescription
                            )}`}
                          >
                            {runResult.execution.statusDescription}
                          </span>
                          {runResult.execution.timeMs !== null && (
                            <span className="font-mono text-muted-foreground">
                              {runResult.execution.timeMs} ms
                            </span>
                          )}
                          {runResult.execution.memoryKb !== null && (
                            <span className="font-mono text-muted-foreground">
                              {runResult.execution.memoryKb} KB
                            </span>
                          )}
                        </div>
                        {runResult.execution.stdout && (
                          <pre className="p-2.5 rounded-lg bg-muted/40 border border-border text-foreground whitespace-pre-wrap">
                            {runResult.execution.stdout}
                          </pre>
                        )}
                        {(runResult.execution.compileOutput || runResult.execution.stderr) && (
                          <pre className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 whitespace-pre-wrap">
                            {runResult.execution.compileOutput || runResult.execution.stderr}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-sans">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-xs font-medium ${getExecutionStatusTone(
                                runResult.testCasesPassed === runResult.totalTestCases
                                  ? "accepted"
                                  : runResult.executionStatus
                              )}`}
                            >
                              {runResult.executionStatus || "Executed"}
                            </span>
                            <span className="text-foreground font-medium">
                              {runResult.testCasesPassed} / {runResult.totalTestCases} sample cases
                              passed
                            </span>
                          </div>
                          {runResult.executionTime != null && (
                            <span className="font-mono text-muted-foreground">
                              {runResult.executionTime} ms
                            </span>
                          )}
                        </div>
                        {runResult.stderr && (
                          <pre className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 whitespace-pre-wrap">
                            {runResult.stderr}
                          </pre>
                        )}
                        {(runResult.results || []).map((r) => (
                          <div
                            key={r.index}
                            className="flex items-start gap-2 p-2.5 rounded-lg bg-muted/40 border border-border"
                          >
                            {r.passed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="font-sans font-medium text-foreground">
                                Case {r.index}: {r.status}
                              </div>
                              {!r.passed && r.expectedOutput !== undefined && (
                                <div className="text-muted-foreground break-words">
                                  Expected: {r.expectedOutput || "(empty)"} | Got:{" "}
                                  {r.actualOutput || "(empty)"}
                                </div>
                              )}
                              {r.passed && r.actualOutput && (
                                <div className="text-muted-foreground break-words">
                                  Output: {r.actualOutput}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Panel 5: Approach Explanation — Bottom Right (Aligned 132–140px with Live Interview) */}
        {!fullscreen && (
          <section
            aria-label="Approach Explanation"
            style={{
              backgroundColor: "color-mix(in oklab, var(--primary) 5%, var(--card))",
            }}
            className={`mt-4 shrink-0 lg:min-h-[132px] lg:h-[132px] [@media(min-height:800px)]:lg:min-h-[140px] [@media(min-height:800px)]:lg:h-[140px] ${panelClass} justify-between`}
          >
            <div
              style={{
                backgroundColor: "color-mix(in oklab, var(--primary) 10%, var(--card))",
              }}
              className={`${panelHeaderClass} flex-wrap py-1.5 px-3.5`}
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-primary shrink-0" />
                <h3 className="text-[14px] sm:text-[15px] font-semibold text-foreground">
                  Approach Explanation
                </h3>
              </div>

              <div className="flex items-center gap-2.5">
                {speechHook.isListening ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Transcribing
                  </span>
                ) : hasRecordedExplanation ? (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-300">
                    Paused
                  </span>
                ) : null}

                <span className="font-mono text-xs font-semibold text-primary">10%</span>
              </div>
            </div>

            <div className="p-2 flex-1 flex flex-col justify-between gap-1.5 min-h-0">
              {speechHook.isListening && (
                <div className="px-2 py-0.5 rounded bg-primary/10 border border-primary/20 text-[11px] text-foreground truncate shrink-0">
                  <span className="font-medium text-primary mr-1.5">Live transcript:</span>
                  {speechHook.interimText || "Listening... speak clearly about your approach."}
                </div>
              )}

              {speechHook.error && (
                <div className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-600 dark:text-amber-300 shrink-0">
                  {speechHook.error}
                </div>
              )}

              <textarea
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Explain your algorithm, approach, time complexity and space complexity..."
                className="flex-1 w-full min-h-[42px] px-2.5 py-1.5 rounded-[8px] bg-background/85 border border-border text-sm text-foreground leading-snug focus:outline-none focus:ring-2 focus:ring-ring/40 overflow-y-auto resize-y"
              />

              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  {!accessibilityMode && speechHook.isSupported ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={speechHook.isListening ? "secondary" : "default"}
                      onClick={handleToggleExplanationRecording}
                      className="h-6 px-2.5 text-xs font-medium rounded-md"
                    >
                      {speechHook.isListening ? (
                        <>
                          <Pause className="w-3 h-3" /> Pause
                        </>
                      ) : hasRecordedExplanation ? (
                        <>
                          <Play className="w-3 h-3" /> Resume
                        </>
                      ) : (
                        <>
                          <Mic className="w-3 h-3" /> Explain Verbally
                        </>
                      )}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {accessibilityMode
                        ? "Type your algorithm & complexity notes above"
                        : "Live speech input unavailable; type explanation above"}
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleClearExplanation}
                  disabled={!explanation}
                  className="h-6 px-2 text-xs rounded-md"
                >
                  <RotateCcw className="w-3 h-3" /> Clear
                </Button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
