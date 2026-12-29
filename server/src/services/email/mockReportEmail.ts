import { Resend } from "resend";
import { config } from "../../config";
import type { AuthUser } from "../../types";
import { getSessionWithDetails } from "../supabase/sessions";

type EmailStatus =
  | { status: "sent"; id?: string | null }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

interface ReportEvaluation {
  score?: unknown;
  strengths?: string | null;
  gaps?: string | null;
  suggestions?: unknown;
}

interface ReportQuestionRow {
  user_answer?: string | null;
  voice_transcript?: string | null;
  code_answer?: string | null;
  questions?: { title?: string | null; body?: string | null } | null;
  evaluations?: ReportEvaluation[] | ReportEvaluation | null;
}

interface ReportScorecard {
  verdict?: string;
  overallSummary?: string;
  redFlags?: string[];
}

interface ReportMetadata {
  integrityEvents?: Array<Record<string, unknown>>;
  scorecard?: ReportScorecard | null;
  reportEmail?: { status?: string; idempotencyKey?: string; id?: string | null };
}

interface ReportSessionRow {
  mode: string;
  overall_score?: unknown;
  completed_at?: string | null;
  started_at: string;
  session_questions?: ReportQuestionRow[];
  metadata?: ReportMetadata | null;
}

const roundScore = (value: unknown) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toFixed(1) : "N/A";
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const asStringArray = (value: unknown) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);

