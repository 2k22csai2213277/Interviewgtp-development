import { logger } from "../lib/logger";
import { supabase } from "../services/supabase/client";
import { withDistributedLock } from "./distributedLock";

export const purgeExpiredAiEvaluationLogs = async (retentionDays = 30) => {
  const cutoffIso = new Date(Date.now() - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000).toISOString();
  const { error, count } = await supabase
    .from("ai_evaluation_logs")
    .delete({ count: "exact" })
    .lt("created_at", cutoffIso);

  if (error) {
    logger.warn({ reason: error.message }, "Failed to purge expired AI evaluation logs");
    return 0;
  }

  return count ?? 0;
};

let retentionInterval: NodeJS.Timeout | null = null;

export const startAiLogRetentionScheduler = () => {
  if (retentionInterval) return;
  const oneDayMs = 24 * 60 * 60 * 1000;
  retentionInterval = setInterval(() => {
    void withDistributedLock("ai-eval-log-purge", 10 * 60_000, async () => {
      const removed = await purgeExpiredAiEvaluationLogs(30);
      if (removed > 0) {
        logger.info({ removed }, "Purged expired AI evaluation logs");
      }
    });
  }, oneDayMs);
  retentionInterval.unref?.();
};

export const stopAiLogRetentionScheduler = () => {
  if (retentionInterval) {
    clearInterval(retentionInterval);
    retentionInterval = null;
  }
};
