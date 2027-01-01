import { afterEach, describe, expect, it, vi } from "vitest";
import { scheduleVoiceDownload, ZaraVoice } from "../lib/zaraVoice";

function setup() {
  vi.useFakeTimers();
  const worker = {
    terminate: vi.fn(),
    postMessage: vi.fn(),
    onmessage: (_event: { data: unknown }) => {}
  };
  const makeNode = () => ({
    start: vi.fn(),
    stop: vi.fn(),
    disconnect: vi.fn(),
    connect: vi.fn(),
    onended: null as null | (() => void)
  });
  const nodes: ReturnType<typeof makeNode>[] = [];
  vi.stubGlobal(
    "Worker",
    class {
      constructor() {
        return worker;
      }
    }
  );
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      currentTime = 1;
      createBuffer() {
        return { duration: 2, getChannelData: () => new Float32Array(4) };
      }
      createBufferSource() {
        const n = makeNode();
        nodes.push(n);
        return n;
      }
      async close() {}
    }
  );
  const status = vi.fn(),
    fallback = vi.fn(),
    done = vi.fn();
  const voice = new ZaraVoice(status);
  voice.unlock();
  const ready = () => worker.onmessage({ data: { type: "ready" } });
  const audio = () =>
    worker.onmessage({
      data: { type: "audio", run: 0, sampleRate: 24000, samples: new Float32Array([0.1]) }
    });
  const play = () => voice.play(["Can you explain your approach?", "Two."], fallback, done);
  return { voice, worker, nodes, ready, audio, play, fallback, done, status };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Zara neural playback", () => {
  it("schedules the next sentence before the first ends, then completes once", () => {
    const { ready, play, worker, nodes, audio, done, voice } = setup();
    ready();
    play();
    audio();
    expect(worker.postMessage).toHaveBeenLastCalledWith({ run: 0, text: "Two." });
    audio();
    expect(nodes[1].start.mock.calls[0][0]).toBeCloseTo(3.13);
    nodes[0].onended?.();
    expect(done).not.toHaveBeenCalled();
    nodes[1].onended?.();
    expect(done).toHaveBeenCalledOnce();
    voice.dispose();
  });
  it("uses the neural voice if it becomes ready during the greeting", () => {
    const { ready, play, worker, fallback, voice } = setup();
    play();
    vi.advanceTimersByTime(1000);
    ready();
    expect(worker.postMessage).toHaveBeenCalledWith({ run: 0, text: "Can you explain your approach?" });
    expect(fallback).not.toHaveBeenCalled();
    voice.dispose();
  });
  it("drops stale inference and cancels scheduled audio on interruption", () => {
    const { ready, play, nodes, audio, voice, fallback } = setup();
    ready();
    play();
    audio();
    voice.stop();
    audio();
    vi.advanceTimersByTime(10000);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].stop).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
    voice.dispose();
  });
  it("uses browser speech while loading and resumes only unplayed text after a stall", () => {
    const { ready, play, nodes, audio, voice, fallback, status, worker } = setup();
    play();
    vi.advanceTimersByTime(2500);
    expect(fallback).toHaveBeenCalledWith(["Can you explain your approach?", "Two."]);
    fallback.mockClear();
    ready();
    play();
    audio();
    nodes[0].onended?.();
    vi.advanceTimersByTime(3700);
    expect(status).toHaveBeenLastCalledWith("browser");
    expect(fallback).toHaveBeenCalledWith(["Two."]);
    expect(worker.terminate).toHaveBeenCalledOnce();
    voice.dispose();
  });
});

it("defers dashboard voice downloads, skips Data Saver and reuses an in-flight preload", async () => {
  vi.useFakeTimers();
  const workers: { url: string; terminate: ReturnType<typeof vi.fn>; onmessage?: () => void }[] = [];
  vi.stubGlobal(
    "Worker",
    class {
      terminate = vi.fn();
      postMessage = vi.fn();
      constructor(public url: string) {
        workers.push(this);
      }
    }
  );
  vi.stubGlobal("AudioContext", class {});
  vi.stubGlobal("caches", {});
  vi.stubGlobal("requestIdleCallback", undefined);
  const connection = { saveData: true, effectiveType: "4g" };
  vi.stubGlobal("navigator", { connection, onLine: true });
  scheduleVoiceDownload();
  vi.advanceTimersByTime(2000);
  expect(workers).toHaveLength(0);
  connection.saveData = false;
  scheduleVoiceDownload()?.();
  vi.advanceTimersByTime(2000);
  expect(workers).toHaveLength(0);
  scheduleVoiceDownload();
  scheduleVoiceDownload();
  expect(workers).toHaveLength(0);
  vi.advanceTimersByTime(2000);
  const voice = new ZaraVoice(vi.fn());
  expect(workers.map((w) => w.url)).toEqual(["/kitten/zara.worker.js?v=luna15&preload"]);
  workers[0].onmessage?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  expect(workers[1].url).toBe("/kitten/zara.worker.js?v=luna15");
  voice.dispose();
});
