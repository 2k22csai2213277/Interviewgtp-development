import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  clearAllAnswerDrafts,
  getAnswerDraftKey,
  readAnswerDraft,
  writeAnswerDraft
} from "../lib/answerDrafts";
import { useAuthStore } from "../store/authStore";

const sessionMocks = vi.hoisted(() => ({
  answerMutate: vi.fn(),
  evaluateMutate: vi.fn(),
  sessionData: {
    id: "sess-1",
    mode: "practice",
    status: "active",
    question_count: 1,
    session_questions: [
      {
        id: "sq-1",
        order_index: 0,
        user_answer: "",
        voice_transcript: null,
        code_answer: "",
        questions: {
          id: "q-1",
          title: "Explain ACID properties",
          body: "Describe Atomicity, Consistency, Isolation, and Durability.",
          difficulty: "easy",
          tags: ["database"],
          company_tags: ["Oracle"],
          hint: "Think about transactions."
        }
      }
    ]
  }
}));

vi.mock("../hooks/useSession", () => ({
  useSession: () => ({
    createSession: { isPending: false, mutate: vi.fn() },
    answer: { isPending: false, mutate: sessionMocks.answerMutate },
    sessionQuery: {
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      data: sessionMocks.sessionData
    }
  })
}));

vi.mock("../hooks/useEvaluate", () => ({
  useEvaluate: () => ({
    isPending: false,
    mutate: sessionMocks.evaluateMutate
  })
}));

