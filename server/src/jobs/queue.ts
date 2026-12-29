import * as Sentry from "@sentry/node";
import { config } from "../config";
import { logger } from "../lib/logger";
import { findOwnedSessionWithDetails, updateOwnedSession } from "../repositories/sessionRepository";
import { generateMockScorecard, type SessionDetailForScorecard } from "../services/ai/mockScorecard";
import { sendMockInterviewReportEmail } from "../services/email/mockReportEmail";
import { supabase } from "../services/supabase/client";
import type { AuthUser } from "../types";
import { runAccountDeletionJob, type AccountDeletionJobPayload } from "./accountDeletion";

export interface MockCompletionJobPayload {
  sessionId: string;
  userId: string;
  email: string;
  sendReportEmail: boolean;
  emailIdempotencyKey: string;
}

interface JobRow {
  id: string;
  queue: string;
  job_type: string;
  idempotency_key: string | null;
  payload: MockCompletionJobPayload | AccountDeletionJobPayload;
  attempts: number;
  max_attempts: number;
}

let sessionQueueWorkerStarted = false;

export const computeJobBackoffMs = (attempts: number, rng: () => number = Math.random): number => {
  const base = Math.min(5 * 60_000, 2 ** Math.max(1, attempts) * 15_000);
  const jitter = Math.floor(Math.max(0, Math.min(0.999999, rng())) * 5_000);
  return base + jitter;
};

export const enqueueMockCompletionJob = async (
  payload: MockCompletionJobPayload,
  options: { resetOnRetry?: boolean } = {}
) => {
  const reset = Boolean(options.resetOnRetry);
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("jobs")
    .upsert(
      {
        queue: "sessions",
        job_type: "mock_completion",
        idempotency_key: `mock-completion:${payload.sessionId}`,
        payload,
        status: "pending",
        ...(reset
          ? { attempts: 0, last_error: null, locked_at: null, completed_at: null, run_after: nowIso }
          : {})
      },
      { onConflict: "idempotency_key", ignoreDuplicates: !reset }
    )
    .select("id");

  if (error) {
    logger.warn(
      { error: error.message, sessionId: payload.sessionId },
      "Failed to enqueue mock completion job"
    );
    if (reset) {
      throw new Error(`Failed to re-enqueue mock completion job: ${error.message}`);
    }
  }

  // Trigger async drain outside unit tests so single-process dev/prod still processes promptly.
  if (config.nodeEnv !== "test") {
    setImmediate(() => {
      void processPendingSessionJobs();
    });
  }

  return data;
};

export const enqueueAccountDeletionJob = async (payload: AccountDeletionJobPayload) => {
  const { data, error } = await supabase
    .from("jobs")
    .upsert(
      {
        queue: "sessions",
        job_type: "account_deletion",
        idempotency_key: `account-deletion:${payload.userId}`,
        payload,
        status: "pending"
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true }
    )
    .select("id");

  if (error) {
    throw new Error(`Failed to enqueue account_deletion job: ${error.message}`);
  }

  if (config.nodeEnv !== "test") {
    setImmediate(() => {
      void processPendingSessionJobs();
    });
  }

  return data;
};

const handleMockCompletionJob = async (payload: MockCompletionJobPayload) => {
  const { data: detailedSession, error } = await findOwnedSessionWithDetails(
    payload.sessionId,
    payload.userId
  );
  if (error || !detailedSession) {
    throw new Error("Owned mock session not found for completion job");
  }

  const metadata = { ...((detailedSession.metadata ?? {}) as Record<string, unknown>) };

  if (!metadata.scorecard) {
    metadata.scorecard = await generateMockScorecard(detailedSession as SessionDetailForScorecard);
  }
  metadata.scorecardStatus = "completed";

  let reportEmail:
    | { status: "sent"; id?: string | null; idempotencyKey?: string }
    | { status: "skipped"; reason: string; idempotencyKey?: string }
    | { status: "failed"; reason: string; idempotencyKey?: string };

  const existingReport = metadata.reportEmail as Record<string, unknown> | undefined;
  if (
    existingReport &&
    existingReport.idempotencyKey === payload.emailIdempotencyKey &&
    (existingReport.status === "sent" || existingReport.status === "skipped")
  ) {
    reportEmail = existingReport as typeof reportEmail;
  } else if (!payload.sendReportEmail) {
    reportEmail = {
      status: "skipped",
      reason: "Mock report emails are disabled in settings",
      idempotencyKey: payload.emailIdempotencyKey
    };
  } else {
    try {
      const pseudoUser = {
        id: payload.userId,
        email: payload.email,
        accessToken: "",
        authMetadata: {},
        profile: {
          id: payload.userId,
          email: payload.email,
          mock_report_emails_enabled: true
        }
      } as AuthUser;

      const sent = await sendMockInterviewReportEmail(
        payload.sessionId,
        pseudoUser,
        payload.emailIdempotencyKey
      );
      reportEmail = { ...sent, idempotencyKey: payload.emailIdempotencyKey };
    } catch (emailError) {
      reportEmail = {
        status: "failed",
        reason: emailError instanceof Error ? emailError.message : "Unable to send mock report email",
        idempotencyKey: payload.emailIdempotencyKey
      };
    }
  }

  metadata.reportEmail = {
    ...reportEmail,
    sentTo: payload.email,
    attemptedAt: new Date().toISOString(),
    idempotencyKey: payload.emailIdempotencyKey
  };

  const { error: updateErr } = await updateOwnedSession(payload.sessionId, payload.userId, { metadata });
  if (updateErr) {
    throw new Error(`Failed updating mock session scorecard metadata: ${updateErr.message}`);
  }
  return { scorecardStatus: "completed", reportEmailStatus: reportEmail.status };
};

