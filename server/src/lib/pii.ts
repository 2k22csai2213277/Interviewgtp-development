const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const URL_REGEX = /\bhttps?:\/\/[^\s)>\]"']+/gi;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{4}\b/g;
const HANDLE_LINK_REGEX = /\b(?:linkedin\.com\/in\/|github\.com\/)[A-Za-z0-9_.-]+/gi;

export const stripPii = (input: string, maxLength?: number): string => {
  const cleaned = input
    .replace(EMAIL_REGEX, "[redacted-email]")
    .replace(URL_REGEX, "[redacted-url]")
    .replace(HANDLE_LINK_REGEX, "[redacted-profile]")
    .replace(PHONE_REGEX, "[redacted-phone]")
    .trim();

  if (typeof maxLength === "number" && maxLength > 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength);
  }
  return cleaned;
};
