import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching";
import "monaco-editor/editor/contrib/clipboard/browser/clipboard";
import "monaco-editor/editor/contrib/comment/browser/comment";
import "monaco-editor/editor/contrib/contextmenu/browser/contextmenu";
import "monaco-editor/features/find/register";
import "monaco-editor/editor/contrib/find/browser/findController";
import "monaco-editor/editor/contrib/folding/browser/folding";
import "monaco-editor/editor/contrib/indentation/browser/indentation";
import "monaco-editor/editor/contrib/lineSelection/browser/lineSelection";
import "monaco-editor/editor/contrib/linesOperations/browser/linesOperations";
import "monaco-editor/editor/contrib/multicursor/browser/multicursor";
import "monaco-editor/editor/contrib/suggest/browser/suggestController";
import "monaco-editor/editor/contrib/wordHighlighter/browser/wordHighlighter";
import "monaco-editor/editor/contrib/wordOperations/browser/wordOperations";
import "monaco-editor/languages/definitions/cpp/register";
import "monaco-editor/languages/definitions/go/register";
import "monaco-editor/languages/definitions/java/register";
import "monaco-editor/languages/definitions/javascript/register";
import "monaco-editor/languages/definitions/python/register";
import "monaco-editor/languages/definitions/sql/register";
import "monaco-editor/languages/definitions/typescript/register";
import Editor, { loader } from "@monaco-editor/react";
import editorWorker from "monaco-editor/editor/editor.worker?worker";

if (typeof window !== "undefined") {
  (
    self as unknown as { MonacoEnvironment?: { getWorker: (_moduleId: string, label: string) => Worker } }
  ).MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    }
  };
}

loader.config({ monaco });

const defineInterviewGptThemes = (monacoInstance: typeof monaco) => {
  monacoInstance.editor.defineTheme("interviewgpt-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "5F6D85", fontStyle: "italic" },
      { token: "keyword", foreground: "2244CE", fontStyle: "bold" },
      { token: "string", foreground: "107453" },
      { token: "number", foreground: "A45808" },
      { token: "type", foreground: "3158EB" }
    ],
    colors: {
      "editor.background": "#FFFFFF",
      "editor.foreground": "#101C36",
      "editor.lineHighlightBackground": "#EFF3F9",
      "editor.selectionBackground": "#DCE5FE",
      "editorLineNumber.foreground": "#5F6D85",
      "editorLineNumber.activeForeground": "#3158EB",
      "editorGutter.background": "#F6F8FC",
      "editorCursor.foreground": "#3158EB"
    }
  });

  monacoInstance.editor.defineTheme("interviewgpt-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "A1B1CE", fontStyle: "italic" },
      { token: "keyword", foreground: "ABC2FF", fontStyle: "bold" },
      { token: "string", foreground: "6DE2B3" },
      { token: "number", foreground: "FFCC84" },
      { token: "type", foreground: "B396F5" }
    ],
    colors: {
      "editor.background": "#142039",
      "editor.foreground": "#F5F8FF",
      "editor.lineHighlightBackground": "#1D2C48",
      "editor.selectionBackground": "#1C3265",
      "editorLineNumber.foreground": "#A1B1CE",
      "editorLineNumber.activeForeground": "#ABC2FF",
      "editorGutter.background": "#0B1428",
      "editorCursor.foreground": "#ABC2FF"
    }
  });
};

interface MonacoCodeEditorProps {
  theme: "vs-dark" | "light";
  language: string;
  value: string;
  onChange: (value: string) => void;
}

export default function MonacoCodeEditor({ theme, language, value, onChange }: MonacoCodeEditorProps) {
  return (
    <Editor
      height="340px"
      theme={theme === "vs-dark" ? "interviewgpt-dark" : "interviewgpt-light"}
      language={language}
      value={value}
      beforeMount={defineInterviewGptThemes}
      onChange={(next) => onChange(next ?? "")}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        fontFamily: "'JetBrains Mono', monospace",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        padding: { top: 12, bottom: 12 }
      }}
    />
  );
}
