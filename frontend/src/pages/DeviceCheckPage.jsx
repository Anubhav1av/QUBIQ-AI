import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  RefreshCw,
  Shield,
  XCircle,
} from "lucide-react";
import { getApiErrorMessage, interviewAPI } from "../services/api";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import {
  acquireManagedUserMedia,
  attachStreamToVideo,
  clearManagedRaf,
  clearSessionEnded,
  closeAudioContext,
  detachVideoElement,
  markSessionEnded,
  registerAudioContext,
  registerAudioNode,
  registerRaf,
  stopStream,
} from "../utils/mediaCleanup";

// Deduplicate StrictMode double-mounts so POST /generate-start runs once per ID
const inFlightGenStarts = new Map();

export function DeviceCheckPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user } = useAuth();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const audioNodesRef = useRef([]);
  const rafRef = useRef(null);
  const pollRef = useRef(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const attachPreviewVideoRef = useCallback((el) => {
    videoRef.current = el;
    if (el && streamRef.current) {
      attachStreamToVideo(el, streamRef.current);
    }
  }, []);

  const [cameras, setCameras] = useState([]);
  const [mics, setMics] = useState([]);
  const [selectedCam, setSelectedCam] = useState(user?.settings?.preferredCameraId || "");
  const [selectedMic, setSelectedMic] = useState(user?.settings?.preferredMicId || "");
  const [camPermission, setCamPermission] = useState("checking");
  const [micPermission, setMicPermission] = useState("checking");
  const [micLevel, setMicLevel] = useState(0);
  const [accessibilityMode, setAccessibilityMode] = useState(() => {
    try {
      return sessionStorage.getItem(`accMode_${id}`) === "true";
    } catch {
      return false;
    }
  });
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [genState, setGenState] = useState({
    status: "pending",
    message: "Preparing your interview...",
    error: "",
    questionsGenerated: 0,
    numberOfQuestions: 0,
    field: "",
    category: "",
    difficulty: "",
  });
  const [retryingGen, setRetryingGen] = useState(false);
  const [cancellingGen, setCancellingGen] = useState(false);

  const stopMedia = useCallback(() => {
    requestSeqRef.current += 1;
    if (rafRef.current) {
      clearManagedRaf(rafRef.current);
      rafRef.current = null;
    }
    audioNodesRef.current.forEach((node) => {
      try {
        node?.disconnect?.();
      } catch {
        // Ignore disconnect error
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
    if (streamRef.current) {
      stopStream(streamRef.current);
      streamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const initDevices = useCallback(
    async (camId = "", micId = "") => {
      stopMedia();
      const requestSeq = ++requestSeqRef.current;
      clearSessionEnded(id);
      setErrorMsg("");
      setCamPermission("checking");
      setMicPermission("checking");

      if (!navigator.mediaDevices?.getUserMedia) {
        setCamPermission("denied");
        setMicPermission("denied");
        setErrorMsg("MediaDevices API is unavailable in this browser context.");
        return;
      }

      try {
        const constraints = {
          video: camId ? { deviceId: { exact: camId } } : true,
          audio: micId ? { deviceId: { exact: micId } } : true,
        };
        const stream = await acquireManagedUserMedia({
          constraints,
          sessionId: id,
          isCancelled: () => !mountedRef.current || requestSeq !== requestSeqRef.current,
        });
        if (!stream) {
          return;
        }
        streamRef.current = stream;

        const hasVideo = stream.getVideoTracks().length > 0;
        const hasAudio = stream.getAudioTracks().length > 0;
        setCamPermission(hasVideo ? "granted" : "denied");
        setMicPermission(hasAudio ? "granted" : "denied");

        if (videoRef.current) {
          attachStreamToVideo(videoRef.current, stream);
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) {
          stopMedia();
          return;
        }
        const videoList = devices.filter((d) => d.kind === "videoinput");
        const audioList = devices.filter((d) => d.kind === "audioinput");
        setCameras(videoList);
        setMics(audioList);
        if (!camId && videoList[0]) setSelectedCam(videoList[0].deviceId);
        if (!micId && audioList[0]) setSelectedMic(audioList[0].deviceId);

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && hasAudio) {
          const ctx = registerAudioContext(new AudioCtx());
          audioCtxRef.current = ctx;
          const source = registerAudioNode(ctx.createMediaStreamSource(stream));
          const analyser = registerAudioNode(ctx.createAnalyser());
          analyser.fftSize = 256;
          source.connect(analyser);
          audioNodesRef.current = [source, analyser];
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
            setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
            rafRef.current = registerRaf(requestAnimationFrame(updateLevel));
          };
          updateLevel();
        }
      } catch (err) {
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;
        setCamPermission("denied");
        setMicPermission("denied");
        setErrorMsg(
          err?.message ||
            "Camera and microphone access was denied. Enable permissions in browser settings and retry."
        );
      }
    },
    [id, stopMedia]
  );

  useEffect(() => {
    mountedRef.current = true;
    initDevices(user?.settings?.preferredCameraId || "", user?.settings?.preferredMicId || "");
    return () => {
      mountedRef.current = false;
      stopMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, initDevices, stopMedia]);

  const stopGenerationPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const syncGenerationStatus = useCallback(
    async ({ allowAutoStart = false } = {}) => {
      try {
        const res = await interviewAPI.getGenerationStatus(id);
        const data = res.data;
        if (data.interview?.status === "completed") {
          stopGenerationPolling();
          stopMedia();
          navigate(`/reports/${id}`, { replace: true });
          return "completed";
        }

        const statusVal = data.generationStatus || "pending";
        const meta = {
          numberOfQuestions: data.numberOfQuestions || data.interview?.numberOfQuestions || 0,
          field: data.interview?.field || "",
          category: data.interview?.category || "",
          difficulty: data.interview?.difficulty || "",
          questionsGenerated: data.questionsGenerated || 0,
        };

        if (statusVal === "pending" && allowAutoStart) {
          setGenState((prev) => ({
            ...prev,
            ...meta,
            status: "generating",
            message: "Preparing your interview...",
            error: "",
          }));
          if (!inFlightGenStarts.has(id)) {
            const startPromise = interviewAPI.startGeneration(id).finally(() => {
              inFlightGenStarts.delete(id);
            });
            inFlightGenStarts.set(id, startPromise);
          }
          await inFlightGenStarts.get(id);
          return "generating";
        }

        const displayMessage =
          statusVal === "completed"
            ? "Your interview questions are ready."
            : statusVal === "failed"
              ? "Unable to prepare interview. Please retry."
              : data.generationMessage || "Preparing your interview...";

        setGenState({
          ...meta,
          status: statusVal,
          message: displayMessage,
          error: data.generationError || "",
        });

        if (statusVal === "completed" || statusVal === "failed" || statusVal === "cancelled") {
          stopGenerationPolling();
        }
        return statusVal;
      } catch (err) {
        stopGenerationPolling();
        setGenState((prev) => ({
          ...prev,
          status: "failed",
          message: "Unable to prepare interview. Please retry.",
          error: getApiErrorMessage(err, "Unable to connect to the AI service. Please retry."),
        }));
        return "failed";
      }
    },
    [id, navigate, stopGenerationPolling, stopMedia]
  );

  useEffect(() => {
    let mounted = true;
    syncGenerationStatus({ allowAutoStart: true }).then((statusVal) => {
      if (!mounted) return;
      if ((statusVal === "pending" || statusVal === "generating") && !pollRef.current) {
        pollRef.current = setInterval(() => {
          syncGenerationStatus({ allowAutoStart: false });
        }, 1200);
      }
    });
    return () => {
      mounted = false;
      stopGenerationPolling();
    };
  }, [id, stopGenerationPolling, syncGenerationStatus]);

  const handleRetryGeneration = async () => {
    setRetryingGen(true);
    setGenState((prev) => ({
      ...prev,
      status: "generating",
      message: "Preparing your interview...",
      error: "",
    }));
    try {
      await interviewAPI.startGeneration(id);
      stopGenerationPolling();
      pollRef.current = setInterval(() => {
        syncGenerationStatus({ allowAutoStart: false });
      }, 1200);
    } catch (err) {
      setGenState((prev) => ({
        ...prev,
        status: "failed",
        message: "Unable to prepare interview. Please retry.",
        error: getApiErrorMessage(err, "Unable to connect to the AI service. Please retry."),
      }));
    } finally {
      setRetryingGen(false);
    }
  };

  const handleCancelInterview = async () => {
    setCancellingGen(true);
    markSessionEnded(id);
    stopGenerationPolling();
    stopMedia();
    try {
      await interviewAPI.cancelGeneration(id);
    } catch {
      // ignore if already stopped or completed
    }
    sessionStorage.removeItem("pendingInterviewConfig");
    sessionStorage.removeItem(`accMode_${id}`);
    navigate("/interview/new");
  };

  const handleBackToSetup = () => {
    stopGenerationPolling();
    stopMedia();
    navigate("/interview/new");
  };

  const devicesVerified = camPermission === "granted" && micPermission === "granted";

  const handleStartInterview = async () => {
    if (!devicesVerified && !accessibilityMode) {
      showToast(
        "Please grant camera/microphone permissions or enable Text-Only Accessibility Mode.",
        "error"
      );
      return;
    }
    if (genState.status === "cancelled") {
      showToast("This interview was cancelled. Please configure a new session.", "error");
      navigate("/interview/new");
      return;
    }
    setStarting(true);
    try {
      stopGenerationPolling();
      stopMedia();
      sessionStorage.removeItem("pendingInterviewConfig");
      sessionStorage.removeItem(`accMode_${id}`);
      if (genState.status === "pending" || genState.status === "failed") {
        await interviewAPI.startGeneration(id);
      }
      navigate(`/interview/${id}/live`, {
        state: {
          accessibilityMode,
          preferredCam: selectedCam,
          preferredMic: selectedMic,
          fromDeviceCheck: true,
          generationCompleted: genState.status === "completed",
        },
      });
    } catch (err) {
      showToast(getApiErrorMessage(err, "Unable to initiate question generation."), "error");
      setStarting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="pb-4 border-b border-border flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
            <span className="w-6 h-px bg-foreground/30" /> Pre-Flight Hardware
          </span>
          <h1 className="text-3xl sm:text-4xl font-display tracking-tight">
            Camera &amp; Microphone Check
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Verify your hardware while your personalized interview is prepared in the background.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleBackToSetup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-border hover:bg-accent text-xs font-mono uppercase tracking-wider transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Setup
          </button>
          <button
            type="button"
            disabled={cancellingGen}
            onClick={handleCancelInterview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-rose-500/40 text-rose-500 dark:text-rose-300 hover:bg-rose-500/10 text-xs font-mono uppercase tracking-wider transition disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" /> Cancel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Camera Preview */}
        <div className="lg:col-span-3 bg-card border border-border p-5 space-y-4">
          <div className="relative aspect-video bg-black overflow-hidden flex items-center justify-center border border-border">
            {camPermission === "granted" ? (
              <video
                ref={attachPreviewVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover scale-x-[-1]"
              />
            ) : (
              <div className="text-center p-6 text-white/60">
                <Camera className="w-10 h-10 mx-auto mb-2 opacity-60" />
                <p className="text-xs font-mono uppercase tracking-wider">
                  {camPermission === "checking"
                    ? "Requesting camera access..."
                    : "Camera preview unavailable"}
                </p>
              </div>
            )}

            <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1 rounded-full bg-black/75 border border-white/15 text-[11px] font-mono text-white backdrop-blur-md">
              <span
                className={`w-2 h-2 rounded-full ${
                  camPermission === "granted" ? "bg-[#eca8d6]" : "bg-rose-400"
                }`}
              />
              {camPermission === "granted" ? "Camera Ready" : "Camera Blocked"}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1">
                Camera Device
              </label>
              <select
                value={selectedCam}
                onChange={(e) => {
                  setSelectedCam(e.target.value);
                  initDevices(e.target.value, selectedMic);
                }}
                className="w-full px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
              >
                {cameras.map((cam, idx) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {cam.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1">
                Microphone Device
              </label>
              <select
                value={selectedMic}
                onChange={(e) => {
                  setSelectedMic(e.target.value);
                  initDevices(selectedCam, e.target.value);
                }}
                className="w-full px-3 py-2 bg-background border border-border text-xs font-mono text-foreground rounded"
              >
                {mics.map((m, idx) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mic Level */}
          <div>
            <div className="flex items-center justify-between text-xs font-mono mb-1.5">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Mic className="w-3.5 h-3.5 text-[var(--accent-pink-text)]" /> Microphone Input Level
              </span>
              <span className="text-[var(--accent-pink-text)]">{micLevel}%</span>
            </div>
            <div className="h-2 bg-background border border-border overflow-hidden">
              <div
                className="h-full bg-[#eca8d6] transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>
        </div>

        {/* Status, Privacy & Start */}
        <div className="lg:col-span-2 bg-card border border-border p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h2 className="font-display text-2xl">Permission Status</h2>

            <div className="space-y-2.5">
              {[
                { label: "Camera Permission", status: camPermission },
                { label: "Microphone Permission", status: micPermission },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between p-3 bg-background border border-border text-xs font-mono"
                >
                  <span>{item.label}</span>
                  {item.status === "granted" ? (
                    <span className="inline-flex items-center gap-1 text-emerald-500 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" /> Granted
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-500 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4" />{" "}
                      {item.status === "checking" ? "Checking" : "Denied"}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {errorMsg && (
              <div className="p-3.5 border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500 dark:text-rose-300 space-y-2">
                <p>{errorMsg}</p>
                <p className="text-muted-foreground">
                  To fix: Click the lock/camera icon in your browser address bar, allow Camera &amp;
                  Microphone, then click &ldquo;Re-test Devices&rdquo;.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => initDevices(selectedCam, selectedMic)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-border hover:bg-accent text-xs font-mono uppercase tracking-wider transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-test Devices
            </button>

            <div className="p-4 bg-background border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-[var(--accent-pink-text)]">
                <Shield className="w-4 h-4" /> Privacy &amp; Recording Notice
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Video is never uploaded or stored, and no facial emotion analysis is performed. Media
                tracks stop automatically when the interview finishes. Interview answers, code, and
                redacted resume summaries may be processed by Google Gemini or Groq for AI question
                generation and evaluation; camera recordings and microphone audio are never sent to
                Groq.
              </p>
            </div>

            <label className="flex items-start gap-3 p-3.5 border border-border bg-background cursor-pointer hover:border-foreground/40 transition">
              <input
                type="checkbox"
                checked={accessibilityMode}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  setAccessibilityMode(nextVal);
                  try {
                    sessionStorage.setItem(`accMode_${id}`, nextVal ? "true" : "false");
                  } catch {
                    // ignore storage errors
                  }
                }}
                className="mt-0.5 accent-[#eca8d6]"
              />
              <div>
                <span className="text-xs font-medium flex items-center gap-1.5">
                  <Keyboard className="w-3.5 h-3.5 text-[var(--accent-pink-text)]" />
                  Text-Only Accessibility Mode
                </span>
                <span className="text-[11px] text-muted-foreground block mt-0.5">
                  Proceed without camera/microphone using keyboard &amp; coding input only.
                </span>
              </div>
            </label>

            {/* Compact Interview Preparation Status Indicator */}
            <div
              data-testid="device-check-prep-status"
              className={`p-3.5 border transition ${
                genState.status === "completed"
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : genState.status === "failed"
                    ? "border-rose-500/40 bg-rose-500/10"
                    : "border-border bg-background"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                  Interview Preparation
                </span>
                {genState.status === "completed" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Interview ready.
                  </span>
                ) : genState.status === "failed" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-rose-500 dark:text-rose-300">
                    <AlertCircle className="w-3.5 h-3.5" /> Preparation failed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent-pink-text)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Preparing
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-foreground">
                  {genState.status === "completed"
                    ? "Your interview questions are ready."
                    : genState.status === "failed"
                      ? "Unable to prepare interview. Please retry."
                      : genState.message}
                </p>
                {genState.status === "failed" && (
                  <button
                    type="button"
                    disabled={retryingGen}
                    onClick={handleRetryGeneration}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-foreground text-background text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${retryingGen ? "animate-spin" : ""}`} />
                    Retry
                  </button>
                )}
              </div>

              {genState.status === "failed" && genState.error && (
                <p className="mt-1 text-[11px] text-rose-500 dark:text-rose-300 leading-snug">
                  {genState.error}
                </p>
              )}

              {genState.field && (
                <p className="mt-1.5 text-[11px] font-mono text-muted-foreground">
                  {genState.field} &middot; {genState.difficulty} &middot;{" "}
                  {genState.numberOfQuestions} Questions
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={starting || (!devicesVerified && !accessibilityMode)}
            onClick={handleStartInterview}
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-45 text-background font-semibold text-sm transition group"
          >
            <span>{starting ? "Starting Session..." : "Start Interview"}</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      </div>
    </div>
  );
}
