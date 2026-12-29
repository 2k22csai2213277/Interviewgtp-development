import { assertNoLegalPlaceholders, LEGAL_ENV_KEYS, type LegalConfig } from "./legalGuard";

export { assertNoLegalPlaceholders, LEGAL_ENV_KEYS, type LegalConfig };

const DEV_DEFAULTS: LegalConfig = {
  companyName: "[COMPANY LEGAL NAME]",
  supportEmail: "[SUPPORT EMAIL]",
  jurisdiction: "[JURISDICTION]",
  mailingAddress: "[MAILING ADDRESS]",
  effectiveDate: "[EFFECTIVE DATE]",
  refundWindow: "[REFUND WINDOW, e.g. 7-day]"
};

export const resolveLegalConfig = (
  env?: Record<string, string | boolean | undefined>,
  options?: { allowDevPlaceholders?: boolean }
): LegalConfig => {
  const source = env ?? {};
  const allowFallback = options?.allowDevPlaceholders ?? true;

  const pick = (key: keyof LegalConfig) => {
    const raw = source[LEGAL_ENV_KEYS[key]];
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.trim();
    }
    return allowFallback ? DEV_DEFAULTS[key] : "";
  };

  return {
    companyName: pick("companyName"),
    supportEmail: pick("supportEmail"),
    jurisdiction: pick("jurisdiction"),
    mailingAddress: pick("mailingAddress"),
    effectiveDate: pick("effectiveDate"),
    refundWindow: pick("refundWindow")
  };
};

// Vite statically replaces `import.meta.env.PROD` with `true` during production builds,
// completely tree-shaking `DEV_DEFAULTS` and all placeholder strings from dist/.
export const LEGAL_CONFIG: LegalConfig = import.meta.env.PROD
  ? {
      companyName: String(import.meta.env.VITE_LEGAL_COMPANY_NAME ?? "").trim(),
      supportEmail: String(import.meta.env.VITE_LEGAL_SUPPORT_EMAIL ?? "").trim(),
      jurisdiction: String(import.meta.env.VITE_LEGAL_JURISDICTION ?? "").trim(),
      mailingAddress: String(import.meta.env.VITE_LEGAL_MAILING_ADDRESS ?? "").trim(),
      effectiveDate: String(import.meta.env.VITE_LEGAL_EFFECTIVE_DATE ?? "").trim(),
      refundWindow: String(import.meta.env.VITE_LEGAL_REFUND_WINDOW ?? "").trim()
    }
  : resolveLegalConfig(import.meta.env as unknown as Record<string, string | boolean | undefined>, {
      allowDevPlaceholders: true
    });
