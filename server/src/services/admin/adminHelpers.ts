import { ApiError } from "../../middleware/errorHandler";

export const isMissingRelationError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    err.code === "42703" ||
    /does not exist|Could not find the table/i.test(err.message ?? "")
  );
};

export const parseRangeDays = (raw: unknown, fallback = 30): number => {
  const s = String(raw ?? "").toLowerCase();
  if (s === "7d") return 7;
  if (s === "90d") return 90;
  if (s === "30d") return 30;
  return fallback;
};

export const isoDaysAgo = (days: number): string =>
  new Date(Date.now() - Math.max(1, days) * 24 * 60 * 60 * 1000).toISOString();

export const assertNotMissingSchema = (error: unknown, context: string): never => {
  if (isMissingRelationError(error)) {
    throw new ApiError(503, `${context} requires a pending database migration.`, {
      code: "MIGRATION_PENDING"
    });
  }
  throw new ApiError(500, `Failed to load ${context}`, error);
};
