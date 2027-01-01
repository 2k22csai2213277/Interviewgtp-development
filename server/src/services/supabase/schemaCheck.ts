import { supabase } from "./client";

export const REQUIRED_TABLES = [
  "profiles",
  "categories",
  "questions",
  "sessions",
  "session_questions",
  "evaluations",
  "user_skills",
  "resumes",
  "stripe_events",
  "jobs",
  "mock_messages",
  "notifications",
  "worker_locks",
  "usage_counters"
] as const;

export const REQUIRED_VIEWS = ["questions_public"] as const;

export const REQUIRED_COLUMNS: ReadonlyArray<{ table: string; column: string }> = [
  { table: "profiles", column: "timezone" },
  { table: "profiles", column: "billing_past_due" },
  { table: "profiles", column: "last_stripe_event_at" },
  { table: "profiles", column: "deletion_requested_at" },
  { table: "profiles", column: "spaced_repetition_reminders_enabled" },
  { table: "profiles", column: "spaced_repetition_last_notified_at" },
  { table: "profiles", column: "leaderboard_opt_in" },
  { table: "profiles", column: "leaderboard_display_name" },
  { table: "questions", column: "edition_year" },
  { table: "questions", column: "owner_user_id" },
  { table: "questions", column: "is_resume_question" },
  { table: "questions", column: "session_id" },
  { table: "stripe_events", column: "status" },
  { table: "usage_counters", column: "tokens_used" }
];

export const REQUIRED_RPCS = [
  "create_session_with_questions",
  "claim_next_job",
  "record_user_activity_streak",
  "upsert_user_skill_atomic",
  "try_acquire_worker_lease",
  "release_worker_lease",
  "consume_usage_quota",
  "refund_usage_quota",
  "record_user_token_usage",
  "guard_profile_sensitive_columns",
  "inspect_schema_requirements"
] as const;

interface SchemaSnapshotPayload {
  tables?: unknown;
  views?: unknown;
  columns?: unknown;
  functions?: unknown;
}

export interface SchemaVerificationResult {
  ok: boolean;
  missing: string[];
  error?: string;
}

export const verifySchemaRequirements = async (
  client: Pick<typeof supabase, "rpc"> = supabase
): Promise<SchemaVerificationResult> => {
  const { data, error } = await client.rpc("inspect_schema_requirements");
  if (error || !data || typeof data !== "object") {
    return {
      ok: false,
      missing: ["rpc:inspect_schema_requirements"],
      error: error?.message ?? "Schema introspection returned an empty payload"
    };
  }

  const snapshot = data as SchemaSnapshotPayload;
  const tables = new Set(Array.isArray(snapshot.tables) ? snapshot.tables.map(String) : []);
  const views = new Set(Array.isArray(snapshot.views) ? snapshot.views.map(String) : []);
  const functions = new Set(Array.isArray(snapshot.functions) ? snapshot.functions.map(String) : []);
  const columnKeys = new Set(
    Array.isArray(snapshot.columns)
      ? snapshot.columns
          .filter((item): item is { table_name?: unknown; column_name?: unknown } =>
            Boolean(item && typeof item === "object")
          )
          .map((item) => `${String(item.table_name ?? "")}.${String(item.column_name ?? "")}`)
      : []
  );

  const missing: string[] = [];

  for (const table of REQUIRED_TABLES) {
    if (!tables.has(table)) missing.push(`table:${table}`);
  }
  for (const view of REQUIRED_VIEWS) {
    if (!views.has(view)) missing.push(`view:${view}`);
  }
  for (const { table, column } of REQUIRED_COLUMNS) {
    const key = `${table}.${column}`;
    if (!columnKeys.has(key)) missing.push(`column:${key}`);
  }
  for (const fn of REQUIRED_RPCS) {
    if (!functions.has(fn)) missing.push(`rpc:${fn}`);
  }

  return {
    ok: missing.length === 0,
    missing
  };
};

export const assertRequiredSchema = async (
  client: Pick<typeof supabase, "rpc"> = supabase
): Promise<void> => {
  const result = await verifySchemaRequirements(client);
  if (!result.ok) {
    const details = result.missing.length ? result.missing.join(", ") : "unknown";
    const errSuffix = result.error ? ` (${result.error})` : "";
    throw new Error(`Database schema check failed. Missing required objects: ${details}${errSuffix}`);
  }
};
