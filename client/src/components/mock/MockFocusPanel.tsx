import { AlertTriangle, ShieldAlert } from "lucide-react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import type { IntegrityEvent } from "../../hooks/useMockFocusEvents";

export const MockFocusPanel = ({ events }: { events: IntegrityEvent[] }) => (
  <aside className="rounded-[18px] border border-border-default bg-surface p-4 shadow-card">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-sm font-semibold text-ink">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-[#FFCC84]" aria-hidden="true" />
        Focus tracking
      </div>
      <span className="rounded-md border border-border-default bg-surface-muted px-2 py-0.5 font-mono text-xs text-muted">
        {events.length}
      </span>
    </div>
    <p className="mt-2 text-xs leading-5 text-subtle">
      Informational only: tab switches, window focus changes, and fullscreen exits are logged for your review.
    </p>
    <div className="mt-4 space-y-2">
      {events.length ? (
        events.slice(-8).map((event, index) => (
          <div
            key={`${event.createdAt}-${index}`}
            className="rounded-[12px] border border-amber-200 bg-amber-50 p-2.5 text-xs text-[#A45808] dark:border-[#6B4817] dark:bg-[#3A280D]/80 dark:text-[#FFCC84]"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {event.label}
            </div>
            <div className="mt-1 font-mono text-[11px] opacity-80">
              {new Date(event.createdAt).toLocaleTimeString()}
            </div>
          </div>
        ))
      ) : (
        <div className="rounded-[12px] border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-[#1B5744] dark:bg-[#0B2D24]/80 dark:text-[#6DE2B3]">
          Focused session — no focus changes recorded.
        </div>
      )}
    </div>
  </aside>
);

export const MockEndConfirmModal = ({
  open,
  ending,
  onCancel,
  onConfirm
}: {
  open: boolean;
  ending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) => (
  <Modal open={open} onClose={onCancel} title="End mock interview?">
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted">
        Ending now closes the interview and generates your hiring scorecard from the answers submitted so far.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Keep interviewing
        </Button>
        <Button type="button" variant="danger" loading={ending} onClick={onConfirm}>
          End &amp; generate scorecard
        </Button>
      </div>
    </div>
  </Modal>
);
