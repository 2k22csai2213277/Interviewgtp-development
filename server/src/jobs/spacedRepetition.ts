import { Resend } from "resend";
import { config } from "../config";
import { logger } from "../lib/logger";
import { supabase } from "../services/supabase/client";
import { withDistributedLock } from "./distributedLock";

interface DueSkillRow {
  user_id: string;
  topic: string;
  mastery_score: number;
  next_review_at: string;
}

interface ReminderProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  spaced_repetition_reminders_enabled?: boolean;
  spaced_repetition_last_notified_at?: string | null;
}

const REMINDER_COOLDOWN_MS = 20 * 60 * 60 * 1000;

export const escapeEmailHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

export const runSpacedRepetitionSweep = async () => {
  const locked = await withDistributedLock("spaced-repetition-sweep", 5 * 60_000, async () => {
    const now = new Date();
    const { data, error } = await supabase
      .from("user_skills")
      .select("user_id, topic, mastery_score, next_review_at")
      .lte("next_review_at", now.toISOString())
      .order("next_review_at", { ascending: true })
      .limit(200);

    if (error) {
      logger.error({ err: error }, "Spaced repetition sweep failed");
      return [] as DueSkillRow[];
    }

    const dueSkills = (data ?? []) as DueSkillRow[];
    if (!dueSkills.length) return [];

    const byUser = new Map<string, DueSkillRow[]>();
    for (const row of dueSkills) {
      const list = byUser.get(row.user_id) ?? [];
      list.push(row);
      byUser.set(row.user_id, list);
    }

    const userIds = Array.from(byUser.keys());
    const { data: profilesData, error: profilesError } = await supabase
      .from("profiles")
      .select("id, email, full_name, spaced_repetition_reminders_enabled, spaced_repetition_last_notified_at")
      .in("id", userIds);

    if (profilesError) {
      logger.warn(
        { reason: profilesError.message },
        "Failed loading profiles for spaced repetition reminders"
      );
      return dueSkills;
    }

    const resend = config.emailEnabled && config.resendApiKey ? new Resend(config.resendApiKey) : null;

    for (const profile of (profilesData ?? []) as ReminderProfileRow[]) {
      if (!profile.spaced_repetition_reminders_enabled) continue;

      const lastNotifiedMs = profile.spaced_repetition_last_notified_at
        ? new Date(profile.spaced_repetition_last_notified_at).getTime()
        : 0;
      if (lastNotifiedMs && now.getTime() - lastNotifiedMs < REMINDER_COOLDOWN_MS) continue;

      const userDue = (byUser.get(profile.id) ?? []).slice(0, 5);
      if (!userDue.length) continue;

      const topicsLabel = userDue.map((s) => s.topic).join(", ");
      const title = `Time to review ${userDue.length} due interview topic${userDue.length > 1 ? "s" : ""}`;
      const body = `Your spaced-repetition schedule flagged ${topicsLabel} for a quick refresher session.`;

      await supabase.from("notifications").insert({
        user_id: profile.id,
        kind: "spaced_repetition",
        title,
        body,
        metadata: { topics: userDue.map((s) => ({ topic: s.topic, mastery: s.mastery_score })) }
      });

      if (resend && profile.email) {
        const dayBucket = now.toISOString().slice(0, 10);
        await resend.emails
          .send(
            {
              from: config.resendFromEmail,
              to: profile.email,
              subject: `${title} — InterviewGPT`,
              text: `Hi ${profile.full_name ?? "there"},\n\n${body}\n\nOpen your Dashboard to start a focused 1-question refresher.`,
              html: `<p>Hi ${escapeEmailHtml(profile.full_name ?? "there")},</p><p>${escapeEmailHtml(body)}</p><p>Open your InterviewGPT Dashboard to run a focused refresher session.</p>`
            },
            { idempotencyKey: `sr-reminder:${profile.id}:${dayBucket}` }
          )
          .catch((err: unknown) => {
            logger.warn({ userId: profile.id, err }, "Failed to send spaced repetition email");
          });
      }

      await supabase
        .from("profiles")
        .update({ spaced_repetition_last_notified_at: now.toISOString() })
        .eq("id", profile.id);
    }

    return dueSkills;
  });

  if (!locked.acquired) return [];
  return locked.result;
};

let schedulerStarted = false;
let schedulerInterval: NodeJS.Timeout | null = null;

export const startSpacedRepetitionScheduler = () => {
  if (schedulerStarted || !config.spacedRepetitionJobEnabled) return;
  schedulerStarted = true;

  const run = async () => {
    const dueSkills = await runSpacedRepetitionSweep();
    const dueUsers = new Set(dueSkills.map((skill) => skill.user_id));
    if (dueSkills.length) {
      logger.info(
        { dueSkills: dueSkills.length, dueUsers: dueUsers.size },
        "Spaced repetition reminders processed"
      );
    }
  };

  schedulerInterval = setInterval(run, config.spacedRepetitionJobIntervalMs);
  schedulerInterval.unref?.();
};

export const stopSpacedRepetitionScheduler = () => {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  schedulerStarted = false;
};
