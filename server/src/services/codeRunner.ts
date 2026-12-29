import { config } from "../config";
import { ApiError } from "../middleware/errorHandler";

export type SupportedLanguage = "typescript" | "javascript" | "python" | "sql" | "cpp" | "c" | "java" | "go";

export type CodeExecProvider = "judge0" | "piston" | "disabled";

export interface LanguageInfo {
  id: SupportedLanguage;
  label: string;
  available: boolean;
  note?: string;
}

export interface CodeExecuteInput {
  language: SupportedLanguage;
  code: string;
  stdin?: string;
}

export interface CodeRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  language: SupportedLanguage;
}

export interface CodeExecutor {
  readonly provider: CodeExecProvider;
  getLanguages(): Promise<LanguageInfo[]>;
  execute(input: CodeExecuteInput): Promise<CodeRunResult>;
}

export const MAX_CODE_BYTES = 32_000;
export const MAX_STDIN_BYTES = 8_000;
export const MAX_OUTPUT_BYTES = 16 * 1024;
const LANGUAGE_CACHE_TTL_MS = 5 * 60_000;

const LANGUAGE_CATALOG: Array<{ id: SupportedLanguage; label: string }> = [
  { id: "typescript", label: "TypeScript" },
  { id: "javascript", label: "JavaScript (Node)" },
  { id: "python", label: "Python 3" },
  { id: "sql", label: "SQL (SQLite)" },
  { id: "cpp", label: "C++ (g++)" },
  { id: "c", label: "C (gcc)" },
  { id: "java", label: "Java (JDK)" },
  { id: "go", label: "Go" }
];

const boundOutput = (text: string | null | undefined): string => {
  if (!text) return "";
  return text.length > MAX_OUTPUT_BYTES ? `${text.slice(0, MAX_OUTPUT_BYTES)}\n[output truncated]` : text;
};

export const createConcurrencyLimiter = (maxConcurrent: number, maxQueue = 25) => {
  const limit = Math.max(1, maxConcurrent);
  let active = 0;
  const queue: Array<() => void> = [];

  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      if (queue.length >= maxQueue) {
        throw new ApiError(429, "Code execution queue is busy. Please try again shortly.");
      }
      await new Promise<void>((resolve) => {
        queue.push(resolve);
      });
    }

    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  };
};

export class DisabledExecutor implements CodeExecutor {
  readonly provider = "disabled" as const;

  async getLanguages(): Promise<LanguageInfo[]> {
    return LANGUAGE_CATALOG.map((item) => ({
      ...item,
      available: false,
      note: "Code execution disabled on this deployment"
    }));
  }

  async execute(_input: CodeExecuteInput): Promise<CodeRunResult> {
    throw new ApiError(503, "Code execution unavailable");
  }
}

