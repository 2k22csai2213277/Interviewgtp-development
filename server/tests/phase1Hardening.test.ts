import { describe, expect, it } from "vitest";
import { parseCorsOrigins } from "../src/app";
import { escapeEmailHtml } from "../src/jobs/spacedRepetition";

describe("Phase 1 security hardening helpers", () => {
  it("parses comma-separated CORS_ORIGIN entries into clean allowlist array", () => {
    expect(parseCorsOrigins("https://app.example.com, https://staging.example.com ,")).toEqual([
      "https://app.example.com",
      "https://staging.example.com"
    ]);
    expect(parseCorsOrigins("https://app.example.com")).toEqual(["https://app.example.com"]);
    expect(parseCorsOrigins("   ")).toEqual([]);
  });

  it("escapes HTML special characters in spaced-repetition reminder emails", () => {
    const escaped = escapeEmailHtml(`<script>alert("x&'y'")</script>`);
    expect(escaped).toBe("&lt;script&gt;alert(&quot;x&amp;&#039;y&#039;&quot;)&lt;/script&gt;");
    expect(escaped).not.toContain("<script>");
  });
});
