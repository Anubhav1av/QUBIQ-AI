import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Bot,
  Camera,
  CameraOff,
  Clock,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Moon,
  Pause,
  PhoneOff,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Sun,
  Volume2,
} from "lucide-react";
import { getApiErrorMessage, interviewAPI, speechAPI } from "../services/api";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CodingWorkspace } from "../components/CodingWorkspace";
import { QuestionGeneratingScreen } from "../components/QuestionGeneratingScreen";
import { ReportGeneratingScreen } from "../components/ReportGeneratingScreen";
import {
  acquireManagedUserMedia,
  attachStreamToVideo,
  cleanupAllMedia,
  clearManagedRaf,
  closeAudioContext,
  detachVideoElement,
  isSessionEnded,
  markSessionEnded,
  registerAudioContext,
  registerAudioNode,
  registerRaf,
  stopStream,
} from "../utils/mediaCleanup";

function formatClock(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function LiveInterviewPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const speech = useSpeechRecognition();
  const {
    stop: stopSpeech,
    resetMetrics: resetSpeechMetrics,
    allowRestartForNewSession,
  } = speech;

  const [interview, setInterview] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generationState, setGenerationState] = useState({
    status: "pending",
    error: "",
    message: "Preparing your personalized interview...",
    questionsGenerated: 0,
  });
  const [retryingGeneration, setRetryingGeneration] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [reportGenState, setReportGenState] = useState({ status: "idle", error: "" });
  const [reportErrorMode, setReportErrorMode] = useState("complete"); // "complete" | "coding"
  const completionNavTimerRef = useRef(null);
  const retryReportActionRef = useRef(null);

  const [answerText, setAnswerText] = useState("");
  const [originalTranscript, setOriginalTranscript] = useState("");
  const [usedVoice, setUsedVoice] = useState(false);
  const [questionElapsed, setQuestionElapsed] = useState(0);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  const accessibilityMode = Boolean(
    location.state?.accessibilityMode || interview?.accessibilityMode
  );
  const [camOn, setCamOn] = useState(!accessibilityMode);
  const [micOn, setMicOn] = useState(!accessibilityMode);
  const [audioActive, setAudioActive] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);

  const videoRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const audioNodesRef = useRef([]);
  const rafRef = useRef(null);
  const pollTimerRef = useRef(null);
  const sessionEndedRef = useRef(false);

  const attachVideoRef = useCallback((el) => {
    if (!el && videoRef.current) {
      detachVideoElement(videoRef.current);
    }
    videoRef.current = el;
    if (el && mediaStreamRef.current && !sessionEndedRef.current) {
      attachStreamToVideo(el, mediaStreamRef.current);
    }
  }, []);

  const stopAllMediaTracks = useCallback(
    ({ permanent = false, markEnded = false } = {}) => {
      if (markEnded) {
        sessionEndedRef.current = true;
        markSessionEnded(id);
      }
      stopSpeech({ permanent: Boolean(permanent || markEnded) });
      setIsAiSpeaking(false);
      setAudioActive(false);
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      if (rafRef.current) {
        clearManagedRaf(rafRef.current);
        rafRef.current = null;
      }
      audioNodesRef.current.forEach((node) => {
        try {
          node?.disconnect?.();
        } catch {
          // Ignore disconnect errors
        }
      });
      audioNodesRef.current = [];
      if (audioCtxRef.current) {
        closeAudioContext(audioCtxRef.current);
        audioCtxRef.current = null;
      }
      if (videoRef.current) {
        detachVideoElement(videoRef.current);
      }
      if (mediaStreamRef.current) {
        stopStream(mediaStreamRef.current);
        mediaStreamRef.current = null;
      }
      if (permanent || markEnded) {
        cleanupAllMedia({
          markSessionEndedForId: markEnded ? id : undefined,
          permanentSpeechStop: true,
        });
      }
    },
    [id, stopSpeech]
  );

  useEffect(() => {
    sessionEndedRef.current = isSessionEnded(id);
    if (!sessionEndedRef.current) {
      allowRestartForNewSession?.();
    }
    return () => {
      if (completionNavTimerRef.current) {
        clearTimeout(completionNavTimerRef.current);
        completionNavTimerRef.current = null;
      }
      stopAllMediaTracks({ permanent: true });
    };
  }, [id, allowRestartForNewSession, stopAllMediaTracks]);

  const finalizeReportGeneration = useCallback(async () => {
    stopAllMediaTracks({ permanent: true, markEnded: true });
    setCompleting(true);
    setReportErrorMode("complete");
    setReportGenState({ status: "generating", error: "" });
    retryReportActionRef.current = () => finalizeReportGeneration();
    try {
      await interviewAPI.complete(id);
      setReportGenState({ status: "completed", error: "" });
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const delayMs = reducedMotion ? 60 : 550;
      completionNavTimerRef.current = setTimeout(() => {
        navigate(`/reports/${id}`, { replace: true });
      }, delayMs);
    } catch (completeErr) {
      const msg = getApiErrorMessage(completeErr, "Failed to finalize interview report.");
      showToast(msg, "error");
      setReportGenState({ status: "failed", error: msg });
    }
  }, [id, navigate, showToast, stopAllMediaTracks]);

  const loadCurrentState = useCallback(async () => {
    try {
      const res = await interviewAPI.getCurrentQuestion(id);
      setInterview(res.data.interview);

      if (
        res.data.interview.status === "completed" ||
        res.data.interview.status === "cancelled"
      ) {
        stopAllMediaTracks({ permanent: true, markEnded: true });
        navigate(
          res.data.interview.status === "completed" ? `/reports/${id}` : "/interview/new",
          { replace: true }
        );
        return;
      }

      if (res.data.completedAll || !res.data.question) {
        await finalizeReportGeneration();
        return;
      }

      setCurrentQuestion(res.data.question);
      setAnswerText("");
      setOriginalTranscript("");
      setUsedVoice(false);
      setQuestionElapsed(0);
      resetSpeechMetrics();
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to load interview session.");
      showToast(msg, "error");
      if (completing) {
        setReportGenState({ status: "failed", error: msg });
      }
    } finally {
      setLoading(false);
    }
  }, [
    id,
    navigate,
    showToast,
    resetSpeechMetrics,
    stopAllMediaTracks,
    finalizeReportGeneration,
    completing,
  ]);

  const ensureReadyAndLoad = useCallback(async () => {
    try {
      const statusRes = await interviewAPI.getGenerationStatus(id);
      const data = statusRes.data;
      if (data.interview) {
        setInterview(data.interview);
      }

      if (data.interview?.status === "completed") {
        stopAllMediaTracks({ permanent: true, markEnded: true });
        navigate(`/reports/${id}`, { replace: true });
        return;
      }

      if (data.interview?.status === "cancelled" || data.generationStatus === "cancelled") {
        stopAllMediaTracks({ permanent: true, markEnded: true });
      }

      const genStatus = data.generationStatus || "pending";
      setGenerationState({
        status: genStatus,
        error: data.generationError || "",
        message:
          data.generationMessage ||
          (genStatus === "completed"
            ? "Your interview is ready."
            : "Preparing your personalized interview..."),
        questionsGenerated: data.questionsGenerated || 0,
      });

      if (genStatus === "completed") {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        if (data.interview?.status !== "in_progress") {
          const accMode = Boolean(
            location.state?.accessibilityMode || data.interview?.accessibilityMode
          );
          await interviewAPI.start(id, accMode);
        }
        await loadCurrentState();
        return "completed";
      }

      if (genStatus === "pending") {
        await interviewAPI.startGeneration(id);
        setGenerationState((prev) => ({
          ...prev,
          status: "generating",
          error: "",
          message: "Preparing your personalized interview...",
        }));
        setLoading(false);
        return "generating";
      }

      if (genStatus === "cancelled") {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setLoading(false);
        return "cancelled";
      }

      if (genStatus === "failed") {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setLoading(false);
        return "failed";
      }

      setLoading(false);
      return genStatus;
    } catch (err) {
      setLoading(false);
      setGenerationState((prev) => ({
        ...prev,
        status: "failed",
        error: getApiErrorMessage(err, "Unable to connect to the AI service. Please retry."),
      }));
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return "failed";
    }
  }, [id, location.state?.accessibilityMode, loadCurrentState, navigate, stopAllMediaTracks]);

  const handleRetryGeneration = async () => {
    setRetryingGeneration(true);
    setGenerationState((prev) => ({
      ...prev,
      status: "generating",
      error: "",
      message: "Preparing your personalized interview...",
    }));
    try {
      await interviewAPI.startGeneration(id);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(() => {
        ensureReadyAndLoad();
      }, 1500);
    } catch (err) {
      setGenerationState((prev) => ({
        ...prev,
        status: "failed",
        error: getApiErrorMessage(err, "Unable to connect to the AI service. Please retry."),
      }));
    } finally {
      setRetryingGeneration(false);
    }
  };

  const handleCancelGeneration = async () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    stopAllMediaTracks({ permanent: true, markEnded: true });
    try {
      await interviewAPI.cancelGeneration(id);
    } catch {
      // ignore if already stopped
    }
    sessionStorage.removeItem("pendingInterviewConfig");
    navigate("/dashboard");
  };

  useEffect(() => {
    let active = true;
    const startFastOrPoll = async () => {
      if (location.state?.generationCompleted) {
        try {
          const accMode = Boolean(location.state?.accessibilityMode);
          await interviewAPI.start(id, accMode);
          if (!active) return;
          await loadCurrentState();
          return;
        } catch {
          // Fall back cleanly to status check + polling if session isn't ready yet
        }
      }
      const statusVal = await ensureReadyAndLoad();
      if (!active) return;
      if ((statusVal === "generating" || statusVal === "pending") && !pollTimerRef.current) {
        pollTimerRef.current = setInterval(() => {
          ensureReadyAndLoad();
        }, 1500);
      }
    };
    startFastOrPoll();
    speechAPI.initSession().catch(() => {});
    return () => {
      active = false;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const hasLoadedQuestion = Boolean(currentQuestion);
  const interviewStatusVal = interview?.status;

  useEffect(() => {
    if (
      !hasLoadedQuestion ||
      accessibilityMode ||
      completing ||
      sessionEndedRef.current ||
      isSessionEnded(id) ||
      interviewStatusVal === "completed" ||
      interviewStatusVal === "cancelled" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    let cancelled = false;
    acquireManagedUserMedia({
      constraints: {
        video: location.state?.preferredCam
          ? { deviceId: { exact: location.state.preferredCam } }
          : true,
        audio: location.state?.preferredMic
          ? { deviceId: { exact: location.state.preferredMic } }
          : true,
      },
      sessionId: id,
      isCancelled: () => cancelled || sessionEndedRef.current || isSessionEnded(id),
    })
      .catch(async () => {
        if (cancelled || sessionEndedRef.current || isSessionEnded(id)) return null;
        return acquireManagedUserMedia({
          constraints: { video: true, audio: true },
          sessionId: id,
          isCancelled: () => cancelled || sessionEndedRef.current || isSessionEnded(id),
        });
      })
      .then((stream) => {
        if (!stream) return;
        if (cancelled || sessionEndedRef.current || isSessionEnded(id)) {
          stopStream(stream);
          return;
        }
        mediaStreamRef.current = stream;
        if (videoRef.current) {
          attachStreamToVideo(videoRef.current, stream);
        }

        stream.getVideoTracks().forEach((track) => {
          track.onended = () => {
            setCamOn(false);
            if (!sessionEndedRef.current && !isSessionEnded(id)) {
              showToast("Camera disconnected. You can continue or reconnect your camera.", "error");
            }
          };
        });
        stream.getAudioTracks().forEach((track) => {
          track.onended = () => {
            setMicOn(false);
            speech.stop();
            if (!sessionEndedRef.current && !isSessionEnded(id)) {
              showToast("Microphone disconnected. Switching to manual text input.", "error");
            }
          };
        });

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && stream.getAudioTracks().length > 0) {
          const ctx = registerAudioContext(new AudioCtx());
          audioCtxRef.current = ctx;
          const src = registerAudioNode(ctx.createMediaStreamSource(stream));
          const analyser = registerAudioNode(ctx.createAnalyser());
          analyser.fftSize = 128;
          src.connect(analyser);
          audioNodesRef.current = [src, analyser];
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled || sessionEndedRef.current || isSessionEnded(id)) return;
            analyser.getByteFrequencyData(buf);
            const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
            setAudioActive(avg > 12);
            rafRef.current = registerRaf(requestAnimationFrame(tick));
          };
          tick();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCamOn(false);
          setMicOn(false);
        }
      });

    return () => {
      cancelled = true;
      stopAllMediaTracks({ permanent: false });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessibilityMode, hasLoadedQuestion, completing, id, interviewStatusVal]);

  useEffect(() => {
    if (loading || completing || !currentQuestion) return;
    const timer = setInterval(() => {
      setQuestionElapsed((s) => s + 1);
      setTotalElapsed((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, completing, currentQuestion]);

  const speakQuestion = useCallback(
    (text) => {
      if (!window.speechSynthesis || user?.settings?.ttsEnabled === false || !text) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = user?.settings?.ttsRate || 1.0;
      utter.onstart = () => setIsAiSpeaking(true);
      utter.onend = () => setIsAiSpeaking(false);
      utter.onerror = () => setIsAiSpeaking(false);
      window.speechSynthesis.speak(utter);
    },
    [user?.settings?.ttsEnabled, user?.settings?.ttsRate]
  );

  useEffect(() => {
    if (currentQuestion?.questionText && currentQuestion.questionType !== "coding") {
      speakQuestion(currentQuestion.questionText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestion?._id]);

  const toggleCameraTrack = () => {
    const tracks = mediaStreamRef.current?.getVideoTracks() || [];
    const next = !camOn;
    tracks.forEach((t) => {
      t.enabled = next;
    });
    setCamOn(next);
  };

  const toggleMicTrack = () => {
    const tracks = mediaStreamRef.current?.getAudioTracks() || [];
    const next = !micOn;
    tracks.forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
    if (!next && speech.isListening) {
      speech.stop();
    }
  };

  const handleToggleRecording = () => {
    if (speech.isListening) {
      speech.stop();
      return;
    }
    if (!micOn && mediaStreamRef.current) {
      toggleMicTrack();
    }
    setUsedVoice(true);
    speech.start((finalSegment) => {
      setOriginalTranscript((prev) => (prev ? `${prev} ${finalSegment}` : finalSegment));
      setAnswerText((prev) => (prev ? `${prev} ${finalSegment}` : finalSegment));
    });
  };

  const totalQuestions = interview?.numberOfQuestions || 1;
  const currentNum = (currentQuestion?.order ?? 0) + 1;
  const isFinalQuestion = Boolean(currentQuestion) && currentNum >= totalQuestions;

  const runSubmitAnswerPayload = async (payload, asFinal) => {
    setSubmitting(true);
    if (asFinal) {
      stopAllMediaTracks({ permanent: true, markEnded: true });
      setCompleting(true);
      setReportErrorMode("complete");
      setReportGenState({ status: "generating", error: "" });
      retryReportActionRef.current = () => runSubmitAnswerPayload(payload, true);
    }
    try {
      await interviewAPI.submitAnswer(id, payload);
      await loadCurrentState();
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to submit answer.");
      showToast(msg, "error");
      if (asFinal) {
        setReportGenState({ status: "failed", error: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!answerText.trim() || submitting) {
      if (!answerText.trim()) showToast("Please provide an answer before submitting.", "error");
      return;
    }

    const capturedPauseMetrics = speech.getPauseMetrics();
    const capturedAnswerText = answerText;
    const capturedTranscript = originalTranscript;
    const capturedUsedVoice = usedVoice;
    const capturedDuration = questionElapsed;
    const capturedQuestionId = currentQuestion._id;

    speech.stop({ permanent: isFinalQuestion });
    const answerMode =
      capturedUsedVoice && capturedTranscript.trim() !== capturedAnswerText.trim()
        ? "mixed"
        : capturedUsedVoice
          ? "voice"
          : "text";

    const payload = {
      questionId: capturedQuestionId,
      originalTranscript: capturedTranscript,
      finalAnswer: capturedAnswerText,
      answerMode,
      answerDuration: capturedDuration,
      speechMetrics: capturedUsedVoice
        ? {
            durationSeconds: capturedDuration,
            pauseCount: capturedPauseMetrics.pauseCount,
            longPauseCount: capturedPauseMetrics.longPauseCount,
          }
        : null,
    };

    await runSubmitAnswerPayload(payload, isFinalQuestion);
  };

  const runSkipPayload = async (payload, asFinal) => {
    if (submitting) return;
    setSubmitting(true);
    if (asFinal) {
      stopAllMediaTracks({ permanent: true, markEnded: true });
      setCompleting(true);
      setReportErrorMode("complete");
      setReportGenState({ status: "generating", error: "" });
      retryReportActionRef.current = () => runSkipPayload(payload, true);
    }
    try {
      await interviewAPI.skipQuestion(id, payload);
      await loadCurrentState();
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to skip question.");
      showToast(msg, "error");
      if (asFinal) {
        setReportGenState({ status: "failed", error: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkipQuestion = async () => {
    if (submitting) return;
    const capturedDuration = questionElapsed;
    const capturedQuestionId = currentQuestion._id;
    speech.stop({ permanent: isFinalQuestion });
    await runSkipPayload(
      {
        questionId: capturedQuestionId,
        answerDuration: capturedDuration,
      },
      isFinalQuestion
    );
  };

  const handleEndInterviewEarly = async () => {
    setConfirmEndOpen(false);
    await finalizeReportGeneration();
  };

  const handleRetryReport = () => {
    if (reportErrorMode === "coding") {
      setCompleting(false);
      setReportGenState({ status: "idle", error: "" });
      return;
    }
    if (typeof retryReportActionRef.current === "function") {
      retryReportActionRef.current();
    } else {
      finalizeReportGeneration();
    }
  };

  if (completing) {
    return (
      <ReportGeneratingScreen
        status={reportGenState.status === "idle" ? "generating" : reportGenState.status}
        errorMessage={reportGenState.error}
        onRetry={reportErrorMode === "coding" ? undefined : handleRetryReport}
        onBack={() => {
          if (reportErrorMode === "coding") {
            setCompleting(false);
            setReportGenState({ status: "idle", error: "" });
          } else {
            navigate("/history", { replace: true });
          }
        }}
        backLabel={reportErrorMode === "coding" ? "Back to Editor" : "Return to History"}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
          Loading live interview workspace...
        </p>
      </div>
    );
  }

  if (!currentQuestion) {
    return (
      <QuestionGeneratingScreen
        generationState={generationState}
        interview={interview}
        retryingGeneration={retryingGeneration}
        onRetry={handleRetryGeneration}
        onBackToDeviceCheck={() => navigate(`/interview/${id}/device-check`)}
        onCancel={handleCancelGeneration}
      />
    );
  }

  const progressPct = Math.round((currentNum / totalQuestions) * 100);
  const wordCount = answerText.trim() ? answerText.trim().split(/\s+/).length : 0;
  const isCodingQuestion = currentQuestion?.questionType === "coding";

  return (
    <div
      className={`${
        isCodingQuestion ? "min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden font-sans" : "min-h-screen"
      } bg-background text-foreground flex flex-col`}
    >
      {/* Top Interview Header */}
      <header
        className={`sticky top-0 z-30 shrink-0 border-b border-border backdrop-blur-xl ${
          isCodingQuestion ? "bg-card/95 px-4 py-2" : "bg-background/90 px-4 sm:px-6 py-2.5"
        }`}
      >
        <div
          className={`${
            isCodingQuestion ? "w-full" : "max-w-7xl mx-auto"
          } flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className={
                isCodingQuestion
                  ? "font-sans font-semibold text-[15px] tracking-tight text-foreground"
                  : "font-display text-xl tracking-tight"
              }
            >
              {interview?.category}
            </span>
            <span
              className={
                isCodingQuestion
                  ? "text-xs sm:text-sm text-muted-foreground"
                  : "px-2.5 py-0.5 border border-[#eca8d6]/30 bg-[#eca8d6]/10 text-[var(--accent-pink-text)] font-mono text-[11px] uppercase"
              }
            >
              {isCodingQuestion ? `${interview?.field} · ${interview?.difficulty}` : interview?.field}
            </span>
            {!isCodingQuestion && (
              <span className="px-2.5 py-0.5 border border-border bg-card font-mono text-[11px] text-muted-foreground uppercase">
                {interview?.difficulty}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="text-xs sm:text-sm text-muted-foreground font-mono">
              Q <strong className="text-foreground">{currentNum}</strong>/{totalQuestions}
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-secondary/60 text-xs sm:text-sm font-mono text-foreground">
              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
              {formatClock(totalElapsed)}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-1.5 rounded-lg border border-border hover:bg-accent transition"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-foreground" />
              ) : (
                <Moon className="w-4 h-4 text-foreground" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirmEndOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-destructive hover:bg-destructive/90 text-white text-xs sm:text-sm font-medium transition"
            >
              <PhoneOff className="w-3.5 h-3.5" /> End Interview
            </button>
          </div>
        </div>
        <div
          className={`${
            isCodingQuestion ? "w-full mt-2" : "max-w-7xl mx-auto mt-2"
          } h-1 rounded-full bg-secondary overflow-hidden`}
        >
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Workspace */}
      <main
        className={
          isCodingQuestion
            ? "flex-1 lg:min-h-0 w-full flex flex-col"
            : "flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6"
        }
      >
        {currentQuestion?.questionType === "coding" ? (
          <CodingWorkspace
            interviewId={id}
            question={currentQuestion}
            isFinalQuestion={isFinalQuestion}
            onBeforeFinalSubmit={() => {
              stopAllMediaTracks({ permanent: true, markEnded: true });
              setCompleting(true);
              setReportErrorMode("coding");
              setReportGenState({ status: "generating", error: "" });
            }}
            onFinalSubmitError={(msg) => {
              setReportErrorMode("coding");
              setReportGenState({ status: "failed", error: msg });
            }}
            elapsedSeconds={questionElapsed}
            speechHook={speech}
            accessibilityMode={accessibilityMode}
            submittingOuter={submitting}
            videoRef={attachVideoRef}
            camOn={camOn}
            micOn={micOn}
            audioActive={audioActive}
            isAiSpeaking={isAiSpeaking}
            appTheme={theme}
            toggleCameraTrack={toggleCameraTrack}
            toggleMicTrack={toggleMicTrack}
            onSkip={handleSkipQuestion}
            onSubmitted={() => loadCurrentState()}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Stage: AI Interviewer & Candidate Camera PiP */}
            <div className="lg:col-span-6 space-y-4">
              <div className="relative bg-black text-white border border-border overflow-hidden aspect-[4/3] flex flex-col items-center justify-center p-6 shadow-xl">
                <div className="absolute top-4 left-4 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-[11px] font-mono uppercase">
                  <span className="w-2 h-2 rounded-full bg-[#eca8d6] animate-pulse" />
                  AI Interviewer
                </div>

                <div className="relative flex flex-col items-center">
                  <div className="w-28 h-28 rounded-full border border-[#eca8d6]/40 bg-white/[0.04] flex items-center justify-center">
                    <Bot className="w-11 h-11 text-[#eca8d6]" />
                  </div>
                  <p className="mt-4 text-xs font-mono uppercase tracking-wider text-white/65">
                    {speech.isListening ? "Listening to your response..." : "Ready for your answer"}
                  </p>
                </div>

                {speech.isListening && (
                  <div className="absolute bottom-4 left-4 inline-flex items-center gap-2 px-3.5 py-2 bg-white/10 border border-white/15 backdrop-blur-md text-xs font-mono">
                    <div className="flex items-end gap-0.5 h-3.5">
                      {[1, 2, 3, 4].map((b) => (
                        <span
                          key={b}
                          className="w-1 bg-[#eca8d6] animate-wave-bar h-full"
                          style={{ animationDelay: `${b * 0.15}s` }}
                        />
                      ))}
                    </div>
                    Listening...
                  </div>
                )}

                {!accessibilityMode && (
                  <div className="absolute bottom-4 right-4 w-40 sm:w-48 aspect-video overflow-hidden border border-white/25 bg-black shadow-lg">
                    {camOn ? (
                      <video
                        ref={attachVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className="w-full h-full object-cover scale-x-[-1]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-mono text-white/50">
                        Camera Off
                      </div>
                    )}
                    <div className="absolute bottom-1.5 left-2 flex items-center gap-1.5 text-[10px] font-mono px-2 py-0.5 bg-black/75 border border-white/10">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          audioActive && micOn ? "bg-[#eca8d6]" : "bg-white/40"
                        }`}
                      />
                      You
                    </div>
                  </div>
                )}
              </div>

              {/* Media Dock */}
              <div className="bg-card border border-border px-5 py-3 flex items-center justify-center gap-4">
                {!accessibilityMode && (
                  <>
                    <button
                      type="button"
                      onClick={toggleCameraTrack}
                      className={`flex flex-col items-center gap-1 px-3 py-1.5 text-xs font-mono transition ${
                        camOn
                          ? "text-foreground bg-foreground/[0.06]"
                          : "text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                      <span>Camera</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleMicTrack}
                      className={`flex flex-col items-center gap-1 px-3 py-1.5 text-xs font-mono transition ${
                        micOn
                          ? "text-emerald-500 dark:text-emerald-300 bg-emerald-500/10"
                          : "text-rose-500 dark:text-rose-300 bg-rose-500/10"
                      }`}
                    >
                      {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                      <span>{micOn ? "Mic On" : "Muted"}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => speakQuestion(currentQuestion?.questionText)}
                  className="flex flex-col items-center gap-1 px-3 py-1.5 text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-accent transition"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Replay</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(true)}
                  className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-full text-xs font-mono bg-rose-600 text-white hover:bg-rose-500 transition"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End</span>
                </button>
              </div>
            </div>

            {/* Right Column: Question + Live Speech/Editable Answer */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-card border border-border p-6">
                <div className="flex items-center justify-between text-xs font-mono mb-3">
                  <span className="text-[var(--accent-pink-text)] uppercase tracking-wider">
                    Current Question • {currentQuestion?.questionType}
                  </span>
                  <span className="text-muted-foreground">{formatClock(questionElapsed)}</span>
                </div>
                <p className="text-xl sm:text-2xl font-display leading-snug tracking-tight">
                  {currentQuestion?.questionText}
                </p>
                <div className="mt-3 text-xs font-mono text-muted-foreground">
                  Topic: {currentQuestion?.topic}
                </div>
              </div>

              <div className="bg-card border border-border p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                    Your Answer (Editable)
                  </span>

                  <div className="flex items-center gap-2">
                    {!accessibilityMode && (
                      <button
                        type="button"
                        onClick={handleToggleRecording}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                          speech.isListening
                            ? "bg-amber-500/20 text-amber-500 dark:text-[#fbbf24] border border-amber-500/40"
                            : "bg-foreground text-background hover:bg-foreground/90"
                        }`}
                      >
                        {speech.isListening ? (
                          <>
                            <Pause className="w-3.5 h-3.5" /> Pause Recording
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />{" "}
                            {originalTranscript ? "Resume Recording" : "Start Recording"}
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setAnswerText("")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-border text-xs font-mono hover:bg-accent transition"
                    >
                      <RotateCcw className="w-3 h-3" /> Clear
                    </button>
                  </div>
                </div>

                {speech.isListening && (
                  <div className="p-3 border border-[#eca8d6]/30 bg-[#eca8d6]/10 text-xs font-mono text-[var(--accent-pink-text)]">
                    <span className="uppercase mr-2">Live Speech:</span>
                    {speech.interimText || "Listening... speak clearly into your microphone."}
                  </div>
                )}

                {speech.error && (
                  <div className="p-2.5 border border-amber-500/40 bg-amber-500/10 text-xs font-mono text-amber-500 dark:text-[#fbbf24]">
                    {speech.error}
                  </div>
                )}

                <textarea
                  rows={6}
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Speak into your microphone or type/edit your answer here before submitting..."
                  className="w-full p-3.5 bg-background border border-border text-sm text-foreground leading-relaxed focus:outline-none focus:border-foreground transition-colors rounded"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-mono text-muted-foreground">{wordCount} words</span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSkipQuestion}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-border hover:bg-accent text-xs font-medium transition"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Skip Question
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !answerText.trim()}
                      onClick={handleSubmitAnswer}
                      className="inline-flex items-center gap-1.5 px-6 py-2 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-45 text-background text-xs font-semibold transition"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Evaluating...
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" /> Submit Answer
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-muted-foreground uppercase tracking-wider">
                    Interview Progress
                  </span>
                  <span>
                    {currentNum} / {totalQuestions}
                  </span>
                </div>
                <div className="h-1.5 bg-border overflow-hidden">
                  <div
                    className="h-full bg-[#eca8d6] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="bg-card border border-border p-4 flex items-start gap-3">
                <Lightbulb className="w-4 h-4 text-[#fbbf24] shrink-0 mt-0.5" />
                <div className="text-xs text-muted-foreground leading-relaxed">
                  <strong className="text-foreground font-mono uppercase block mb-0.5">
                    Interview Tip
                  </strong>
                  {currentQuestion?.questionType === "behavioral"
                    ? "Structure behavioral stories clearly with Situation, Task, Action, and measurable Result."
                    : "Review and refine any technical terms in your transcript before submitting."}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <ConfirmDialog
        open={confirmEndOpen}
        title="End Interview Early?"
        message="Unanswered questions will not receive marks, and your completed responses will be compiled into a performance report."
        confirmLabel="End & Generate Report"
        onConfirm={handleEndInterviewEarly}
        onCancel={() => setConfirmEndOpen(false)}
      />
    </div>
  );
}
