import { Mic, Play, RotateCcw, Square, Terminal } from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";

const MonacoCodeEditor = lazy(() => import("./MonacoCodeEditor"));
import { useQuery } from "@tanstack/react-query";
import { DesktopRecommendedBanner } from "../layout/DesktopRecommendedBanner";
import { Button } from "../ui/Button";
import { api } from "../../services/api";
import { useSpeechRecognition } from "../../hooks/useSpeechRecognition";
import { useThemeStore } from "../../store/themeStore";
import {
  getDefaultLanguageForQuestion,
  getStarterTemplate,
  isStarterTemplate,
  type CodeLanguage
} from "../../lib/codeTemplates";
import type { Question, SessionMode } from "../../types";

interface LanguageOption {
  id: CodeLanguage;
  label: string;
  available: boolean;
  note?: string;
}

interface CodeRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  language: CodeLanguage;
}

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { id: "typescript", label: "TypeScript", available: false },
  { id: "javascript", label: "JavaScript (Node)", available: false },
  { id: "python", label: "Python 3", available: false },
  { id: "sql", label: "SQL (SQLite)", available: false },
  { id: "cpp", label: "C++ (g++)", available: false },
  { id: "c", label: "C (gcc)", available: false },
  { id: "java", label: "Java (JDK)", available: false },
  { id: "go", label: "Go", available: false }
];

interface AnswerEditorProps {
  mode: SessionMode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  question?: Question;
}

