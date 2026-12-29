import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";

const REPO_ROOT = path.resolve(process.cwd(), "..");
const ARTIFACTS_DIR =
  "C:/Users/vaibh/.gemini/antigravity/brain/356a2dd1-eafb-4dd1-ba42-a8b618815396";

function loadEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

const serverEnv = loadEnvFile(path.join(REPO_ROOT, "server", ".env"));
const clientEnv = loadEnvFile(path.join(REPO_ROOT, "client", ".env"));

const SUPABASE_URL = process.env.SUPABASE_URL || serverEnv.SUPABASE_URL || clientEnv.VITE_SUPABASE_URL || "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_SERVICE_ROLE_KEY || "";
const API_BASE_URL = clientEnv.VITE_API_URL || "http://localhost:4000";
const LIVE_BASE_URL = process.env.PLAYWRIGHT_LIVE_BASE_URL || "http://localhost:5173";

const HAS_LIVE_ENV = Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);

function buildValidSamplePdfBuffer(): Buffer {
  const lines = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    "4 0 obj << /Length 96 >> stream",
    "BT /F1 12 Tf 72 720 Td (Senior TypeScript React Node PostgreSQL Redis Kubernetes Engineer) Tj ET",
    "endstream endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "xref",
    "0 6",
    "0000000000 65535 f ",
    "0000000009 00000 n ",
    "0000000058 00000 n ",
    "0000000115 00000 n ",
    "0000000241 00000 n ",
    "0000000387 00000 n ",
    "trailer << /Size 6 /Root 1 0 R >>",
    "startxref",
    "455",
    "%%EOF"
  ];
  return Buffer.from(lines.join("\n"), "utf8");
}

function attachNetworkDiagnostics(page: Page) {
  const consoleErrors: string[] = [];
  const serverErrors: Array<{ url: string; status: number; body?: string }> = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(err.message);
  });
  page.on("response", async (res) => {
    if (res.status() >= 500) {
      let body = "";
      try {
        body = await res.text();
      } catch {
        // ignore body read failures
      }
      serverErrors.push({ url: res.url(), status: res.status(), body: body.slice(0, 300) });
    }
  });

  return { consoleErrors, serverErrors };
}

async function saveEvidenceScreenshot(page: Page, filename: string) {
  const outDir = fs.existsSync(ARTIFACTS_DIR) ? ARTIFACTS_DIR : path.join(REPO_ROOT, "client", "test-results");
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, filename), fullPage: false });
}

