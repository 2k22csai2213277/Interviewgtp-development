export const RESERVED_LEADERBOARD_NAMES = ["admin", "support", "staff", "interviewgpt", "moderator"] as const;

const RESERVED_WORD_REGEX = /(?:^|[^a-z0-9])(admin|support|staff|interviewgpt|moderator)(?:$|[^a-z0-9])/i;

export const normalizeLeaderboardDisplayName = (raw: string | null | undefined): string => {
  if (!raw) return "";
  return raw.trim().replace(/\s+/g, " ");
};

export const getLeaderboardDisplayNameError = (
  raw: string | null | undefined,
  optIn: boolean
): string | null => {
  const normalized = normalizeLeaderboardDisplayName(raw);
  if (!normalized) {
    return optIn ? "Enter a display name to appear on the leaderboard." : null;
  }
  if (normalized.length < 2 || normalized.length > 32) {
    return "Display name must be between 2 and 32 characters.";
  }
  if (normalized.includes("@")) {
    return "Display name cannot contain @ or look like an email address.";
  }
  const collapsed = normalized.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (
    RESERVED_WORD_REGEX.test(normalized) ||
    (RESERVED_LEADERBOARD_NAMES as readonly string[]).includes(collapsed)
  ) {
    return "That display name is reserved. Please choose another name.";
  }
  return null;
};
