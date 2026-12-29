import { config } from "../config";
import { logger } from "../lib/logger";
import { ensureAnnualQuestionBank } from "../services/supabase/questionRefresh";
import { withDistributedLock } from "./distributedLock";

let annualSchedulerStarted = false;
let annualInterval: NodeJS.Timeout | null = null;

export const runAnnualQuestionRefreshWithLock = async () => {
  const year = new Date().getUTCFullYear();
  return withDistributedLock(`annual-question-refresh-${year}`, 10 * 60_000, async () => {
    const result = await ensureAnnualQuestionBank(year);
    if (result.insertedCount > 0) {
      logger.info({ year: result.year, insertedCount: result.insertedCount }, "Annual question bank updated");
    }
    return result;
  });
};

export const startAnnualQuestionRefreshScheduler = () => {
  if (annualSchedulerStarted || !config.spacedRepetitionJobEnabled) return;
  annualSchedulerStarted = true;

  // Never execute on boot: only run on interval schedule protected by distributed lock.
  const oneDayMs = 24 * 60 * 60 * 1000;
  annualInterval = setInterval(() => {
    void runAnnualQuestionRefreshWithLock();
  }, oneDayMs);
  annualInterval.unref?.();
};

export const stopAnnualQuestionRefreshScheduler = () => {
  if (annualInterval) {
    clearInterval(annualInterval);
    annualInterval = null;
  }
  annualSchedulerStarted = false;
};
