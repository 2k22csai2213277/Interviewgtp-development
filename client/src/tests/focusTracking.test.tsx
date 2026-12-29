import fs from "node:fs";
import path from "node:path";
import { createRef } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, renderHook, act } from "@testing-library/react";
import { MockStudio } from "../components/mock/MockStudio";
import { useMockFocusEvents } from "../hooks/useMockFocusEvents";

vi.mock("../services/api", () => ({
  api: {
    post: vi.fn().mockResolvedValue({ data: { ok: true } })
  }
}));

const walkFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "tests" || entry.name === "node_modules") continue;
      out.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
};

describe("Phase 3.5: Focus tracking (informational, non-blocking)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("never describes mock interviews as proctored anywhere in client/src", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const files = walkFiles(srcRoot);
    const matches: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (/proctor/i.test(content)) {
        matches.push(path.relative(srcRoot, file));
      }
    }
    expect(matches).toEqual([]);
  });

  it("renders informational Focus Tracking panel in MockStudio without integrity/proctoring copy", () => {
    render(
      <MockStudio
        role="Backend Engineer"
        company="Stripe"
        source="topic"
        topicFilter="System Design"
        strictness="standard"
        phase="intro"
        remainingSeconds={1200}
        muted={false}
        onToggleMute={vi.fn()}
        onEnterFullscreen={vi.fn()}
        ending={false}
        streaming={false}
        onEndSession={vi.fn()}
        messages={[]}
        messagesEndRef={createRef<HTMLDivElement>()}
        answer=""
        onAnswerChange={vi.fn()}
        onRespond={vi.fn()}
        speech={{ supported: false, listening: false, start: vi.fn(), stop: vi.fn(), reset: vi.fn() }}
        integrityEvents={[]}
      />
    );

    expect(screen.getByText(/focus tracking/i)).toBeInTheDocument();
    expect(screen.getByText(/informational/i)).toBeInTheDocument();
    expect(screen.queryByText(/proctoring/i)).not.toBeInTheDocument();
  });

  it("does not block paste or context menu events while still recording focus changes", () => {
    const { result } = renderHook(() => useMockFocusEvents("session-1", true));

    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    const ctxEvent = new Event("contextmenu", { bubbles: true, cancelable: true });

    act(() => {
      document.dispatchEvent(pasteEvent);
      document.dispatchEvent(ctxEvent);
      window.dispatchEvent(new Event("blur"));
    });

    expect(pasteEvent.defaultPrevented).toBe(false);
    expect(ctxEvent.defaultPrevented).toBe(false);
    expect(result.current.events.some((e) => e.type === "window_blur")).toBe(true);
    expect(result.current.events.some((e) => e.type === "paste_blocked")).toBe(false);
  });
});