const JUDGE0_MATCHERS: Record<SupportedLanguage, RegExp> = {
  typescript: /\btypescript\b/i,
  javascript: /\bjavascript\b|\bnode\.js\b/i,
  python: /\bpython\s*\(?3/i,
  sql: /\bsql\b|\bsqlite\b/i,
  cpp: /\bc\+\+\b|\bg\+\+\b/i,
  c: /^c\s*\(|\bgcc\b/i,
  java: /\bjava\b/i,
  go: /\bgo\b|\bgolang\b/i
};

interface Judge0LanguageRow {
  id: number;
  name: string;
}

export class Judge0Executor implements CodeExecutor {
  readonly provider = "judge0" as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private cachedMap: { ids: Partial<Record<SupportedLanguage, number>>; expiresAt: number } | null = null;

  constructor(opts: { baseUrl: string; apiKey?: string; timeoutMs?: number; fetchImpl?: typeof fetch }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.timeoutMs = Math.max(1000, opts.timeoutMs ?? 10_000);
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) {
      headers["X-Auth-Token"] = this.apiKey;
      headers["X-RapidAPI-Key"] = this.apiKey;
    }
    return headers;
  }

  private async resolveLanguageIds(): Promise<Partial<Record<SupportedLanguage, number>>> {
    if (this.cachedMap && Date.now() < this.cachedMap.expiresAt) {
      return this.cachedMap.ids;
    }

    const response = await this.fetchImpl(`${this.baseUrl}/languages`, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(Math.min(5000, this.timeoutMs))
    });
    if (!response.ok) {
      throw new ApiError(502, `Sandbox language catalog error (${response.status})`);
    }
    const rows = (await response.json()) as Judge0LanguageRow[];
    const ids: Partial<Record<SupportedLanguage, number>> = {};

    for (const item of LANGUAGE_CATALOG) {
      const matcher = JUDGE0_MATCHERS[item.id];
      const matches = rows.filter((row) => matcher.test(row.name));
      const picked = matches.sort((a, b) => b.id - a.id)[0];
      if (picked) {
        ids[item.id] = picked.id;
      }
    }

    this.cachedMap = { ids, expiresAt: Date.now() + LANGUAGE_CACHE_TTL_MS };
    return ids;
  }

  async getLanguages(): Promise<LanguageInfo[]> {
    try {
      const ids = await this.resolveLanguageIds();
      return LANGUAGE_CATALOG.map((item) => ({
        ...item,
        available: typeof ids[item.id] === "number",
        note: typeof ids[item.id] === "number" ? undefined : "Not enabled on sandbox provider"
      }));
    } catch {
      return LANGUAGE_CATALOG.map((item) => ({
        ...item,
        available: false,
        note: "Sandbox language catalog unavailable"
      }));
    }
  }

  async execute(input: CodeExecuteInput): Promise<CodeRunResult> {
    const ids = await this.resolveLanguageIds();
    const languageId = ids[input.language];
    if (typeof languageId !== "number") {
      throw new ApiError(400, `Language ${input.language} is not available on the sandbox provider`);
    }

    const startedAt = Date.now();
    const response = await this.fetchImpl(`${this.baseUrl}/submissions?base64_encoded=false&wait=true`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        language_id: languageId,
        source_code: input.code,
        stdin: input.stdin ?? "",
        cpu_time_limit: 3,
        wall_time_limit: 5,
        memory_limit: 128000
      }),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      throw new ApiError(502, `Code sandbox returned status ${response.status}`);
    }

    const payload = (await response.json()) as {
      stdout?: string | null;
      stderr?: string | null;
      compile_output?: string | null;
      message?: string | null;
      status?: { id?: number; description?: string };
      exit_code?: number | null;
      time?: string | number | null;
    };

    const statusId = payload.status?.id ?? 0;
    const timedOut = statusId === 5;
    const combinedErr = [payload.compile_output, payload.stderr, payload.message].filter(Boolean).join("\n");
    const exitCode = payload.exit_code ?? (statusId === 3 ? 0 : 1);

    return {
      language: input.language,
      stdout: boundOutput(payload.stdout),
      stderr: boundOutput(combinedErr || (timedOut ? "Execution timed out" : "")),
      exitCode: timedOut ? null : exitCode,
      timedOut,
      durationMs: Math.max(0, Number(payload.time ? Number(payload.time) * 1000 : Date.now() - startedAt))
    };
  }
}

interface PistonRuntimeRow {
  language: string;
  version: string;
  aliases?: string[];
}

const PISTON_ALIASES: Record<SupportedLanguage, string[]> = {
  typescript: ["typescript", "ts"],
  javascript: ["javascript", "js", "node"],
  python: ["python", "python3", "py"],
  sql: ["sqlite3", "sql"],
  cpp: ["c++", "cpp", "g++"],
  c: ["c", "gcc"],
  java: ["java"],
  go: ["go", "golang"]
};

export class PistonExecutor implements CodeExecutor {
  readonly provider = "piston" as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private cachedRuntimes: {
    map: Partial<Record<SupportedLanguage, PistonRuntimeRow>>;
    expiresAt: number;
  } | null = null;

  constructor(opts: { baseUrl: string; apiKey?: string; timeoutMs?: number; fetchImpl?: typeof fetch }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.timeoutMs = Math.max(1000, opts.timeoutMs ?? 10_000);
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  private async resolveRuntimes(): Promise<Partial<Record<SupportedLanguage, PistonRuntimeRow>>> {
    if (this.cachedRuntimes && Date.now() < this.cachedRuntimes.expiresAt) {
      return this.cachedRuntimes.map;
    }

    const response = await this.fetchImpl(`${this.baseUrl}/api/v2/runtimes`, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(Math.min(5000, this.timeoutMs))
    });
    if (!response.ok) {
      throw new ApiError(502, `Piston runtime catalog error (${response.status})`);
    }
    const rows = (await response.json()) as PistonRuntimeRow[];
    const map: Partial<Record<SupportedLanguage, PistonRuntimeRow>> = {};

    for (const item of LANGUAGE_CATALOG) {
      const aliases = PISTON_ALIASES[item.id];
      const match = rows.find((row) => {
        const names = [row.language, ...(row.aliases ?? [])].map((n) => n.toLowerCase());
        return aliases.some((alias) => names.includes(alias));
      });
      if (match) map[item.id] = match;
    }

    this.cachedRuntimes = { map, expiresAt: Date.now() + LANGUAGE_CACHE_TTL_MS };
    return map;
  }