const markSessionScorecardFailed = async (sessionId: string, userId: string) => {
  const { data: detailedSession, error } = await findOwnedSessionWithDetails(sessionId, userId);
  if (error || !detailedSession) {
    throw new Error("Failed loading session to mark scorecard failure");
  }
  const metadata = {
    ...((detailedSession.metadata ?? {}) as Record<string, unknown>),
    scorecardStatus: "failed",
    scorecardError: "Scorecard unavailable. Retry."
  };
  const { error: updateErr } = await updateOwnedSession(sessionId, userId, { metadata });
  if (updateErr) {
    throw new Error(`Failed updating session scorecard failure status: ${updateErr.message}`);
  }
};

export const processPendingSessionJobs = async (maxJobs = 10): Promise<number> => {
  let processed = 0;

  for (let i = 0; i < maxJobs; i += 1) {
    const { data, error } = await supabase.rpc("claim_next_job", { p_queue: "sessions" });
    if (error) {
      logger.warn({ error: error.message }, "Failed claiming session queue job");
      break;
    }

    const job = (Array.isArray(data) ? data[0] : data) as JobRow | null;
    if (!job) break;

    try {
      if (job.job_type === "mock_completion") {
        const result = await handleMockCompletionJob(job.payload as MockCompletionJobPayload);
        const { error: completeErr } = await supabase
          .from("jobs")
          .update({
            status: "completed",
            result,
            completed_at: new Date().toISOString()
          })
          .eq("id", job.id);
        if (completeErr) {
          throw new Error(`Failed marking job completed: ${completeErr.message}`);
        }
      } else if (job.job_type === "account_deletion") {
        const delPayload = job.payload as AccountDeletionJobPayload;
        const result = await runAccountDeletionJob(delPayload, job.id);
        const { error: completeErr } = await supabase
          .from("jobs")
          .update({
            status: "completed",
            payload: { userId: delPayload.userId, redacted: true },
            result: { deleted: result.deleted },
            completed_at: new Date().toISOString()
          })
          .eq("id", job.id);
        if (completeErr) {
          throw new Error(`Failed marking account_deletion job completed: ${completeErr.message}`);
        }
      } else {
        const { error: unknownErr } = await supabase
          .from("jobs")
          .update({
            status: "failed",
            last_error: `Unknown job_type: ${job.job_type}`
          })
          .eq("id", job.id);
        if (unknownErr) {
          throw new Error(`Failed marking unknown job failed: ${unknownErr.message}`);
        }
      }
      processed += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const attempts = Number(job.attempts ?? 1);
      const exhausted = attempts >= Number(job.max_attempts ?? 5);
      const nextRunAt = new Date(Date.now() + computeJobBackoffMs(attempts)).toISOString();
      const { error: failUpdateErr } = await supabase
        .from("jobs")
        .update({
          status: exhausted ? "failed" : "pending",
          last_error: message,
          run_after: nextRunAt
        })
        .eq("id", job.id);

      if (failUpdateErr) {
        logger.error({ jobId: job.id, error: failUpdateErr.message }, "Failed persisting job failure update");
        throw new Error(`Failed updating job status: ${failUpdateErr.message}`);
      }

      if (exhausted && job.job_type === "mock_completion") {
        const mockPayload = job.payload as MockCompletionJobPayload;
        await markSessionScorecardFailed(mockPayload.sessionId, mockPayload.userId);
      } else if (exhausted && job.job_type === "account_deletion") {
        const delPayload = job.payload as AccountDeletionJobPayload;
        logger.fatal(
          { jobId: job.id, userId: delPayload.userId, attempts, error: message },
          "CRITICAL: account_deletion job exhausted retries; manual intervention required"
        );
        Sentry.captureException(err instanceof Error ? err : new Error(message), {
          tags: { jobType: "account_deletion", deadLetter: "true" },
          extra: { jobId: job.id, userId: delPayload.userId, attempts }
        });
      }
    }
  }

  return processed;
};

export const startSessionQueueWorkerLoop = (intervalMs = 5_000) => {
  if (sessionQueueWorkerStarted) return;
  sessionQueueWorkerStarted = true;
  const timer = setInterval(() => {
    void processPendingSessionJobs();
  }, intervalMs);
  timer.unref();
};
