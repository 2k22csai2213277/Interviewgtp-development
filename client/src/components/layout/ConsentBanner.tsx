import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../ui/Button";

const CONSENT_STORAGE_KEY = "interviewgpt-consent";

export const ConsentBanner = () => {
  const [choice, setChoice] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(CONSENT_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  if (choice) return null;

  const saveChoice = (value: "essential" | "all") => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, value);
    } catch {
      // Ignore storage failures in restricted browsing contexts.
    }
    setChoice(value);
  };

  return (
    <div
      role="region"
      aria-label="Privacy and cookie preferences"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900 sm:flex sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="space-y-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
        <p className="font-semibold text-slate-900 dark:text-white">Privacy &amp; Cookie Preferences</p>
        <p>
          We use essential cookies/storage for authentication and theme preferences, plus optional error
          telemetry. Submitted interview answers are processed by third-party AI providers (OpenAI / Google
          Gemini). See our{" "}
          <Link className="font-semibold text-blue-700 underline dark:text-blue-400" to="/privacy">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
      <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
        <Button type="button" size="sm" variant="outline" onClick={() => saveChoice("essential")}>
          Essential only
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => saveChoice("all")}>
          Accept analytics
        </Button>
      </div>
    </div>
  );
};
