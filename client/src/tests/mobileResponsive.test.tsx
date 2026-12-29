import fs from "fs";
import path from "path";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "../App";
import { Card } from "../components/ui/Card";
import { DesktopRecommendedBanner } from "../components/layout/DesktopRecommendedBanner";

describe("Task 3.3 responsive mobile support (no hard block)", () => {
  it("removes MobileBlockGate hard block from App.tsx and deletes MobileBlockGate.tsx", () => {
    const clientSrc = path.resolve(__dirname, "..");
    const appSrc = fs.readFileSync(path.join(clientSrc, "App.tsx"), "utf8");
    expect(appSrc).not.toMatch(/MobileBlockGate/);
    expect(fs.existsSync(path.join(clientSrc, "components/layout/MobileBlockGate.tsx"))).toBe(false);
  });

  it("renders Landing on a 375px mobile viewport instead of blocking screen", async () => {
    Object.defineProperty(window, "innerWidth", { value: 375, configurable: true, writable: true });
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148",
      configurable: true
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByTestId("mobile-blocked-screen")).not.toBeInTheDocument();
    expect(await screen.findByText(/Technical interview practice/i)).toBeInTheDocument();

    render(<DesktopRecommendedBanner feature="Code Editor" />);
    expect(screen.getByTestId("desktop-recommended-banner")).toHaveTextContent(
      /Desktop recommended for Code Editor/i
    );

    const { container } = render(<Card data-testid="grid-safe-card">content</Card>);
    expect(container.firstElementChild?.className).toMatch(/\bmin-w-0\b/);
  });
});
