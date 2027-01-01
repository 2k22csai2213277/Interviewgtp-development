import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const mockPost = vi.fn();
const mockGet = vi.fn();
const mockPatch = vi.fn();
const mockStreamPost = vi.fn();

vi.mock("../services/api", () => ({
  api: {
    post: (...args: unknown[]) => mockPost(...args),
    get: (...args: unknown[]) => mockGet(...args),
    patch: (...args: unknown[]) => mockPatch(...args)
  },
  streamPost: (...args: unknown[]) => mockStreamPost(...args)
}));

vi.mock("../services/questions", () => ({
  questionsService: {
    topics: vi.fn(async () => [{ label: "System Design", value: "system-design" }])
  }
}));

vi.mock("../services/resumes", () => ({
  resumesService: {
    list: vi.fn(async () => []),
    upload: vi.fn()
  }
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    profile: { id: "u-1", email: "qa@example.com", full_name: "QA Tester", plan: "free", streak_days: 0 },
    session: { access_token: "tok" },
    signOut: vi.fn()
  })
}));

import { AppShellLayout } from "../components/layout/AppShell";
import MockInterview from "../pages/MockInterview";
import { MockStudio } from "../components/mock/MockStudio";

const renderInShell = (initialEntry = "/mock") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppShellLayout>
          <MockInterview />
        </AppShellLayout>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Phase 5: Mock Room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    mockGet.mockResolvedValue({ data: {} });
    mockPatch.mockResolvedValue({ data: {} });
  });

  it("shows 4-Stage copy, moves strictness inside the form, and orders form first on mobile", async () => {
    renderInShell();
    expect(await screen.findByText(/4-Stage Interview Loop/i)).toBeInTheDocument();
    expect(screen.queryByText(/3-Layer/i)).not.toBeInTheDocument();

    const formHeading = screen.getByText("Configure Interview");
    const formCard = formHeading.closest(".order-1");
    expect(formCard).not.toBeNull();
    expect(within(formCard as HTMLElement).getByText("Strictness Calibration")).toBeInTheDocument();
    expect(within(formCard as HTMLElement).getByRole("button", { name: /Ruthless/i })).toBeInTheDocument();
  });

  it("passes chosen strictness to /api/mock/start and marks hidden shell navigation inert during live studio", async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        session: { id: "mock-1" },
        sessionQuestion: { id: "sq-1" },
        phase: "intro",
        remainingSeconds: 1800,
        message: "Walk me through a distributed rate limiter."
      }
    });

    const { container } = renderInShell();
    await screen.findByText("Configure Interview");

    const sidebarWrap = container.querySelector('[data-shell-nav="sidebar"]');
    const headerEl = container.querySelector('[data-shell-nav="header"]');
    const bottomWrap = container.querySelector('[data-shell-nav="bottom"]');
    expect(sidebarWrap?.hasAttribute("inert")).toBe(false);
    expect(headerEl?.hasAttribute("inert")).toBe(false);
    expect(bottomWrap?.hasAttribute("inert")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Ruthless/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start mock interview/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/api/mock/start",
        expect.objectContaining({ strictness: "ruthless" })
      );
    });

    expect(await screen.findByText("Walk me through a distributed rate limiter.")).toBeInTheDocument();
    expect(sidebarWrap?.hasAttribute("inert")).toBe(true);
    expect(headerEl?.hasAttribute("inert")).toBe(true);
    expect(bottomWrap?.hasAttribute("inert")).toBe(true);
  });

  it("waits for the entire greeting before automatically listening", async () => {
    const cancel = vi.fn();
    const speak = vi.fn();
    const listen = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      cancel,
      speak,
      getVoices: () => [{ lang: "en-US", name: "English" }]
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        constructor(public text: string) {}
      }
    );
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        start = listen;
        stop = vi.fn();
      }
    );
    const welcome = "Hi, I’m Zara. Could you tell me about yourself?";
    mockPost.mockResolvedValueOnce({
      data: { session: { id: "mock-new" }, sessionQuestion: null, phase: "intro", message: welcome }
    });
    try {
      renderInShell();
      fireEvent.click(await screen.findByRole("button", { name: /Start mock interview/i }));
      expect(await screen.findByText(welcome)).toBeInTheDocument();
      expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "Hi, I’m Zara." }));
      expect(mockStreamPost).not.toHaveBeenCalled();
      cancel.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Speak" }));
      expect(cancel).not.toHaveBeenCalled();
      expect(listen).not.toHaveBeenCalled();
      speak.mock.calls[0][0].onend();
      await waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
      expect(listen).not.toHaveBeenCalled();
      speak.mock.calls[1][0].onend();
      await waitFor(() => expect(listen).toHaveBeenCalledOnce());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("restores the greeting and sends a question ID only after the introduction", async () => {
    const welcome = "Hi, I’m Zara. Could you tell me about yourself?";
    mockGet.mockResolvedValueOnce({
      data: {
        report: {
          id: "mock-intro",
          status: "active",
          metadata: { phase: "intro", transcript: [{ role: "assistant", content: welcome }] },
          session_questions: []
        }
      }
    });
    const question = "You mentioned a Go service. How did you handle concurrent requests?";
    mockStreamPost.mockImplementationOnce(async (_url, _body, chunk, _signal, event) => {
      chunk(question);
      event("meta", { phase: "core_grilling", sessionQuestionId: "sq-1" });
    });
    renderInShell("/mock?session=mock-intro");
    expect(await screen.findByText(welcome)).toBeInTheDocument();
    expect(screen.getByText("Intro")).toHaveAttribute("aria-current", "step");
    const submit = (text: string) => {
      fireEvent.change(screen.getByLabelText("Your interview response"), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: /Submit answer/i }));
    };
    submit("I built a Go service.");
    expect(await screen.findByText(question)).toBeInTheDocument();
    expect(screen.getByText("Core grilling")).toHaveAttribute("aria-current", "step");
    expect(mockStreamPost.mock.calls[0][1].sessionQuestionId).toBeUndefined();
    submit("I limited concurrent requests with a semaphore.");
    await waitFor(() => expect(mockStreamPost).toHaveBeenCalledTimes(2));
    expect(mockStreamPost.mock.calls[1][1].sessionQuestionId).toBe("sq-1");
  });

  it("confirms before ending an active interview and allows typing when mic is denied or unsupported", async () => {
    const onEnd = vi.fn();
    const onRespond = vi.fn();

    render(
      <MockStudio
        role="Backend Engineer"
        company="Google"
        source="topic"
        topicFilter="system-design"
        strictness="standard"
        phase="core_grilling"
        remainingSeconds={900}
        muted={false}
        onToggleMute={vi.fn()}
        onEnterFullscreen={vi.fn()}
        ending={false}
        streaming={false}
        isOnline={true}
        connectionError={null}
        onEndSession={onEnd}
        messages={[{ role: "assistant", content: "How would you partition this table?" }]}
        messagesEndRef={{ current: null }}
        answer="Hash partitioning by tenant ID."
        onAnswerChange={vi.fn()}
        onRespond={onRespond}
        speech={{
          supported: true,
          listening: false,
          error:
            "Microphone access was denied. Enable it in your browser settings, or type your answer below.",
          errorCode: "denied",
          clearError: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          reset: vi.fn()
        }}
        integrityEvents={[]}
      />
    );

    expect(screen.getByText(/Mic blocked · Type below/i)).toBeInTheDocument();
    expect(screen.getByText(/Microphone access was denied/i)).toBeInTheDocument();

    // Typing + Submit answer works even with denied mic
    fireEvent.click(screen.getByRole("button", { name: /Submit answer/i }));
    expect(onRespond).toHaveBeenCalledTimes(1);

    // Clicking End & Scorecard opens confirmation modal first
    fireEvent.click(screen.getByRole("button", { name: /End & Scorecard/i }));
    const dialog = await screen.findByRole("dialog", { name: /End mock interview\?/i });
    expect(onEnd).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: /Keep interviewing/i }));
    expect(onEnd).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /End & Scorecard/i }));
    const dialog2 = await screen.findByRole("dialog", { name: /End mock interview\?/i });
    fireEvent.click(within(dialog2).getByRole("button", { name: /End & generate scorecard/i }));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("keeps typed answer and shows connection alert when offline/streaming fails", async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        session: { id: "mock-net" },
        sessionQuestion: { id: "sq-1" },
        phase: "intro",
        remainingSeconds: 1500,
        message: "Tell me about caching."
      }
    });
    mockStreamPost.mockRejectedValueOnce(new Error("Network disconnected"));

    renderInShell();
    await screen.findByText("Configure Interview");
    fireEvent.click(screen.getByRole("button", { name: /Start mock interview/i }));
    await screen.findByText("Tell me about caching.");

    const box = screen.getByLabelText("Your interview response");
    fireEvent.change(box, { target: { value: "We use Redis write-through cache." } });
    fireEvent.click(screen.getByRole("button", { name: /Submit answer/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Network disconnected/i);
    expect(box).toHaveValue("We use Redis write-through cache.");
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });

  it("restores an active mock interview after refresh via sessionStorage / report endpoint", async () => {
    window.sessionStorage.setItem("interviewgpt:active-mock-session", "mock-restore-1");
    mockGet.mockResolvedValueOnce({
      data: {
        report: {
          id: "mock-restore-1",
          status: "active",
          started_at: new Date().toISOString(),
          metadata: {
            role: "Staff Engineer",
            company: "Meta",
            duration: 30,
            strictness: "ruthless",
            phase: "pushback",
            source: "topic",
            topicFilter: "system-design",
            transcript: [
              { role: "assistant", content: "Welcome back question?" },
              { role: "user", content: "My prior answer." }
            ]
          },
          session_questions: [{ id: "sq-9", order_index: 2 }]
        }
      }
    });

    renderInShell("/mock");
    expect(await screen.findByText("Welcome back question?")).toBeInTheDocument();
    expect(screen.getByText("My prior answer.")).toBeInTheDocument();
    expect(screen.getByText(/Staff Engineer · Meta · System Design/i)).toBeInTheDocument();
  });
});
