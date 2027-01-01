import { useCallback, useEffect, useRef, useState } from "react";

export type SpeechErrorCode = "unsupported" | "denied" | "no_speech" | "audio" | "unknown";
export type SpeechStatus = "idle" | "listening" | "stopped" | "denied" | "unsupported" | "error";

type SpeechRecognitionErrorEventLike = { error?: string };

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onspeechstart?: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

const mapSpeechError = (raw?: string): { code: SpeechErrorCode; status: SpeechStatus; message: string } => {
  if (raw === "not-allowed" || raw === "service-not-allowed") {
    return {
      code: "denied",
      status: "denied",
      message: "Microphone access was denied. Enable it in your browser settings, or type your answer below."
    };
  }
  if (raw === "audio-capture") {
    return {
      code: "audio",
      status: "error",
      message: "No microphone was detected. Check your device or type your answer below."
    };
  }
  if (raw === "no-speech") {
    return {
      code: "no_speech",
      status: "stopped",
      message: "No speech was heard before the pause timed out. Your transcript is preserved below."
    };
  }
  return {
    code: "unknown",
    status: "error",
    message: "Voice input stopped unexpectedly. Your transcript is preserved below."
  };
};

const joinTranscript = (...parts: string[]) =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

const detectSupport = () =>
  typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

/**
 * Duplicate-free Web Speech API hook:
 * - Preserves committed text across pauses, silence timeouts, and restarts.
 * - Rebuilds each recognition session from event.results[0..n] to prevent duplicated words.
 * - Supports syncText() so manual textarea edits are never overwritten on restart.
 * - Automatically detaches handlers and stops the microphone on unmount.
 */
export const useSpeechRecognition = (onTranscript?: (text: string) => void) => {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const baseTextRef = useRef("");
  const sessionFinalRef = useRef("");
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const [supported] = useState(detectSupport);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [status, setStatus] = useState<SpeechStatus>(() => (detectSupport() ? "idle" : "unsupported"));
  const [errorCode, setErrorCode] = useState<SpeechErrorCode | null>(() =>
    detectSupport() ? null : "unsupported"
  );
  const [error, setError] = useState<string | null>(() =>
    detectSupport()
      ? null
      : "Voice input isn't supported in this browser. You can still type your answers below."
  );

  const [pendingSpeech, setPendingSpeech] = useState(false);
  const detachCurrent = useCallback(() => {
    const active = recognitionRef.current;
    if (!active) return null;
    active.onspeechstart = null;
    setPendingSpeech(false);
    active.onresult = null;
    active.onend = null;
    active.onerror = null;
    recognitionRef.current = null;
    return active;
  }, []);

  const commitSession = useCallback(() => {
    const merged = joinTranscript(baseTextRef.current, sessionFinalRef.current);
    baseTextRef.current = merged;
    sessionFinalRef.current = "";
    return merged;
  }, []);

  const stop = useCallback(() => {
    const active = detachCurrent();
    if (active) {
      try {
        active.stop();
      } catch {
        // Ignore stop errors if recognition was already ended.
      }
    }
    const merged = commitSession();
    setListening(false);
    setTranscript(merged);
    if (supported) {
      setStatus((prev) =>
        prev === "denied" || prev === "error" || prev === "unsupported" ? prev : merged ? "stopped" : "idle"
      );
    }
  }, [commitSession, detachCurrent, supported]);

  const clearError = useCallback(() => {
    setError(null);
    setErrorCode(supported ? null : "unsupported");
    if (supported) {
      setStatus(baseTextRef.current ? "stopped" : "idle");
    }
  }, [supported]);

  const syncText = useCallback((nextText: string) => {
    baseTextRef.current = nextText;
    sessionFinalRef.current = "";
    setTranscript(nextText);
  }, []);

  const start = useCallback(() => {
    const Recognition =
      typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : undefined;
    if (!Recognition) {
      setStatus("unsupported");
      setErrorCode("unsupported");
      setError("Voice input isn't supported in this browser. You can still type your answers below.");
      return;
    }

    const previous = detachCurrent();
    if (previous) {
      try {
        previous.abort();
      } catch {
        // Ignore abort errors on stale recognition instances.
      }
    }
    commitSession();

    setError(null);
    setErrorCode(null);

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    recognition.onspeechstart = () => setPendingSpeech(true);
    recognition.onresult = (event) => {
      let finals = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        const piece = result[0]?.transcript?.trim() ?? "";
        if (!piece) continue;
        if (result.isFinal) finals = joinTranscript(finals, piece);
        else interim = joinTranscript(interim, piece);
      }
      setPendingSpeech(Boolean(interim));
      sessionFinalRef.current = finals;
      const combined = joinTranscript(baseTextRef.current, finals, interim);
      setTranscript(combined);
      onTranscriptRef.current?.(combined);
    };

    recognition.onerror = (event) => {
      const mapped = mapSpeechError(event?.error);
      const merged = commitSession();
      detachCurrent();
      setListening(false);
      setTranscript(merged);
      setErrorCode(mapped.code);
      setError(mapped.message);
      setStatus(mapped.status);
    };

    recognition.onend = () => {
      const merged = commitSession();
      detachCurrent();
      setListening(false);
      setTranscript(merged);
      setStatus((prev) =>
        prev === "denied" || prev === "error" || prev === "unsupported" ? prev : merged ? "stopped" : "idle"
      );
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setStatus("listening");
    } catch (err) {
      const name = err && typeof err === "object" && "name" in err ? String(err.name) : "";
      const mapped = mapSpeechError(name === "NotAllowedError" ? "not-allowed" : "unknown");
      detachCurrent();
      setListening(false);
      setErrorCode(mapped.code);
      setError(mapped.message);
      setStatus(mapped.status);
    }
  }, [commitSession, detachCurrent]);

  const reset = useCallback(() => {
    const active = detachCurrent();
    if (active) {
      try {
        active.stop();
      } catch {
        // Ignore stop errors on reset.
      }
    }
    baseTextRef.current = "";
    sessionFinalRef.current = "";
    setListening(false);
    setTranscript("");
    setError(null);
    setErrorCode(supported ? null : "unsupported");
    setStatus(supported ? "idle" : "unsupported");
    onTranscriptRef.current?.("");
  }, [detachCurrent, supported]);

  useEffect(() => {
    return () => {
      const active = detachCurrent();
      if (active) {
        try {
          active.stop();
        } catch {
          // Ignore unmount stop errors.
        }
      }
    };
  }, [detachCurrent]);

  return {
    supported,
    pendingSpeech,
    listening,
    status,
    transcript,
    error,
    errorCode,
    clearError,
    syncText,
    start,
    stop,
    reset
  };
};