  async getLanguages(): Promise<LanguageInfo[]> {
    try {
      const runtimes = await this.resolveRuntimes();
      return LANGUAGE_CATALOG.map((item) => ({
        ...item,
        available: Boolean(runtimes[item.id]),
        note: runtimes[item.id] ? undefined : "Not enabled on Piston sandbox"
      }));
    } catch {
      return LANGUAGE_CATALOG.map((item) => ({
        ...item,
        available: false,
        note: "Sandbox language catalog unavailable"
      }));
    }
  }

  async execute(input: CodeExecuteInput): Promise<CodeRunResult> {
    const runtimes = await this.resolveRuntimes();
    const runtime = runtimes[input.language];
    if (!runtime) {
      throw new ApiError(400, `Language ${input.language} is not available on the sandbox provider`);
    }

    const startedAt = Date.now();
    const response = await this.fetchImpl(`${this.baseUrl}/api/v2/execute`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        language: runtime.language,
        version: runtime.version,
        files: [{ content: input.code }],
        stdin: input.stdin ?? "",
        run_timeout: 3000,
        compile_timeout: 8000,
        run_memory_limit: 128 * 1024 * 1024
      }),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      throw new ApiError(502, `Code sandbox returned status ${response.status}`);
    }

    const payload = (await response.json()) as {
      compile?: { stderr?: string; stdout?: string; code?: number | null; message?: string | null };
      run?: {
        stdout?: string;
        stderr?: string;
        code?: number | null;
        signal?: string | null;
        status?: string | null;
        message?: string | null;
      };
    };

    const runStatus = payload.run?.status ?? "";
    const timedOut =
      runStatus === "TO" || (payload.run?.signal === "SIGKILL" && runStatus !== "OL" && runStatus !== "RE");
    const compileFailed = payload.compile && payload.compile.code !== 0;
    const runMessage = payload.run?.message?.trim();
    const rawRunStderr = [runStatus === "OL" && runMessage ? runMessage : "", payload.run?.stderr ?? ""]
      .filter(Boolean)
      .join("\n");
    const stderr = compileFailed
      ? [payload.compile?.stderr, payload.compile?.stdout, payload.compile?.message]
          .filter(Boolean)
          .join("\n")
      : rawRunStderr || (timedOut ? "Execution timed out" : (runMessage ?? ""));

    return {
      language: input.language,
      stdout: boundOutput(payload.run?.stdout),
      stderr: boundOutput(stderr || (timedOut ? "Execution timed out" : "")),
      exitCode: timedOut ? null : compileFailed ? (payload.compile?.code ?? 1) : (payload.run?.code ?? 0),
      timedOut,
      durationMs: Date.now() - startedAt
    };
  }
}

let customExecutorOverride: CodeExecutor | null = null;
const runWithConcurrencyLimit = createConcurrencyLimiter(config.codeExecMaxConcurrent);

export const setCodeExecutorForTests = (executor: CodeExecutor | null) => {
  customExecutorOverride = executor;
};

export const createCodeExecutor = (env: NodeJS.ProcessEnv = process.env): CodeExecutor => {
  if (customExecutorOverride) return customExecutorOverride;

  const useConfigFallback = env === process.env;
  const provider = (
    env.CODE_EXEC_PROVIDER ??
    (useConfigFallback ? config.codeExecProvider : undefined) ??
    "disabled"
  ).toLowerCase();
  const url = (env.CODE_EXEC_URL ?? (useConfigFallback ? config.codeExecUrl : undefined) ?? "").trim();
  const apiKey =
    (env.CODE_EXEC_API_KEY ?? (useConfigFallback ? config.codeExecApiKey : undefined) ?? "").trim() ||
    undefined;
  const timeoutMs = Number(
    env.CODE_EXEC_TIMEOUT_MS ?? (useConfigFallback ? config.codeExecTimeoutMs : undefined) ?? 10_000
  );

  if (!url || provider === "disabled") {
    return new DisabledExecutor();
  }
  if (provider === "judge0") {
    return new Judge0Executor({ baseUrl: url, apiKey, timeoutMs });
  }
  if (provider === "piston") {
    return new PistonExecutor({ baseUrl: url, apiKey, timeoutMs });
  }
  return new DisabledExecutor();
};

export const getAvailableLanguages = async (): Promise<LanguageInfo[]> => {
  return createCodeExecutor().getLanguages();
};

export const executeCode = async (input: CodeExecuteInput): Promise<CodeRunResult> => {
  if (!input.code.trim() || input.code.length > MAX_CODE_BYTES) {
    throw new ApiError(400, `Code must be between 1 and ${MAX_CODE_BYTES} characters`);
  }
  if (input.stdin && input.stdin.length > MAX_STDIN_BYTES) {
    throw new ApiError(400, `Stdin exceeds ${MAX_STDIN_BYTES} character limit`);
  }
  const executor = createCodeExecutor();
  return runWithConcurrencyLimit(() => executor.execute(input));
};
