// Classic worker for KittenML's standalone browser build. One inference at a time.
importScripts("./v08/kittentts-web.js");
const base = new URL("./v08/", self.location.href).href;
const { KittenTTS, CEPhonemizer } = KittenTTSWeb;
const config = {
  model: "nano-int8",
  defaultVoice: "luna",
  speed: 1.5,
  analytics: false,
  storageDirectory: "interviewgpt-kitten-v08",
  modelBaseURL: base.slice(0, -1),
  phonemizer: new CEPhonemizer({ rulesURL: base + "en_rules", listURL: base + "en_list" }),
  ortNumThreads: 1,
  ortWasmPath: { wasm: base + "ort-wasm-simd-threaded.wasm" },
  downloadRetries: 1
};

// Large WASM files can exceed the browser's ordinary HTTP cache entry limit.
const wasm = config.ortWasmPath.wasm;
async function runtimeCache() {
  const cache = await caches.open("interviewgpt-ort-1.26");
  if (!(await cache.keys(wasm)).length) {
    const response = await fetch(wasm, { priority: "low" });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/wasm")) return;
    await cache.put(wasm, response);
  }
  return cache;
}

async function createEngine() {
  const cache = await runtimeCache().catch(() => undefined);
  const cached = await cache?.match(wasm).catch(() => undefined);
  if (!cached) return KittenTTS.create(config);
  const url = URL.createObjectURL(await cached.blob());
  try {
    return await KittenTTS.create({ ...config, ortWasmPath: { wasm: url } });
  } finally {
    URL.revokeObjectURL(url);
  }
}

if (new URL(self.location.href).searchParams.has("preload")) {
  // Populate the SDK cache without constructing an inference session or playing audio.
  Promise.all([KittenTTS.predownload(config), runtimeCache().catch(() => undefined)]).then(
    () => self.postMessage({ type: "cached" }),
    () => self.postMessage({ type: "error" })
  );
} else {
  const engine = createEngine();
  engine.then(
    () => self.postMessage({ type: "ready" }),
    () => self.postMessage({ type: "error" })
  );

  let current = 0;
  let queue = Promise.resolve();
  self.onmessage = ({ data }) => {
    current = data.run;
    if (!data.text) return;
    queue = queue
      .then(async () => {
        const tts = await engine;
        const { text } = data;
        if (current !== data.run) return;
        const { samples, sampleRate, voice } = await tts.generate(text, {
          voice: config.defaultVoice,
          speed: config.speed
        });
        if (voice !== config.defaultVoice || sampleRate !== 24000) throw new Error("Unexpected voice output");
        if (current !== data.run) return;
        self.postMessage({ type: "audio", run: data.run, samples, sampleRate }, [samples.buffer]);
      })
      .catch(() => self.postMessage({ type: "error", run: data.run }));
  };
}
