import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { Modal } from "../components/ui/Modal";
import { TimerBar } from "../components/session/TimerBar";
import { useSessionStore } from "../store/sessionStore";

describe("Phase 3.6: Accessibility compliance", () => {
  beforeEach(() => {
    useSessionStore.setState({ elapsedSeconds: 90, hintRevealed: false });
  });

  it("renders Modal with dialog semantics, Escape close, focus trapping, and focus restoration", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <div>
        <button type="button">Launcher</button>
        <Modal open={false} onClose={onClose} title="Problem Details">
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Modal>
      </div>
    );

    const launcher = screen.getByRole("button", { name: "Launcher" });
    launcher.focus();

    rerender(
      <div>
        <button type="button">Launcher</button>
        <Modal open={true} onClose={onClose} title="Problem Details">
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Modal>
      </div>
    );

    const dialog = screen.getByRole("dialog", { name: /problem details/i });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeBtn = screen.getByRole("button", { name: /close modal/i });
    const lastAction = screen.getByRole("button", { name: "Last action" });
    lastAction.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <div>
        <button type="button">Launcher</button>
        <Modal open={false} onClose={onClose} title="Problem Details">
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Modal>
      </div>
    );
    expect(document.activeElement).toBe(launcher);
  });

  it("exposes aria-live status on TimerBar and reduced-motion styles in index.css", async () => {
    const { container } = render(<TimerBar current={2} total={5} />);
    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion).not.toBeNull();
    expect(liveRegion?.textContent).toMatch(/Question 2 of 5/i);

    const css = fs.readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i);

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } }
    });
    expect(results.violations.filter((v) => v.impact === "critical")).toEqual([]);
  });
});
