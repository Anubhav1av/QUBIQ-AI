/**
 * Centralized, idempotent media resource manager for the AI Mock Interview System.
 * Tracks all interview-owned MediaStreams, tracks, video elements, AudioContexts,
 * audio nodes, animation frames, recorders, timers, and SpeechRecognition hooks so
 * hardware access is completely released immediately upon completion or navigation.
 */

const activeStreams = new Set();
const activeAudioContexts = new Set();
const activeAudioNodes = new Set();
const activeVideoElements = new Set();
const activeRafIds = new Set();
const activeTimers = new Set();
const activeRecorders = new Set();
const speechStopCallbacks = new Set();
const endedSessionIds = new Set();

const MEDIA_ALLOWED_ROUTE_RE = /^\/interview\/[^/]+\/(device-check|live)\/?$/;

export function isMediaAllowedPath(pathname) {
  if (typeof pathname !== "string") return true;
  return MEDIA_ALLOWED_ROUTE_RE.test(pathname);
}

export function markSessionEnded(interviewId) {
  if (interviewId) {
    endedSessionIds.add(String(interviewId));
  }
}

export function clearSessionEnded(interviewId) {
  if (interviewId) {
    endedSessionIds.delete(String(interviewId));
  }
}

export function isSessionEnded(interviewId) {
  if (!interviewId) return false;
  return endedSessionIds.has(String(interviewId));
}

function syncDomMediaAttributes() {
  if (typeof document === "undefined" || !document.documentElement) return;
  try {
    const snap = getMediaDebugSnapshot();
    const root = document.documentElement;
    root.setAttribute("data-media-streams", String(snap.activeStreamCount));
    root.setAttribute("data-media-live-tracks", String(snap.liveTrackCount));
    root.setAttribute("data-media-audio-ctx", String(snap.audioContextCount));
    root.setAttribute("data-media-video-src", String(snap.videoWithSrcCount));
  } catch {
    // Ignore DOM attribute sync errors
  }
}

export function registerStream(stream) {
  if (stream) {
    activeStreams.add(stream);
  }
  syncDomMediaAttributes();
  return stream;
}

export function stopStream(stream) {
  if (!stream) return;
  try {
    const tracks = typeof stream.getTracks === "function" ? stream.getTracks() : [];
    for (const track of tracks) {
      try {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        if (track.readyState !== "ended") {
          track.stop();
        }
      } catch {
        // Ignore individual track stop errors
      }
    }
  } catch {
    // Ignore getTracks errors
  }

  for (const el of activeVideoElements) {
    try {
      if (el && el.srcObject === stream) {
        el.pause?.();
        el.srcObject = null;
      }
    } catch {
      // Ignore DOM errors
    }
  }

  activeStreams.delete(stream);
  syncDomMediaAttributes();
}

export function registerVideoElement(el) {
  if (el) {
    activeVideoElements.add(el);
  }
  return el;
}

export function attachStreamToVideo(el, stream) {
  if (!el) return;
  activeVideoElements.add(el);
  try {
    if (el.srcObject !== (stream || null)) {
      el.srcObject = stream || null;
    }
  } catch {
    // Ignore assignment errors
  }
  syncDomMediaAttributes();
}

export function detachVideoElement(el) {
  if (!el) return;
  try {
    el.pause?.();
    if (el.srcObject) {
      el.srcObject = null;
    }
    el.removeAttribute?.("src");
  } catch {
    // Ignore DOM cleanup errors
  }
  activeVideoElements.delete(el);
  syncDomMediaAttributes();
}

export function registerAudioContext(ctx) {
  if (ctx) {
    activeAudioContexts.add(ctx);
  }
  syncDomMediaAttributes();
  return ctx;
}

export function closeAudioContext(ctx) {
  if (!ctx) return;
  try {
    if (ctx.state !== "closed") {
      ctx.close?.().catch?.(() => {});
    }
  } catch {
    // Ignore close errors
  }
  activeAudioContexts.delete(ctx);
  syncDomMediaAttributes();
}

export function registerAudioNode(node) {
  if (node) {
    activeAudioNodes.add(node);
  }
  return node;
}

export function registerRecorder(recorder) {
  if (recorder) {
    activeRecorders.add(recorder);
  }
  return recorder;
}

export function registerRaf(rafId) {
  if (rafId != null) {
    activeRafIds.add(rafId);
  }
  return rafId;
}

export function clearManagedRaf(rafId) {
  if (rafId == null) return;
  try {
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
    }
  } catch {
    // Ignore cancelAnimationFrame errors
  }
  activeRafIds.delete(rafId);
}

export function registerTimer(timerId) {
  if (timerId != null) {
    activeTimers.add(timerId);
  }
  return timerId;
}

export function clearManagedTimer(timerId) {
  if (timerId == null) return;
  try {
    clearTimeout(timerId);
    clearInterval(timerId);
  } catch {
    // Ignore timer errors
  }
  activeTimers.delete(timerId);
}

export function registerSpeechStopper(fn) {
  if (typeof fn !== "function") return () => {};
  speechStopCallbacks.add(fn);
  return () => {
    speechStopCallbacks.delete(fn);
  };
}

/**
 * Acquires getUserMedia safely with async cancellation & session-ended guards so a late-resolving
 * permission prompt never leaks an unstopped camera/mic stream after completion or navigation.
 */