export const AnswerEditor = ({ mode, value, onChange, placeholder, question }: AnswerEditorProps) => {
  const defaultLanguage = getDefaultLanguageForQuestion(question);
  const [language, setLanguage] = useState<CodeLanguage>(defaultLanguage);
  const [stdin, setStdin] = useState("");
  const [consoleTab, setConsoleTab] = useState<"output" | "stdin">("output");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<CodeRunResult | null>(null);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const speech = useSpeechRecognition(onChange);

  useEffect(() => {
    setLanguage(getDefaultLanguageForQuestion(question));
    setRunResult(null);
  }, [question?.id]);

  const languagesQuery = useQuery({
    queryKey: ["code", "languages"],
    queryFn: async () => {
      const { data } = await api.get<{ languages: LanguageOption[] }>("/api/code/languages");
      return data.languages;
    },
    enabled: mode === "code",
    staleTime: 5 * 60 * 1000
  });

  const languageOptions = languagesQuery.data ?? DEFAULT_LANGUAGES;
  const selectedLangInfo = useMemo(
    () => languageOptions.find((item) => item.id === language),
    [language, languageOptions]
  );

  const starterCode = useMemo(() => getStarterTemplate(language, question), [language, question]);

  const handleLanguageChange = (nextLang: CodeLanguage) => {
    setLanguage(nextLang);
    setRunResult(null);
    if (!value.trim() || isStarterTemplate(value, question)) {
      onChange(getStarterTemplate(nextLang, question));
    }
  };

  const handleRunCode = async () => {
    const source = value.trim() ? value : starterCode;
    if (!value.trim()) onChange(source);
    if (selectedLangInfo && !selectedLangInfo.available) {
      setConsoleTab("output");
      setRunResult({
        stdout: "",
        stderr:
          selectedLangInfo.note ||
          "Code execution sandbox is unavailable right now — submit your answer for AI grading instead.",
        exitCode: 1,
        timedOut: false,
        durationMs: 0,
        language
      });
      return;
    }
    setRunning(true);
    setConsoleTab("output");
    try {
      const { data } = await api.post<{ result: CodeRunResult }>("/api/code/run", {
        language,
        code: source,
        stdin: stdin || undefined
      });
      setRunResult(data.result);
    } catch (error) {
      const errMsg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        "Code execution sandbox is unavailable.";
      setRunResult({
        stdout: "",
        stderr: errMsg,
        exitCode: 1,
        timedOut: false,
        durationMs: 0,
        language
      });
    } finally {
      setRunning(false);
    }
  };

  if (mode === "code") {
    const editorValue = value || starterCode;
    const hasAnySandbox = Boolean(languagesQuery.data?.some((item) => item.available));
    const canRunSelected = Boolean(hasAnySandbox && selectedLangInfo?.available);
    return (
      <div>
        <DesktopRecommendedBanner feature="Code Editor" />
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Code language"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                value={language}
                onChange={(event) => handleLanguageChange(event.target.value as CodeLanguage)}
              >
                {languageOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                    {hasAnySandbox && !item.available ? " (Unavailable)" : ""}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChange(starterCode);
                  setRunResult(null);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
              {!hasAnySandbox && !languagesQuery.isLoading ? (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  AI code review active · write your solution and submit for rubric feedback
                </span>
              ) : null}
            </div>
            {hasAnySandbox ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={running}
                disabled={!canRunSelected}
                onClick={handleRunCode}
              >
                <Play className="h-3.5 w-3.5" />
                Run Code
              </Button>
            ) : null}
          </div>

          <Suspense
            fallback={
              <div className="flex h-[340px] items-center justify-center bg-slate-50 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                Loading code editor...
              </div>
            }
          >
            <MonacoCodeEditor
              theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
              language={language}
              value={editorValue}
              onChange={onChange}
            />
          </Suspense>

          {hasAnySandbox ? (
            <div className="border-t border-slate-200 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConsoleTab("output")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      consoleTab === "output" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    Console Output
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsoleTab("stdin")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      consoleTab === "stdin" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Custom Stdin
                  </button>
                </div>

                {runResult ? (
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        runResult.exitCode === 0 && !runResult.timedOut
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {runResult.timedOut
                        ? "Timed Out"
                        : runResult.exitCode === 0
                          ? "Exited 0"
                          : `Exit ${runResult.exitCode ?? 1}`}
                    </span>
                    <span className="text-slate-400">{runResult.durationMs} ms</span>
                  </div>
                ) : null}
              </div>

              {consoleTab === "output" ? (
                <div className="max-h-44 min-h-[104px] overflow-y-auto p-3 font-mono text-xs leading-5">
                  {running ? (
                    <span className="text-slate-400">Executing in sandbox...</span>
                  ) : runResult ? (
                    <div className="space-y-2">
                      {runResult.stdout ? (
                        <pre className="whitespace-pre-wrap text-emerald-300">{runResult.stdout}</pre>
                      ) : null}
                      {runResult.stderr ? (
                        <pre className="whitespace-pre-wrap text-red-300">{runResult.stderr}</pre>
                      ) : null}
                      {!runResult.stdout && !runResult.stderr ? (
                        <span className="text-slate-500">Program exited with no output.</span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-slate-500">
                      Click &ldquo;Run Code&rdquo; to execute your solution and inspect stdout/stderr.
                    </span>
                  )}
                </div>
              ) : (
                <div className="p-3">
                  <textarea
                    value={stdin}
                    onChange={(event) => setStdin(event.target.value)}
                    rows={4}
                    placeholder="Optional standard input passed to your program..."
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 p-2.5 font-mono text-xs text-slate-100 outline-none focus:border-blue-500"
                  />
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (mode === "voice") {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center gap-4 text-center">
          <button
            type="button"
            onClick={speech.listening ? speech.stop : speech.start}
            disabled={!speech.supported}
            className={`flex h-20 w-20 items-center justify-center rounded-full transition ${
              speech.listening
                ? "bg-red-600 text-white"
                : "bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
            }`}
          >
            {speech.listening ? <Square className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
          </button>
          <div className="flex h-10 w-full max-w-md items-center justify-center gap-2 rounded-lg bg-slate-100 text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span className={`h-2 w-2 rounded-full ${speech.listening ? "bg-red-500" : "bg-slate-400"}`} />
            {speech.supported
              ? speech.listening
                ? "Listening in browser"
                : "Browser speech recognition ready"
              : "Browser speech recognition is not supported here"}
          </div>
          <textarea
            className="min-h-[160px] w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Transcript preview appears here after transcription."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <textarea
        className="min-h-[220px] w-full resize-y rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={
          placeholder ??
          "Structure your answer: core approach, trade-offs, complexity/metrics, and concrete example."
        }
      />
      <div className="mt-2 text-right font-mono text-xs text-slate-500 dark:text-slate-400">
        {value.length} chars
      </div>
    </div>
  );
};