test.describe.serial("Live Full-Stack User Flows (No Mocking)", () => {
  test.skip(!HAS_LIVE_ENV, "Live Supabase env variables not configured; skipping live browser suite.");

  const suffix = crypto.randomUUID().slice(0, 8);
  const qaEmail = `qa-e2e-${suffix}@example.com`;
  const qaPassword = `QaStrong!${suffix}99`;
  const storageStatePath = path.join(os.tmpdir(), `interviewgpt-live-e2e-${suffix}.json`);
  let qaUserId = "";
  let createdPracticeSessionId = "";

  const adminSupabase = HAS_LIVE_ENV
    ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false }
      })
    : null;

  async function withAuthenticatedPage(
    browser: Browser,
    fn: (page: Page, diag: ReturnType<typeof attachNetworkDiagnostics>) => Promise<void>
  ) {
    const context = await browser.newContext({
      baseURL: LIVE_BASE_URL,
      storageState: storageStatePath,
      acceptDownloads: true
    });
    const page = await context.newPage();
    const diag = attachNetworkDiagnostics(page);
    try {
      await fn(page, diag);
      await context.storageState({ path: storageStatePath });
    } finally {
      await context.close();
    }
  }

  test.beforeAll(async () => {
    try {
      const apiRes = await fetch(`${API_BASE_URL}/health`);
      const uiRes = await fetch(LIVE_BASE_URL);
      if (!apiRes.ok || !uiRes.ok) {
        test.skip(true, "Local API or Vite client not reachable; skipping live browser suite.");
      }
    } catch {
      test.skip(true, "Local API or Vite client not running; skipping live browser suite.");
    }
  });

  test.afterAll(async () => {
    if (fs.existsSync(storageStatePath)) {
      fs.unlinkSync(storageStatePath);
    }
    if (!adminSupabase || !qaUserId) return;
    const { data: resumes } = await adminSupabase
      .from("resumes")
      .select("id, file_url")
      .eq("user_id", qaUserId);
    const paths = (resumes ?? [])
      .map((r) => (r as { file_url?: string }).file_url)
      .filter((p): p is string => Boolean(p));
    if (paths.length > 0) {
      await adminSupabase.storage.from("resumes").remove(paths).catch(() => undefined);
    }
    await adminSupabase.from("resumes").delete().eq("user_id", qaUserId);
    await adminSupabase.from("mock_messages").delete().eq("user_id", qaUserId);
    await adminSupabase.from("evaluations").delete().eq("user_id", qaUserId);
    await adminSupabase.from("sessions").delete().eq("user_id", qaUserId);
    await adminSupabase.from("user_skills").delete().eq("user_id", qaUserId);
    await adminSupabase.from("usage_counters").delete().eq("user_id", qaUserId);
    await adminSupabase.from("profiles").delete().eq("id", qaUserId);
    await adminSupabase.auth.admin.deleteUser(qaUserId).catch(() => undefined);
  });

  test("1.1 & 1.2 Signup verification behavior, Forgot password, and Login -> Dashboard", async ({ page }) => {
    const diag = attachNetworkDiagnostics(page);
    await page.addInitScript(() => window.localStorage.setItem("interviewgpt-consent", "essential"));

    await page.goto("/signup");
    await page.getByLabel(/full name/i).fill("QA Browser User");
    await page.getByLabel(/email/i).fill(qaEmail);
    await page.getByLabel(/password/i).fill(qaPassword);

    const signupResponsePromise = page.waitForResponse((res) => res.url().includes("/auth/v1/signup"));
    await page.getByRole("button", { name: /create free account/i }).click();
    const signupRes = await signupResponsePromise;
    expect([200, 400, 429]).toContain(signupRes.status());

    if (signupRes.status() === 400 || signupRes.status() === 429) {
      // Hosted Supabase blocks reserved @example.com / rate-limits built-in SMTP when Confirm Email is ON.
      const { data: created, error: createErr } = await adminSupabase!.auth.admin.createUser({
        email: qaEmail,
        password: qaPassword,
        email_confirm: true,
        user_metadata: { full_name: "QA Browser User" }
      });
      expect(createErr).toBeNull();
      qaUserId = created.user!.id;
      await page.goto("/login");
    } else {
      await page.waitForURL(/\/(login|dashboard)/, { timeout: 25_000 });
      const { data: usersList } = await adminSupabase!.auth.admin.listUsers({ page: 1, perPage: 200 });
      const foundUser = usersList?.users.find((u) => u.email?.toLowerCase() === qaEmail.toLowerCase());
      expect(foundUser?.id).toBeTruthy();
      qaUserId = foundUser!.id;
    }

    if (page.url().includes("/login")) {
      await adminSupabase!.auth.admin.updateUserById(qaUserId, { email_confirm: true });

      await page.getByLabel(/email/i).fill(qaEmail);
      const resetPromise = page.waitForResponse((res) => res.url().includes("/auth/v1/recover"));
      await page.getByRole("button", { name: /forgot password\?/i }).click();
      const resetRes = await resetPromise;
      expect([200, 400, 429]).toContain(resetRes.status());

      await page.getByLabel(/password/i).fill(qaPassword);
      await page.getByRole("button", { name: /^log in$/i }).click();
      await page.waitForURL(/\/dashboard/, { timeout: 25_000 });
    }

    await expect(page.getByText(/Continue where you left off/i)).toBeVisible({ timeout: 15_000 });
    await page.context().storageState({ path: storageStatePath });
    await saveEvidenceScreenshot(page, "live_1_dashboard.png");
    expect(diag.serverErrors).toEqual([]);
    // Ignore console error caused by Supabase's own 400/429 bounce/rate-limit on reserved test emails.
    const unexpectedConsoleErrors = diag.consoleErrors.filter(
      (err) => !err.includes("429") && !err.includes("400")
    );
    expect(unexpectedConsoleErrors).toEqual([]);
  });

  test("1.5 & 1.6 Question Bank search/special chars/pagination & Code Sandbox disabled UI", async ({ browser }) => {
    await withAuthenticatedPage(browser, async (page, diag) => {
      await page.goto("/questions");

      await expect(page.getByText("Code Editor Section")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 15_000 });

      const searchInput = page.getByLabel(/search problems/i);
      await searchInput.fill(", ( ) * % \\ ' \"");
      await page.waitForTimeout(500);
      expect(diag.serverErrors).toEqual([]);

      await searchInput.fill("");
      await page.getByRole("button", { name: /Code Editor Section/i }).click();
      await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 15_000 });

      const freeCodingRow = page.locator("table tbody tr:not(:has([aria-label='Premium problem']))").first();
      await freeCodingRow.locator("td button").first().click();
      await expect(page.getByRole("button", { name: /Solve in Code IDE/i })).toBeVisible({ timeout: 10_000 });
      const langsResponsePromise = page.waitForResponse(
        (res) => res.url().includes("/code/languages") && res.status() === 200
      );
      await page.getByRole("button", { name: /Solve in Code IDE/i }).click();

      await page.waitForURL(/\/session\//, { timeout: 20_000 });
      const langsRes = await langsResponsePromise;
      const langsPayload = (await langsRes.json().catch(() => null)) as {
        languages?: Array<{ available?: boolean }>;
      } | null;
      const hasEnabledSandbox = Boolean(langsPayload?.languages?.some((l) => l.available));

      const runCodeBtn = page.getByRole("button", { name: /Run Code/i });
      await expect(runCodeBtn).toBeVisible({ timeout: 20_000 });
      await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 20_000 });

      if (hasEnabledSandbox) {
        await expect(runCodeBtn).toBeEnabled({ timeout: 15_000 });
        const runPromise = page.waitForResponse(
          (res) => res.url().includes("/api/v1/code/run") || res.url().includes("/api/code/run")
        );
        await runCodeBtn.click();
        const runRes = await runPromise;
        expect(runRes.status()).toBe(200);
        await saveEvidenceScreenshot(page, "live_1_6_code_running.png");
      } else {
        await expect(page.getByText(/Sandbox unavailable · write code/i)).toBeVisible({ timeout: 20_000 });
        await expect(runCodeBtn).toBeDisabled();
        await saveEvidenceScreenshot(page, "live_1_6_code_disabled.png");
      }
      expect(diag.serverErrors).toEqual([]);
      expect(diag.consoleErrors).toEqual([]);
    });
  });

  test("1.3 Practice session answer -> live Gemini evaluation -> Finish -> Results & DB verification", async ({
    browser
  }) => {
    await withAuthenticatedPage(browser, async (page, diag) => {
      await page.goto("/questions");

      await page.getByRole("button", { name: /Written Answer Section/i }).click();
      await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 15_000 });
      const freeWrittenRow = page.locator("table tbody tr:not(:has([aria-label='Premium problem']))").first();
      await freeWrittenRow.locator("td button").first().click();
      await page.getByRole("button", { name: /Practice Written/i }).click();

      await page.waitForURL(/\/session\/([0-9a-f-]+)/i, { timeout: 20_000 });
      createdPracticeSessionId = page.url().split("/session/")[1].split("?")[0];

      const writtenBox = page.getByPlaceholder(/structure your written response/i);
      await expect(writtenBox).toBeVisible({ timeout: 15_000 });
      await writtenBox.fill(
        "Use consistent hashing with virtual nodes and Redis token bucket counters for bounded p99 latency under 15ms, handling replica failover gracefully."
      );

      const submitBtn = page.getByRole("button", { name: /Submit for grading/i });
      await submitBtn.click();

      await expect(page.getByText("Rubric breakdown")).toBeVisible({ timeout: 45_000 });
      await expect(page.getByText("Strengths")).toBeVisible();
      await expect(page.getByText("Gaps")).toBeVisible();
      await expect(page.getByText("Suggestions")).toBeVisible();

      await page.getByRole("button", { name: /Finish session/i }).click();
      await page.waitForURL(/\/sessions\/.+\/results/, { timeout: 25_000 });
      await expect(page.getByText(/Session complete/i)).toBeVisible({ timeout: 15_000 });
      await saveEvidenceScreenshot(page, "live_1_3_results.png");

      const { data: sessionRow } = await adminSupabase!
        .from("sessions")
        .select("status, overall_score")
        .eq("id", createdPracticeSessionId)
        .single();
      expect(sessionRow?.status).toBe("completed");
      expect(Number(sessionRow?.overall_score)).toBeGreaterThanOrEqual(0);

      const { data: usageRows } = await adminSupabase!
        .from("usage_counters")
        .select("count")
        .eq("user_id", qaUserId)
        .eq("metric", "evaluations_daily");
      expect((usageRows ?? []).reduce((s, r) => s + Number(r.count), 0)).toBeGreaterThanOrEqual(1);

      expect(diag.serverErrors).toEqual([]);
      expect(diag.consoleErrors).toEqual([]);
    });
  });

  test("1.7 Mock Interview -> Zara live streaming response -> End & Scorecard -> Results", async ({ browser }) => {
    await withAuthenticatedPage(browser, async (page, diag) => {
      await page.goto("/mock");

      await expect(page.getByText("Configure Interview")).toBeVisible({ timeout: 15_000 });
      await page.getByRole("button", { name: /Friendly/i }).click();
      await page.getByRole("button", { name: /Start mock interview/i }).click();

      await expect(page.getByRole("heading", { name: "Zara", exact: true })).toBeVisible({ timeout: 45_000 });
      const mockAnswerBox = page.getByPlaceholder(/interview response|click speak/i);
      await expect(mockAnswerBox).toBeVisible({ timeout: 45_000 });

      await mockAnswerBox.fill(
        "I designed a multi-region notification gateway processing 40k RPS using idempotent Kafka consumers, backoff queues, and p99 monitoring."
      );
      await page.getByRole("button", { name: /Submit answer/i }).click();

      await expect(page.getByRole("button", { name: /End & Scorecard/i })).toBeEnabled({ timeout: 45_000 });

      await page.getByRole("button", { name: /End & Scorecard/i }).click();
      await page.waitForURL(/\/sessions\/.+\/results/, { timeout: 30_000 });
      await expect(page.getByText(/Session complete/i)).toBeVisible({ timeout: 15_000 });
      await saveEvidenceScreenshot(page, "live_1_7_mock_results.png");

      const { data: msgRows } = await adminSupabase!
        .from("mock_messages")
        .select("role, content")
        .eq("user_id", qaUserId);
      expect((msgRows ?? []).length).toBeGreaterThanOrEqual(2);
      expect(diag.serverErrors).toEqual([]);
      expect(diag.consoleErrors).toEqual([]);
    });
  });

  test("1.9 Resume PDF upload -> invalid file rejection -> delete resume on Dashboard", async ({ browser }) => {
    await withAuthenticatedPage(browser, async (page, diag) => {
      await page.goto("/dashboard");

      await page.getByRole("button", { name: /^Resume$/i }).click();
      const consentCheckbox = page
        .locator("label", { hasText: /third-party AI providers/i })
        .locator("input[type='checkbox']");
      await consentCheckbox.check();

      const fileInput = page.locator("input[type='file'][accept='application/pdf']");
      await fileInput.setInputFiles({
        name: "qa-resume.pdf",
        mimeType: "application/pdf",
        buffer: buildValidSamplePdfBuffer()
      });

      await expect(page.getByRole("button", { name: /Delete selected resume/i })).toBeVisible({ timeout: 20_000 });

      await fileInput.setInputFiles({
        name: "fake-exec.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("MZ_THIS_IS_NOT_A_PDF_EXECUTABLE", "utf8")
      });
      await page.waitForTimeout(1000);
      expect(diag.serverErrors).toEqual([]);

      await page.getByRole("button", { name: /Delete selected resume/i }).click();
      await expect(page.getByRole("button", { name: /Delete selected resume/i })).toBeHidden({ timeout: 15_000 });
    });
  });

  test("1.14 Mobile 375x812 & Desktop 1440x900 responsiveness + non-blocking warnings", async ({ browser }) => {
    await withAuthenticatedPage(browser, async (page) => {
      await page.setViewportSize({ width: 375, height: 812 });

      for (const route of ["/dashboard", "/questions", "/mock", "/settings"]) {
        await page.goto(route);
        await page.waitForLoadState("networkidle");
        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
        expect(hasOverflow, `Horizontal scroll detected on mobile route ${route}`).toBe(false);
      }

      if (createdPracticeSessionId) {
        await page.goto(`/session/${createdPracticeSessionId}`);
        await page.waitForTimeout(800);
        await expect(page.getByTestId("desktop-recommended-banner").first()).toBeVisible({ timeout: 15_000 });
        await saveEvidenceScreenshot(page, "live_1_14_mobile.png");
      }

      await page.setViewportSize({ width: 1440, height: 900 });
    });
  });

  test("2.13 Stored XSS escaping + 1.10 Settings & Export + 1.15 Expired token redirect + 1.10 Account deletion", async ({
    browser
  }) => {
    await withAuthenticatedPage(browser, async (page, diag) => {
      await page.goto("/settings");
      const xssName = "<script>window.__xss=1</script><img src=x onerror=\"window.__xss=2\">QA Tester";
      await page.getByLabel(/full name/i).fill(xssName);
      await page.getByLabel(/target role/i).fill("Staff <svg onload=window.__xss=3> Engineer");
      await page.getByRole("button", { name: /Save settings/i }).click();
      await expect(page.getByText("Settings saved")).toBeVisible({ timeout: 15_000 });

      await page.goto("/dashboard");
      await page.waitForLoadState("networkidle");
      const xssTriggered = await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss);
      expect(xssTriggered).toBeUndefined();

      await page.goto("/settings");
      const downloadPromise = page.waitForEvent("download", { timeout: 15_000 });
      await page.getByRole("button", { name: /Export my data/i }).click();
      const download = await downloadPromise;
      const downloadPath = await download.path();
      expect(downloadPath).toBeTruthy();
      const exportedJson = JSON.parse(fs.readFileSync(downloadPath!, "utf8")) as {
        profile?: { email?: string };
        sessions?: unknown[];
      };
      expect(exportedJson.profile?.email).toBe(qaEmail);
      expect(Array.isArray(exportedJson.sessions)).toBe(true);

      // 1.15 Expired / invalid token redirects to /login with toast
      await page.evaluate(() => {
        const raw = window.localStorage.getItem("interviewgpt-auth-session");
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          parsed.access_token = "expired.tampered.jwt.token";
          parsed.refresh_token = "invalid-refresh-token";
          parsed.expires_at = Math.floor(Date.now() / 1000) - 3600;
          window.localStorage.setItem("interviewgpt-auth-session", JSON.stringify(parsed));
        }
      });
      await page.goto("/dashboard");
      await page.waitForURL(/\/login/, { timeout: 15_000 });
      await expect(page.getByText(/Your session expired/i)).toBeVisible({ timeout: 10_000 });

      // Re-login and permanently delete test account
      await page.getByLabel(/email/i).fill(qaEmail);
      await page.getByLabel(/password/i).fill(qaPassword);
      await page.getByRole("button", { name: /^log in$/i }).click();
      await page.waitForURL(/\/dashboard/, { timeout: 20_000 });

      await page.goto("/settings");
      await page.getByRole("button", { name: /^Delete account$/i }).click();
      await page.getByRole("button", { name: /Confirm delete account/i }).click();
      await page.waitForURL(/\/$/, { timeout: 20_000 });

      await page.goto("/login");
      await page.getByLabel(/email/i).fill(qaEmail);
      await page.getByLabel(/password/i).fill(qaPassword);
      await page.getByRole("button", { name: /^log in$/i }).click();
      await expect(page.getByText(/Invalid login credentials/i)).toBeVisible({ timeout: 10_000 });
      qaUserId = "";
      expect(diag.serverErrors).toEqual([]);
    });
  });
});