export async function acquireManagedUserMedia({ constraints, sessionId, isCancelled }) {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("MediaDevices API is unavailable in this browser context.");
  }
  if (sessionId && isSessionEnded(sessionId)) {
    return null;
  }
  if (
    typeof window !== "undefined" &&
    window.location?.pathname &&
    !isMediaAllowedPath(window.location.pathname)
  ) {
    return null;
  }
  if (isCancelled?.()) {
    return null;
  }

  const stream = await navigator.mediaDevices.getUserMedia(constraints);

  const blockedAfterResolve =
    Boolean(isCancelled?.()) ||
    Boolean(sessionId && isSessionEnded(sessionId)) ||
    (typeof window !== "undefined" &&
      Boolean(window.location?.pathname) &&
      !isMediaAllowedPath(window.location.pathname));

  if (blockedAfterResolve) {
    stopStream(stream);
    return null;
  }

  return registerStream(stream);
}

/**
 * Immediately stops all active interview-owned media tracks, SpeechRecognition instances,
 * AudioContexts, analysers, animation frames, timers, and video element srcObjects.
 * Safe and idempotent to call multiple times.
 */
export function cleanupAllMedia({ markSessionEndedForId, permanentSpeechStop = false } = {}) {
  if (markSessionEndedForId) {
    markSessionEnded(markSessionEndedForId);
  }

  for (const stopFn of Array.from(speechStopCallbacks)) {
    try {
      stopFn({ permanent: Boolean(permanentSpeechStop) });
    } catch {
      // Ignore speech cleanup errors
    }
  }

  try {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore speechSynthesis errors
  }

  for (const rafId of Array.from(activeRafIds)) {
    clearManagedRaf(rafId);
  }

  for (const timerId of Array.from(activeTimers)) {
    clearManagedTimer(timerId);
  }

  for (const recorder of Array.from(activeRecorders)) {
    try {
      if (recorder && recorder.state && recorder.state !== "inactive") {
        recorder.stop();
      }
    } catch {
      // Ignore MediaRecorder stop errors
    }
    activeRecorders.delete(recorder);
  }

  for (const node of Array.from(activeAudioNodes)) {
    try {
      node?.disconnect?.();
    } catch {
      // Ignore AudioNode disconnect errors
    }
    activeAudioNodes.delete(node);
  }

  for (const ctx of Array.from(activeAudioContexts)) {
    try {
      if (ctx && ctx.state !== "closed") {
        ctx.close?.().catch?.(() => {});
      }
    } catch {
      // Ignore AudioContext close errors
    }
    activeAudioContexts.delete(ctx);
  }

  for (const el of Array.from(activeVideoElements)) {
    detachVideoElement(el);
  }

  if (typeof document !== "undefined" && document.querySelectorAll) {
    try {
      document.querySelectorAll("video").forEach((videoEl) => {
        if (videoEl.srcObject) {
          const obj = videoEl.srcObject;
          if (typeof obj?.getTracks === "function") {
            obj.getTracks().forEach((track) => {
              try {
                track.onended = null;
                track.stop();
              } catch {
                // Ignore
              }
            });
          }
          videoEl.pause?.();
          videoEl.srcObject = null;
        }
      });
    } catch {
      // Ignore DOM scan errors
    }
  }

  for (const stream of Array.from(activeStreams)) {
    stopStream(stream);
  }
  syncDomMediaAttributes();
}

export function enforceNoActiveMediaOnRoute(pathname) {
  if (!isMediaAllowedPath(pathname)) {
    cleanupAllMedia({ permanentSpeechStop: true });
  }
}

export function getMediaDebugSnapshot() {
  const streams = Array.from(activeStreams);
  const trackStates = [];
  for (const stream of streams) {
    const tracks = typeof stream.getTracks === "function" ? stream.getTracks() : [];
    for (const track of tracks) {
      trackStates.push({
        kind: track.kind,
        readyState: track.readyState,
        enabled: track.enabled,
      });
    }
  }

  const videoWithSrcCount =
    typeof document !== "undefined" && document.querySelectorAll
      ? Array.from(document.querySelectorAll("video")).filter((v) => Boolean(v.srcObject)).length
      : 0;

  return {
    activeStreamCount: streams.length,
    activeTrackCount: trackStates.length,
    liveTrackCount: trackStates.filter((t) => t.readyState === "live").length,
    trackStates,
    videoWithSrcCount,
    audioContextCount: activeAudioContexts.size,
    rafCount: activeRafIds.size,
    timerCount: activeTimers.size,
    recorderCount: activeRecorders.size,
    endedSessionIds: Array.from(endedSessionIds),
  };
}

let lifecycleListenersInstalled = false;

export function installWindowLifecycleCleanup() {
  if (lifecycleListenersInstalled || typeof window === "undefined") return;
  lifecycleListenersInstalled = true;

  const handleUnload = () => {
    cleanupAllMedia({ permanentSpeechStop: true });
  };
  window.addEventListener("pagehide", handleUnload);
  window.addEventListener("beforeunload", handleUnload);
  window.__AI_INTERVIEW_MEDIA_DEBUG__ = getMediaDebugSnapshot;
  syncDomMediaAttributes();
}

installWindowLifecycleCleanup();
