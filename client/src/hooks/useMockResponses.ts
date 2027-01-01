import { useState, useEffect, type MutableRefObject } from "react";
import { useSpeechRecognition } from "./useSpeechRecognition";
import { useZaraSpeech } from "./useZaraSpeech";

export function useMockResponses(
  stage: string,
  remainingSeconds: number,
  streaming: boolean,
  ending: boolean,
  setAnswer: (text: string) => void,
  mountedRef: MutableRefObject<boolean>,
  requestIdRef: MutableRefObject<number>
) {
  const readMode = (key: string) => {
    try {
      return localStorage.getItem(key) === "voice";
    } catch {
      return false;
    }
  };
  const [voiceOnly, setVoiceOnly] = useState(() => readMode("mock.voiceOnly"));
  const [ready, setReady] = useState(false);
  const [activity, setActivity] = useState(0);
  const speech = useSpeechRecognition((text) => {
    setAnswer(text);
    setActivity((n) => n + 1);
  });
  const chooseMode = (voice: boolean) => {
    if (stage !== "lobby") return;
    setVoiceOnly(voice);
    try {
      localStorage.setItem("mock.voiceOnly", voice ? "voice" : "mixed");
    } catch {
      /* optional preference */
    }
  };
  const zara = useZaraSpeech();
  const { stopZaraSpeech } = zara;
  const expired = remainingSeconds <= 0;
  useEffect(() => {
    if (expired) {
      speech.stop();
      setReady(false);
      return;
    }
    if (!ready || stage !== "active" || zara.controls.speaking || streaming || ending) return;
    setReady(false);
    if (speech.supported && !speech.errorCode && !document.hidden) speech.start();
  }, [
    ready,
    stage,
    zara.controls.speaking,
    streaming,
    ending,
    expired,
    speech.start,
    speech.stop,
    speech.supported,
    speech.errorCode
  ]);
  useEffect(() => {
    mountedRef.current = true;
    const cleanup = () => {
      stopZaraSpeech();
      speech.stop();
    };
    cleanup();
    window.addEventListener("beforeunload", cleanup);
    window.addEventListener("pagehide", cleanup);
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      cleanup();
      window.removeEventListener("beforeunload", cleanup);
      window.removeEventListener("pagehide", cleanup);
    };
  }, [speech.stop, stopZaraSpeech]);

  const restoreMode = (id: string) => setVoiceOnly(readMode("mock.mode." + id));
  const saveMode = (id: string) => {
    try {
      localStorage.setItem("mock.mode." + id, voiceOnly ? "voice" : "mixed");
    } catch {
      /* optional */
    }
  };
  return { voiceOnly, chooseMode, restoreMode, saveMode, activity, setReady, speech, zara, expired };
}
