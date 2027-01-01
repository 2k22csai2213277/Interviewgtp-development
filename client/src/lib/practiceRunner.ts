import type { CodeLanguage } from "./codeTemplates";

// Bump when the pinned assets or memory limits in prepare-sandbox change.
const runtimeVersion = "af05728f-128-v1";
const clang = ["clang.wasm", "wasm-ld.wasm", "clang-fs.tar.gz"];
const runtimes: Partial<Record<CodeLanguage, string[]>> = {
  javascript: ["quickjs.wasm"],
  typescript: ["quickjs.wasm"],
  python: ["python-3.11.3.wasm", "python-3.11.3.tar.gz"],
  sql: ["sqlite.wasm"],
  c: clang,
  cpp: clang
};

export function canRunLocally(language: CodeLanguage) {
  return Boolean(
    runtimes[language] &&
    window.Worker &&
    window.WebAssembly &&
    window.MessageChannel &&
    window.DecompressionStream &&
    typeof URL.createObjectURL === "function" &&
    "sandbox" in HTMLIFrameElement.prototype
  );
}

export interface CodeRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  language: CodeLanguage;
}

export async function runPracticeCode(
  language: CodeLanguage,
  code: string,
  stdin: string,
  signal: AbortSignal
): Promise<CodeRunResult> {
  const runtime = runtimes[language];
  if (!runtime || !canRunLocally(language)) throw Error("Local execution is unavailable.");
  const encoder = new TextEncoder();
  if (encoder.encode(code).length > 32000 || encoder.encode(stdin).length > 8000)
    throw Error("Maximum 32 KB of code and 8 KB of input.");
  signal.throwIfAborted();

  // Fetch trusted assets before entering the offline frame. Never interpolate the program into HTML.
  const assets: Record<string, ArrayBuffer> = {};
  const downloads = new AbortController();
  const cancel = () => downloads.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = window.setTimeout(cancel, 90000);
  try {
    await Promise.all(
      runtime.map(async (file) => {
        const response = await fetch(`/sandbox/${file}?v=${runtimeVersion}`, {
          cache: "force-cache",
          credentials: "omit",
          signal: downloads.signal
        });
        if (!response.ok || response.headers.get("content-type")?.includes("text/html"))
          throw Error("Invalid runtime");
        assets[file] = await response.arrayBuffer();
      })
    );
  } catch {
    cancel();
    signal.throwIfAborted();
    throw Error("Could not load the local runtime. Check your connection and retry.");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }

  signal.throwIfAborted();
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Isolated practice runner";
  frame.setAttribute("sandbox", "allow-scripts");
  const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${location.origin} 'wasm-unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"><script src="${location.origin}/sandbox/frame.js"></script>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const { port1, port2 } = new MessageChannel();
  let timer: number | undefined;
  let abort: (() => void) | undefined;
  try {
    return await new Promise<CodeRunResult>((resolve, reject) => {
      abort = () => reject(new Error("Execution cancelled."));
      signal.addEventListener("abort", abort, { once: true });
      timer = window.setTimeout(() => reject(Error("Sandbox could not start.")), 15000);
      frame.onload = () => {
        clearTimeout(timer);
        const start = performance.now();
        const finish = (stdout: string, stderr: string, exitCode: number | null, timedOut = false) =>
          resolve({
            language,
            stdout,
            stderr,
            exitCode,
            timedOut,
            durationMs: Math.round(performance.now() - start)
          });
        timer = window.setTimeout(() => finish("", "Execution stopped after 5 seconds.", null, true), 5000);
        port1.onmessage = ({ data }) => {
          if (
            typeof data?.stdout !== "string" ||
            typeof data.stderr !== "string" ||
            !Number.isInteger(data.exitCode)
          ) {
            reject(Error("Invalid sandbox result."));
            return;
          }
          finish(data.stdout.slice(0, 16384), data.stderr.slice(0, 16700), data.exitCode);
        };
        // Opaque origins require "*". This targets only this frame's window.
        frame.contentWindow?.postMessage({ language, code, stdin, assets }, "*", [
          port2,
          ...Object.values(assets)
        ]);
      };
      frame.src = url;
      document.body.append(frame);
    });
  } finally {
    clearTimeout(timer);
    if (abort) signal.removeEventListener("abort", abort);
    port1.close();
    port2.close();
    frame.onload = null;
    frame.remove();
    URL.revokeObjectURL(url);
  }
}
