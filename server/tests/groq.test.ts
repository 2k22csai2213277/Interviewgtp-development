import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { generateGeminiJson, generateGeminiText } from "../src/services/ai/gemini";

const original = { ...config };
const request = vi.fn();
beforeEach(() => {
  Object.assign(config, {
    groqApiKey: "groq-test",
    geminiApiKey: "google-test",
    geminiUserAccessConfirmed: false
  });
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => {
  Object.assign(config, original);
  vi.unstubAllGlobals();
});

it("selects the fast live model and strict grading model", async () => {
  request.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: '{"ok":true}' } }] })
  );
  await generateGeminiText({ prompt: "test", live: true });
  await generateGeminiJson({
    prompt: "test",
    responseSchema: { type: "object", properties: { ok: { type: "boolean" } } }
  });
  const [live, grading] = request.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(live.model).toBe("openai/gpt-oss-20b");
  expect(grading.model).toBe("openai/gpt-oss-120b");
  expect(grading.response_format.json_schema.schema).toMatchObject({
    required: ["ok"],
    additionalProperties: false
  });
});
it("blocks candidate fallback by default", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(generateGeminiText({ prompt: "private resume" })).rejects.toThrow(/disabled/);
  expect(request).toHaveBeenCalledTimes(1);
});
it.each(["429", "503", "timeout", "json", "validation"])("uses authorized Gemini on %s", async (reason) => {
  config.geminiUserAccessConfirmed = true;
  if (reason === "timeout") request.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"));
  else if (reason === "json" || reason === "validation")
    request.mockResolvedValueOnce(
      Response.json({ choices: [{ message: { content: reason === "json" ? "invalid" : "{}" } }] })
    );
  else request.mockResolvedValueOnce(new Response(null, { status: Number(reason) }));
  request.mockResolvedValueOnce(
    Response.json({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })
  );
  const value = await generateGeminiJson({
    prompt: "test",
    validate: (data) => {
      if (!(data as { ok: boolean }).ok) throw Error("invalid");
    }
  });
  expect(value).toEqual({ ok: true });
  expect(request.mock.calls[1][0]).toContain("generativelanguage.googleapis.com");
  expect(request.mock.calls[1][1].headers).not.toHaveProperty("Authorization");
});
