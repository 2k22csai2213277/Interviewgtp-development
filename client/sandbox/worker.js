import { init, WASI } from "@wasmer/wasi";
import { WASI as CompilerWASI } from "@runno/wasi";
import { transform } from "sucrase";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const streams = { 1: new TextDecoder(), 2: new TextDecoder() };
const MAX_OUTPUT = 16384;
let stdout = "",
  stderr = "",
  written = 0;
function output(fd, bytes) {
  const allowed = Math.min(bytes.length, MAX_OUTPUT - written);
  const text = streams[fd].decode(bytes.subarray(0, allowed), { stream: true });
  if (fd === 1) stdout += text;
  else stderr += text;
  written += allowed;
  if (allowed < bytes.length) throw Error("Output limit reached (16 KiB).");
}

// Only unpack the pinned build-time archives, never candidate data.
async function unpack(archive) {
  const stream = new Blob([archive]).stream().pipeThrough(new DecompressionStream("gzip"));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const files = Object.create(null);
  for (let offset = 0; offset + 512 <= data.length && data[offset];) {
    const field = (start, n) =>
      decoder.decode(data.subarray(offset + start, offset + start + n)).split("\0")[0];
    const name = field(0, 100),
      size = parseInt(field(124, 12), 8);
    if (!Number.isFinite(size) || size < 0 || offset + 512 + size > data.length)
      throw Error("Invalid runtime files");
    if (data[offset + 156] === 48) files["/" + name] = data.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

// Runno handles the legacy WASI filesystem used by Clang/LLD. Only the linked
// binary goes to the Wasmer execution instance, with a fresh filesystem.
async function compile(code, cpp, assets) {
  let fs = Object.create(null);
  const date = new Date(0);
  const timestamps = { access: date, modification: date, change: date };
  const files = await unpack(assets["clang-fs.tar.gz"]);
  files["/main"] = encoder.encode(code);
  for (const [path, content] of Object.entries(files))
    fs[path] = { path, content, timestamps, mode: "binary" };
  const command = async (name, args) => {
    const result = await CompilerWASI.start(
      new Response(assets[name + ".wasm"], { headers: { "Content-Type": "application/wasm" } }),
      {
        args: [name, ...args],
        fs,
        stdin: () => null,
        stdout: (text) => output(1, encoder.encode(text)),
        stderr: (text) => output(2, encoder.encode(text))
      }
    );
    fs = result.fs;
    if (result.exitCode !== 0) throw Error(name + " failed.");
  };
  await command("clang", [
    "-cc1",
    "-triple",
    "wasm32-unknown-wasi",
    "-emit-obj",
    "-disable-free",
    "-isysroot",
    "/sys",
    ...(cpp ? ["-internal-isystem", "/sys/include/c++/v1"] : []),
    "-internal-isystem",
    "/sys/include",
    "-internal-isystem",
    "/sys/lib/clang/8.0.1/include",
    "-ferror-limit",
    "4",
    "-x",
    cpp ? "c++" : "c",
    cpp ? "-std=c++17" : "-std=c11",
    "-o",
    "/program.o",
    "/main"
  ]);
  await command("wasm-ld", [
    "--no-threads",
    "-z",
    "stack-size=1048576",
    "--max-memory=134217728",
    "-L/sys/lib/wasm32-wasi",
    "/sys/lib/wasm32-wasi/crt1.o",
    "/program.o",
    "-lc",
    ...(cpp ? ["-lc++", "-lc++abi"] : []),
    "-o",
    "/program.wasm"
  ]);
  return fs["/program.wasm"].content;
}

function mount(mem, files) {
  const dirs = new Set();
  for (const [path, bytes] of Object.entries(files)) {
    let dir = "";
    for (const part of path.split("/").slice(1, -1)) {
      dir += "/" + part;
      if (!dirs.has(dir)) {
        mem.createDir(dir);
        dirs.add(dir);
      }
    }
    const file = mem.open(path, { create: true, write: true });
    file.write(bytes);
    file.free();
  }
}

async function execute({ language, code, stdin, assets }) {
  await init();
  let binary,
    args,
    files = {};
  switch (language) {
    case "python":
      binary = assets["python-3.11.3.wasm"];
      files = await unpack(assets["python-3.11.3.tar.gz"]);
      // This Python build treats stdin as a terminal and strips the last
      // character of input() if a pasted final line has no newline.
      if (stdin && !stdin.endsWith("\n")) stdin += "\n";
      args = ["python", "-B", "/main.py"];
      files["/main.py"] = encoder.encode(code);
      break;
    case "typescript":
    case "javascript": {
      binary = assets["quickjs.wasm"];
      const js = language === "typescript" ? transform(code, { transforms: ["typescript"] }).code : code;
      args = ["qjs", "--std", "/main.js"];
      files["/main.js"] = encoder.encode("globalThis.readline = () => std.in.getline();\n" + js);
      break;
    }
    case "sql":
      binary = assets["sqlite.wasm"];
      args = ["sqlite", "-batch", "-bail", ":memory:", code];
      stdin = "";
      break;
    case "cpp":
    case "c":
      binary = await compile(code, language === "cpp", assets);
      args = ["program"];
      break;
    default:
      throw Error("Unsupported language");
  }
  const module = await WebAssembly.compile(binary);
  const wasi = new WASI({ args, env: { PYTHONHOME: "/usr/local" }, preopens: { "/": "/" } });
  mount(wasi.fs, files);
  wasi.setStdinString(stdin);
  const imports = wasi.getImports(module);
  let instance;
  for (const [name, api] of Object.entries(imports)) {
    if (name !== "wasi_snapshot_preview1" && name !== "wasi_unstable")
      throw Error("Unsupported program imports");
    // No sockets, host directories, persistent writes or unbounded Wasmer output pipes.
    for (const { name: op } of WebAssembly.Module.imports(module)) {
      if (
        /^(sock_|path_(create|link|remove|rename|symlink|unlink)|fd_(allocate|pwrite|filestat_set_size))/.test(
          op
        )
      )
        api[op] = () => 76;
    }
    // Permit opening existing files, but deny create, exclusive and truncate.
    const open = api.path_open;
    if (open) api.path_open = (...args) => (args[4] & 13 ? 76 : open(...args));
    api.fd_write = (fd, iov, count, nwritten) => {
      if (fd !== 1 && fd !== 2) return 76;
      const buffer = instance.exports.memory.buffer;
      const view = new DataView(buffer);
      let length = 0;
      for (let i = 0; i < count; i++) {
        const p = iov + i * 8;
        const bytes = new Uint8Array(buffer, view.getUint32(p, true), view.getUint32(p + 4, true));
        output(fd, bytes);
        length += bytes.length;
      }
      view.setUint32(nwritten, length, true);
      return 0;
    };
  }
  instance = new WebAssembly.Instance(module, imports);
  wasi.instantiate(instance);
  return wasi.start();
}

self.onmessage = async ({ data }) => {
  let exitCode = 1;
  try {
    exitCode = await execute(data);
  } catch (error) {
    stderr +=
      (stderr ? "\n" : "") +
      (written >= MAX_OUTPUT
        ? "Output limit reached (16 KiB)."
        : String(error?.message ?? "Execution failed")
            .split("\n")[0]
            .slice(0, 300));
  }
  stdout += streams[1].decode();
  stderr += streams[2].decode();
  self.postMessage({ stdout, stderr, exitCode });
};
