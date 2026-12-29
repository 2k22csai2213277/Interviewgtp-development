export interface LegalConfig {
  companyName: string;
  supportEmail: string;
  jurisdiction: string;
  mailingAddress: string;
  effectiveDate: string;
  refundWindow: string;
}

export const LEGAL_ENV_KEYS: Record<keyof LegalConfig, string> = {
  companyName: "VITE_LEGAL_COMPANY_NAME",
  supportEmail: "VITE_LEGAL_SUPPORT_EMAIL",
  jurisdiction: "VITE_LEGAL_JURISDICTION",
  mailingAddress: "VITE_LEGAL_MAILING_ADDRESS",
  effectiveDate: "VITE_LEGAL_EFFECTIVE_DATE",
  refundWindow: "VITE_LEGAL_REFUND_WINDOW"
};

export const resolveStrictLegalConfig = (env?: Record<string, string | boolean | undefined>): LegalConfig => {
  const source = env ?? {};
  const pick = (key: keyof LegalConfig) => {
    const raw = source[LEGAL_ENV_KEYS[key]];
    return typeof raw === "string" ? raw.trim() : "";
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

export const assertNoLegalPlaceholders = (legal: LegalConfig): void => {
  const unresolved: string[] = [];

  (Object.keys(LEGAL_ENV_KEYS) as Array<keyof LegalConfig>).forEach((field) => {
    const value = legal[field]?.trim() ?? "";
    if (!value || /\[[^\]]+\]/.test(value)) {
      unresolved.push(LEGAL_ENV_KEYS[field]);
    }
  });

  if (unresolved.length > 0) {
    throw new Error(
      `Production build blocked: set non-empty, non-placeholder values for ${unresolved.join(", ")} before shipping.`
    );
  }
};
