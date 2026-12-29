import { expect, test, type Page } from "@playwright/test";

const makeJwt = () => {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({
      sub: "e2e-user-1",
      email: "e2e@example.com",
      role: "authenticated",
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600
    })
  ).toString("base64url");
  return `${h}.${p}.sig`;
};

const TEST_USER = {
  id: "e2e-user-1",
  aud: "authenticated",
  role: "authenticated",
  email: "e2e@example.com",
  user_metadata: { full_name: "Alex E2E", mock_report_emails_enabled: true }
};

const TEST_SESSION = {
  access_token: makeJwt(),
  refresh_token: "e2e.refresh.token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: TEST_USER
};

interface MockBackendState {
  plan: "free" | "pro";
  resumes: Array<{
    id: string;
    file_name: string;
    extracted_skills: string[];
    generated_question_ids: string[];
    created_at: string;
  }>;
  deletedResumeIds: string[];
  accountDeleted: boolean;
  lastCheckoutInterval: string | null;
}

const dismissConsentBanner = async (page: Page) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("interviewgpt-consent", "essential");
  });
};

const seedAuthenticatedSession = async (page: Page) => {
  await page.addInitScript(
    ({ key, session }) => {
      window.localStorage.setItem("interviewgpt-consent", "essential");
      window.localStorage.setItem(key, JSON.stringify(session));
    },
    { key: "interviewgpt-auth-session", session: TEST_SESSION }
  );
};

