import { afterEach, expect, it, vi } from "vitest";
import { wakeRender } from "../services/renderWake";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shares one wake-up, waits out a gateway error and rejects Render loading HTML", async () => {
  vi.useFakeTimers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 502 }))
    .mockResolvedValueOnce(new Response("<html>Starting</html>"))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", request);
  const url = "https://example.onrender.com";
  const result = wakeRender(url);
  expect(wakeRender(url)).toBe(result);
  await vi.advanceTimersByTimeAsync(6000);
  expect(await result).toBe(true);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenCalledWith(url + "/health", expect.objectContaining({ credentials: "omit" }));
  expect(vi.getTimerCount()).toBe(0);
});

it("skips unrelated hosts and stops retrying an unavailable deployment", async () => {
  vi.useFakeTimers();
  const request = vi.fn().mockRejectedValue(new TypeError("Network error"));
  vi.stubGlobal("fetch", request);
  expect(await wakeRender("http://localhost:4000")).toBe(false);
  expect(request).not.toHaveBeenCalled();
  const result = wakeRender("https://example.onrender.com/");
  await vi.advanceTimersByTimeAsync(90000);
  expect(await result).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
