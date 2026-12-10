import test from "node:test";
import assert from "node:assert/strict";

import {
  acquireManagedUserMedia,
  attachStreamToVideo,
  clearSessionEnded,
  cleanupAllMedia,
  enforceNoActiveMediaOnRoute,
  getMediaDebugSnapshot,
  isMediaAllowedPath,
  markSessionEnded,
  registerAudioContext,
  registerAudioNode,
  registerRecorder,
  registerSpeechStopper,
  registerStream,
} from "../src/utils/mediaCleanup.js";

function createFakeStream(id = "s1") {
  const tracks = ["video", "audio"].map((kind) => ({
    id: `${id}-${kind}`,
    kind,
    readyState: "live",
    enabled: true,
    onended: () => {},
    stop() {
      this.readyState = "ended";
    },
  }));
  return {
    id,
    getTracks: () => tracks,
    getVideoTracks: () => [tracks[0]],
    getAudioTracks: () => [tracks[1]],
  };
}

test("isMediaAllowedPath permits only device-check and live interview routes", () => {
  assert.equal(isMediaAllowedPath("/interview/6b199/device-check"), true);
  assert.equal(isMediaAllowedPath("/interview/6b199/live"), true);
  assert.equal(isMediaAllowedPath("/reports/6b199"), false);
  assert.equal(isMediaAllowedPath("/history"), false);
  assert.equal(isMediaAllowedPath("/dashboard"), false);
  assert.equal(isMediaAllowedPath("/interview/new"), false);
});

test("cleanupAllMedia stops all tracks, clears video srcObject, closes AudioContext, stops speech idempotently", () => {
  cleanupAllMedia();
  clearSessionEnded("sess-1");

  const stream = createFakeStream("s-main");
  registerStream(stream);

  const videoEl = { srcObject: null, paused: false, pause() { this.paused = true; }, removeAttribute() {} };
  attachStreamToVideo(videoEl, stream);
  assert.equal(videoEl.srcObject, stream);

  let closed = false;
  registerAudioContext({
    state: "running",
    close: async () => {
      closed = true;
    },
  });

  let disconnected = false;
  registerAudioNode({
    disconnect: () => {
      disconnected = true;
    },
  });

  let recorderStopped = false;
  registerRecorder({
    state: "recording",
    stop() {
      recorderStopped = true;
      this.state = "inactive";
    },
  });

  const speechCalls = [];
  const unregisterSpeech = registerSpeechStopper((opts) => speechCalls.push(opts));

  cleanupAllMedia({ markSessionEndedForId: "sess-1", permanentSpeechStop: true });

  for (const t of stream.getTracks()) {
    assert.equal(t.readyState, "ended");
    assert.equal(t.onended, null);
  }
  assert.equal(videoEl.srcObject, null);
  assert.equal(videoEl.paused, true);
  assert.equal(closed, true);
  assert.equal(disconnected, true);
  assert.equal(recorderStopped, true);
  assert.deepEqual(speechCalls, [{ permanent: true }]);

  const snap = getMediaDebugSnapshot();
  assert.equal(snap.activeStreamCount, 0);
  assert.equal(snap.liveTrackCount, 0);
  assert.equal(snap.audioContextCount, 0);
  assert.equal(snap.recorderCount, 0);

  // Calling again is safe & idempotent
  cleanupAllMedia({ markSessionEndedForId: "sess-1", permanentSpeechStop: true });
  unregisterSpeech();
});

function setMockMediaDevices(mediaDevices) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices },
  });
}

test("pending getUserMedia resolving after session end stops its tracks immediately", async () => {
  cleanupAllMedia();
  clearSessionEnded("sess-race");

  const lateStream = createFakeStream("s-late");
  let resolveGUM;
  setMockMediaDevices({
    getUserMedia: () =>
      new Promise((resolve) => {
        resolveGUM = resolve;
      }),
  });

  const pendingPromise = acquireManagedUserMedia({
    constraints: { video: true, audio: true },
    sessionId: "sess-race",
    isCancelled: () => false,
  });

  // Complete / end session BEFORE permission resolves
  markSessionEnded("sess-race");
  resolveGUM(lateStream);

  const returned = await pendingPromise;
  assert.equal(returned, null);
  for (const t of lateStream.getTracks()) {
    assert.equal(t.readyState, "ended");
  }
  assert.equal(getMediaDebugSnapshot().activeStreamCount, 0);
});

test("route enforcement preserves media on live routes and shuts down on reports/history, while new sessions work", async () => {
  cleanupAllMedia();
  clearSessionEnded("sess-a");
  clearSessionEnded("sess-b");

  const streamA = createFakeStream("s-a");
  registerStream(streamA);

  // Moving between questions stays on /interview/:id/live -> preserved
  enforceNoActiveMediaOnRoute("/interview/sess-a/live");
  assert.equal(getMediaDebugSnapshot().activeStreamCount, 1);
  assert.equal(streamA.getTracks()[0].readyState, "live");

  // Navigating to performance report shuts down all media
  enforceNoActiveMediaOnRoute("/reports/sess-a");
  assert.equal(getMediaDebugSnapshot().activeStreamCount, 0);
  assert.equal(streamA.getTracks()[0].readyState, "ended");

  // Starting a subsequent interview session works normally
  const streamB = createFakeStream("s-b");
  setMockMediaDevices({
    getUserMedia: async () => streamB,
  });
  const acquiredB = await acquireManagedUserMedia({
    constraints: { video: true, audio: true },
    sessionId: "sess-b",
    isCancelled: () => false,
  });
  assert.equal(acquiredB, streamB);
  assert.equal(getMediaDebugSnapshot().liveTrackCount, 2);

  cleanupAllMedia({ markSessionEndedForId: "sess-b", permanentSpeechStop: true });
});
