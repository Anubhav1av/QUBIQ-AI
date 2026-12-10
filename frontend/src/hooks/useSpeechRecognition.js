import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearManagedTimer,
  registerSpeechStopper,
  registerTimer,
} from "../utils/mediaCleanup";

export function useSpeechRecognition() {
  const SpeechRecognition =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const isSupported = Boolean(SpeechRecognition);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState("");

  const recognitionRef = useRef(null);
  const wantListeningRef = useRef(false);
  const terminatedRef = useRef(false);
  const restartTimerRef = useRef(null);
  const onFinalSegmentRef = useRef(null);
  const lastSpeechAtRef = useRef(null);
  const pauseStatsRef = useRef({ pauseCount: 0, longPauseCount: 0 });

  const clearPendingRestart = useCallback(() => {
    if (restartTimerRef.current) {
      clearManagedTimer(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const detachAndStopInstance = useCallback((instance) => {
    if (!instance) return;
    try {
      instance.onstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      instance.stop();
    } catch {
      // Ignore stop errors if already stopped
    }
    try {
      instance.abort?.();
    } catch {
      // Ignore abort errors
    }
  }, []);

  const stop = useCallback(
    ({ permanent = false } = {}) => {
      wantListeningRef.current = false;
      if (permanent) {
        terminatedRef.current = true;
      }
      clearPendingRestart();
      setIsListening(false);
      setInterimText("");
      if (recognitionRef.current) {
        detachAndStopInstance(recognitionRef.current);
        recognitionRef.current = null;
      }
    },
    [clearPendingRestart, detachAndStopInstance]
  );

  const allowRestartForNewSession = useCallback(() => {
    terminatedRef.current = false;
  }, []);

  const resetMetrics = useCallback(() => {
    lastSpeechAtRef.current = null;
    pauseStatsRef.current = { pauseCount: 0, longPauseCount: 0 };
    setInterimText("");
    setError("");
  }, []);

  const start = useCallback(
    (onFinalSegment) => {
      if (terminatedRef.current) {
        return;
      }
      if (!SpeechRecognition) {
        setError(
          "Live browser speech recognition is unavailable in this browser. Use manual text input."
        );
        return;
      }

      clearPendingRestart();
      if (recognitionRef.current) {
        detachAndStopInstance(recognitionRef.current);
        recognitionRef.current = null;
      }

      onFinalSegmentRef.current = onFinalSegment;
      wantListeningRef.current = true;
      setError("");

      const instance = new SpeechRecognition();
      instance.continuous = true;
      instance.interimResults = true;
      instance.lang = "en-US";

      instance.onstart = () => {
        if (!wantListeningRef.current || terminatedRef.current || recognitionRef.current !== instance) {
          detachAndStopInstance(instance);
          return;
        }
        setIsListening(true);
        lastSpeechAtRef.current = Date.now();
      };

      instance.onresult = (event) => {
        if (!wantListeningRef.current || terminatedRef.current) return;
        const now = Date.now();
        if (lastSpeechAtRef.current) {
          const gapSec = (now - lastSpeechAtRef.current) / 1000;
          if (gapSec >= 1.5) {
            pauseStatsRef.current.pauseCount += 1;
          }
          if (gapSec >= 3.0) {
            pauseStatsRef.current.longPauseCount += 1;
          }
        }
        lastSpeechAtRef.current = now;

        let interim = "";
        let finalized = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalized += `${transcript.trim()} `;
          } else {
            interim += transcript;
          }
        }

        setInterimText(interim.trim());
        if (finalized.trim() && onFinalSegmentRef.current) {
          onFinalSegmentRef.current(finalized.trim());
        }
      };

      instance.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setError("Microphone speech permission denied. You can still type your response.");
          wantListeningRef.current = false;
          setIsListening(false);
        } else if (event.error === "network" || event.error === "no-speech") {
          if (wantListeningRef.current && !terminatedRef.current) {
            setError(`Speech recognition notice (${event.error}). Attempting recovery...`);
          }
        } else if (event.error !== "aborted") {
          setError(`Speech recognition error: ${event.error}`);
        }
      };

      instance.onend = () => {
        setInterimText("");
        if (
          wantListeningRef.current &&
          !terminatedRef.current &&
          recognitionRef.current === instance
        ) {
          clearPendingRestart();
          restartTimerRef.current = registerTimer(
            setTimeout(() => {
              restartTimerRef.current = null;
              if (
                wantListeningRef.current &&
                !terminatedRef.current &&
                recognitionRef.current === instance
              ) {
                try {
                  instance.start();
                } catch {
                  setIsListening(false);
                }
              }
            }, 300)
          );
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = instance;
      try {
        instance.start();
      } catch (err) {
        setError(err.message || "Could not start speech recognition.");
      }
    },
    [SpeechRecognition, clearPendingRestart, detachAndStopInstance]
  );

  useEffect(() => {
    const unregister = registerSpeechStopper(stop);
    return () => {
      unregister();
      stop({ permanent: true });
    };
  }, [stop]);

  const getPauseMetrics = useCallback(() => ({ ...pauseStatsRef.current }), []);

  return useMemo(
    () => ({
      isSupported,
      isListening,
      interimText,
      error,
      start,
      stop,
      allowRestartForNewSession,
      resetMetrics,
      getPauseMetrics,
    }),
    [
      isSupported,
      isListening,
      interimText,
      error,
      start,
      stop,
      allowRestartForNewSession,
      resetMetrics,
      getPauseMetrics,
    ]
  );
}
