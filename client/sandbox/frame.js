// Runs only inside an opaque-origin, script-only iframe. The parent transfers
// fixed runtime bytes plus source/input as data through a private MessagePort.
window.addEventListener(
  "message",
  (event) => {
    if (event.source !== parent || parent === window || event.origin !== new URL(location.href).origin)
      return;
    const port = event.ports[0];
    if (!port) return;
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    const worker = new Worker(url);
    window.addEventListener("pagehide", () => worker.terminate(), { once: true });
    const finish = (result) => {
      worker.terminate();
      URL.revokeObjectURL(url);
      port.postMessage(result);
      port.close();
    };
    worker.onmessage = ({ data }) => finish(data);
    worker.onerror = () => finish({ stdout: "", stderr: "Sandbox worker unavailable.", exitCode: 1 });
    const assets = Object.values(event.data.assets);
    worker.postMessage(event.data, assets);
  },
  { once: true }
);
