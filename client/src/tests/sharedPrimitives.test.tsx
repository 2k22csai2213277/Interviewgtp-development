import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { EmptyState } from "../components/ui/EmptyState";
import { ScoreBadge, SessionStatusBadge } from "../components/ui/StatusBadge";
import { DataState } from "../components/ui/DataState";
import { Sheet } from "../components/ui/Sheet";

describe("Phase 2: Shared Data & UX primitives", () => {
  it("ScoreBadge treats null/undefined/NaN as 'Not scored' (neutral) and real 0 as '0.0%' (red)", () => {
    const { rerender } = render(<ScoreBadge score={null} />);
    const nullBadge = screen.getByText("Not scored");
    expect(nullBadge.className).not.toMatch(/red-/);
    expect(screen.queryByText(/0\.0%/)).not.toBeInTheDocument();

    rerender(<ScoreBadge score={undefined} />);
    expect(screen.getByText("Not scored")).toBeInTheDocument();

    rerender(<ScoreBadge score={Number.NaN} />);
    expect(screen.getByText("Not scored")).toBeInTheDocument();

    rerender(<ScoreBadge score={0} />);
    const zeroBadge = screen.getByText("0.0%");
    expect(zeroBadge.className).toMatch(/red-/);

    rerender(<ScoreBadge score={65} />);
    expect(screen.getByText("65.0%").className).toMatch(/amber-/);

    rerender(<ScoreBadge score={88.5} />);
    expect(screen.getByText("88.5%").className).toMatch(/emerald-/);
  });

  it("SessionStatusBadge renders active neutrally (not red), completed green, and abandoned gray", () => {
    const { rerender } = render(<SessionStatusBadge status="active" />);
    const active = screen.getByText("Active");
    expect(active.className).not.toMatch(/red-/);
    expect(active.className).toMatch(/blue-/);

    rerender(<SessionStatusBadge status="completed" />);
    expect(screen.getByText("Completed").className).toMatch(/emerald-/);

    rerender(<SessionStatusBadge status="abandoned" />);
    expect(screen.getByText("Abandoned").className).not.toMatch(/red-/);
  });

  it("EmptyState renders a working button action or link action", () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <EmptyState
          icon={BookOpen}
          title="No sessions yet"
          description="Start a practice session to track progress."
          actionLabel="Start practice"
          onAction={onAction}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start practice" }));
    expect(onAction).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <EmptyState
          title="No results"
          description="Browse the question bank."
          actionLabel="Browse questions"
          actionTo="/questions"
        />
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: "Browse questions" })).toHaveAttribute("href", "/questions");
  });

  it("DataState keeps loading, error, empty, and ready states strictly distinct", () => {
    const onRetry = vi.fn();
    const emptyProps = {
      title: "No data yet",
      description: "Start practicing.",
      actionLabel: "Start",
      onAction: vi.fn()
    };

    const { rerender } = render(
      <MemoryRouter>
        <DataState
          isLoading
          isError={false}
          isEmpty={true}
          emptyProps={emptyProps}
          errorTitle="Failed to load"
          onRetry={onRetry}
        >
          <div>Loaded content</div>
        </DataState>
      </MemoryRouter>
    );
    expect(screen.getByLabelText("Loading content")).toBeInTheDocument();
    expect(screen.queryByText("No data yet")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Critical: when isError AND isEmpty are both true, error MUST win — never show "no data"
    rerender(
      <MemoryRouter>
        <DataState
          isLoading={false}
          isError={true}
          error={new Error("Network timeout")}
          isEmpty={true}
          emptyProps={emptyProps}
          errorTitle="Failed to load"
          onRetry={onRetry}
        >
          <div>Loaded content</div>
        </DataState>
      </MemoryRouter>
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/Failed to load/i);
    expect(screen.queryByText("No data yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <DataState
          isLoading={false}
          isError={false}
          isEmpty={true}
          emptyProps={emptyProps}
          errorTitle="Failed to load"
          onRetry={onRetry}
        >
          <div>Loaded content</div>
        </DataState>
      </MemoryRouter>
    );
    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <DataState
          isLoading={false}
          isError={false}
          isEmpty={false}
          emptyProps={emptyProps}
          errorTitle="Failed to load"
          onRetry={onRetry}
        >
          <div>Loaded content</div>
        </DataState>
      </MemoryRouter>
    );
    expect(screen.getByText("Loaded content")).toBeInTheDocument();
  });

  it("Sheet provides dialog semantics, traps focus, closes on Escape, and restores focus", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <div>
        <button type="button">Filters</button>
        <Sheet open={false} onClose={onClose} title="Filter questions">
          <button type="button">Reset</button>
          <button type="button">Apply</button>
        </Sheet>
      </div>
    );

    const trigger = screen.getByRole("button", { name: "Filters" });
    trigger.focus();

    rerender(
      <div>
        <button type="button">Filters</button>
        <Sheet open={true} onClose={onClose} title="Filter questions">
          <button type="button">Reset</button>
          <button type="button">Apply</button>
        </Sheet>
      </div>
    );

    const dialog = screen.getByRole("dialog", { name: "Filter questions" });
    const closeBtn = screen.getByRole("button", { name: "Close panel" });
    const applyBtn = screen.getByRole("button", { name: "Apply" });
    applyBtn.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <div>
        <button type="button">Filters</button>
        <Sheet open={false} onClose={onClose} title="Filter questions">
          <button type="button">Reset</button>
          <button type="button">Apply</button>
        </Sheet>
      </div>
    );
    expect(document.activeElement).toBe(trigger);
  });
});