vi.mock("../components/session/AnswerEditor", () => ({
  AnswerEditor: ({
    mode,
    value,
    onChange
  }: {
    mode: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <textarea
      aria-label={mode === "code" ? "Code editor mock" : "Written editor mock"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    channel: () => ({
      on: () => ({
        subscribe: () => ({})
      })
    }),
    removeChannel: vi.fn(async () => undefined)
  }
}));

import Session from "../pages/Session";

const renderSession = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/session/sess-1"]}>
        <Routes>
          <Route path="/session/:id" element={<Session />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Answer draft protection", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    sessionMocks.sessionData.session_questions[0].user_answer = "";
    sessionMocks.sessionData.session_questions[0].code_answer = "";
    useAuthStore.setState({
      session: { user: { id: "user-a" }, access_token: "tok-a" } as never,
      profile: { id: "user-a", email: "a@example.com", plan: "free" } as never,
      firstTime: false
    });
  });

  it("scopes drafts by user, session, and question and ignores corrupted JSON", () => {
    expect(
      writeAnswerDraft("user-a", "sess-1", "q-1", {
        writtenAnswer: "Draft A",
        codeAnswer: "SELECT 1;",
        baseWrittenAnswer: "",
        baseCodeAnswer: ""
      })
    ).toBe(true);
    expect(readAnswerDraft("user-a", "sess-1", "q-1")?.writtenAnswer).toBe("Draft A");
    expect(readAnswerDraft("user-b", "sess-1", "q-1")).toBeNull();
    expect(readAnswerDraft("user-a", "sess-2", "q-1")).toBeNull();
    expect(readAnswerDraft("user-a", "sess-1", "q-2")).toBeNull();

    // Empty write removes draft and reports false (no active saved draft)
    expect(writeAnswerDraft("user-a", "sess-1", "q-1", { writtenAnswer: "   ", codeAnswer: "" })).toBe(false);
    expect(window.localStorage.getItem(getAnswerDraftKey("user-a", "sess-1", "q-1"))).toBeNull();

    // Corrupted JSON is cleaned up safely
    const badKey = getAnswerDraftKey("user-a", "sess-1", "q-bad");
    window.localStorage.setItem(badKey, "{not-json");
    expect(readAnswerDraft("user-a", "sess-1", "q-bad")).toBeNull();
    expect(window.localStorage.getItem(badKey)).toBeNull();
  });

  it("preserves draft across session expiry and restores it after logging back in as the same user", async () => {
    writeAnswerDraft("user-a", "sess-1", "q-1", {
      writtenAnswer: "Work before token expiry",
      codeAnswer: "",
      baseWrittenAnswer: "",
      baseCodeAnswer: ""
    });

    // Simulate 401 / expired session / automatic SIGNED_OUT calling authStore.logout()
    useAuthStore.getState().logout();
    expect(readAnswerDraft("user-a", "sess-1", "q-1")?.writtenAnswer).toBe("Work before token expiry");

    // Log back in as the same user
    useAuthStore.setState({
      session: { user: { id: "user-a" }, access_token: "tok-a-refreshed" } as never,
      profile: { id: "user-a", email: "a@example.com", plan: "free" } as never,
      firstTime: false
    });

    renderSession();
    expect(await screen.findByText(/unsaved draft restored/i)).toBeInTheDocument();
    expect((screen.getByLabelText("Written editor mock") as HTMLTextAreaElement).value).toBe(
      "Work before token expiry"
    );
  });

  it("clears all drafts on explicit clearAllAnswerDrafts without removing theme", () => {
    window.localStorage.setItem("interviewgpt-theme", "dark");
    writeAnswerDraft("user-a", "sess-1", "q-1", { writtenAnswer: "Keep private", codeAnswer: "" });
    writeAnswerDraft("user-b", "sess-2", "q-2", { writtenAnswer: "Other draft", codeAnswer: "" });

    clearAllAnswerDrafts();
    expect(readAnswerDraft("user-a", "sess-1", "q-1")).toBeNull();
    expect(readAnswerDraft("user-b", "sess-2", "q-2")).toBeNull();
    expect(window.localStorage.getItem("interviewgpt-theme")).toBe("dark");
  });

  it("does not show 'Draft saved on this device' when localStorage write fails", async () => {
    const originalSetItem = window.localStorage.setItem;
    const setItemSpy = vi.fn(() => {
      throw new Error("QuotaExceededError");
    });
    Object.defineProperty(window.localStorage, "setItem", {
      value: setItemSpy,
      configurable: true,
      writable: true
    });

    try {
      renderSession();
      const writtenBox = (await screen.findByLabelText("Written editor mock")) as HTMLTextAreaElement;
      fireEvent.change(writtenBox, { target: { value: "Typing without storage quota" } });
      expect(setItemSpy).toHaveBeenCalled();
      expect(writtenBox.value).toBe("Typing without storage quota");
      expect(screen.queryByText(/draft saved on this device/i)).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window.localStorage, "setItem", {
        value: originalSetItem,
        configurable: true,
        writable: true
      });
    }
  });

  it("does not silently overwrite a newer server answer and lets the user resolve the conflict", async () => {
    // Draft was originally written when server answer was empty
    writeAnswerDraft("user-a", "sess-1", "q-1", {
      writtenAnswer: "Older local draft",
      codeAnswer: "",
      baseWrittenAnswer: "",
      baseCodeAnswer: ""
    });
    // Server now has a newer answer saved from another device
    sessionMocks.sessionData.session_questions[0].user_answer = "Newer answer from laptop";

    const view = renderSession();

    expect(await screen.findByText(/newer answer was saved on another device/i)).toBeInTheDocument();
    const writtenBox = screen.getByLabelText("Written editor mock") as HTMLTextAreaElement;
    expect(writtenBox.value).toBe("Newer answer from laptop");

    // Option 1: Keep server answer clears draft
    fireEvent.click(screen.getByRole("button", { name: /keep server answer/i }));
    expect(writtenBox.value).toBe("Newer answer from laptop");
    expect(readAnswerDraft("user-a", "sess-1", "q-1")).toBeNull();
    view.unmount();

    // Option 2: Use my draft explicitly applies it
    writeAnswerDraft("user-a", "sess-1", "q-1", {
      writtenAnswer: "My chosen local draft",
      codeAnswer: "",
      baseWrittenAnswer: "",
      baseCodeAnswer: ""
    });
    renderSession();
    expect(await screen.findByText(/newer answer was saved on another device/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /use my draft/i }));
    expect((screen.getByLabelText("Written editor mock") as HTMLTextAreaElement).value).toBe(
      "My chosen local draft"
    );
  });

  it("restores a saved draft on load, allows discarding, keeps on failed submit, and clears on successful submit", async () => {
    writeAnswerDraft("user-a", "sess-1", "q-1", {
      writtenAnswer: "Recovered ACID answer",
      codeAnswer: "",
      baseWrittenAnswer: "",
      baseCodeAnswer: ""
    });

    const view = renderSession();

    expect(await screen.findByText(/unsaved draft restored/i)).toBeInTheDocument();
    const writtenBox = screen.getByLabelText("Written editor mock") as HTMLTextAreaElement;
    expect(writtenBox.value).toBe("Recovered ACID answer");
    expect(screen.getByText(/draft saved on this device/i)).toBeInTheDocument();

    // Failed submit must preserve draft
    sessionMocks.answerMutate.mockImplementationOnce(
      (_payload: unknown, options: { onError?: () => void }) => {
        options.onError?.();
      }
    );
    fireEvent.click(screen.getByRole("button", { name: /submit for grading/i }));
    await waitFor(() => {
      expect(readAnswerDraft("user-a", "sess-1", "q-1")?.writtenAnswer).toBe("Recovered ACID answer");
    });

    // Successful submit must clear draft
    sessionMocks.answerMutate.mockImplementationOnce(
      (_payload: unknown, options: { onSuccess?: (sq: { id: string }) => void }) => {
        options.onSuccess?.({ id: "sq-1" });
      }
    );
    sessionMocks.evaluateMutate.mockImplementationOnce(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: /submit for grading/i }));
    await waitFor(() => {
      expect(readAnswerDraft("user-a", "sess-1", "q-1")).toBeNull();
    });

    // Discard draft reverts to server value and removes localStorage entry
    fireEvent.change(writtenBox, { target: { value: "Temporary edit" } });
    expect(readAnswerDraft("user-a", "sess-1", "q-1")?.writtenAnswer).toBe("Temporary edit");
    view.unmount();

    renderSession();
    expect(await screen.findByText(/unsaved draft restored/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /discard draft/i }));
    expect((screen.getByLabelText("Written editor mock") as HTMLTextAreaElement).value).toBe("");
    expect(readAnswerDraft("user-a", "sess-1", "q-1")).toBeNull();
  });

  it("keeps the local draft and shows a clear message when submit is rejected with 409 for a discarded session", async () => {
    writeAnswerDraft("user-a", "sess-1", "q-1", {
      writtenAnswer: "Important draft to copy",
      codeAnswer: "",
      baseWrittenAnswer: "",
      baseCodeAnswer: ""
    });

    renderSession();
    expect(await screen.findByText(/unsaved draft restored/i)).toBeInTheDocument();

    sessionMocks.answerMutate.mockImplementationOnce(
      (_payload: unknown, options: { onError?: (err: unknown) => void }) => {
        options.onError?.({
          response: {
            status: 409,
            data: { error: "This session was discarded and can no longer accept new answers." }
          }
        });
      }
    );

    fireEvent.click(screen.getByRole("button", { name: /submit for grading/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/discarded/i);
    expect((screen.getByLabelText("Written editor mock") as HTMLTextAreaElement).value).toBe(
      "Important draft to copy"
    );
    expect(readAnswerDraft("user-a", "sess-1", "q-1")?.writtenAnswer).toBe("Important draft to copy");
    expect(screen.getByRole("button", { name: /submit for grading/i })).toBeDisabled();
  });
});