const buildReport = (session: ReportSessionRow) => {
  const questions = Array.isArray(session.session_questions) ? session.session_questions : [];
  const integrityEvents = Array.isArray(session.metadata?.integrityEvents)
    ? session.metadata.integrityEvents
    : [];
  const scorecard = session.metadata?.scorecard ?? null;
  const title = `InterviewGPT mock interview report`;
  const summary = [
    `Session mode: ${session.mode}`,
    scorecard?.verdict ? `Hiring verdict: ${String(scorecard.verdict)}` : "",
    `Completed: ${new Date(session.completed_at ?? session.started_at).toLocaleString()}`,
    `Overall score: ${roundScore(session.overall_score)}%`,
    `Questions answered: ${questions.length}`,
    `Focus events: ${integrityEvents.length}`
  ].filter(Boolean);

  const textLines = [
    title,
    "",
    ...summary,
    ...(scorecard?.overallSummary
      ? ["", `Hiring Committee Summary: ${String(scorecard.overallSummary)}`]
      : []),
    ...(Array.isArray(scorecard?.redFlags) && scorecard.redFlags.length
      ? ["", "Red Flags:", ...scorecard.redFlags.map((flag: string) => `- ${flag}`)]
      : []),
    "",
    "Per-question feedback",
    ...questions.flatMap((item, index: number) => {
      const evaluation = Array.isArray(item.evaluations) ? item.evaluations[0] : (item.evaluations ?? null);
      const suggestions = asStringArray(evaluation?.suggestions);
      return [
        "",
        `${index + 1}. ${item.questions?.title ?? "Question"}`,
        item.questions?.body ? `Prompt: ${item.questions.body}` : "",
        `Answer: ${item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "No answer saved"}`,
        `Score: ${roundScore(evaluation?.score)}%`,
        `Strengths: ${evaluation?.strengths ?? "No strengths recorded."}`,
        `Gaps: ${evaluation?.gaps ?? "No gaps recorded."}`,
        `Suggestions: ${suggestions.join("; ") || "No suggestions recorded."}`
      ].filter(Boolean);
    })
  ];

  if (integrityEvents.length) {
    textLines.push("", "Focus tracking log");
    integrityEvents.forEach((event: Record<string, unknown>, index: number) => {
      textLines.push(
        `${index + 1}. ${String(event.label ?? event.type ?? "Focus event")} - ${String(event.createdAt ?? "")}`
      );
    });
  }

  const questionHtml = questions
    .map((item, index: number) => {
      const evaluation = Array.isArray(item.evaluations) ? item.evaluations[0] : (item.evaluations ?? null);
      const suggestions = asStringArray(evaluation?.suggestions);
      return `
        <section style="border:1px solid #E5E7EB;border-radius:14px;padding:18px;margin-top:16px;">
          <h3 style="margin:0 0 8px;color:#111827;">${index + 1}. ${escapeHtml(item.questions?.title ?? "Question")}</h3>
          ${item.questions?.body ? `<p style="margin:0 0 12px;color:#4B5563;">${escapeHtml(item.questions.body)}</p>` : ""}
          <p style="margin:0 0 8px;"><strong>Score:</strong> ${roundScore(evaluation?.score)}%</p>
          <p style="margin:0 0 8px;"><strong>Strengths:</strong> ${escapeHtml(evaluation?.strengths ?? "No strengths recorded.")}</p>
          <p style="margin:0 0 8px;"><strong>Gaps:</strong> ${escapeHtml(evaluation?.gaps ?? "No gaps recorded.")}</p>
          <p style="margin:0;"><strong>Suggestions:</strong> ${escapeHtml(suggestions.join("; ") || "No suggestions recorded.")}</p>
        </section>
      `;
    })
    .join("");

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#F9FAFB;padding:28px;color:#111827;">
      <div style="max-width:720px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:18px;padding:28px;">
        <p style="margin:0 0 8px;color:#6366F1;font-weight:700;">InterviewGPT</p>
        <h1 style="margin:0 0 12px;font-size:28px;">Your mock interview report</h1>
        <p style="margin:0 0 20px;color:#6B7280;">Here is the final feedback from your Zara mock interview.</p>
        <div style="background:#EEF2FF;border-radius:16px;padding:18px;margin-bottom:20px;">
          ${scorecard?.verdict ? `<div style="display:inline-block;margin-bottom:8px;padding:4px 10px;border-radius:999px;background:#4F46E5;color:#FFFFFF;font-size:12px;font-weight:700;">Verdict: ${escapeHtml(String(scorecard.verdict))}</div>` : ""}
          <div style="font-size:42px;font-weight:800;color:#4F46E5;">${roundScore(session.overall_score)}%</div>
          <div style="color:#4B5563;">Overall score</div>
          ${scorecard?.overallSummary ? `<p style="margin:10px 0 0;color:#1F2937;font-size:14px;">${escapeHtml(String(scorecard.overallSummary))}</p>` : ""}
        </div>
        <ul style="padding-left:18px;color:#374151;">
          ${summary.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
        ${questionHtml || `<p style="color:#6B7280;">No evaluated answers were found for this report.</p>`}
        ${
          integrityEvents.length
            ? `<h2 style="margin-top:24px;">Focus tracking log</h2><ul style="padding-left:18px;color:#374151;">${integrityEvents
                .map(
                  (event: Record<string, unknown>) =>
                    `<li>${escapeHtml(String(event.label ?? event.type ?? "Focus event"))}</li>`
                )
                .join("")}</ul>`
            : ""
        }
      </div>
    </div>
  `;

  return {
    subject: `Your InterviewGPT mock report - ${roundScore(session.overall_score)}%`,
    text: textLines.join("\n"),
    html
  };
};

export const sendMockInterviewReportEmail = async (
  sessionId: string,
  user: AuthUser,
  idempotencyKey = `mock-report:${sessionId}`
): Promise<EmailStatus> => {
  if (!config.emailEnabled) {
    return { status: "skipped", reason: "Email sending is disabled (EMAIL_ENABLED=false)" };
  }
  if (!config.resendApiKey) {
    return { status: "skipped", reason: "RESEND_API_KEY is not configured" };
  }

  const { data: session, error } = await getSessionWithDetails(sessionId, user.id);
  if (error || !session) return { status: "failed", reason: "Unable to load completed mock report" };
  if (session.mode !== "mock") return { status: "skipped", reason: "Session is not a mock interview" };

  const metadata = session.metadata as ReportMetadata | null | undefined;
  const existingReport = metadata?.reportEmail;
  if (existingReport?.status === "sent" && existingReport?.idempotencyKey === idempotencyKey) {
    return { status: "sent", id: existingReport.id ?? null };
  }

  const report = buildReport(session as ReportSessionRow);
  const resend = new Resend(config.resendApiKey);
  const { data, error: sendError } = await resend.emails.send(
    {
      from: config.resendFromEmail,
      to: user.email,
      subject: report.subject,
      text: report.text,
      html: report.html
    },
    { idempotencyKey }
  );

  if (sendError) return { status: "failed", reason: sendError.message };
  return { status: "sent", id: data?.id ?? null };
};
