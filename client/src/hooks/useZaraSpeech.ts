import { ZaraVoice, voiceLabel, type VoiceStatus } from "../lib/zaraVoice";
import { useCallback, useRef, useEffect, useState } from "react";

const stopSpeech = () => {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
};

const normalizeSpokenText = (text: string) =>
  text
    .replace(/\bAPI\b/g, "A P I")
    .replace(/\bURL\b/g, "U R L")
    .replace(/\bDSA\b/g, "D S A")
    .replace(/\bSQL\b/g, "S Q L")
    .replace(/[•#*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3600);

const splitSpeechChunks = (text: string) => {
  const clean = normalizeSpokenText(text);
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];

  sentences.forEach((sentence) => {
    const trimmed = sentence.trim();
    if (!trimmed) return;
    if (trimmed.length <= 110) {
      chunks.push(trimmed);
      return;
    }

    const words = trimmed.split(/\s+/);
    let current = "";
    words.forEach((word) => {
      const next = current ? `${current} ${word}` : word;
      if (next.length > 110 && current) {
        chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    });
    if (current) chunks.push(current);
  });

  return chunks;
};

const preferredVoice = () => {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((voice) => /microsoft (jenny|aria|zira|sara|ava)/i.test(voice.name)) ??
    voices.find((voice) => /google (us|uk).*english.*female/i.test(voice.name)) ??
    voices.find(
      (voice) =>
        /(jenny|aria|zira|sara|ava|samantha|female)/i.test(voice.name) &&
        voice.lang.toLowerCase().startsWith("en")
    ) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en")) ??
    null
  );
};

export const useZaraSpeech = () => {
  const [muted, setMuted] = useState(false);
  const voice = useRef<ZaraVoice | null>(null);
  const run = useRef(0);
  const silent = useRef(muted);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("loading");
  const [usingBrowser, setUsingBrowser] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const engine = new ZaraVoice(setVoiceStatus);
    voice.current = engine;
    return () => {
      run.current++;
      voice.current = null;
      engine.dispose();
      stopSpeech();
    };
  }, []);

  const unlockVoice = useCallback(() => voice.current?.unlock(), []);
  const stopZaraSpeech = useCallback(() => {
    run.current++;
    voice.current?.stop();
    stopSpeech();
    setSpeaking(false);
  }, []);

  useEffect(() => {
    silent.current = muted;
    if (muted) stopZaraSpeech();
  }, [muted, stopZaraSpeech]);

  const speakText = useCallback(
    (text: string) => {
      stopZaraSpeech();
      const chunks = splitSpeechChunks(text);
      if (silent.current || !voice.current || !chunks.length) return;
      const id = run.current;
      const done = () => {
        if (run.current === id) setSpeaking(false);
      };
      setUsingBrowser(false);
      setSpeaking(true);
      voice.current.play(
        chunks,
        (remaining) => {
          setUsingBrowser(true);
          if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return done();
          const next = () => {
            if (id !== run.current) return;
            const sentence = remaining.shift();
            if (!sentence) return done();
            const utterance = new SpeechSynthesisUtterance(sentence);
            utterance.rate = 1.4;
            utterance.pitch = 1.02;
            utterance.voice = preferredVoice();
            utterance.onend = () => window.setTimeout(next, 120);
            utterance.onerror = done;
            window.speechSynthesis.speak(utterance);
          };
          next();
        },
        done
      );
    },
    [stopZaraSpeech]
  );

  return {
    speakText,
    stopZaraSpeech,
    unlockVoice,
    controls: {
      muted,
      setMuted,
      stopZaraSpeech,
      speaking,
      voiceStatus,
      voiceName:
        (speaking && usingBrowser) || voiceStatus === "browser"
          ? "Browser voice"
          : voiceStatus === "ready"
            ? voiceLabel
            : "Loading Luna...",
      previewVoice: () => {
        if (speaking) return stopZaraSpeech();
        unlockVoice();
        speakText("Hi, I'm Zara. Could you walk me through a project you enjoyed building?");
      }
    }
  };
};
