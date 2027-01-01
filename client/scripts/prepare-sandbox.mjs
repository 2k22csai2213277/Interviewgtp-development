import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const dir = new URL("../public/sandbox/", import.meta.url);
const cache = new URL("../node_modules/.cache/sandbox/", import.meta.url);
const base = "https://raw.githubusercontent.com/taybenlor/runno/af05728f02d907210d28587b4c32a306e79e312e/";
const hashes = {
  "clang.wasm": "2a466f0e990329d3230b869d04fc20803eae96a7feb3a3f6c93e25a77b8aed1d",
  "python-3.11.3.wasm": "658cb6add2bbf8dfe84d67fb85430956d5a8b2b1d694d33432d654cdf048f813",
  "quickjs.wasm": "6f62a6bc5c8f8e3e12a54e2ecbc5674ccfe1c75f91d8e4dd6ebb3fec422a4d6c",
  "sqlite.wasm": "992205b67977f9c7a0d1ea7568d745e055fa3015d1ab70428feed6d8da60d060",
  "wasm-ld.wasm": "36419ed202011765222098d7701218378b67f634d50f0a4625059ae2c9860f48",
  "clang-fs.tar.gz": "7ed12063619882e4dfa710ab371fc91848b256f85a4075747e8bd5c167902b50",
  "python-3.11.3.tar.gz": "8c42694e45f2f1162114c70507c3da4c7cf983663e2b95660af521a9685d2a0c"
};
const digest = (data) => createHash("sha256").update(data).digest("hex");
await Promise.all([dir, cache].map((url) => mkdir(url, { recursive: true })));
await Promise.all(
  Object.entries(hashes).map(async ([file, hash]) => {
    const path = new URL(file, cache);
    let data = await readFile(path).catch(() => null);
    if (!data || digest(data) !== hash) {
      const url = base + (file === "quickjs.wasm" ? "examples/public/quickjs.wasi.wasm" : "langs/" + file);
      for (let i = 0; i < 3; i++) {
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
          if (!res.ok) throw new Error(file + ": " + res.status);
          data = Buffer.from(await res.arrayBuffer());
          if (digest(data) !== hash) throw new Error("Invalid digest: " + file);
          await writeFile(path, data);
          break;
        } catch (e) {
          if (i === 2) throw e;
        }
      }
    }
    if (file.endsWith(".wasm")) data = limitMemory(data);
    await writeFile(new URL(file, dir), data);
  })
);

// Pinned runtimes each declare one unbounded wasm32 memory. Add a maximum of
// 2048 pages (128 MiB). Reject other layouts rather than accepting uncapped code.
function limitMemory(data) {
  let pos = 8;
  while (pos < data.length) {
    const id = data[pos++];
    let size = 0,
      shift = 0;
    do {
      size |= (data[pos] & 127) << shift;
      shift += 7;
    } while (data[pos++] & 128);
    if (id === 5) {
      if (size > 4 || data[pos] !== 1 || data[pos + 1] !== 0) throw Error("Unexpected memory section");
      const bounded = Buffer.concat([
        data.subarray(0, pos - 1),
        Buffer.from([size + 2, 1, 1]),
        data.subarray(pos + 2, pos + size),
        Buffer.from([128, 16]),
        data.subarray(pos + size)
      ]);
      if (!WebAssembly.validate(bounded)) throw Error("Invalid bounded module");
      return bounded;
    }
    pos += size;
  }
  throw Error("Missing memory section");
}

const worker = await build({
  entryPoints: ["sandbox/worker.js"],
  inject: ["sandbox/base64.js"],
  bundle: true,
  platform: "browser",
  format: "iife",
  write: false,
  minify: true,
  legalComments: "inline"
});
await build({
  entryPoints: ["sandbox/frame.js"],
  define: { WORKER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
  bundle: true,
  minify: true,
  outfile: fileURLToPath(new URL("frame.js", dir))
});
