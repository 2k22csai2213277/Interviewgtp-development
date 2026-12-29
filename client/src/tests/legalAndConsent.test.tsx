import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

describe("Task 4.10: Legal/compliance pages, AI data-processing notice & consent banner", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders Terms, Privacy (with third-party AI provider disclosure), and Refund pages with config-driven legal details", async () => {
    const { LEGAL_CONFIG } = await import("../config/legal");
    const Terms = (await import("../pages/Terms")).default;
    const Privacy = (await import("../pages/Privacy")).default;
    const Refund = (await import("../pages/Refund")).default;

    const escapeRegex = (val: string) => val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const t = render(
      <MemoryRouter>
        <Terms />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: /terms of service/i })).toBeInTheDocument();
    expect(
      screen.getAllByText(new RegExp(escapeRegex(LEGAL_CONFIG.companyName), "i")).length
    ).toBeGreaterThan(0);
    t.unmount();

    const p = render(
      <MemoryRouter>
        <Privacy />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: /privacy & ai data-processing policy/i })).toBeInTheDocument();
    expect(screen.getAllByText(/openai/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/gemini/i).length).toBeGreaterThan(0);
    p.unmount();

    render(
      <MemoryRouter>
        <Refund />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: /refund policy/i })).toBeInTheDocument();
    expect(
      screen.getAllByText(new RegExp(escapeRegex(LEGAL_CONFIG.supportEmail), "i")).length
    ).toBeGreaterThan(0);
  });

  it("renders cookie & telemetry consent banner until user selects a preference", async () => {
    const { ConsentBanner } = await import("../components/layout/ConsentBanner");

    render(
      <MemoryRouter>
        <ConsentBanner />
      </MemoryRouter>
    );

    const region = screen.getByRole("region", { name: /privacy and cookie preferences/i });
    expect(region).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /essential only/i }));
    expect(screen.queryByRole("region", { name: /privacy and cookie preferences/i })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("interviewgpt-consent")).toBe("essential");
  });

  it("C3: drives legal pages from VITE_LEGAL_* config and rejects missing, empty, whitespace-only, or placeholder values", async () => {
    const legalMod = await import("../config/legal");
    const { resolveStrictLegalConfig } = await import("../config/legalGuard");

    const validEnv = {
      VITE_LEGAL_COMPANY_NAME: "Acme Interview Labs Inc.",
      VITE_LEGAL_SUPPORT_EMAIL: "legal@acme.example",
      VITE_LEGAL_JURISDICTION: "Delaware, USA",
      VITE_LEGAL_MAILING_ADDRESS: "1209 Orange St, Wilmington, DE 19801",
      VITE_LEGAL_EFFECTIVE_DATE: "2026-06-01",
      VITE_LEGAL_REFUND_WINDOW: "14-day"
    };

    const customConfig = legalMod.resolveLegalConfig(validEnv);
    expect(customConfig.companyName).toBe("Acme Interview Labs Inc.");
    expect(customConfig.supportEmail).toBe("legal@acme.example");
    expect(() => legalMod.assertNoLegalPlaceholders(customConfig)).not.toThrow();

    // Missing keys
    expect(() => legalMod.assertNoLegalPlaceholders(resolveStrictLegalConfig({}))).toThrow(
      /VITE_LEGAL_COMPANY_NAME.*VITE_LEGAL_SUPPORT_EMAIL.*VITE_LEGAL_JURISDICTION.*VITE_LEGAL_MAILING_ADDRESS.*VITE_LEGAL_EFFECTIVE_DATE.*VITE_LEGAL_REFUND_WINDOW/
    );

    // Empty strings
    expect(() =>
      legalMod.assertNoLegalPlaceholders(
        resolveStrictLegalConfig({
          ...validEnv,
          VITE_LEGAL_COMPANY_NAME: "",
          VITE_LEGAL_SUPPORT_EMAIL: ""
        })
      )
    ).toThrow(/VITE_LEGAL_COMPANY_NAME.*VITE_LEGAL_SUPPORT_EMAIL/);

    // Whitespace-only values (both via resolveStrictLegalConfig and direct LegalConfig)
    expect(() =>
      legalMod.assertNoLegalPlaceholders(
        resolveStrictLegalConfig({
          ...validEnv,
          VITE_LEGAL_MAILING_ADDRESS: "   \t\n  "
        })
      )
    ).toThrow(/VITE_LEGAL_MAILING_ADDRESS/);
    expect(() =>
      legalMod.assertNoLegalPlaceholders({
        ...customConfig,
        jurisdiction: "   "
      })
    ).toThrow(/VITE_LEGAL_JURISDICTION/);

    // Bracketed placeholder values
    expect(() =>
      legalMod.assertNoLegalPlaceholders(
        resolveStrictLegalConfig({
          ...validEnv,
          VITE_LEGAL_EFFECTIVE_DATE: "[TBD]"
        })
      )
    ).toThrow(/VITE_LEGAL_EFFECTIVE_DATE/);

    // Dev fallback defaults are rejected in production guard
    const defaultConfig = legalMod.resolveLegalConfig({});
    expect(() => legalMod.assertNoLegalPlaceholders(defaultConfig)).toThrow(/VITE_LEGAL_/);
  });
});
