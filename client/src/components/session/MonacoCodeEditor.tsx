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
      { token: "comment", foreground: "62625B", fontStyle: "italic" },
      { token: "keyword", foreground: "0C5A64", fontStyle: "bold" },
      { token: "string", foreground: "166534" },
      { token: "number", foreground: "92400E" },
      { token: "type", foreground: "0F6E7A" }
    ],
    colors: {
      "editor.background": "#FFFFFF",
      "editor.foreground": "#181816",
      "editor.lineHighlightBackground": "#EFEFED",
      "editor.selectionBackground": "#D1EEF1",
      "editorLineNumber.foreground": "#62625B",
      "editorLineNumber.activeForeground": "#0F6E7A",
      "editorGutter.background": "#F7F7F5",
      "editorCursor.foreground": "#0F6E7A"
    }
  });

  monacoInstance.editor.defineTheme("interviewgpt-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "9AA39F", fontStyle: "italic" },
      { token: "keyword", foreground: "78D5DF", fontStyle: "bold" },
      { token: "string", foreground: "86EFAC" },
      { token: "number", foreground: "FCD34D" },
      { token: "type", foreground: "78D5DF" }
    ],
    colors: {
      "editor.background": "#161918",
      "editor.foreground": "#F3F5F4",
      "editor.lineHighlightBackground": "#1F2422",
      "editor.selectionBackground": "#1A545E",
      "editorLineNumber.foreground": "#9AA39F",
      "editorLineNumber.activeForeground": "#78D5DF",
      "editorGutter.background": "#0F1110",
      "editorCursor.foreground": "#78D5DF"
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
