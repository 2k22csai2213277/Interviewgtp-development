import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockList = vi.fn();

vi.mock("../services/questions", () => ({
  questionsService: {
    list: (...args: unknown[]) => mockList(...args)
  }
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    profile: {
      id: "user-voice-1",
      email: "voice@example.com",
      full_name: "Voice Tester",
      plan: "free",
      streak_days: 0
    }
  })
}));

class FakeSpeechRecognition {
  static instances: FakeSpeechRecognition[] = [];
  continuous = false;
  interimResults = false;
  lang = "en-IN";
  stopped = false;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }
  start() {}
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {
    this.stopped = true;
  }
  emit(items: Array<{ text: string; isFinal: boolean }>) {
    this.onresult?.({
      resultIndex: 0,
      results: items.map((item) => ({ isFinal: item.isFinal, 0: { transcript: item.text } }))
    });
  }
}

import VoiceSession from "../pages/VoiceSession";

const QUESTIONS = [
  {
    id: "q-acid",
    title: "ACID Properties",
    body: "Explain atomicity, consistency, isolation, and durability.",
    difficulty: "easy" as const,
    tags: ["sql"],
    company_tags: [],
    avg_score: null,
    attempt_count: 0,
    hint: null,
    is_premium: false,
    categories: { id: "c-db", name: "Database", slug: "database" }
  },
  {
    id: "q-cap",
    title: "CAP Theorem",
    body: "Explain consistency, availability, and partition tolerance.",
    difficulty: "medium" as const,
    tags: ["system-design"],
    company_tags: [],
    avg_score: null,
    attempt_count: 0,
    hint: null,
    is_premium: false,
    categories: { id: "c-sd", name: "System Design", slug: "system-design" }
  }
];

const renderVoice = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <VoiceSession />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Phase 6: Voice Practice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    FakeSpeechRecognition.instances = [];
    window.SpeechRecognition = FakeSpeechRecognition as unknown as typeof window.SpeechRecognition;
    mockList.mockResolvedValue({ questions: QUESTIONS, nextCursor: null, total: 2 });
  });

  it("shows honest browser speech notice without claiming audio is recorded/private or inventing a score", async () => {
    renderVoice();
    expect(await screen.findByText(/Speech recognition is provided by your browser/i)).toBeInTheDocument();
    expect(screen.getByText(/may send audio to your browser provider/i)).toBeInTheDocument();
    expect(screen.getByText(/does not store audio/i)).toBeInTheDocument();
    expect(screen.queryByText(/speaking score/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/audio is private/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/audio is recorded/i)).not.toBeInTheDocument();
  });

  it("handles idle -> listening -> stopped -> permission denied -> unsupported states clearly", async () => {
    renderVoice();
    expect(await screen.findByText(/Ready — click Speak or type below/i)).toBeInTheDocument();

    // Start listening
    fireEvent.click(screen.getByRole("button", { name: /Start speaking/i }));
    expect(screen.getByText(/Listening… speak clearly/i)).toBeInTheDocument();
    const firstRec = FakeSpeechRecognition.instances[0];
    act(() => {
      firstRec.emit([{ text: "I designed a distributed cache.", isFinal: true }]);
    });

    // Stop -> review state
    fireEvent.click(screen.getByRole("button", { name: /Stop & review/i }));
    expect(screen.getByText(/Stopped — review or edit your transcript below/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Transcript & notes/i)).toHaveValue("I designed a distributed cache.");

    // Permission denied
    fireEvent.click(screen.getByRole("button", { name: /Resume speaking/i }));
    const secondRec = FakeSpeechRecognition.instances[1];
    act(() => {
      secondRec.onerror?.({ error: "not-allowed" });
    });
    expect(screen.getByText(/Microphone access denied — typing still works/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Transcript & notes/i)).toHaveValue("I designed a distributed cache.");

    // Unsupported browser (fresh empty transcript)
    cleanup();
    window.localStorage.clear();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    renderVoice();
    expect(
      await screen.findByText(/Speech recognition isn't supported here — typing still works/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start speaking/i })).toBeDisabled();
    expect(screen.getByLabelText(/Transcript & notes/i)).not.toBeDisabled();
  });

  it("prevents duplicated words on replay/silence timeout and preserves typed edits across restarts", async () => {
    renderVoice();
    await screen.findByText("ACID Properties");

    fireEvent.click(screen.getByRole("button", { name: /Start speaking/i }));
    const rec1 = FakeSpeechRecognition.instances[0];
    // Browser replays finalized phrase from index 0
    act(() => {
      rec1.emit([{ text: "Hello world", isFinal: true }]);
      rec1.emit([
        { text: "Hello world", isFinal: true },
        { text: "from interview", isFinal: true }
      ]);
      // Silence timeout ends session
      rec1.onerror?.({ error: "no-speech" });
    });

    const textarea = screen.getByLabelText(/Transcript & notes/i);
    expect(textarea).toHaveValue("Hello world from interview");

    // User manually edits transcript
    fireEvent.change(textarea, { target: { value: "Hello world from interview prep." } });

    // Resume speaking -> new words append after typed edit without overwriting or duplicating
    fireEvent.click(screen.getByRole("button", { name: /Resume speaking/i }));
    const rec2 = FakeSpeechRecognition.instances[1];
    act(() => {
      rec2.emit([{ text: "Adding metrics next.", isFinal: true }]);
    });
    expect(textarea).toHaveValue("Hello world from interview prep. Adding metrics next.");
  });

  it("stops the microphone on question change and unmount, and restores draft after refresh", async () => {
    const view = renderVoice();
    const select = await screen.findByLabelText(/Question to practice/i);
    await waitFor(() => expect(screen.getByRole("option", { name: "ACID Properties" })).toBeInTheDocument());

    fireEvent.change(select, { target: { value: "q-acid" } });
    fireEvent.click(screen.getByRole("button", { name: /Start speaking/i }));
    const rec1 = FakeSpeechRecognition.instances[0];
    act(() => {
      rec1.emit([{ text: "Atomicity means all or nothing.", isFinal: true }]);
    });

    // Switching question stops active mic and swaps to fresh draft
    fireEvent.change(select, { target: { value: "q-cap" } });
    expect(rec1.stopped).toBe(true);
    expect(screen.getByLabelText(/Transcript & notes/i)).toHaveValue("");

    // Unmounting stops active mic
    fireEvent.click(screen.getByRole("button", { name: /Start speaking/i }));
    const rec2 = FakeSpeechRecognition.instances[1];
    view.unmount();
    expect(rec2.stopped).toBe(true);

    // Refresh restores last question (q-cap) and switching back restores q-acid's saved draft
    renderVoice();
    const selectAfter = await screen.findByLabelText(/Question to practice/i);
    await waitFor(() => expect(screen.getByRole("option", { name: "ACID Properties" })).toBeInTheDocument());
    expect(selectAfter).toHaveValue("q-cap");
    fireEvent.change(selectAfter, { target: { value: "q-acid" } });
    expect(screen.getByLabelText(/Transcript & notes/i)).toHaveValue("Atomicity means all or nothing.");
  });
});
