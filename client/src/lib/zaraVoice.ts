export type VoiceStatus = "loading" | "ready" | "browser";

type Reply =
  | { type: "ready" }
  | { type: "error"; run?: number }
  | { type: "audio"; run: number; samples: Float32Array; sampleRate: number };

export const voiceLabel = "Luna 1.5\u00d7";
const workerUrl = "/kitten/zara.worker.js?v=luna15";
const connection = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
const supported = () => window.Worker && window.AudioContext && !connection()?.saveData;

// One background transfer per tab. Keep it alive across in-app route changes.
let download: Promise<void> | undefined;
export function scheduleVoiceDownload() {
  if (!supported() || !window.caches || download) return;
  const start = () => {
    if (
      download ||
      !supported() ||
      navigator.onLine === false ||
      ["slow-2g", "2g", "3g"].includes(connection()?.effectiveType ?? "")
    )
      return;
    download = new Promise<void>((resolve) => {
      const worker = new Worker(workerUrl + "&preload");
      const finish = () => {
        clearTimeout(timeout);
        worker.terminate();
        resolve();
      };
      const timeout = window.setTimeout(finish, 60000);
      worker.onmessage = finish;
      worker.onerror = finish;
      worker.onmessageerror = finish;
    }).catch(() => undefined);
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(start, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(start, 1500);
  return () => window.clearTimeout(timer);
}

// The worker owns inference. The audio clock, not JS timers, joins consecutive sentences.
export class ZaraVoice {
  private worker?: Worker;
  private context?: AudioContext;
  private ready = false;
  private run = 0;
  private startup?: number;
  private deadline?: number;
  private nodes = new Set<AudioBufferSourceNode>();
  private onAudio?: (reply: Extract<Reply, { type: "audio" }>) => void;
  private onFailure?: () => void;

  private disposed = false;
  private loading = true;
  private resumePending?: () => void;

  constructor(private status: (state: VoiceStatus) => void) {
    if (!supported()) {
      this.loading = false;
      status("browser");
      return;
    }
    if (download) void download.then(() => this.initialize());
    else this.initialize();
  }

  private initialize() {
    if (this.disposed) return;
    try {
      this.worker = new Worker(workerUrl);
      this.worker.onerror = this.fail;
      this.worker.onmessageerror = this.fail;
      this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (!this.worker) return;
        if (data.type === "ready") {
          clearTimeout(this.startup);
          this.ready = true;
          this.loading = false;
          this.status("ready");
          this.resumePending?.();
        } else if (data.type === "error") {
          if (data.run === undefined || data.run === this.run) this.fail();
        } else if (data.run === this.run) {
          clearTimeout(this.deadline);
          try {
            this.onAudio?.(data);
          } catch {
            this.fail();
          }
        }
      };
      this.startup = window.setTimeout(this.fail, 60000);
    } catch {
      this.fail();
    }
  }

  // Resume from Start, Test voice or Send while the browser still has a user gesture.
  unlock = () => {
    if (this.disposed || (!this.worker && !download) || !supported()) return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== "running") void this.context.resume().catch(this.fail);
    } catch {
      this.fail();
    }
  };

  private fail = () => {
    clearTimeout(this.deadline);
    clearTimeout(this.startup);
    this.worker?.terminate();
    this.worker = undefined;
    this.ready = false;
    this.loading = false;
    this.status("browser");
    this.resumePending?.();
    this.onFailure?.();
    this.onFailure = undefined;
  };

  play(chunks: string[], fallback: (remaining: string[]) => void, done: () => void) {
    const ctx = this.context;
    if (ctx && this.loading) {
      // A greeting can arrive before a cached model finishes initializing.
      this.resumePending = () => {
        this.resumePending = undefined;
        clearTimeout(this.deadline);
        if (this.ready) this.play(chunks, fallback, done);
        else fallback(chunks);
      };
      this.deadline = window.setTimeout(this.resumePending, 2500);
      return;
    }
    if (!this.ready || !ctx || ctx.state !== "running") return fallback(chunks);
    // Very short greetings otherwise end before the next sentence can be synthesized.
    if (chunks.length > 1 && chunks[0].length < 22 && chunks[1].length < 90) {
      chunks = [chunks.slice(0, 2).join(" "), ...chunks.slice(2)];
    }
    const run = this.run;
    let index = 0;
    let end = 0;
    let waiting = false;
    let failed = false;
    const advance = () => {
      if (run !== this.run || waiting) return;
      if (index === chunks.length || failed) {
        if (!this.nodes.size) {
          this.onFailure = undefined;
          this.onAudio = undefined;
          if (index === chunks.length) done();
          else fallback(chunks.slice(index));
        }
        return;
      }
      // Bound memory and wasted work when the candidate interrupts.
      if (this.nodes.size >= 3) return;
      waiting = true;
      // Let inference use the time already buffered, then allow at most 1.5 s of silence.
      const bufferedMs = Math.max(0, end - ctx.currentTime) * 1000;
      this.deadline = window.setTimeout(this.fail, index === 0 ? 5000 : bufferedMs + 1500);
      this.worker?.postMessage({ run, text: chunks[index] });
    };
    this.onFailure = () => {
      waiting = false;
      failed = true;
      advance();
    };
    this.onAudio = ({ samples, sampleRate }) => {
      if (!samples.length || sampleRate !== 24000 || ctx.state !== "running") return this.fail();
      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.getChannelData(0).set(samples);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(ctx.destination);
      node.onended = () => {
        this.nodes.delete(node);
        advance();
      };
      const when = Math.max(ctx.currentTime + 0.04, end);
      node.start(when);
      this.nodes.add(node);
      end = when + buffer.duration + 0.09;
      index++;
      waiting = false;
      advance();
    };
    advance();
  }

  stop = () => {
    this.run++;
    this.resumePending = undefined;
    clearTimeout(this.deadline);
    this.onAudio = undefined;
    this.onFailure = undefined;
    this.worker?.postMessage({ run: this.run });
    for (const node of this.nodes) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    this.nodes.clear();
  };

  dispose = () => {
    this.disposed = true;
    this.stop();
    clearTimeout(this.startup);
    this.worker?.terminate();
    this.worker = undefined;
    void this.context?.close().catch(() => undefined);
  };
}
