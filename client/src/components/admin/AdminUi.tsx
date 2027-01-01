import { useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, type LucideIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { Card, CardContent } from "../ui/Card";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

export const AdminPageHeader = ({
  title,
  description,
  actions
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div>
      <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export const AdminMetricCard = ({
  label,
  value,
  hint,
  icon: Icon,
  tone = "indigo"
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "indigo" | "emerald" | "amber" | "red";
}) => {
  const iconTone = {
    indigo: "bg-accent-soft text-accent-text",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    amber: "bg-amber-50 text-[#A45808] dark:bg-[#3A280D] dark:text-[#FFCC84]",
    red: "bg-red-50 text-danger dark:bg-[#3C1B21] dark:text-[#FF989B]"
  }[tone];

  return (
    <Card className="border-border-default bg-surface shadow-card">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{label}</p>
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 font-display text-2xl font-bold tracking-tight text-ink">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      </CardContent>
    </Card>
  );
};

export const AdminPendingBanner = ({ migration = "021" }: { migration?: string }) => (
  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-[#7C4305] dark:border-[#6B4817] dark:bg-[#3A280D]/60 dark:text-[#FFCC84]">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
    <span>
      Some metrics or controls require local draft migration <strong>{migration}</strong> to be reviewed and
      applied to the staging database. Showing only verified live data — no placeholder figures are displayed.
    </span>
  </div>
);

export const AdminReasonModal = ({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  loading = false,
  onClose,
  onConfirm
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger" | "outline";
  loading?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) => {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setReason("");
    setError(null);
    onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError("Please enter a reason (at least 5 characters) for the audit log.");
      return;
    }
    setError(null);
    onConfirm(trimmed);
    setReason("");
  };

  return (
    <Modal open={open} title={title} onClose={handleClose}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <p className="text-sm text-muted">{description}</p>
        <Input
          label="Audit reason (required, min 5 chars)"
          required
          minLength={5}
          maxLength={500}
          placeholder="Document why this action is being taken"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error ?? undefined}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" variant={confirmVariant} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
