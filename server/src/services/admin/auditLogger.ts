import { logger } from "../../lib/logger";
import { supabase } from "../supabase/client";

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "secret",
  "apikey",
  "api_key",
  "authorization",
  "cookie",
  "stripe_signature",
  "file_url",
  "extracted_experience",
  "user_answer",
  "voice_transcript",
  "code_answer"
]);

const MAX_DEPTH = 6;

export const sanitizeAuditValue = (value: unknown, depth = 0): unknown => {
  if (depth > MAX_DEPTH) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    if (typeof value === "string" && value.length > 1000) {
      return `${value.slice(0, 1000)}…[TRUNCATED]`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [rawKey, entryVal] of Object.entries(value as Record<string, unknown>)) {
      const normalized = rawKey.toLowerCase();
      if (REDACTED_KEYS.has(normalized) || /secret|password|token|apikey|api_key/.test(normalized)) {
        out[rawKey] = "[REDACTED]";
      } else {
        out[rawKey] = sanitizeAuditValue(entryVal, depth + 1);
      }
    }
    return out;
  }
  return String(value);
};

export interface AuditLogInput {
  adminUserId: string;
  action: string;
  targetResource: string;
  targetId?: string | null;
  reason?: string | null;
  previousValues?: unknown;
  newValues?: unknown;
  requestId?: string | null;
}

export const writeAdminAuditLog = async (input: AuditLogInput): Promise<void> => {
  const payload = {
    admin_user_id: input.adminUserId,
    action: input.action.trim(),
    target_resource: input.targetResource.trim(),
    target_id: input.targetId ?? null,
    reason: input.reason?.trim() ? input.reason.trim().slice(0, 1000) : null,
    previous_values: input.previousValues !== undefined ? sanitizeAuditValue(input.previousValues) : null,
    new_values: input.newValues !== undefined ? sanitizeAuditValue(input.newValues) : null,
    request_id: input.requestId ?? null
  };

  const { error } = await supabase.from("admin_audit_logs").insert(payload);
  if (error) {
    logger.error(
      { action: payload.action, targetResource: payload.target_resource, err: error.message },
      "Failed to persist admin audit log"
    );
    throw new Error(`Failed to record admin audit log: ${error.message}`);
  }
};