const setupBackendMocks = async (page: Page, state: MockBackendState) => {
  await page.route("**/auth/v1/**", async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes("/auth/v1/signup")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: { ...TEST_USER, email_confirmed_at: null }, session: null })
      });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TEST_SESSION)
      });
    }
    if (url.includes("/auth/v1/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TEST_USER)
      });
    }
    if (url.includes("/auth/v1/logout")) {
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const method = req.method();
    const pathname = new URL(req.url()).pathname.replace(/^\/api\/v1\//, "/api/");

    if (pathname === "/api/auth/me" && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          profile: {
            id: TEST_USER.id,
            email: TEST_USER.email,
            full_name: "Alex E2E",
            plan: state.plan,
            timezone: "UTC",
            streak_days: 3,
            longest_streak: 5,
            target_role: "Backend Engineer",
            target_companies: ["Stripe"],
            mock_report_emails_enabled: true,
            spaced_repetition_reminders_enabled: false
          }
        })
      });
    }

    if (pathname === "/api/auth/me" && method === "PATCH") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          profile: {
            id: TEST_USER.id,
            email: TEST_USER.email,
            full_name: "Alex E2E",
            plan: state.plan
          }
        })
      });
    }

    if (pathname === "/api/auth/me" && method === "DELETE") {
      state.accountDeleted = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ deleted: true })
      });
    }

    if (pathname === "/api/analytics/summary") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          summary: {
            streak: 3,
            totalSessions: 4,
            avgScore: 84,
            bestTopic: "system-design",
            questionsAnsweredThisWeek: 9
          }
        })
      });
    }

    if (pathname === "/api/analytics/skills" || pathname === "/api/analytics/heatmap") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ skills: [] })
      });
    }

    if (pathname === "/api/analytics/due-reviews" || pathname === "/api/analytics/weak-topics") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ dueSkills: [], notifications: [] })
      });
    }

    if (pathname === "/api/questions/topics") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ topics: [{ label: "System Design", value: "system-design" }] })
      });
    }

    if (pathname === "/api/resume" && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ resumes: state.resumes })
      });
    }

    if (pathname === "/api/resume/upload" && method === "POST") {
      const created = {
        id: "res-1",
        file_name: "candidate-cv.pdf",
        extracted_skills: ["typescript", "postgres"],
        generated_question_ids: ["q-1"],
        created_at: new Date().toISOString()
      };
      state.resumes = [created];
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ resume: created })
      });
    }

    if (pathname.startsWith("/api/resume/") && method === "DELETE") {
      const deletedId = pathname.split("/").pop() ?? "";
      state.deletedResumeIds.push(deletedId);
      state.resumes = state.resumes.filter((r) => r.id !== deletedId);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ deleted: true, id: deletedId })
      });
    }

    if (pathname === "/api/sessions" && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sessions: [] }) });
    }

    if (pathname === "/api/sessions" && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ session: { id: "sess-1", mode: "practice", status: "active" } })
      });
    }

    if (pathname === "/api/sessions/sess-1" && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          session: {
            id: "sess-1",
            mode: "practice",
            status: "active",
            session_questions: [
              {
                id: "sq-1",
                order_index: 0,
                questions: {
                  id: "q-1",
                  title: "Design Rate Limiter",
                  body: "How would you design a distributed API rate limiter?",
                  difficulty: "medium",
                  type: "system-design",
                  tags: ["system-design", "redis"]
                },
                evaluations: []
              }
            ]
          }
        })
      });
    }

    if (pathname === "/api/sessions/sess-1/answer" && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ sessionQuestion: { id: "sq-1", order_index: 0 } })
      });
    }

    if (pathname === "/api/evaluate" && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          evaluation: {
            id: "eval-1",
            score: 88,
            status: "completed",
            rubric_breakdown: { correctness: 36, depth: 22, examples: 15, clarity: 15 },
            strengths: "Clear distributed token-bucket architecture.",
            gaps: "Discuss clock skew and Redis failover.",
            suggestions: ["Add circuit breaker fallback"],
            model_answer_hint: null
          }
        })
      });
    }

    if (pathname === "/api/sessions/sess-1/complete" && method === "PATCH") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          session: { id: "sess-1", status: "completed", overall_score: 88 }
        })
      });
    }

    if (pathname === "/api/sessions/sess-1/results" && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          session: {
            id: "sess-1",
            mode: "practice",
            status: "completed",
            overall_score: 88,
            session_questions: [
              {
                id: "sq-1",
                order_index: 0,
                questions: { title: "Design Rate Limiter", type: "system-design" },
                evaluations: [
                  {
                    id: "eval-1",
                    score: 88,
                    status: "completed",
                    rubric_breakdown: { correctness: 36, depth: 22, examples: 15, clarity: 15 },
                    strengths: "Clear distributed token-bucket architecture.",
                    gaps: "Discuss clock skew."
                  }
                ]
              }
            ]
          }
        })
      });
    }

    if (pathname === "/api/stripe/create-checkout" && method === "POST") {
      const body = req.postDataJSON() as { interval?: string };
      state.lastCheckoutInterval = body.interval ?? null;
      state.plan = "pro";
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ url: "http://127.0.0.1:4173/dashboard?upgraded=true" })
      });
    }

    if (pathname === "/api/mock/start" && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          session: { id: "mock-1", status: "active" },
          sessionQuestion: { id: "msq-1" },
          phase: "intro",
          remainingSeconds: 1800,
          message: "Welcome! Walk through partitioning, retries, and dead-letter queues."
        })
      });
    }

    if (pathname === "/api/mock/respond" && method === "POST") {
      const sse = [
        `event: meta\ndata: ${JSON.stringify({ sessionQuestionId: "msq-2", phase: "core_grilling", remainingSeconds: 1740 })}\n\n`,
        `event: token\ndata: ${JSON.stringify({ text: "Strong partitioning insight. How do you guarantee at-least-once delivery?" })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ done: true })}\n\n`
      ].join("");
      return route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
        body: sse
      });
    }

    if (pathname === "/api/sessions/mock-1/complete" && method === "PATCH") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "completed", scorecardStatus: "ready" })
      });
    }

    if (pathname === "/api/sessions/mock-1/results" && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          session: {
            id: "mock-1",
            mode: "mock",
            status: "completed",
            overall_score: 91,
            metadata: {
              scorecard: {
                verdict: "Hire",
                overallSummary: "Candidate demonstrated strong architectural rigor under follow-up grilling.",
                rubricAverages: { correctness: 37, depth: 23, examples: 16, clarity: 15 },
                redFlags: [],
                strengths: ["Partitioning trade-offs"],
                improvements: ["Latency SLO math"],
                questionComparisons: [],
                generatedAt: new Date().toISOString(),
                modelUsed: "gemini-2.5-flash"
              }
            },
            session_questions: []
          }
        })
      });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
};

