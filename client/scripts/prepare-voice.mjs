// Download the upstream standalone SDK, model, pronunciation data and notices at build time.
// CLI builds must never ship a partially updated or unverified worker dependency.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("../public/kitten/v08/", import.meta.url);
const assets = [
  {
    name: "kitten_tts_nano_v0_8.onnx",
    url: "https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/resolve/84781d74e29ee25217551556398b42f80593a813/kitten_tts_nano_v0_8.onnx",
    hash: "f7b0afcbee92870b32b8e0276d855b954dc25470c9f051b376ac7eee537c76fc"
  },
  {
    name: "voices.npz",
    url: "https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/resolve/84781d74e29ee25217551556398b42f80593a813/voices.npz",
    hash: "8aa7cee235abb0739cb51e6559685f65a4dacd95568833d05699b1633f519b3f"
  },
  {
    name: "en_rules",
    url: "https://raw.githubusercontent.com/espeak-ng/espeak-ng/59eb19938f12e30881c81d86ce4a7de25414c9f4/dictsource/en_rules",
    hash: "8e75e9341ea735cc514b29a7d3a95c6c241c1cc176ad43e5699b8f7f66ab3194"
  },
  {
    name: "en_list",
    url: "https://raw.githubusercontent.com/espeak-ng/espeak-ng/59eb19938f12e30881c81d86ce4a7de25414c9f4/dictsource/en_list",
    hash: "24eb79018ed6253c10682096de672ce9265c1fe15c3e19e7f754d57a0fcd9790"
  },
  {
    name: "kittentts-web.js",
    url: "https://raw.githubusercontent.com/KittenML/KittenTTS-web/c846fe92858f3447f4912226471f5a63983b3f94/examples/html/assets/kittentts-web.js",
    hash: "6bbc1d35555d6c7f25dc9d69c9f870f5d436b6040a58240ab61c30d60126899c"
  },
  {
    name: "ort-wasm-simd-threaded.wasm",
    url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.26.0/dist/ort-wasm-simd-threaded.wasm",
    hash: "040d52ce5066707a10d45cb9500c35e70a9c2fb33c4fb63428da9ae45b956b97"
  },
  {
    name: "Kitten-LICENSE.txt",
    url: "https://raw.githubusercontent.com/KittenML/KittenTTS-web/c846fe92858f3447f4912226471f5a63983b3f94/LICENSE",
    hash: "ca47d208e3861e3e83166fa7ce6849802d8941a15ae49452eebec84325bcc527"
  },
  {
    name: "espeak-LICENSE.txt",
    url: "https://raw.githubusercontent.com/espeak-ng/espeak-ng/59eb19938f12e30881c81d86ce4a7de25414c9f4/COPYING",
    hash: "8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903"
  },
  {
    name: "onnx-LICENSE.txt",
    url: "https://raw.githubusercontent.com/microsoft/onnxruntime/v1.26.0/LICENSE",
    hash: "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c"
  },
  {
    name: "pako-LICENSE.txt",
    url: "https://cdn.jsdelivr.net/npm/pako@2.1.0/LICENSE",
    hash: "a04665b3b2de56c66730c1f720f528175739e4104f79073614aa611da1e85539"
  }
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
await mkdir(dir, { recursive: true });
await Promise.all(
  assets.map(async ({ name, url, hash }) => {
    const file = new URL(name, dir);
    const local = await readFile(file).catch(() => null);
    if (local && digest(local) === hash) return;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
        if (!response.ok) throw new Error(name + ": HTTP " + response.status);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (digest(bytes) !== hash) throw new Error("Invalid SHA256 for " + name);
        await writeFile(file, bytes);
        return;
      } catch (error) {
        if (attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
      }
    }
  })
);
await writeFile(new URL("sources.json", dir), JSON.stringify(assets, null, 2));
