import { useCallback, useRef } from "react";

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
  const sentences = clean.match(/[^.!?]+[.!?]?/g) ?? [clean];
  const chunks: string[] = [];

  sentences.forEach((sentence) => {
    const trimmed = sentence.trim();
    if (!trimmed) return;
    if (trimmed.length <= 230) {
      chunks.push(trimmed);
      return;
    }

    const words = trimmed.split(/\s+/);
    let current = "";
    words.forEach((word) => {
      const next = current ? `${current} ${word}` : word;
      if (next.length > 210 && current) {
        chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    });
    if (current) chunks.push(current);
  });

  return chunks.length ? chunks : [clean];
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

export const useZaraSpeech = (muted: boolean) => {
  const speechRunRef = useRef(0);

  const stopZaraSpeech = useCallback(() => {
    speechRunRef.current += 1;
    stopSpeech();
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const runId = speechRunRef.current + 1;
      speechRunRef.current = runId;
      stopSpeech();

      const speakQueue = () => {
        if (speechRunRef.current !== runId) return;
        const chunks = splitSpeechChunks(text);
        const voice = preferredVoice();
        let index = 0;

        const speakNext = () => {
          if (speechRunRef.current !== runId || index >= chunks.length) return;
          const utterance = new SpeechSynthesisUtterance(chunks[index]);
          utterance.rate = 0.9;
          utterance.pitch = 1.02;
          utterance.volume = 1;
          utterance.voice = voice;
          utterance.onend = () => {
            index += 1;
            window.setTimeout(speakNext, 160);
          };
          window.speechSynthesis.speak(utterance);
        };

        speakNext();
      };

      if (!window.speechSynthesis.getVoices().length) {
        let started = false;
        const startOnce = () => {
          if (started) return;
          started = true;
          speakQueue();
        };
        window.speechSynthesis.onvoiceschanged = startOnce;
        window.setTimeout(startOnce, 350);
        return;
      }

      speakQueue();
    },
    [muted]
  );

  return { speakText, stopZaraSpeech };
};