test.describe("Phase 5A: Full Playwright E2E User Journeys", () => {
  test("1. signup -> email verify prompt -> login -> practice session -> answer -> evaluate -> results", async ({
    page
  }) => {
    const state: MockBackendState = {
      plan: "free",
      resumes: [],
      deletedResumeIds: [],
      accountDeleted: false,
      lastCheckoutInterval: null
    };
    await dismissConsentBanner(page);
    await setupBackendMocks(page, state);

    await page.goto("/signup");
    await page.getByLabel("Full name").fill("Alex E2E");
    await page.getByLabel("Email").fill("e2e@example.com");
    await page.getByLabel("Password").fill("StrongPass#2026");
    await page.getByRole("button", { name: /create free account/i }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(/Please check your inbox to confirm your email/i)).toBeVisible();

    await page.getByLabel("Email").fill("e2e@example.com");
    await page.getByLabel("Password").fill("StrongPass#2026");
    await page.getByRole("button", { name: /^log in$/i }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: /start focused practice/i }).click();

    await expect(page).toHaveURL(/\/session\/sess-1$/);
    await page.getByPlaceholder(/structure your written response/i).fill(
      "Use a Redis-backed token bucket with atomic Lua scripts and per-region fallbacks."
    );
    await page.getByRole("button", { name: /submit for grading/i }).click();

    await expect(page.getByText(/Clear distributed token-bucket architecture/i)).toBeVisible();
    await page.getByRole("button", { name: /finish session/i }).click();

    await expect(page).toHaveURL(/\/sessions\/sess-1\/results$/);
    await expect(page.getByRole("heading", { name: /session complete/i })).toBeVisible();
    await expect(page.getByText("88.0").first()).toBeVisible();
  });

  test("2. upgrade flow with mocked Stripe checkout", async ({ page }) => {
    const state: MockBackendState = {
      plan: "free",
      resumes: [],
      deletedResumeIds: [],
      accountDeleted: false,
      lastCheckoutInterval: null
    };
    await seedAuthenticatedSession(page);
    await setupBackendMocks(page, state);

    await page.goto("/pricing");
    await page.getByRole("button", { name: /upgrade to pro/i }).click();

    await expect(page).toHaveURL(/\/dashboard\?upgraded=true$/);
    expect(state.lastCheckoutInterval).toBe("monthly");
  });

  test("3. mock interview flow: lobby -> Zara conversation -> End & Scorecard -> Hire verdict", async ({ page }) => {
    const state: MockBackendState = {
      plan: "pro",
      resumes: [],
      deletedResumeIds: [],
      accountDeleted: false,
      lastCheckoutInterval: null
    };
    await seedAuthenticatedSession(page);
    await setupBackendMocks(page, state);

    await page.goto("/mock");
    await page.getByRole("button", { name: /start mock interview/i }).click();

    await expect(page.getByText(/Welcome! Walk through partitioning/i)).toBeVisible();
    await page.getByPlaceholder(/interview response|click speak/i).fill(
      "Partition messages by tenant key using Kafka and use dead-letter topics for poison pills."
    );
    await page.getByRole("button", { name: /submit answer/i }).click();

    await expect(page.getByText(/Strong partitioning insight/i)).toBeVisible();
    await page.getByRole("button", { name: /end & scorecard/i }).click();

    await expect(page).toHaveURL(/\/sessions\/mock-1\/results$/);
    await expect(page.getByText("Hire")).toBeVisible();
  });

  test("4. resume upload with AI consent and delete from Dashboard", async ({ page }) => {
    const state: MockBackendState = {
      plan: "free",
      resumes: [],
      deletedResumeIds: [],
      accountDeleted: false,
      lastCheckoutInterval: null
    };
    await seedAuthenticatedSession(page);
    await setupBackendMocks(page, state);

    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /start focused practice/i })).toBeVisible();
    await page.getByRole("button", { name: /^resume$/i }).click();
    await page.getByLabel(/i consent to sending extracted text/i).check();
    await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles({
      name: "candidate-cv.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n")
    });

    await expect(page.getByLabel("Uploaded resumes")).toHaveValue("res-1");
    await page.getByRole("button", { name: /delete selected resume/i }).click();

    await expect(page.getByLabel("Uploaded resumes")).toHaveValue("");
    expect(state.deletedResumeIds).toContain("res-1");
  });

  test("5. account deletion from Settings with confirmation modal", async ({ page }) => {
    const state: MockBackendState = {
      plan: "free",
      resumes: [],
      deletedResumeIds: [],
      accountDeleted: false,
      lastCheckoutInterval: null
    };
    await seedAuthenticatedSession(page);
    await setupBackendMocks(page, state);

    await page.goto("/settings");
    await page.getByRole("button", { name: /delete account/i }).click();
    await expect(page.getByText(/Delete your account\?/i)).toBeVisible();
    await page.getByRole("button", { name: /confirm delete account/i }).click();

    await expect(page).toHaveURL(/\/$/);
    expect(state.accountDeleted).toBe(true);
  });
});
